import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  NgZone,
  OnDestroy,
  ViewChild,
  inject,
} from '@angular/core';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Swiper from 'swiper';
// Swiper CSS'i burada import edilmiyor — angular.json'ın global `styles`
// dizisinde (bkz. cinematic-hero.component.ts'teki aynı notun uzun açıklaması:
// component dosyasından side-effect import edilen swiper CSS'i, hiçbir yerden
// tetiklenmeyen yetim bir lazy chunk'a düşüp hiç yüklenmiyordu).
import { PRACTICE_AREAS, type PracticeArea } from '../practice-areas/practice-areas.data';

gsap.registerPlugin(ScrollTrigger);

interface GalleryTile {
  readonly area: PracticeArea;
  readonly image: string;
}

// Kullanıcının assets/img/gallery/ klasörüne eklediği gerçek büro
// fotoğrafları (AVIF'e optimize edildi). Altı alan için altı görsel
// kullanılıyor; klasörde 7, 9, 10 numaralı üç görsel daha var ama mevcut
// yapı tam olarak 6 kart gösteriyor, o üçü şimdilik kullanılmadı.
const GALLERY_IMAGES: readonly string[] = [
  'assets/img/gallery/1.avif',
  'assets/img/gallery/2.avif',
  'assets/img/gallery/3.avif',
  'assets/img/gallery/4.avif',
  'assets/img/gallery/5.avif',
  'assets/img/gallery/6.avif',
];

// Kartların editorial/curated dikey konum + ölçek varyasyonu (bkz. kullanıcının
// ASCII örneği: bazı kartlar yukarıda, bazıları aşağıda). Sabit, elle
// belirlenmiş değerler — rastgele veya scroll'a bağlı hesaplanmıyor.
const CARD_OFFSETS: readonly { y: number; scale: number }[] = [
  { y: 0, scale: 1 },
  { y: 34, scale: 0.93 },
  { y: -22, scale: 1 },
  { y: 20, scale: 0.95 },
  { y: -30, scale: 0.97 },
  { y: 14, scale: 1 },
];

const PARALLAX_PERCENT = 12;
const TILT_MAX_DEG = 4;

/**
 * 03 Büro.
 *
 * Cihaz masaüstü/mobil arasında bilinçli olarak FARKLI:
 *
 * - Masaüstü (min-width:769px): section pinlenir, dikey scroll GSAP
 *   ScrollTrigger ile `.gallery__track-wrapper`'ın yatay hareketine çevrilir
 *   (aynı pin+scrub deseni practice-areas.component.ts'te de kullanılıyor).
 *   Ayrıca fare imleci varsa küçük bir pointer-tilt rotationY'si.
 * - Mobil (max-width:768px): kullanıcı parmağıyla mouse yok — bu yüzden pin+
 *   dikey-scroll-tetikler yerine **Swiper** ile kartları doğrudan parmakla
 *   sağa/sola sürükleme. Önce elle yazılmış bir GSAP Draggable denendi;
 *   gerçek dokunmatik cihazda (headless testte hiç görülemeyen, sadece
 *   gerçek telefonda ortaya çıkan) bir yönde sürüklemenin bazen kaybolduğu
 *   bildirildi. Swiper bu projede zaten mobil Hero'da (bkz.
 *   cinematic-hero.component.ts) kanıtlanmış, gerçek cihazda doğrulanmış
 *   dokunmatik sürükleme motoru — tekerleği yeniden icat etmek yerine onu
 *   burada da kullanmak daha güvenilir.
 *
 * İkisi de aynı curated y/scale ofsetini ve scroll/swipe'a bağlı görsel
 * parallax'ı paylaşıyor — sadece TETİKLEYİCİ farklı (ScrollTrigger progress
 * vs Swiper'ın kendi `progress`'i).
 *
 * WebGL/Three.js YOK. Render için ayrı bir requestAnimationFrame açılmıyor;
 * projenin tek otorite gsap.ticker'ı zaten Lenis ile senkron (bkz.
 * scroll.service.ts). Swiper de kendi iç mekanizmasını kullanıyor (Hero'daki
 * mobil slider gibi), ekstra bir döngü eklemiyor.
 *
 * `prefers-reduced-motion: reduce` durumunda JS dalı (ne masaüstü ne mobil)
 * hiç çalışmaz; `gallery.component.scss`'teki `@include still` statik
 * güvenlik ağı (genişlikten bağımsız) devreye girer.
 */
@Component({
  selector: 'app-gallery',
  standalone: true,
  templateUrl: './gallery.component.html',
  styleUrl: './gallery.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GalleryComponent implements AfterViewInit, OnDestroy {
  private readonly zone = inject(NgZone);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  @ViewChild('track', { static: true }) private trackRef!: ElementRef<HTMLElement>;
  @ViewChild('wrapper', { static: true }) private wrapperRef!: ElementRef<HTMLElement>;

  private mm: gsap.MatchMedia | null = null;

  protected readonly tiles: readonly GalleryTile[] = PRACTICE_AREAS.map((area, i) => ({
    area,
    image: GALLERY_IMAGES[i],
  }));

  ngAfterViewInit(): void {
    this.zone.runOutsideAngular(() => {
      this.mm = gsap.matchMedia();

      // Bölüm başlığı: masaüstü/mobil ortak, tek parça fade-up.
      this.mm.add('(prefers-reduced-motion: no-preference)', () => {
        const tween = gsap.fromTo(
          '[data-gallery-head]',
          { opacity: 0, y: 22 },
          {
            opacity: 1,
            y: 0,
            duration: 1,
            ease: 'expo.out',
            scrollTrigger: { trigger: this.host.nativeElement, start: 'top 78%', once: true },
          },
        );
        return () => tween.scrollTrigger?.kill();
      });

      // Masaüstü: pin + dikey-scroll'un tetiklediği yatay scrub + 3D derinlik.
      this.mm.add('(min-width: 769px) and (prefers-reduced-motion: no-preference)', () => {
        const track = this.trackRef.nativeElement;
        const wrapper = this.wrapperRef.nativeElement;
        const items = Array.from(wrapper.querySelectorAll<HTMLElement>('[data-gallery-item]'));
        const mediaEls = this.getMediaEls(items);

        this.applyCardOffsets(items);

        // NOT: `stage.clientWidth` (bölümün TAMAMININ genişliği) kullanmak
        // son kartın sağdan kesik kalmasına yol açıyordu — `.gallery__inner`
        // (bkz. section-inner mixin) yanlarda `content-x` kadar padding
        // taşıyor, yani gerçek görünür genişlik `stage`den küçük. `track`
        // (`.gallery__track`, `.gallery__inner`in içinde, padding'e göre
        // konumlanmış gerçek görünür kutu) kullanmak mesafeyi doğru
        // hesaplıyor: son kartın sağ kenarı artık gerçekten görünür alanın
        // sağ kenarına dayanıyor.
        const distance = () => Math.max(0, wrapper.scrollWidth - track.clientWidth);

        // NOT: her karta ayrı bir ScrollTrigger/tween açmak yerine (bkz. git
        // geçmişi) parallax tek `onUpdate` içinde uygulanıyor. Var olan bir
        // pin'in ScrollTrigger'ını başka bir tween'e `scrollTrigger:` olarak
        // yeniden vermek, GSAP'ın pin-spacer yüksekliğini kart başına bir
        // pin mesafesi kadar (burada 6×) yanlışlıkla katlamasına yol açtı —
        // section görünmez bir şekilde ekranın binlerce piksel altına
        // pinleniyordu. `onUpdate` tek bir ScrollTrigger'a bağlı kalıp aynı
        // `progress` değerini altı görsele de uyguluyor.
        const pinTween = gsap.to(wrapper, {
          x: () => -distance(),
          ease: 'none',
          scrollTrigger: {
            trigger: this.host.nativeElement,
            start: 'top top',
            end: () => '+=' + distance(),
            pin: true,
            scrub: 1,
            anticipatePin: 1,
            invalidateOnRefresh: true,
            onUpdate: (self) => this.applyParallax(mediaEls, self.progress),
          },
        });

        const tiltOff = window.matchMedia('(pointer: fine)').matches
          ? this.attachTilt(items)
          : null;

        return () => {
          pinTween.scrollTrigger?.kill();
          pinTween.kill();
          tiltOff?.();
        };
      });

      // Mobil: mouse yok, kullanıcı dokunuyor — Swiper kartları doğrudan
      // parmakla sağa/sola sürükletiyor (bkz. yukarıdaki sınıf yorumu).
      this.mm.add('(max-width: 768px) and (prefers-reduced-motion: no-preference)', () => {
        const track = this.trackRef.nativeElement;
        const items = Array.from(track.querySelectorAll<HTMLElement>('[data-gallery-item]'));
        const mediaEls = this.getMediaEls(items);

        this.applyCardOffsets(items);

        const swiper = new Swiper(track, {
          slidesPerView: 'auto',
          centeredSlides: false,
          grabCursor: true,
          watchOverflow: true,
          on: {
            progress: (instance) => this.applyParallax(mediaEls, instance.progress),
          },
        });

        return () => {
          swiper.destroy(true, true);
        };
      });
    });
  }

  private getMediaEls(items: HTMLElement[]): HTMLElement[] {
    return items
      .map((item) => item.querySelector<HTMLElement>('[data-gallery-media]'))
      .filter((media): media is HTMLElement => media !== null);
  }

  private applyCardOffsets(items: HTMLElement[]): void {
    items.forEach((item, i) => {
      const offset = CARD_OFFSETS[i % CARD_OFFSETS.length];
      gsap.set(item, { y: offset.y, scale: offset.scale });
    });
  }

  /** Foreground görseli track/swipe'tan hafif farklı hızda kaydırır (derinlik). */
  private applyParallax(mediaEls: HTMLElement[], progress: number): void {
    const shift = PARALLAX_PERCENT - progress * PARALLAX_PERCENT * 2;
    for (const media of mediaEls) {
      gsap.set(media, { xPercent: shift });
    }
  }

  /** Yalnızca fare/trackpad gibi ince işaretçilerde: karta küçük bir pointer-tilt. */
  private attachTilt(items: HTMLElement[]): () => void {
    const offListeners: Array<() => void> = [];

    for (const item of items) {
      const quickRotate = gsap.quickTo(item, 'rotationY', { duration: 0.5, ease: 'power3.out' });

      const onMove = (event: PointerEvent) => {
        const rect = item.getBoundingClientRect();
        const nx = (event.clientX - rect.left) / rect.width - 0.5;
        quickRotate(nx * -TILT_MAX_DEG * 2);
      };
      const onLeave = () => quickRotate(0);

      item.addEventListener('pointermove', onMove);
      item.addEventListener('pointerleave', onLeave);
      offListeners.push(() => {
        item.removeEventListener('pointermove', onMove);
        item.removeEventListener('pointerleave', onLeave);
      });
    }

    return () => {
      for (const off of offListeners) off();
    };
  }

  ngOnDestroy(): void {
    this.mm?.revert();
    this.mm = null;
  }
}
