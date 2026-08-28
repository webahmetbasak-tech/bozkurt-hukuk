import { Injectable, NgZone, OnDestroy, inject } from '@angular/core';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';

gsap.registerPlugin(ScrollTrigger);

/**
 * Uygulamadaki tek Lenis örneğini ve tek GSAP ticker kancasını tutar.
 *
 * Bu bir servis, çünkü Lenis örneği hero ile gövde bölümleri arasında gerçekten
 * paylaşılıyor: hero scrub'ı, kenar çizgisi ve bölüm animasyonları aynı scroll
 * kaynağını okumak zorunda. İkinci bir Lenis örneği iki ayrı yumuşatma döngüsü
 * demek olurdu ve ScrollTrigger hangisini dinleyeceğini bilemezdi.
 *
 * Buradaki hiçbir şey Angular Change Detection tetiklemez. Ticker saniyede
 * 60-120 kez çalışır ve tamamı zone dışındadır.
 */
@Injectable({ providedIn: 'root' })
export class ScrollService implements OnDestroy {
  private readonly zone = inject(NgZone);

  private lenis: Lenis | null = null;
  private ticker: ((time: number) => void) | null = null;
  private started = false;

  /** Kullanıcı hareketi azaltmayı tercih etmiş mi. Lenis ve tüm scrub bunu dinler. */
  readonly prefersReducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /**
   * Lenis'i başlatır ve GSAP ticker'ına bağlar.
   * Birden fazla kez çağrılması güvenlidir; yalnızca ilk çağrı iş yapar.
   */
  start(): void {
    if (this.started || typeof window === 'undefined') {
      return;
    }
    this.started = true;

    // Hareket azaltma tercihinde yumuşatılmış scroll hiç kurulmaz.
    // Sayfa native scroll ile çalışır, ScrollTrigger yine de doğru davranır.
    if (this.prefersReducedMotion) {
      return;
    }

    this.zone.runOutsideAngular(() => {
      const lenis = new Lenis({
        duration: 1.1,
        // Yavaş sönümlenen bir eğri. Sinematik ağırlık hissi buradan gelir.
        easing: (t: number) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
        // Dokunmatikte yumuşatma kapalı: parmakla kaydırma zaten fiziksel,
        // üstüne lerp eklemek telefonda gecikme gibi hissettiriyor.
        smoothWheel: true,
        syncTouch: false,
        touchMultiplier: 1.6,
      });

      lenis.on('scroll', ScrollTrigger.update);

      const ticker = (time: number) => {
        // GSAP saniye verir, Lenis milisaniye bekler.
        lenis.raf(time * 1000);
      };

      gsap.ticker.add(ticker);
      // Sekme arkaplana alınıp geri gelince GSAP'in kare atlamayı telafi etmesini
      // kapatıyoruz; aksi halde scrub videoda ani bir sıçrama oluyor.
      gsap.ticker.lagSmoothing(0);

      this.lenis = lenis;
      this.ticker = ticker;
    });
  }

  /**
   * Lenis'in sürdüğü scroll'u durdurur/devam ettirir.
   *
   * Bilerek `start()`'tan (ilk kurulum) farklı adlar: Lenis'in kendi
   * `stop()`/`start()`'ı ile bu servisin başlatma-`start()`'ı karışmasın.
   * Menü açıkken düz `overflow:hidden` tek başına yetmiyor, çünkü Lenis
   * kendi döngüsüyle scroll'u sürüyor; `body`'deki `overflow:hidden`
   * yalnızca JS'siz durum için savunma amaçlı.
   */
  pause(): void {
    this.lenis?.stop();
  }

  resume(): void {
    this.lenis?.start();
  }

  /** Verilen elemana yumuşak biçimde götürür. Lenis yoksa native davranışa düşer. */
  scrollTo(target: string | HTMLElement, offset = 0): void {
    if (this.lenis) {
      this.zone.runOutsideAngular(() => {
        this.lenis!.scrollTo(target, { offset, duration: 1.4 });
      });
      return;
    }

    const el =
      typeof target === 'string' ? document.querySelector<HTMLElement>(target) : target;
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  ngOnDestroy(): void {
    if (this.ticker) {
      gsap.ticker.remove(this.ticker);
      this.ticker = null;
    }
    this.lenis?.destroy();
    this.lenis = null;
    this.started = false;
  }
}
