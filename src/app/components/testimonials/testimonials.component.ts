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

interface Testimonial {
  readonly folio: string;
  readonly body: string;
  readonly name: string;
  readonly matter: string;
}

/**
 * 04 Yorumlar.
 *
 * Cihaz: spotlight. Ekranın ortasına gelen yorum aydınlanır, diğerleri geri
 * çekilir. Sayfa böylece üç eşit kutu değil, sırayla söz alan üç ses olur.
 *
 * DİKKAT, BU İÇERİK YER TUTUCUDUR VE BU HALİYLE YAYINA ALINMAMALIDIR.
 * Gerçek bir avukat adına müvekkil yorumu ve müvekkil ismi uydurmak, olmayan
 * bir kaydı varmış gibi göstermek olurdu. Metinler bu yüzden bilinçli olarak
 * "doldurulacak" biçiminde yazıldı; gerçek yorumlar geldiğinde değiştirilecek.
 * Bölümün altındaki bağlantı, büronun Google üzerindeki gerçek yorumlarına gider.
 */
@Component({
  selector: 'app-testimonials',
  standalone: true,
  templateUrl: './testimonials.component.html',
  styleUrl: './testimonials.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TestimonialsComponent implements AfterViewInit, OnDestroy {
  private readonly zone = inject(NgZone);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  private ctx: gsap.Context | null = null;
  private mm: gsap.MatchMedia | null = null;

  /** Büronun Google Haritalar kaydı. Gerçek yorumlar burada. */
  protected readonly reviewsUrl =
    'https://www.google.com/maps/place/Bozkurt+Hukuk+B%C3%BCrosu+Avukat+Mustafa+Emirhan+Bozkurt/@39.4185456,29.9870333,17z/data=!4m14!1m7!3m6!1s0x14c9498c36340889:0x9b52e751f24e5b46!2sBozkurt+Hukuk+B%C3%BCrosu+Avukat+Mustafa+Emirhan+Bozkurt!8m2!3d39.4185456!4d29.9870333!16s%2Fg%2F11lcp_bc1y!3m5!1s0x14c9498c36340889:0x9b52e751f24e5b46!8m2!3d39.4185456!4d29.9870333!16s%2Fg%2F11lcp_bc1y';

  protected readonly testimonials: readonly Testimonial[] = [
    {
      folio: '01',
      body: 'Bu alana müvekkil yorumu eklenecek. Metin iki ile dört satır arasında tutulduğunda bölümün ritmi bozulmuyor.',
      name: 'Yorum sahibi',
      matter: 'Dosya konusu',
    },
    {
      folio: '02',
      body: 'Bu alana müvekkil yorumu eklenecek. Yorumlar Google üzerinden alınabilir ya da yazılı izinle buraya taşınabilir.',
      name: 'Yorum sahibi',
      matter: 'Dosya konusu',
    },
    {
      folio: '03',
      body: 'Bu alana müvekkil yorumu eklenecek. İsim yerine yalnızca baş harfler kullanmak da mümkün, müvekkil gizliliği açısından tercih edilebilir.',
      name: 'Yorum sahibi',
      matter: 'Dosya konusu',
    },
  ];

  ngAfterViewInit(): void {
    this.zone.runOutsideAngular(() => {
      this.mm = gsap.matchMedia();

      this.mm.add('(prefers-reduced-motion: no-preference)', () => {
        this.ctx = gsap.context(() => {
          const items = gsap.utils.toArray<HTMLElement>('[data-quote]');

          items.forEach((item) => {
            // Spotlight. Yorum ekranın ortasına yaklaştıkça öne çıkıyor,
            // uzaklaştıkça geri çekiliyor. Sönme değil, odak kayması.
            ScrollTrigger.create({
              trigger: item,
              start: 'top 72%',
              end: 'bottom 28%',
              onToggle: (self) => item.classList.toggle('is-lit', self.isActive),
            });

            gsap.fromTo(
              item,
              { opacity: 0, y: 34 },
              {
                opacity: 1,
                y: 0,
                duration: 1.15,
                ease: 'expo.out',
                scrollTrigger: { trigger: item, start: 'top 90%', once: true },
              },
            );
          });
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
