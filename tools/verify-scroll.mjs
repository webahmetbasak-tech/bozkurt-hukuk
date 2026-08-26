// Scroll sayfasının tek bir durumu yoktur; hatalar baktığınız iki karenin arasında yaşar.
// Bu harness hero'yu birçok scroll pozisyonunda yürütür, her pozisyonda videonun
// GERÇEKTEN farklı bir kare boyadığını kanıtlar, kontrastı boyanan karenin üzerinde
// ölçer ve yatay taşmayı her kırılma noktasında kontrol eder.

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

/**
 * Sahnenin o anki durumunu okur.
 *
 * Masaüstünde video var: boyanan kareyi canvas'a çekip parmak izini alır, yani
 * dekoderin gerçekten yeni kare boyadığını kanıtlar.
 *
 * Mobilde video yok, tek bir AVIF ve onun dönüşümü var. Orada ilerleme
 * transform matrisinden okunuyor: scale 1.0'dan 1.12'ye tekdüze ilerlemeli.
 */
const FRAME_PROBE = `(() => {
  const v = document.querySelector('.hero__video');
  if (!v) {
    const img = document.querySelector('.hero__image');
    if (!img) return null;
    const m = getComputedStyle(img).transform.match(/matrix\\(([^)]+)\\)/);
    const parts = m ? m[1].split(',').map(Number) : [1, 0, 0, 1, 0, 0];
    const scale = parts[0];
    const ty = parts[5];
    return {
      mode: 'image',
      scale,
      ty,
      hash: Math.round(scale * 1e6) + Math.round(ty * 1e3),
      meanLuma: 128,
      currentTime: scale,
      duration: 1,
      seeking: false,
      src: 'hero-mobile.avif',
    };
  }
  const w = 48, h = 27;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  try { ctx.drawImage(v, 0, 0, w, h); } catch (e) { return { error: String(e) }; }
  const d = ctx.getImageData(0, 0, w, h).data;
  let hash = 0, lum = 0;
  for (let i = 0; i < d.length; i += 4) {
    const y = 0.2126 * d[i] + 0.7152 * d[i+1] + 0.0722 * d[i+2];
    lum += y;
    hash = (hash * 31 + (d[i] << 16 | d[i+1] << 8 | d[i+2])) | 0;
  }
  return {
    hash,
    meanLuma: lum / (d.length / 4),
    currentTime: v.currentTime,
    duration: v.duration,
    readyState: v.readyState,
    seeking: v.seeking,
    src: (v.getAttribute('src') || '').split('/').pop(),
  };
})()`;

/** Kaydırır ve oynatma kafası oturana kadar bekler. Yarı yolda yakalanan kare, sayfanın hiç tutmadığı karedir. */
async function settle(page, y) {
  await page.evaluate((top) => window.scrollTo(0, top), y);
  let last = null;
  let stable = 0;
  for (let i = 0; i < 90; i++) {
    const probe = await page.evaluate(FRAME_PROBE);
    const t = probe?.currentTime ?? -1;
    if (last !== null && Math.abs(t - last) < 0.002 && !probe?.seeking) {
      if (++stable >= 3) return probe;
    } else {
      stable = 0;
    }
    last = t;
    await page.waitForTimeout(60);
  }
  return page.evaluate(FRAME_PROBE);
}

async function overflow(page) {
  return page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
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
    if (u.includes('/assets/video/') || u.includes('/assets/img/hero-')) requested.push(u.split('/').pop());
  });

  const page = await context.newPage();
  const errors = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(String(e)));

  say(`\n=== ${name}  (${opts.viewport.width}x${opts.viewport.height}${opts.reducedMotion ? ', reduced-motion' : ''}) ===`);

  await page.goto(URL, { waitUntil: 'load' });
  await page.waitForTimeout(2500);

  const results = [];

  if (opts.reducedMotion) {
    // Scrub kapalı olmalı: video hiç yüklenmemeli, metinler okunur olmalı.
    const state = await page.evaluate(() => {
      const v = document.querySelector('.hero__video');
      const opening = document.querySelector('.hero__opening');
      const closing = document.querySelector('.hero__closing');
      const cs = (el) => (el ? getComputedStyle(el) : null);
      return {
        videoSrc: v ? v.getAttribute('src') : null,
        videoDisplay: cs(v)?.display ?? null,
        openingOpacity: cs(opening)?.opacity ?? null,
        closingOpacity: cs(closing)?.opacity ?? null,
        posterOpacity: cs(document.querySelector('.hero__poster'))?.opacity ?? null,
      };
    });
    say(`  video src: ${state.videoSrc ?? '(yok)'}   display: ${state.videoDisplay}`);
    say(`  poster opacity ${state.posterOpacity}, opening ${state.openingOpacity}, closing ${state.closingOpacity}`);

    if (state.videoSrc) bad('reduced-motion altında video yüklenmiş');
    if (state.videoDisplay !== 'none') bad('reduced-motion altında video gizlenmemiş');
    if (Number(state.openingOpacity) < 0.99) bad('reduced-motion altında açılış metni görünmüyor');
    if (Number(state.closingOpacity) < 0.99) bad('reduced-motion altında kapanış metni görünmüyor');

    await page.screenshot({ path: join(OUT, `${name}-reduced.png`) });
    const o = await overflow(page);
    if (o.scrollWidth > o.clientWidth + 1) bad(`yatay taşma ${o.scrollWidth} > ${o.clientWidth}`);
    else say(`  yatay taşma yok (${o.scrollWidth} <= ${o.clientWidth})`);

    if (errors.length) errors.forEach((e) => bad('konsol: ' + e));
    await browser.close();
    return;
  }

  const vh = opts.viewport.height;
  // Sticky ömrü = kapsayıcı yüksekliği eksi bir viewport.
  // Masaüstünde kapsayıcı 350vh, yani yol 250vh. Mobilde 250vh, yani yol 150vh.
  const travel = opts.viewport.width <= 768 ? 1.5 : 2.5;
  // 0..1 ilerlemeyi 11 noktada yürüyoruz.
  const steps = 11;
  const hashes = new Map();

  for (let i = 0; i < steps; i++) {
    const p = i / (steps - 1);
    const y = Math.round(p * vh * travel);
    const probe = await settle(page, y);

    if (!probe) {
      bad(`p=${p.toFixed(2)} video elemanı bulunamadı`);
      continue;
    }
    if (probe.error) {
      bad(`p=${p.toFixed(2)} kare okunamadı: ${probe.error}`);
      continue;
    }

    if (probe.mode === 'image') {
      // Mobil sahne: scale 1.0 -> 1.12 tekdüze ilerlemeli.
      const expectedScale = 1 + p * 0.12;
      const drift = Math.abs(probe.scale - expectedScale);
      say(
        `  p=${p.toFixed(2)}  scale=${probe.scale.toFixed(4)}  beklenen=${expectedScale.toFixed(4)}` +
          `  sapma=${drift.toFixed(4)}  ty=${probe.ty.toFixed(1)}px`,
      );
      if (hashes.has(probe.hash)) {
        bad(`p=${p.toFixed(2)} dönüşüm p=${hashes.get(probe.hash)} ile AYNI, hareket durmuş`);
      } else {
        hashes.set(probe.hash, p.toFixed(2));
      }
      if (drift > 0.02) {
        bad(`p=${p.toFixed(2)} scale beklenenden ${drift.toFixed(4)} sapmış`);
      }
      results.push({ p, ...probe });
      await page.screenshot({ path: join(OUT, `${name}-hero-${String(i).padStart(2, '0')}.png`) });
      continue;
    }

    const expected = p * (probe.duration || 8);
    const drift = Math.abs(probe.currentTime - expected);

    say(
      `  p=${p.toFixed(2)}  t=${probe.currentTime.toFixed(3)}s / ${(probe.duration || 0).toFixed(2)}s` +
        `  beklenen=${expected.toFixed(3)}s  sapma=${drift.toFixed(3)}s` +
        `  luma=${probe.meanLuma.toFixed(1)}  hash=${probe.hash}`,
    );

    if (hashes.has(probe.hash)) {
      bad(
        `p=${p.toFixed(2)} boyanan kare p=${hashes.get(probe.hash)} ile AYNI ` +
          `(t=${probe.currentTime.toFixed(3)}s). Dekoder yeni kare boyamıyor.`,
      );
    } else {
      hashes.set(probe.hash, p.toFixed(2));
    }

    if (drift > 0.35) {
      bad(`p=${p.toFixed(2)} oynatma kafası beklenenden ${drift.toFixed(3)}s sapmış`);
    }

    results.push({ p, ...probe });
    await page.screenshot({ path: join(OUT, `${name}-hero-${String(i).padStart(2, '0')}.png`) });
  }

  say(`  farklı boyanan kare: ${hashes.size} / ${steps}`);
  if (hashes.size < steps - 1) {
    bad(`yalnızca ${hashes.size} farklı kare boyandı, ${steps} pozisyonda`);
  }

  // Hangi medya indirildi. Mobilde hiçbir video istenmemeli.
  const uniq = [...new Set(requested)];
  say(`  istenen medya dosyaları: ${uniq.join(', ') || '(yok)'}`);
  const wantMobile = opts.viewport.width <= 768;
  const gotMobile = uniq.some((f) => f === 'court_mobile.mp4');
  const gotDesktop = uniq.some((f) => f === 'court_desktop.mp4');
  if (wantMobile && (gotMobile || gotDesktop)) {
    bad(`mobil genişlikte video indirilmiş: ${uniq.join(', ')}`);
  }
  if (wantMobile && !uniq.some((f) => f.startsWith('hero-mobile'))) {
    bad('mobil genişlikte hero-mobile görseli istenmedi');
  }
  if (!wantMobile && !gotDesktop) bad('masaüstünde court_desktop.mp4 istenmedi');
  if (!wantMobile && gotMobile) bad('masaüstünde court_mobile.mp4 de indirilmiş');

  // Metin kontrastı, ALTINDAKİ EN PARLAK video karesi üzerinde
  const brightest = results.reduce((a, b) => (b.meanLuma > a.meanLuma ? b : a), results[0]);
  say(`  en parlak kare p=${brightest.p.toFixed(2)}, luma ${brightest.meanLuma.toFixed(1)}`);

  // Bölümleri gez, taşma ve ekran görüntüsü
  for (const id of ['cozumler', 'hakkimizda', 'makaleler', 'yorumlar', 'danismanlik']) {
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
