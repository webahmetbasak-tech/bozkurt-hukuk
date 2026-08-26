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

import { ScrollService } from '../scroll.service';

gsap.registerPlugin(ScrollTrigger);

/** Bir seek'in takıldığına karar vermeden önce beklenen süre. iOS `seeking` bayrağını kalıcı bırakabiliyor. */
const STUCK_SEEK_MS = 700;

/** Poster'ın gerçek kare boyanmadan kaldırılmaması için son güvenlik ağı. */
const REVEAL_FALLBACK_MS = 2500;

/** Takılan seek'i yakalayan düşük frekanslı gözcü. Sıcak yol değil, kurtarma yolu. */
const WATCHDOG_MS = 350;

/** Bu farkın altındaki hedefler için seek istemiyoruz; bir karelik gürültü. */
const SEEK_EPSILON = 1 / 60;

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

  @ViewChild('scrollContainer', { static: true })
  private scrollContainerRef!: ElementRef<HTMLElement>;

  // Video ve poster yalnızca masaüstünde, görsel yalnızca mobilde DOM'a giriyor,
  // yani hepsi @if arkasında. Bu yüzden static:true kullanılamaz; ngAfterViewInit
  // zaten görünüm kurulduktan sonra çalıştığı için varsayılan çözümleme yeterli.
  @ViewChild('video') private videoRef?: ElementRef<HTMLVideoElement>;
  @ViewChild('poster') private posterRef?: ElementRef<HTMLElement>;
  @ViewChild('heroImage') private imageRef?: ElementRef<HTMLElement>;

  /**
   * Mobil kadraj mı.
   *
   * Şablon buna bakarak ya videoyu ya görseli kuruyor; ikisi asla birlikte DOM'a
   * girmiyor. Signal olması gerekiyor çünkü kırılma noktası çalışma zamanında
   * geçilebiliyor (telefon döndürme, pencere boyutlandırma). Güncelleme animasyon
   * döngüsünün dışında ve seyrek olduğu için Change Detection kısıtını bozmuyor.
   */
  protected readonly isMobile = signal(
    typeof window !== 'undefined' && window.matchMedia('(max-width: 768px)').matches,
  );

  private ctx: gsap.Context | null = null;
  private mql: MediaQueryList | null = null;

  // Seek durumu
  private duration = 0;
  private targetTime = 0;
  private lastSeekAt = 0;

  // iOS boyama hazırlığı
  private primed = false;
  private priming = false;

  private revealed = false;
  private frameHandle: number | null = null;
  private watchdog: number | null = null;
  private readonly timers = new Set<number>();
  private readonly teardown: Array<() => void> = [];

  ngAfterViewInit(): void {
    // Bu bileşendeki her şey zone dışında kurulur ve zone dışında çalışır.
    // Aşağıdaki hiçbir kod yolu Angular Change Detection tetiklemez.
    this.zone.runOutsideAngular(() => {
      this.scroll.start();

      this.watchBreakpoint();

      if (this.scroll.prefersReducedMotion) {
        // Hareket azaltma: hiçbir medya sürülmez, tüm metinler statik gösterilir.
        this.host.nativeElement.classList.add('is-still');
        return;
      }

      // Mobilde video yolu hiç çalışmıyor: iOS hazırlama, seek birleştirme ve
      // takılan seek gözcüsünün tamamı burada devre dışı, çünkü sürülecek bir
      // video yok. Sahne tek bir AVIF ve GPU üzerinde çalışan bir dönüşüm.
      if (!this.isMobile()) {
        this.setupVideoSource();
        this.startWatchdog();
      }

      this.buildTimeline();
    });
  }

  /**
   * Kırılma noktası çalışma zamanında geçilirse sahneyi baştan kurar.
   * Video ile görsel arasında geçiş yapmak DOM değişikliği gerektirdiği için
   * signal güncellemesi zone içinde yapılıyor; bu yol saniyede değil, yılda
   * birkaç kez çalışan bir yol.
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
        // Görünüm yeniden çizildikten sonra yeni elemanlarla kur.
        requestAnimationFrame(() => {
          if (!this.isMobile()) {
            this.setupVideoSource();
          }
          this.buildTimeline();
          ScrollTrigger.refresh();
        });
      });
    };

    this.mql.addEventListener('change', onChange);
    this.teardown.push(() => this.mql?.removeEventListener('change', onChange));
  }

  // ---------------------------------------------------------------- kaynak

  /**
   * Yalnızca masaüstünde çağrılır. Mobil artık video kullanmıyor, bu yüzden
   * burada seçim yok: tek bir kaynak var ve mobil dosya hiç istenmiyor.
   */
  private setupVideoSource(): void {
    const video = this.videoRef?.nativeElement;
    if (!video) {
      return;
    }

    const onMetadata = () => {
      if (!Number.isFinite(video.duration) || video.duration <= 0) {
        return;
      }
      this.duration = video.duration;

      // iOS hiç oynatılmamış sessiz bir videoyu boyamaz. Dekoderi burada hazırlıyoruz.
      this.prime();
      this.watchFirstFrame();

      // Süre bilinmeden kurulan bir timeline yanlış eşlenir; bu yüzden yenileme burada.
      ScrollTrigger.refresh();
    };

    const onSeeked = () => {
      this.markRevealed();
      // Dekoder serbest kaldı: bu arada biriken en güncel hedefe yetiş.
      this.flushSeek();
    };

    video.addEventListener('loadedmetadata', onMetadata);
    video.addEventListener('seeked', onSeeked);
    this.teardown.push(() => {
      video.removeEventListener('loadedmetadata', onMetadata);
      video.removeEventListener('seeked', onSeeked);
    });

    this.attachPrimeGestures();

    video.setAttribute('src', 'assets/video/court_desktop.mp4');
    video.load();
  }

  // ------------------------------------------------------- iOS hazırlama

  /**
   * iOS'ta seek başarılı olur, `seeked` tetiklenir ve görüntü tek karede kalır:
   * dekoder bir kez oynatılmadan boyamıyor. Tek çare bir play()/pause() çifti.
   *
   * Hazırlama tek atışlık olamaz. İlk dokunuş hero'nun megabaytları hâlâ inerken
   * gelirse deneme kaynaksız bir eleman üzerinde harcanır; belirtisi tam olarak
   * "ilk klip donuk, sonrakiler çalışıyor" olur.
   */
  private prime = (): void => {
    const video = this.videoRef?.nativeElement;
    if (!video || this.primed || this.priming || !video.getAttribute('src')) {
      return;
    }

    this.priming = true;

    // iOS play() promise'ini sonsuza kadar askıda bırakabiliyor; bayrağı zamanla serbest bırak.
    const release = window.setTimeout(() => {
      this.priming = false;
      this.timers.delete(release);
    }, 1200);
    this.timers.add(release);

    const settle = (ok: boolean) => {
      window.clearTimeout(release);
      this.timers.delete(release);
      this.priming = false;
      if (ok) {
        this.primed = true;
        this.markRevealed();
      }
    };

    let played: Promise<void> | undefined;
    try {
      played = video.play();
    } catch {
      settle(false);
      return;
    }

    if (played && typeof played.then === 'function') {
      played
        .then(() => {
          video.pause();
          settle(true);
        })
        .catch(() => settle(false));
    } else {
      try {
        video.pause();
        settle(true);
      } catch {
        settle(false);
      }
    }
  };

  private attachPrimeGestures(): void {
    // `touchend` özellikle önemli: HTML spesifikasyonunun aktivasyon tetikleyen
    // olayları arasında touchend var, touchstart yok. Low Power Mode'daki bir telefon
    // touchstart denemesini reddeder ama parmak kalkınca geçerli bir deneme alır.
    const events: Array<keyof WindowEventMap> = [
      'touchstart',
      'touchend',
      'pointerdown',
      'click',
      'scroll',
    ];

    for (const type of events) {
      window.addEventListener(type, this.prime, { passive: true });
      this.teardown.push(() => window.removeEventListener(type, this.prime));
    }
  }

  // ------------------------------------------------------------- poster

  /** Poster, metadata geldiği için değil, gerçek bir kare boyandığı için kalkar. */
  private watchFirstFrame(): void {
    const video = this.videoRef?.nativeElement;
    if (!video) {
      return;
    }

    if (typeof video.requestVideoFrameCallback === 'function') {
      this.frameHandle = video.requestVideoFrameCallback(() => {
        this.frameHandle = null;
        this.markRevealed();
      });
    }

    // rVFC olmayan tarayıcılar ve askıda kalan iOS durumları için son güvenlik ağı.
    // Asla yalnızca `seeked` olayına güvenilmez.
    const fallback = window.setTimeout(() => {
      this.timers.delete(fallback);
      this.markRevealed();
    }, REVEAL_FALLBACK_MS);
    this.timers.add(fallback);
  }

  private markRevealed(): void {
    if (this.revealed) {
      return;
    }
    this.revealed = true;
    this.posterRef?.nativeElement.classList.add('is-gone');
    this.videoRef?.nativeElement.classList.add('is-live');
  }

  // --------------------------------------------------------------- seek

  private requestSeek(time: number): void {
    if (this.duration <= 0) {
      return;
    }
    // Son kareye tam oturmak bazı dekoderlerde `ended` durumuna düşürüyor.
    this.targetTime = Math.max(0, Math.min(time, this.duration - SEEK_EPSILON));
    this.flushSeek();
  }

  /**
   * Seek birleştirme. Dekoder önceki seek'i çözmemişken yeni seek kuyruğa alınmaz:
   * hızlı bir flick aksi halde seek'leri üst üste yığar ve görüntü tamamen donar.
   * Hedef saklanır, dekoder serbest kalınca en güncel değere tek seferde gidilir.
   */
  private flushSeek(): void {
    const video = this.videoRef?.nativeElement;
    if (!video || this.duration <= 0) {
      return;
    }

    if (video.seeking) {
      // Takılma koruması: iOS `seeking` bayrağını kalıcı olarak true bırakabiliyor.
      if (performance.now() - this.lastSeekAt > STUCK_SEEK_MS) {
        this.issueSeek(video);
      }
      return;
    }

    if (Math.abs(video.currentTime - this.targetTime) < SEEK_EPSILON) {
      return;
    }

    this.issueSeek(video);
  }

  private issueSeek(video: HTMLVideoElement): void {
    this.lastSeekAt = performance.now();
    try {
      video.currentTime = this.targetTime;
    } catch {
      // Dekoder henüz hazır değil. Gözcü birazdan tekrar deneyecek.
    }
  }

  /**
   * Kullanıcı kaydırmayı bıraktığı anda `flushSeek` çağrılmaz olur; o sırada takılmış
   * bir seek kendiliğinden kurtulamaz. Bu düşük frekanslı gözcü tam olarak onun için.
   */
  private startWatchdog(): void {
    this.watchdog = window.setInterval(() => {
      if (this.duration > 0) {
        this.flushSeek();
      }
    }, WATCHDOG_MS);
  }

  // ----------------------------------------------------------- timeline

  private buildTimeline(): void {
    const container = this.scrollContainerRef.nativeElement;
    const playhead = { t: 0 };

    this.ctx = gsap.context(() => {
      const timeline = gsap.timeline({
        defaults: { ease: 'none' },
        scrollTrigger: {
          trigger: container,
          // Sahne 100vh sticky, kapsayıcı 350vh. Gerçek sticky ömrü 250vh ve
          // aralık tam olarak o: 'bottom bottom'. 'bottom top' yazılırsa video,
          // sahne ekrandan çıkarken son karesinde donar ve sayfa bir fotoğrafı
          // kaydırıyormuş gibi görünür.
          start: 'top top',
          end: 'bottom bottom',
          scrub: 1,
          invalidateOnRefresh: true,
        },
      });

      // Medya katmanı. Tek dallanma burada; metin fazları ikisinde de aynı.
      if (this.isMobile()) {
        // Sinematik yaklaşma. Düz bir görselin ölçeklenmesi gerçek kamera
        // parallaksını üretemez, ama kürsüye ve büste doğru bir dolly hissi
        // verir. Yalnızca transform: compositor katmanında, reflow yok.
        timeline.fromTo(
          '[data-hero-image]',
          { scale: 1, yPercent: 0 },
          { scale: 1.12, yPercent: -4, duration: 1 },
          0,
        );

        // Vinyet görselden daha yavaş büyüyor. Aradaki hız farkı, tek bir
        // düzlemin veremediği derinlik ipucunu üretiyor.
        timeline.fromTo('[data-hero-vignette]', { scale: 1 }, { scale: 1.04, duration: 1 }, 0);

        // Altın parlama, rölyefin ve kazınmış yazıların üzerinden geçiyor.
        //
        // Tek tween, tek zaman aralığı. Önceden xPercent'i süren tween ile
        // opacity'yi kapatan ikinci tween 0.66-0.78 aralığında çakışıyordu:
        // biri opaklığı hâlâ yükseltirken diğeri aynı anda indiriyordu, GSAP
        // render sırasına göre sonuç ani bir sıçrama oluyordu. Opaklık artık
        // aynı tween'in kendi keyframe'leriyle yükselip platoya çıkıp iniyor,
        // dışarıdan ikinci bir tween ona hiç dokunmuyor.
        timeline.fromTo(
          '[data-hero-sheen]',
          { xPercent: -130, opacity: 0 },
          {
            xPercent: 130,
            duration: 0.62,
            ease: 'none',
            keyframes: {
              opacity: [0, 1, 1, 0],
              easeEach: 'none',
            },
          },
          0.16,
        );
      } else {
        // Video. currentTime'a doğrudan tween yapılmaz; bir proxy sürülür ve
        // yazma işi seek birleştirmesinden geçer.
        timeline.to(
          playhead,
          {
            t: 1,
            duration: 1,
            onUpdate: () => this.requestSeek(playhead.t * this.duration),
          },
          0,
        );
      }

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

      // FAZ 3, 0.70 - 1.00: AVUKAT KİMLİĞİ
      // Kapanış jeneriği. Sayfanın tepe noktası ve en geniş payı burada.
      // Opaklık kapsayıcıda toplanır; scrim de onunla gelir, böylece faz 2 temiz kalır.
      timeline
        .to('[data-hero-scrim]', { opacity: 1, duration: 0.12 }, 0.7)
        .to('[data-hero-closing]', { opacity: 1, duration: 0.12 }, 0.7)
        .fromTo(
          '[data-hero-attorney]',
          { y: 34, filter: 'blur(9px)' },
          { y: 0, filter: 'blur(0px)', duration: 0.12 },
          0.7,
        )
        // Kenar çizgisi burada doğar ve sayfanın geri kalanını kat eder.
        .fromTo('[data-hero-spine]', { scaleY: 0 }, { scaleY: 1, duration: 0.16 }, 0.74)
        .fromTo('[data-hero-cta]', { opacity: 0, y: 20 }, { opacity: 1, y: 0, duration: 0.1 }, 0.84)
        // Görünür olduğu anda tıklanabilir olur. set() geri sarımda kendini geri alır.
        .set('[data-hero-cta]', { pointerEvents: 'auto' }, 0.88)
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

    if (this.watchdog !== null) {
      window.clearInterval(this.watchdog);
      this.watchdog = null;
    }

    for (const id of this.timers) {
      window.clearTimeout(id);
    }
    this.timers.clear();

    const video = this.videoRef?.nativeElement;
    if (video && this.frameHandle !== null && typeof video.cancelVideoFrameCallback === 'function') {
      video.cancelVideoFrameCallback(this.frameHandle);
    }
    this.frameHandle = null;

    for (const off of this.teardown) {
      off();
    }
    this.teardown.length = 0;

    if (video) {
      // Kaynağı bırak: aksi halde 18 MB'lık tampon bellekte kalır.
      video.removeAttribute('src');
      video.load();
    }
  }
}
