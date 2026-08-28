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
import { PRACTICE_AREAS, type PracticeArea } from './practice-areas.data';

gsap.registerPlugin(ScrollTrigger);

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

  protected readonly areas: readonly PracticeArea[] = PRACTICE_AREAS;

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
