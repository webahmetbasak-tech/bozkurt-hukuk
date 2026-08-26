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

gsap.registerPlugin(ScrollTrigger);

interface PracticeArea {
  readonly folio: string;
  readonly title: string;
  readonly scope: string;
  /** src/assets/icons altındaki Phosphor glifi. Elle SVG çizilmiyor. */
  readonly icon: string;
}

/**
 * 01 Hukuki Çözümler.
 *
 * Cihaz: yatay pan. Yanal hareket "seçenekler" diye okunur, dikey hareket
 * "argüman" diye. Altı çalışma alanı bu yüzden yan yana geçer, alt alta değil.
 *
 * Kart yok, üçlü eşit ızgara yok: her alan kendi sütununda, büyük serif adı ve
 * kapsamını anlatan tek düz satırla duruyor.
 */
@Component({
  selector: 'app-practice-areas',
  standalone: true,
  templateUrl: './practice-areas.component.html',
  styleUrl: './practice-areas.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PracticeAreasComponent implements AfterViewInit, OnDestroy {
  private readonly zone = inject(NgZone);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  @ViewChild('stage', { static: true }) private stageRef!: ElementRef<HTMLElement>;
  @ViewChild('track', { static: true }) private trackRef!: ElementRef<HTMLElement>;

  private mm: gsap.MatchMedia | null = null;

  protected readonly areas: readonly PracticeArea[] = [
    {
      folio: '01',
      title: 'Ceza Hukuku',
      scope: 'Soruşturma ve kovuşturma aşamalarında şüpheli, sanık ve mağdur vekilliği.',
      icon: 'gavel',
    },
    {
      folio: '02',
      title: 'Ticaret Hukuku',
      scope: 'Şirketler hukuku, ticari sözleşmeler ve ticari uyuşmazlıkların çözümü.',
      icon: 'briefcase',
    },
    {
      folio: '03',
      title: 'İş Hukuku',
      scope: 'İşçi ve işveren uyuşmazlıkları, fesih, kıdem ve işçilik alacakları.',
      icon: 'handshake',
    },
    {
      folio: '04',
      title: 'Aile Hukuku',
      scope: 'Boşanma, velayet, nafaka ve mal rejiminden kaynaklanan uyuşmazlıklar.',
      icon: 'users-three',
    },
    {
      folio: '05',
      title: 'Gayrimenkul Hukuku',
      scope: 'Tapu iptali ve tescil, kamulaştırma, kira ve ortaklığın giderilmesi.',
      icon: 'house-line',
    },
    {
      folio: '06',
      title: 'İcra ve İflas Hukuku',
      scope: 'Alacak takibi, haciz süreçleri, itirazın iptali ve iflas davaları.',
      icon: 'file-text',
    },
  ];

  ngAfterViewInit(): void {
    this.zone.runOutsideAngular(() => {
      this.mm = gsap.matchMedia();

      // Yatay scroll-hijack yalnızca masaüstünde. Telefonda parmakla dikey
      // kaydırmayı ele geçirmek düşmanca; orada bölüm dikey listeye düşer.
      this.mm.add(
        '(min-width: 769px) and (prefers-reduced-motion: no-preference)',
        () => {
          const stage = this.stageRef.nativeElement;
          const track = this.trackRef.nativeElement;

          const distance = () => Math.max(0, track.scrollWidth - stage.clientWidth);

          const tween = gsap.to(track, {
            x: () => -distance(),
            ease: 'none',
            scrollTrigger: {
              trigger: this.host.nativeElement,
              // Bölüm pinlenmeden hareket başlamamalı; aksi halde kullanıcı
              // yarım bir sütun görerek girer.
              start: 'top top',
              end: () => '+=' + distance(),
              pin: true,
              scrub: 1,
              anticipatePin: 1,
              invalidateOnRefresh: true,
            },
          });

          return () => tween.scrollTrigger?.kill();
        },
      );
    });
  }

  ngOnDestroy(): void {
    this.mm?.revert();
    this.mm = null;
  }
}
