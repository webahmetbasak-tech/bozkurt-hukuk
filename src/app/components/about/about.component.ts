import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  NgZone,
  OnDestroy,
  inject,
} from '@angular/core';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

/**
 * 02 Hakkımızda.
 *
 * Cihaz: reveal. Bir silme hareketi durum değişimidir ve bu perdenin işi tam olarak
 * budur: sayfa gösteri yapmayı bırakır ve düz konuşmaya başlar.
 *
 * Burada yalnızca doğrulanabilir bilgiler yazılıdır. Deneyim yılı, dava sayısı,
 * başarı oranı, baro sicili, eğitim geçmişi ve müvekkil referansı yoktur; çünkü
 * bunların hiçbiri verilmedi ve uydurulmaları gerçek kişilere yanlış bilgi olarak
 * ulaşırdı.
 */
@Component({
  selector: 'app-about',
  standalone: true,
  templateUrl: './about.component.html',
  styleUrl: './about.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AboutComponent implements AfterViewInit, OnDestroy {
  private readonly zone = inject(NgZone);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  private ctx: gsap.Context | null = null;
  private mm: gsap.MatchMedia | null = null;

  ngAfterViewInit(): void {
    this.zone.runOutsideAngular(() => {
      this.mm = gsap.matchMedia();

      this.mm.add('(prefers-reduced-motion: no-preference)', () => {
        this.ctx = gsap.context(() => {
          // Zemin silinerek gelir. Durum değişimi görsel olarak da bir kesme.
          gsap.fromTo(
            '[data-about-ground]',
            { clipPath: 'inset(0% 0% 100% 0%)' },
            {
              clipPath: 'inset(0% 0% 0% 0%)',
              ease: 'none',
              scrollTrigger: {
                trigger: this.host.nativeElement,
                start: 'top 88%',
                end: 'top 34%',
                scrub: 1,
              },
            },
          );

          // Başlangıç durumu tüm hedeflere önden uygulanıyor.
          //
          // fromTo tek başına stagger ile kullanıldığında GSAP başlangıç
          // değerlerini yalnızca ilk hedefe anında yazıyor; kalan satırlar
          // tetikleyici ateşlenene kadar ekranda duruyordu. set() bu belirsizliği
          // ortadan kaldırıyor ve yalnızca hareket açıkken çalıştığı için
          // azaltılmış harekette hiçbir şeyi gizlemiyor.
          gsap.set('[data-about-line]', { yPercent: 108, opacity: 0 });
          gsap.set('[data-about-fade]', { opacity: 0, y: 26 });

          // Beyan satır satır yükselir. Tek seferlik, scrub değil:
          // okunacak bir cümle, sürülecek bir zaman çizgisi değil.
          gsap.fromTo(
            '[data-about-line]',
            { yPercent: 108, opacity: 0 },
            {
              yPercent: 0,
              opacity: 1,
              duration: 1.05,
              ease: 'expo.out',
              stagger: 0.09,
              scrollTrigger: {
                trigger: '[data-about-statement]',
                start: 'top 78%',
                once: true,
              },
            },
          );

          gsap.fromTo(
            '[data-about-fade]',
            { opacity: 0, y: 26 },
            {
              opacity: 1,
              y: 0,
              duration: 1.1,
              ease: 'expo.out',
              stagger: 0.12,
              scrollTrigger: {
                trigger: '[data-about-body]',
                start: 'top 82%',
                once: true,
              },
            },
          );

          // Portre kendi maskesinden açılır ve içindeki görüntü hafifçe geri
          // ölçeklenir: fotoğraf yerleştirilmiş değil, ortaya çıkmış gibi durur.
          gsap.fromTo(
            '[data-about-figure]',
            { clipPath: 'inset(12% 0% 12% 0%)', opacity: 0 },
            {
              clipPath: 'inset(0% 0% 0% 0%)',
              opacity: 1,
              duration: 1.4,
              ease: 'expo.out',
              scrollTrigger: {
                trigger: '[data-about-figure]',
                start: 'top 86%',
                once: true,
              },
            },
          );

          // Görsel scroll ile çok hafif kayar. Parallax burada anlatıyı taşımıyor,
          // yalnızca sayfanın katmanlı olduğunu hissettiriyor.
          gsap.fromTo(
            '[data-about-figure] img',
            { yPercent: -3 },
            {
              yPercent: 3,
              ease: 'none',
              scrollTrigger: {
                trigger: '[data-about-figure]',
                start: 'top bottom',
                end: 'bottom top',
                scrub: 1,
              },
            },
          );
        }, this.host.nativeElement);

        return () => {
          this.ctx?.revert();
          this.ctx = null;
        };
      });
    });
  }

  ngOnDestroy(): void {
    this.ctx?.revert();
    this.ctx = null;
    this.mm?.revert();
    this.mm = null;
  }
}
