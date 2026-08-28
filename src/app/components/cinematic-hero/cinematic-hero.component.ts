import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  NgZone,
  OnDestroy,
  ViewChild,
  inject,
  signal,
} from '@angular/core';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Swiper from 'swiper';
import { Autoplay, EffectFade } from 'swiper/modules';
// NOT: Swiper CSS'i (base + effect-fade) burada `import 'swiper/css'` ile
// almıyoruz — angular.json'ın global `styles` dizisinde (bkz. orada). Sebebi:
// component dosyasından side-effect import edilen bu CSS, Angular'ın esbuild
// tabanlı derleyicisinde HİÇBİR yerden tetiklenmeyen, yetim bir lazy chunk'a
// (`main-*.css`) düşüyordu — index.html'de referansı yok, hiçbir dinamik
// import onu yüklemiyor. Sonuç: `.swiper-wrapper` her zaman `display:flex`
// yerine tarayıcı varsayılanı `display:block` ile render oluyor, tüm
// slaytların `offsetLeft`i (ve dolayısıyla fade efektinin okuduğu
// `progress`) 0'a düşüyor, hepsi aynı anda opacity:1/0 oluyordu. Gerçek
// telefonda ve prod build'de (dev sunucusunda değil, çünkü Vite geliştirme
// modunda tüm stilleri senkron enjekte ediyor) doğrulandı. Global
// `angular.json` styles dizisi CSS'i her zaman ana stylesheet'e gömüyor,
// bu riski tamamen ortadan kaldırıyor.

import { ScrollService } from '../scroll.service';

gsap.registerPlugin(ScrollTrigger);

/**
 * Masaüstü hero sahnesinin 5 karesi, düz sayısal sırayla: 0.00→01, 0.25→02,
 * 0.50→03, 0.75→04, 1.00→05.
 *
 * ÖNCEKİ HATA: Bu dizi [1,5,2,3,4] sırasındaydı (içerik insan sayısına göre
 * artıyordu döneminden kalma bir düzeltme, o zamandan beri görseller
 * değişti). Sonuç: progress=0.25'te "05" görünüyor, progress=0.5'te "02"
 * görünüyordu — kullanıcı 01'den 03'e atlıyormuş gibi algılıyordu çünkü
 * beklediği 02 aslında farklı bir progress'te (0.25) gösteriliyordu. Düz
 * sayısal sıra tek doğru eşleme.
 */
const HERO_FRAME_SRCS = [
  'assets/img/frames/1.avif',
  'assets/img/frames/2.avif',
  'assets/img/frames/3.avif',
  'assets/img/frames/4.avif',
  'assets/img/frames/5.avif',
] as const;

/** Retina+ ekranlarda gereksiz 3x/4x çizim maliyetini keser. */
const HERO_MAX_DPR = 2;

/**
 * Karışım artık segmentin TAMAMINA yayılıyor (0→1), dar bir orta banda değil.
 * Önceki dar bant (yalnızca %32-%68 arası karışım, uçlarda tek görsel)
 * insan-yoğun kareler arasındaki hayalet etkisini kısaltmak için vardı; şu an
 * kareler aynı boş salonun yalnızca masa üstü dekoru farklı halleri olduğu
 * için hizasızlık riski çok düşük ve tam segment boyu bir crossfade hem daha
 * pürüzsüz hem de "frame atlanıyor" hissini ortadan kaldırıyor. Ghosting
 * gözle görülür hâle gelirse bu iki değeri yine daraltmak yeterli.
 */
const HERO_BLEND_START = 0;
const HERO_BLEND_END = 1;

/**
 * Karışımın tam ortasında (alphaB ≈ 0.5) doruğa çıkan hafif bulanıklık.
 * İki karenin hizasız kalan kenarlarını (insanların farklı duruşu/konumu)
 * göze batmadan örten, klasik bir "blur cross-dissolve" numarası.
 */
const HERO_BLEND_MAX_BLUR_PX = 3.5;

@Component({
  selector: 'app-cinematic-hero',
  standalone: true,
  templateUrl: './cinematic-hero.component.html',
  styleUrl: './cinematic-hero.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CinematicHeroComponent implements AfterViewInit, OnDestroy {
  private readonly zone = inject(NgZone);
  private readonly scroll = inject(ScrollService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  // Masaüstü/mobil sahneleri artık kökten ayrı iki dal (@if isMobile()): hiçbiri
  // her zaman DOM'da değil, bu yüzden static:true hiçbirinde kullanılamaz.
  // ngAfterViewInit zaten görünüm kurulduktan sonra çalıştığı için varsayılan
  // çözümleme yeterli.
  @ViewChild('scrollContainer') private scrollContainerRef?: ElementRef<HTMLElement>;
  @ViewChild('heroCanvas') private canvasRef?: ElementRef<HTMLCanvasElement>;
  @ViewChild('heroSwiper') private swiperRef?: ElementRef<HTMLElement>;

  private swiper: Swiper | null = null;

  /**
   * Mobil hero'nun slaytları. nilsamsee.at/en referansındaki gibi otomatik
   * oynayan bir Swiper fade slaytı — scroll'a bağlı değil (bkz. setupSwiper).
   * Masaüstündeki yeni Canvas image sequence'ten TAMAMEN bağımsız: mobilde
   * hiçbir canvas kurulmuyor, bu dizi kendi ayrı görsellerini kullanıyor.
   *
   * DÜZELTME: `avif` alanı daha önce gerçekte `.jpeg` dosyalarını gösteriyordu
   * (şablonda `type="image/avif"` ile) ve `jpg` alanı hiç var olmayan `.jpg`
   * dosyalarına işaret ediyordu — ikisi de kırıktı. Artık `avif` gerçek
   * AVIF'e, `jpg` ise gerçekten var olan `.jpeg` yedeğine işaret ediyor.
   */
  protected readonly mobileSlides: readonly { avif: string | null; jpg: string }[] = [
    { avif: 'assets/img/hero-mobile.avif', jpg: 'assets/img/hero-mobile.avif' },
    { avif: 'assets/img/hero-mobile-1.avif', jpg: 'assets/img/hero-mobile-1.avif' },
    { avif: 'assets/img/hero-mobile-4.avif', jpg: 'assets/img/hero-mobile-4.avif' },
    { avif: 'assets/img/hero-mobile-5.avif', jpg: 'assets/img/hero-mobile-5.avif' },
    { avif: 'assets/img/hero-mobile-2.avif', jpg: 'assets/img/hero-mobile-2.avif' },
    { avif: 'assets/img/hero-mobile-3.avif', jpg: 'assets/img/hero-mobile-3.avif' },
  ];

  /**
   * Mobil kadraj mı.
   *
   * Şablon buna bakarak ya canvas'ı ya Swiper görselini kuruyor; ikisi asla
   * birlikte DOM'a girmiyor. Signal olması gerekiyor çünkü kırılma noktası
   * çalışma zamanında geçilebiliyor (telefon döndürme, pencere boyutlandırma).
   * Güncelleme animasyon döngüsünün dışında ve seyrek olduğu için Change
   * Detection kısıtını bozmuyor.
   */
  protected readonly isMobile = signal(
    typeof window !== 'undefined' && window.matchMedia('(max-width: 768px)').matches,
  );

  private ctx: gsap.Context | null = null;
  private mql: MediaQueryList | null = null;
  private readonly teardown: Array<() => void> = [];

  // --------------------------------------------------------- canvas sahnesi
  //
  // Video + currentTime yerine 5 karelik bir Canvas Image Sequence. Bu artık
  // bir video oynatma sistemi değil: 5 görsel önceden yükleniyor, scroll
  // ilerledikçe GSAP ScrollTrigger'ın scrub'ladığı 0-1 arası bir "progress"
  // değeri iki komşu kareyi segment boyu sürekli karıştırıyor (bkz. drawFrame).
  // Render döngüsü YOK: canvas yalnızca scroll gerçekten güncellendiğinde
  // (ScrollTrigger onUpdate) veya boyut değiştiğinde yeniden çiziliyor.
  private ctx2d: CanvasRenderingContext2D | null = null;
  private readonly frames: Array<HTMLImageElement | null> = HERO_FRAME_SRCS.map(() => null);
  private lastProgress = 0;
  private cssWidth = 0;
  private cssHeight = 0;
  private canvasResizeObserver: ResizeObserver | null = null;
  private supportsCanvasFilter = false;

  ngAfterViewInit(): void {
    // Bu bileşendeki her şey zone dışında kurulur ve zone dışında çalışır.
    // Aşağıdaki hiçbir kod yolu Angular Change Detection tetiklemez.
    this.zone.runOutsideAngular(() => {
      this.scroll.start();

      this.watchBreakpoint();

      if (this.scroll.prefersReducedMotion) {
        // Hareket azaltma: mobilde Swiper hiç kurulmaz (yalnızca ilk slayt,
        // CSS fallback ile), kimlik bloğu statik görünür. Masaüstünde canvas
        // sahnenin BİTİŞ karesini (dolu salon) tek seferlik çiziyor, scroll'a
        // hiç bağlanmıyor. bkz. :host(.is-still) CSS.
        this.host.nativeElement.classList.add('is-still');
        if (!this.isMobile()) {
          this.setupCanvasScene(1);
        }
        return;
      }

      // Masaüstü ve mobil artık kökten ayrı iki yol. Mobilde scroll-scrub
      // yok: nilsamsee.at/en referansındaki gibi otomatik oynayan, parmakla
      // kaydırılabilir bir slayt + hemen altında düz bir kimlik bloğu.
      // Masaüstünde Canvas image sequence + tüm sinematik faz koreografisi.
      if (this.isMobile()) {
        this.setupSwiper();
        this.setupIdentityReveal();
      } else {
        this.setupCanvasScene(0);
        this.buildTimeline();
      }
    });
  }

  /**
   * Kırılma noktası çalışma zamanında geçilirse sahneyi baştan kurar.
   * Video/canvas ile Swiper arasında geçiş yapmak DOM değişikliği gerektirdiği
   * için signal güncellemesi zone içinde yapılıyor; bu yol saniyede değil,
   * yılda birkaç kez çalışan bir yol.
   */
  private watchBreakpoint(): void {
    this.mql = window.matchMedia('(max-width: 768px)');

    const onChange = (event: MediaQueryListEvent) => {
      if (event.matches === this.isMobile()) {
        return;
      }
      this.zone.run(() => this.isMobile.set(event.matches));
      this.zone.runOutsideAngular(() => {
        this.ctx?.revert();
        this.ctx = null;
        this.swiper?.destroy(true, true);
        this.swiper = null;
        this.teardownCanvasScene();
        // Görünüm yeniden çizildikten sonra yeni elemanlarla kur.
        requestAnimationFrame(() => {
          if (this.scroll.prefersReducedMotion) {
            return;
          }
          if (this.isMobile()) {
            this.setupSwiper();
            this.setupIdentityReveal();
          } else {
            this.setupCanvasScene(0);
            this.buildTimeline();
          }
          ScrollTrigger.refresh();
        });
      });
    };

    this.mql.addEventListener('change', onChange);
    this.teardown.push(() => this.mql?.removeEventListener('change', onChange));
  }

  // ------------------------------------------------------------ mobil hero

  /**
   * Yalnızca mobilde çağrılır. nilsamsee.at/en referansıyla birebir aynı
   * konfigürasyon: otomatik oynayan, parmakla kaydırılabilir fade slaytı.
   * Scroll'a hiç bağlı değil; sayfa hero'nun üzerinden normal akışla geçiyor.
   *
   * Her dokunuş (tap) da bir sonraki slayta geçiriyor — sürüklemeden ayrı,
   * Swiper'ın kendi `tap` olayı yalnızca hareket etmeyen bir dokunuşta
   * tetikleniyor, bu yüzden sayfa kaydırmasıyla çakışmıyor.
   */
  private setupSwiper(): void {
    const el = this.swiperRef?.nativeElement;
    if (!el) {
      return;
    }
    this.swiper = new Swiper(el, {
      modules: [EffectFade, Autoplay],
      effect: 'fade',
      fadeEffect: { crossFade: true },
      autoplay: { delay: 6000 },
      rewind: true,
      speed: 2000,
      on: {
        tap: (swiper) => swiper.slideNext(),
      },
    });
  }

  /**
   * Kimlik bloğunun (firma adı, unvan, avukat adı, CTA) tek seferlik girişi.
   * nilsamsee.at/en'de de bu metin hero'nun üzerinde değil, hemen altındaki
   * ayrı bir modülde; scroll-scrub yok, düz bir reveal.
   */
  private setupIdentityReveal(): void {
    this.ctx = gsap.context(() => {
      gsap.set('[data-identity-fade]', { opacity: 0, y: 22 });
      gsap.fromTo(
        '[data-identity-fade]',
        { opacity: 0, y: 22 },
        {
          opacity: 1,
          y: 0,
          duration: 0.9,
          ease: 'expo.out',
          stagger: 0.08,
          scrollTrigger: { trigger: '[data-hero-identity]', start: 'top 85%', once: true },
        },
      );
    }, this.host.nativeElement);
  }

  // -------------------------------------------------------- canvas sahnesi

  /**
   * Yalnızca masaüstünde çağrılır. 5 kareyi paralel yükler (toplam ~3.6MB,
   * hepsini önden istemek makul), ilk kare gelir gelmez çizer ki canvas hiç
   * boş kalmasın; geri kalanı arka planda, scroll/render döngüsünü
   * bloklamadan tamamlanır.
   *
   * `initialProgress`: hareket azaltmada doğrudan 1 (bitiş/dolu salon karesi)
   * verilir — scroll'a hiç bağlanmaz, ScrollTrigger kurulmaz.
   */
  private setupCanvasScene(initialProgress: number): void {
    const canvas = this.canvasRef?.nativeElement;
    if (!canvas) {
      return;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return;
    }
    this.ctx2d = ctx;
    this.supportsCanvasFilter = 'filter' in ctx;
    this.lastProgress = initialProgress;

    this.resizeCanvas();
    this.canvasResizeObserver = new ResizeObserver(() => this.resizeCanvas());
    this.canvasResizeObserver.observe(canvas);

    HERO_FRAME_SRCS.forEach((src, i) => {
      const img = new Image();
      img.decoding = 'async';
      if (i === 0) {
        // İlk kare LCP adayı: yükleme önceliğini yükselt.
        img.fetchPriority = 'high';
      }
      img.onload = () => {
        this.frames[i] = img;
        // Yeni kare geldiğinde o an ekranda olması gereken pozisyonu tazele;
        // eksik kare yüzünden donuk kalmış bir geçiş varsa burada tamamlanır.
        this.drawFrame(this.lastProgress);
      };
      img.src = src;
    });
  }

  private teardownCanvasScene(): void {
    this.canvasResizeObserver?.disconnect();
    this.canvasResizeObserver = null;
    this.ctx2d = null;
    for (let i = 0; i < this.frames.length; i++) {
      this.frames[i] = null;
    }
  }

  /** CSS piksel cinsinden boyutları okur, DPR'ye göre çizim tamponunu ayarlar. */
  private resizeCanvas(): void {
    const canvas = this.canvasRef?.nativeElement;
    const ctx = this.ctx2d;
    if (!canvas || !ctx) {
      return;
    }
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (width <= 0 || height <= 0) {
      return;
    }
    const dpr = Math.min(window.devicePixelRatio || 1, HERO_MAX_DPR);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    // Çizim komutları CSS piksel uzayında kalsın; DPR ölçeklemesi burada.
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.cssWidth = width;
    this.cssHeight = height;
    this.drawFrame(this.lastProgress);
  }

  /**
   * `object-fit: cover` davranışının Canvas karşılığı: görselin oranını
   * koruyarak kadrajı tamamen doldurur, taşan kenarları kırpar. Hiçbir zaman
   * stretch/distortion olmaz.
   */
  private drawCover(img: HTMLImageElement): void {
    const ctx = this.ctx2d;
    if (!ctx) {
      return;
    }
    const canvasRatio = this.cssWidth / this.cssHeight;
    const imgRatio = img.naturalWidth / img.naturalHeight;
    let sx: number;
    let sy: number;
    let sw: number;
    let sh: number;
    if (imgRatio > canvasRatio) {
      sh = img.naturalHeight;
      sw = sh * canvasRatio;
      sx = (img.naturalWidth - sw) / 2;
      sy = 0;
    } else {
      sw = img.naturalWidth;
      sh = sw / canvasRatio;
      sx = 0;
      sy = (img.naturalHeight - sh) / 2;
    }
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, this.cssWidth, this.cssHeight);
  }

  /**
   * Bu bir video oynatma sistemi değil: `progress` (0-1) 5 kareyi 4 segmente
   * bölüyor (0, 0.25, 0.5, 0.75, 1 → tam olarak birer kareye, sırasıyla
   * 01→02→03→04→05, denk gelir). Segment içinde iki komşu kare, segmentin
   * TAMAMI boyunca (bkz. HERO_BLEND_*) smoothstep ile karışıyor — hiçbir
   * frame atlanmadan, hiçbir "sabit/hareketsiz" ara bölge olmadan sürekli bir
   * crossfade. Kamera/mimari hiç değişmiyor (5 görsel de aynı sahne/kadraj).
   */
  private drawFrame(progress: number): void {
    const ctx = this.ctx2d;
    if (!ctx || this.cssWidth <= 0 || this.cssHeight <= 0) {
      return;
    }

    const clamped = Math.min(Math.max(progress, 0), 1);
    const segmentCount = HERO_FRAME_SRCS.length - 1;
    const scaled = clamped * segmentCount;
    const index = Math.min(Math.floor(scaled), segmentCount - 1);
    const localT = scaled - index;

    const imgA = this.frames[index];
    const imgB = this.frames[index + 1];

    ctx.clearRect(0, 0, this.cssWidth, this.cssHeight);

    if (!imgA && !imgB) {
      // Hiçbir kare hazır değil: koyu sahne zemini (:host/--stage) altından
      // görünür kalır, ekran hiçbir zaman "kırık" görünmez.
      return;
    }

    let alphaB: number;
    if (localT <= HERO_BLEND_START) {
      alphaB = 0;
    } else if (localT >= HERO_BLEND_END) {
      alphaB = 1;
    } else {
      const bandT = (localT - HERO_BLEND_START) / (HERO_BLEND_END - HERO_BLEND_START);
      alphaB = bandT * bandT * (3 - 2 * bandT); // smoothstep
    }

    const blurPx = this.supportsCanvasFilter
      ? Math.sin(alphaB * Math.PI) * HERO_BLEND_MAX_BLUR_PX
      : 0;
    const filterValue = blurPx > 0.05 ? `blur(${blurPx.toFixed(2)}px)` : 'none';

    if (imgA && (!imgB || alphaB < 1)) {
      ctx.save();
      ctx.globalAlpha = imgB ? 1 - alphaB : 1;
      ctx.filter = filterValue;
      this.drawCover(imgA);
      ctx.restore();
    }

    if (imgB && alphaB > 0) {
      ctx.save();
      ctx.globalAlpha = alphaB;
      ctx.filter = filterValue;
      this.drawCover(imgB);
      ctx.restore();
    }
  }

  // ----------------------------------------------------------- timeline

  /** Yalnızca masaüstünde çağrılır. Mobil artık kendi ayrı yolunda (setupSwiper/setupIdentityReveal). */
  private buildTimeline(): void {
    const container = this.scrollContainerRef?.nativeElement;
    if (!container) {
      return;
    }
    const playhead = { t: 0 };

    this.ctx = gsap.context(() => {
      const timeline = gsap.timeline({
        defaults: { ease: 'none' },
        scrollTrigger: {
          trigger: container,
          // Sahne 100vh sticky, kapsayıcı 350vh. Gerçek sticky ömrü 250vh ve
          // aralık tam olarak o: 'bottom bottom'. 'bottom top' yazılırsa sahne
          // ekrandan çıkarken son karesinde donar ve sayfa bir fotoğrafı
          // kaydırıyormuş gibi görünür.
          start: 'top top',
          end: 'bottom bottom',
          scrub: 1,
          invalidateOnRefresh: true,
        },
      });

      // Canvas image sequence. `progress` 0'dan 1'e; her güncellemede yalnızca
      // ilgili kare(ler) yeniden çizilir — sürekli çalışan ayrı bir render
      // döngüsü YOK, çizim tamamen bu scrub güncellemesine bağlı.
      timeline.to(
        playhead,
        {
          t: 1,
          duration: 1,
          onUpdate: () => {
            this.lastProgress = playhead.t;
            this.drawFrame(playhead.t);
          },
        },
        0,
      );

      // FAZ 1, 0.00 - 0.30: VARIŞ
      // Firma kimliği satır satır kurulur, sonra yukarı süzülüp çekilir.
      timeline
        // Transform'un iki ucu burada tanımlı. CSS yalnızca ilk boyamada
        // opaklığı kesiyor (bkz. .hero__line); transform'a karışmıyor, çünkü
        // to() ile bırakıldığında GSAP CSS'teki yüzdeyi yPercent olarak okumuyor
        // ve satırlar maskenin içinde kilitli kalıyordu.
        .fromTo(
          '[data-hero-line]',
          { yPercent: 118, opacity: 0 },
          { yPercent: 0, opacity: 1, duration: 0.1, stagger: 0.035 },
          0.01,
        )
        .fromTo('[data-hero-tagline]', { opacity: 0, y: 18 }, { opacity: 1, y: 0, duration: 0.06 }, 0.13)
        .to('[data-hero-opening]', { opacity: 0, y: -52, filter: 'blur(7px)', duration: 0.08 }, 0.22);

      // Okunabilirlik katmanı yazıyla birlikte gelir ve yazıyla birlikte gider.
      timeline
        .fromTo('[data-hero-scrim]', { opacity: 0 }, { opacity: 1, duration: 0.07 }, 0)
        .to('[data-hero-scrim]', { opacity: 0, duration: 0.08 }, 0.22);

      // FAZ 2, 0.30 - 0.70: HUKUKİ ORTAM
      // Ekranda hiçbir tipografi ve hiçbir arayüz yok. Sayfanın yazılı sessizliği.
      // Tek hareket, salonun ağırlığını artıran çok hafif bir derecelendirme.
      timeline.fromTo('[data-hero-grade]', { opacity: 0.45 }, { opacity: 0.58, duration: 0.4 }, 0.3);

      // FAZ 3, 0.70 - 1.00: KAPANIŞ
      // Kapanış metni bloğu (avukat kimliği, kenar çizgisi, CTA — eskiden
      // .hero__closing/.hero__spine/.hero__cta) HTML'den kaldırılmıştı; o
      // elemanları hedefleyen GSAP çağrıları da (data-hero-closing,
      // data-hero-spine, data-hero-cta) burada kaldırıldı — artık var olmayan
      // bir hedefe .to()/.fromTo()/.set() çağırmak konsolda "GSAP target not
      // found" uyarısı üretiyordu (her scroll/refresh'te timeline yeniden
      // kurulduğu için tekrar tekrar). Geriye yalnızca gerçekten var olan
      // scrim + riser katmanları kaldı.
      timeline
        .to('[data-hero-scrim]', { opacity: 1, duration: 0.12 }, 0.7)
        // Sahnenin alt kenarı sayfa zeminine bağlanır: koyu salondan aydınlık
        // gövdeye geçen kesme burada çözülüyor.
        .to('[data-hero-riser]', { opacity: 1, duration: 0.1 }, 0.9)
        .to({}, { duration: 0.06 }, 0.94);
    }, this.host.nativeElement);
  }

  // ------------------------------------------------------------ temizlik

  ngOnDestroy(): void {
    // Yok edildikten sonra çalışmaya devam eden hiçbir şey kalmamalı.
    this.ctx?.revert();
    this.ctx = null;

    this.swiper?.destroy(true, true);
    this.swiper = null;

    this.teardownCanvasScene();

    for (const off of this.teardown) {
      off();
    }
    this.teardown.length = 0;
  }
}
