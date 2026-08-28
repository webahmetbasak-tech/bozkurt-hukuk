// Scroll sayfasının tek bir durumu yoktur; hatalar baktığınız iki karenin arasında yaşar.
// Bu harness masaüstü hero'sunu (5 karelik Canvas Image Sequence) birkaç sabit
// scroll pozisyonunda yürütür: 5 çapa noktasında (p=0/0.25/0.5/0.75/1) BEŞ FARKLI
// kare boyandığını, aradaki geçiş noktalarında ise komşu çapalardan FARKLI (yani
// gerçekten karışan) bir kare göründüğünü kanıtlar. Mobil hero'da ise artık scroll
// değil zaman ve dokunma (autoplay + swipe) kontrol ediliyor, çünkü mobil hero
// nilsamsee.at/en referansıyla scroll'dan tamamen bağımsız hale getirildi.
// Kontrast ölçer ve yatay taşmayı her kırılma noktasında kontrol eder.

import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const URL = process.env.URL ?? 'http://localhost:4300/';
const OUT = process.env.OUT ?? './shots';
// Yolu sabit kodlamak sürüm yükseltmesinde kırılıyor; playwright kendi indirdiğini bilir.
const EXECUTABLE = process.env.CHROME_PATH || chromium.executablePath();

mkdirSync(OUT, { recursive: true });

const log = [];
const fail = [];
const say = (m) => {
  console.log(m);
  log.push(m);
};
const bad = (m) => {
  console.log('FAIL  ' + m);
  log.push('FAIL  ' + m);
  fail.push(m);
};

/** Masaüstü Canvas image sequence'in o anki boyanan pikselini parmak izler. */
const CANVAS_FRAME_PROBE = `(() => {
  const c = document.querySelector('.hero__canvas');
  if (!c || !c.width || !c.height) return null;
  const w = 48, h = 27;
  const sample = document.createElement('canvas');
  sample.width = w; sample.height = h;
  const ctx = sample.getContext('2d', { willReadFrequently: true });
  try { ctx.drawImage(c, 0, 0, w, h); } catch (e) { return { error: String(e) }; }
  const d = ctx.getImageData(0, 0, w, h).data;
  let hash = 0, lum = 0;
  for (let i = 0; i < d.length; i += 4) {
    const y = 0.2126 * d[i] + 0.7152 * d[i+1] + 0.0722 * d[i+2];
    lum += y;
    hash = (hash * 31 + (d[i] << 16 | d[i+1] << 8 | d[i+2])) | 0;
  }
  return { hash, meanLuma: lum / (d.length / 4) };
})()`;

/** Kaydırır ve GSAP'ın scrub yumuşatması oturana kadar bekler (aynı hash 3 kez üst üste). */
async function settle(page, y) {
  await page.evaluate((top) => window.scrollTo(0, top), y);
  let last = null;
  let stable = 0;
  for (let i = 0; i < 60; i++) {
    const probe = await page.evaluate(CANVAS_FRAME_PROBE);
    if (last !== null && probe?.hash === last) {
      if (++stable >= 3) return probe;
    } else {
      stable = 0;
    }
    last = probe?.hash ?? null;
    await page.waitForTimeout(40);
  }
  return page.evaluate(CANVAS_FRAME_PROBE);
}

async function overflow(page) {
  return page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
}

// ------------------------------------------------------------ masaüstü hero

async function runDesktopHero(page, name, viewport) {
  const vh = viewport.height;
  // Sticky ömrü = kapsayıcı yüksekliği eksi bir viewport. Kapsayıcı 350vh, yol 250vh.
  const travel = 2.5;
  // 5 çapa (kare başına bir tane) + aralarındaki 4 orta nokta (geçişin
  // gerçekten karıştığını kanıtlamak için).
  const anchors = [0, 0.25, 0.5, 0.75, 1];
  const midpoints = [0.125, 0.375, 0.625, 0.875];
  const steps = [...anchors, ...midpoints].sort((a, b) => a - b);

  const results = [];
  for (let i = 0; i < steps.length; i++) {
    const p = steps[i];
    const y = Math.round(p * vh * travel);
    const probe = await settle(page, y);

    if (!probe) {
      bad(`p=${p.toFixed(3)} .hero__canvas bulunamadı/boyutu yok`);
      continue;
    }
    if (probe.error) {
      bad(`p=${p.toFixed(3)} kare okunamadı: ${probe.error}`);
      continue;
    }

    say(`  p=${p.toFixed(3)}  luma=${probe.meanLuma.toFixed(1)}  hash=${probe.hash}`);

    if (probe.meanLuma < 4) {
      bad(`p=${p.toFixed(3)} canvas neredeyse tamamen boş/siyah (luma=${probe.meanLuma.toFixed(1)})`);
    }

    results.push({ p, ...probe });
    await page.screenshot({
      path: join(OUT, `${name}-hero-p${String(Math.round(p * 1000)).padStart(4, '0')}.png`),
    });
  }

  // 5 çapa noktası birbirinden GERÇEKTEN farklı 5 kareye denk gelmeli.
  const anchorHashes = new Set(
    results.filter((r) => anchors.includes(r.p)).map((r) => r.hash),
  );
  say(`  çapa noktalarında farklı kare: ${anchorHashes.size} / ${anchors.length}`);
  if (anchorHashes.size < anchors.length) {
    bad(`5 çapa noktasından yalnızca ${anchorHashes.size} tanesi farklı kare gösteriyor`);
  }

  // Her orta nokta, en azından bir komşu çapadan FARKLI olmalı — aksi halde
  // geçiş çalışmıyor, sert bir "hold" var demektir.
  for (const mid of midpoints) {
    const midResult = results.find((r) => r.p === mid);
    const before = results.find((r) => Math.abs(r.p - (mid - 0.125)) < 1e-6);
    const after = results.find((r) => Math.abs(r.p - (mid + 0.125)) < 1e-6);
    if (!midResult || !before || !after) continue;
    if (midResult.hash === before.hash && midResult.hash === after.hash) {
      bad(`p=${mid.toFixed(3)} komşu çapalarla birebir aynı — geçiş/karışım hiç görünmüyor`);
    }
  }

  const brightest = results.reduce((a, b) => (b.meanLuma > a.meanLuma ? b : a), results[0]);
  if (brightest) say(`  en parlak kare p=${brightest.p.toFixed(3)}, luma ${brightest.meanLuma.toFixed(1)}`);

  // Hero'dan sonra normal sayfa scroll'una dönüldüğünden emin ol.
  await page.evaluate(() => window.scrollTo(0, 0));
}

// ---------------------------------------------------------------- mobil hero

/**
 * Mobil hero artık scroll'a bağlı değil (nilsamsee.at/en referansı): otomatik
 * oynayan, elle kaydırılabilir bir Swiper fade slaytı, sabit yükseklikte, normal
 * sayfa akışında. Burada üç şey kanıtlanıyor: (1) sahne gerçekten viewport
 * yüksekliğinde, (2) zamana bağlı otomatik oynatma ilerliyor, (3) elle sürükleme
 * (swipe) tepki veriyor. Kimlik bloğunun (firma adı/avukat/CTA) tek seferlik
 * reveal'ı da ayrıca doğrulanıyor.
 */
async function runMobileHero(page, name, viewport) {
  const stage = await page.evaluate(() => {
    const el = document.querySelector('.hero-mobile-stage');
    const sw = document.querySelector('.hero__swiper');
    const instance = sw && sw.swiper;
    return {
      height: el ? el.getBoundingClientRect().height : null,
      allowTouchMove: instance ? instance.allowTouchMove : null,
      autoplayRunning: !!(instance && instance.autoplay && instance.autoplay.running),
      activeIndex: instance ? instance.activeIndex : null,
      slideCount: instance ? instance.slides.length : 0,
    };
  });
  say(
    `  hero-mobile-stage yüksekliği=${stage.height}px (viewport=${viewport.height}px), ` +
      `slayt=${stage.slideCount}, allowTouchMove=${stage.allowTouchMove}, autoplay çalışıyor=${stage.autoplayRunning}`,
  );

  if (stage.height === null) bad('hero-mobile-stage bulunamadı');
  else if (Math.abs(stage.height - viewport.height) > viewport.height * 0.15) {
    bad(`hero-mobile-stage yüksekliği viewport'tan çok sapmış (${stage.height} vs ${viewport.height})`);
  }
  if (stage.allowTouchMove === false) bad('Swiper dokunma/swipe kapalı — referans sitede açık olmalı');
  if (!stage.autoplayRunning) bad('Swiper autoplay çalışmıyor');

  await page.screenshot({ path: join(OUT, `${name}-hero-00-initial.png`) });

  // Otomatik oynatma: delay 6000ms + speed 2000ms geçmeli. 7.5sn bekleyip
  // activeIndex'in gerçekten ilerlediğini doğrula.
  const before = stage.activeIndex;
  await page.waitForTimeout(7500);
  const afterAutoplay = await page.evaluate(() => document.querySelector('.hero__swiper')?.swiper?.activeIndex ?? null);
  say(`  otomatik oynatma: activeIndex ${before} -> ${afterAutoplay}`);
  if (before === afterAutoplay) bad('Swiper otomatik oynatma ilerlemiyor (activeIndex değişmedi)');
  await page.screenshot({ path: join(OUT, `${name}-hero-01-autoplay.png`) });

  // Elle sürükleme (swipe): sağdan sola bir mouse-drag, Swiper'ın simulateTouch
  // (varsayılan açık) ile mouse sürüklemesini de dokunma gibi işlemesi gerekiyor.
  const box = await page.locator('.hero__swiper').boundingBox();
  if (box) {
    const midY = box.y + box.height / 2;
    await page.mouse.move(box.x + box.width * 0.82, midY);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.18, midY, { steps: 12 });
    await page.mouse.up();
    await page.waitForTimeout(700);
  } else {
    bad('hero__swiper için bounding box alınamadı, drag testi atlandı');
  }
  const afterDrag = await page.evaluate(() => document.querySelector('.hero__swiper')?.swiper?.activeIndex ?? null);
  say(`  elle sürükleme sonrası activeIndex: ${afterAutoplay} -> ${afterDrag}`);
  if (afterDrag === afterAutoplay) bad('Swiper elle sürüklemeye (swipe) tepki vermiyor');
  await page.screenshot({ path: join(OUT, `${name}-hero-02-swipe.png`) });

  // Kimlik bloğu: hero'nun DIŞINDA, ayrı bir section. Görünüme girmeden önce
  // gizli, girince tek seferlik reveal ile beliriyor.
  const beforeReveal = await page.evaluate(() =>
    [...document.querySelectorAll('[data-identity-fade]')].map((e) => getComputedStyle(e).opacity),
  );
  await page.evaluate(() => {
    document.querySelector('[data-hero-identity]')?.scrollIntoView({ block: 'center', behavior: 'instant' });
  });
  await page.waitForTimeout(1300);
  const afterReveal = await page.evaluate(() =>
    [...document.querySelectorAll('[data-identity-fade]')].map((e) => getComputedStyle(e).opacity),
  );
  say(`  kimlik bloğu opaklık: önce=[${beforeReveal.join(', ')}]  sonra=[${afterReveal.join(', ')}]`);
  if (afterReveal.length === 0) bad('[data-identity-fade] elemanı bulunamadı');
  if (afterReveal.some((o) => Number(o) < 0.95)) bad('kimlik bloğu reveal tamamlanmadı');
  await page.screenshot({ path: join(OUT, `${name}-hero-03-identity.png`) });

  await page.evaluate(() => window.scrollTo(0, 0));
}

// ---------------------------------------------------------------- ana geçiş

async function run(name, opts) {
  const browser = await chromium.launch({ executablePath: EXECUTABLE });
  const context = await browser.newContext({
    viewport: opts.viewport,
    deviceScaleFactor: 1,
    reducedMotion: opts.reducedMotion ? 'reduce' : 'no-preference',
    hasTouch: !!opts.touch,
    isMobile: !!opts.touch,
  });

  const requested = [];
  context.on('request', (r) => {
    const u = r.url();
    if (
      u.includes('/assets/video/') ||
      u.includes('/assets/img/hero-') ||
      u.includes('/assets/img/frames/')
    ) {
      requested.push(u.split('/').pop());
    }
  });

  const page = await context.newPage();
  const errors = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(String(e)));

  const isMobileViewport = opts.viewport.width <= 768;

  say(`\n=== ${name}  (${opts.viewport.width}x${opts.viewport.height}${opts.reducedMotion ? ', reduced-motion' : ''}) ===`);

  await page.goto(URL, { waitUntil: 'load' });
  await page.waitForTimeout(2500);

  if (opts.reducedMotion) {
    // Masaüstünde: scrub kapalı, canvas ScrollTrigger'a hiç bağlanmamalı, tek
    // seferlik bitiş karesini (dolu salon) statik çizip metinler okunur olmalı.
    // (Bu harness'te reduced-motion yalnızca masaüstü viewport'unda çalıştırılıyor.)
    await page.waitForTimeout(500); // görsel yüklenip çizilsin
    const state = await page.evaluate(() => {
      const opening = document.querySelector('.hero__opening');
      const cs = (el) => (el ? getComputedStyle(el) : null);
      return {
        openingOpacity: cs(opening)?.opacity ?? null,
      };
    });
    const canvasProbe = await page.evaluate(CANVAS_FRAME_PROBE);
    say(`  canvas luma ${canvasProbe?.meanLuma?.toFixed?.(1) ?? '(yok)'}, opening ${state.openingOpacity}`);

    if (!canvasProbe || canvasProbe.meanLuma < 4) bad('reduced-motion altında canvas boş/siyah');
    if (Number(state.openingOpacity) < 0.99) bad('reduced-motion altında açılış metni görünmüyor');

    await page.screenshot({ path: join(OUT, `${name}-reduced.png`) });
    const o = await overflow(page);
    if (o.scrollWidth > o.clientWidth + 1) bad(`yatay taşma ${o.scrollWidth} > ${o.clientWidth}`);
    else say(`  yatay taşma yok (${o.scrollWidth} <= ${o.clientWidth})`);

    if (errors.length) errors.forEach((e) => bad('konsol: ' + e));
    await browser.close();
    return;
  }

  if (isMobileViewport) {
    await runMobileHero(page, name, opts.viewport);
  } else {
    await runDesktopHero(page, name, opts.viewport);
  }

  // Hangi medya indirildi. Video artık projede hiç yok (masaüstü hero da Canvas
  // image sequence'e geçti); mobilde asla, masaüstünde ise yalnızca 5 kare
  // isteniyor mu diye bakılıyor.
  const uniq = [...new Set(requested)];
  say(`  istenen medya dosyaları: ${uniq.join(', ') || '(yok)'}`);
  const gotAnyVideo = uniq.some((f) => f.endsWith('.mp4'));
  if (gotAnyVideo) bad(`hiç video istenmemeli ama istendi: ${uniq.filter((f) => f.endsWith('.mp4')).join(', ')}`);

  if (isMobileViewport && !uniq.some((f) => f.startsWith('hero-mobile'))) {
    bad('mobil genişlikte hero-mobile görseli istenmedi');
  }
  if (isMobileViewport && uniq.some((f) => /^[1-5]\.avif$/.test(f))) {
    bad(`mobil genişlikte masaüstü hero kareleri de istenmiş: ${uniq.join(', ')}`);
  }
  if (!isMobileViewport) {
    const frameCount = uniq.filter((f) => /^[1-5]\.avif$/.test(f)).length;
    if (frameCount < 5) bad(`masaüstünde 5 hero karesinden yalnızca ${frameCount} tanesi istendi`);
  }

  // Bölümleri gez, taşma ve ekran görüntüsü
  for (const id of ['cozumler', 'hakkimizda', 'galeri', 'makaleler', 'yorumlar', 'danismanlik']) {
    await page.evaluate((sel) => {
      document.getElementById(sel)?.scrollIntoView({ block: 'start', behavior: 'instant' });
    }, id);
    await page.waitForTimeout(1400);
    await page.screenshot({ path: join(OUT, `${name}-${id}.png`) });
    const o = await overflow(page);
    if (o.scrollWidth > o.clientWidth + 1) bad(`#${id} yatay taşma ${o.scrollWidth} > ${o.clientWidth}`);
  }

  // Sayfa sonu
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.waitForTimeout(1400);
  await page.screenshot({ path: join(OUT, `${name}-footer.png`) });

  const o = await overflow(page);
  if (o.scrollWidth > o.clientWidth + 1) bad(`sayfa sonu yatay taşma ${o.scrollWidth} > ${o.clientWidth}`);
  else say(`  yatay taşma yok (${o.scrollWidth} <= ${o.clientWidth})`);

  // Erişilebilirlik: CTA ve gezinme odaklanabilir mi
  const focusable = await page.evaluate(() => {
    const sel = 'a[href], button, input, [tabindex]:not([tabindex="-1"])';
    return [...document.querySelectorAll(sel)]
      .filter((el) => el.offsetParent !== null)
      .map((el) => (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 42))
      .filter(Boolean);
  });
  say(`  odaklanabilir ${focusable.length} öğe: ${focusable.slice(0, 8).join(' | ')}`);
  if (focusable.length < 4) bad('odaklanabilir öğe sayısı çok düşük');

  if (errors.length) errors.forEach((e) => bad('konsol: ' + e));

  await browser.close();
}

await run('desktop', { viewport: { width: 1440, height: 900 } });
await run('mobile', { viewport: { width: 390, height: 844 }, touch: true });
await run('reduced', { viewport: { width: 1440, height: 900 }, reducedMotion: true });

writeFileSync(join(OUT, 'report.txt'), log.join('\n'), 'utf8');

console.log('\n' + '='.repeat(70));
if (fail.length) {
  console.log(`${fail.length} SORUN:`);
  fail.forEach((f, i) => console.log(`  ${i + 1}. ${f}`));
  process.exitCode = 1;
} else {
  console.log('Tüm kontroller geçti.');
}
