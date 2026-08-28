import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  NgZone,
  OnDestroy,
  inject,
  signal,
} from '@angular/core';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

import { ScrollService } from '../scroll.service';

gsap.registerPlugin(ScrollTrigger);

interface SpineSection {
  readonly folio: string;
  readonly id: string;
  readonly label: string;
}

/**
 * Minimal sabit bar ve kenar çizgisi.
 *
 * İkisi de sinematik hero ile yarışmaz: hero sürerken bar neredeyse görünmezdir,
 * yalnızca logotip çok düşük opaklıkta durur. Avukat kimliği belirdiğinde ikisi de
 * yerini alır. Kenar çizgisi hero'da doğan altın çizginin sayfadaki devamıdır.
 */
@Component({
  selector: 'app-site-nav',
  standalone: true,
  templateUrl: './site-nav.component.html',
  styleUrl: './site-nav.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SiteNavComponent implements AfterViewInit, OnDestroy {
  private readonly zone = inject(NgZone);
  private readonly scroll = inject(ScrollService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  private readonly triggers: ScrollTrigger[] = [];

  protected readonly sections: readonly SpineSection[] = [
    { folio: '01', id: 'cozumler', label: 'Hukuki Çözümler' },
    { folio: '02', id: 'hakkimizda', label: 'Hakkımızda' },
    { folio: '03', id: 'galeri', label: 'Galeri' },
    { folio: '04', id: 'makaleler', label: 'Makaleler' },
    { folio: '05', id: 'yorumlar', label: 'Yorumlar' },
    { folio: '06', id: 'danismanlik', label: 'Danışmanlık' },
  ];

  ngAfterViewInit(): void {
    this.zone.runOutsideAngular(() => {
      if (this.scroll.prefersReducedMotion) {
        // Hareket azaltmada bar ve çizgi baştan görünür olur.
        this.host.nativeElement.classList.add('is-revealed');
        return;
      }

      const hero = document.querySelector<HTMLElement>('app-cinematic-hero');
      if (hero) {
        // Bağlantılar ve kenar çizgisi ancak sinematik bölüm BİTTİĞİNDE gelir.
        // Faz 3 sırasında gelirlerse çizgi, hero'nun kendi kapanış metninin
        // üstüne oturuyor ve iki ayrı öğe aynı köşede çakışıyordu.
        this.triggers.push(
          ScrollTrigger.create({
            trigger: hero,
            // 'bottom bottom' çok erkendi: o anda ekranın tamamı hâlâ hero
            // olduğu için light tema renkli folyolar koyu videonun üzerinde
            // asılı kalıyordu. Artık ekranın çoğu açık bölüme geçtikten sonra.
            start: 'bottom 30%',
            // Sayfanın sonuna kadar açık kalır; hero geçildikten sonra kapanmaz.
            end: 'max',
            onToggle: (self) => {
              this.host.nativeElement.classList.toggle('is-revealed', self.isActive);
            },
          }),
        );
      }

      // Hangi bölümdeyiz.
      //
      // Bölüm başına ScrollTrigger kurmak burada yanlış sonuç veriyordu: hem
      // Çözümler hem Danışmanlık pinleniyor, pin bir spacer ekliyor ve aşağıdaki
      // her şeyi kaydırıyor. Tetikleyiciler pinlerden önce kurulduğu için
      // konumları bayat kalıyor ve 02'deyken 03 işaretleniyordu.
      //
      // Canlı rect okumak pin matematiğinden tamamen bağımsız. Kare başına üç
      // okuma ucuz; yazma ise yalnızca bölüm gerçekten değiştiğinde yapılıyor,
      // dolayısıyla düzen sürekli geçersizleşmiyor.
      this.triggers.push(
        ScrollTrigger.create({
          start: 0,
          end: 'max',
          onUpdate: () => this.trackActiveSection(),
        }),
      );

      this.trackActiveSection();
    });
  }

  private activeId: string | null = null;

  private trackActiveSection(): void {
    const line = window.innerHeight * 0.45;
    let current: string | null = null;

    for (const section of this.sections) {
      const el = document.getElementById(section.id);
      if (!el) {
        continue;
      }
      const rect = el.getBoundingClientRect();
      if (rect.top <= line && rect.bottom > line) {
        current = section.id;
        break;
      }
    }

    if (current === this.activeId) {
      return;
    }
    this.activeId = current;

    for (const section of this.sections) {
      const mark = this.host.nativeElement.querySelector<HTMLElement>(
        `[data-spine="${section.id}"]`,
      );
      mark?.classList.toggle('is-active', section.id === current);
    }
  }

  /**
   * Mobil menü açık mı.
   *
   * Ayrık, tıklama tetikli bir UI geçişi — 60fps'lik bir döngü yok, bu yüzden
   * `runOutsideAngular` gerekmiyor. Açılış/kapanış hareketi CSS geçişiyle
   * çalışıyor (bkz. site-nav.component.scss), burada yalnızca durum tutuluyor.
   */
  protected readonly isMenuOpen = signal(false);

  protected toggleMenu(): void {
    const next = !this.isMenuOpen();
    this.isMenuOpen.set(next);
    this.setMenuLock(next);
  }

  private setMenuLock(locked: boolean): void {
    document.body.classList.toggle('is-menu-locked', locked);
    if (locked) {
      this.scroll.pause();
    } else {
      this.scroll.resume();
    }
  }

  protected goTo(event: Event, id: string): void {
    event.preventDefault();
    if (this.isMenuOpen()) {
      this.isMenuOpen.set(false);
      this.setMenuLock(false);
    }
    const target = document.getElementById(id);
    if (target) {
      this.scroll.scrollTo(target);
    }
  }

  protected goTop(event: Event): void {
    event.preventDefault();
    if (this.isMenuOpen()) {
      this.isMenuOpen.set(false);
      this.setMenuLock(false);
    }
    this.scroll.scrollTo(document.body, 0);
  }

  ngOnDestroy(): void {
    for (const trigger of this.triggers) {
      trigger.kill();
    }
    this.triggers.length = 0;
  }
}
