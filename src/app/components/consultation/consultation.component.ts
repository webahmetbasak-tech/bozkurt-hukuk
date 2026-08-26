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
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

/**
 * 03 Danışmanlık. Dönüşüm perdesi.
 *
 * Cihaz: pin + pointer. Sayfa hareket etmeyi bırakır ve yanıt vermeye başlar.
 * Kenar çizgisi burada, CTA'nın altında sonlanır: bir belgenin imzalanması gibi.
 *
 * Form yerine doğrudan telefon ve e-posta bağlantıları var, çünkü hiçbir yere
 * gitmeyen bir iletişim formu çalışan bir `tel:` bağlantısından daha kötüdür.
 */
@Component({
  selector: 'app-consultation',
  standalone: true,
  templateUrl: './consultation.component.html',
  styleUrl: './consultation.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConsultationComponent implements AfterViewInit, OnDestroy {
  private readonly zone = inject(NgZone);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  @ViewChild('magnet', { static: true }) private magnetRef!: ElementRef<HTMLElement>;
  @ViewChild('hold', { static: true }) private holdRef!: ElementRef<HTMLElement>;

  private mm: gsap.MatchMedia | null = null;

  protected readonly phoneDisplay = '+90 506 648 32 23';
  protected readonly phoneHref = 'tel:+905066483223';
  protected readonly email = 'av.mustafaemirhanbozkurt@gmail.com';

  protected readonly addressLines: readonly string[] = [
    'Erbaylar Yokuşu, Alipaşa Mah.',
    'Ordu Evi Sok. Yılmaz Öztunç Apt.',
    'No:4 Kat:3 D:8',
    '43100 Kütahya Merkez / Kütahya',
  ];

  /** Büronun Google Haritalar kaydı. Tıklandığında haritayı açar. */
  protected readonly mapLink =
    'https://www.google.com/maps/place/Bozkurt+Hukuk+B%C3%BCrosu+Avukat+Mustafa+Emirhan+Bozkurt/@39.4185456,29.9870333,17z/data=!4m14!1m7!3m6!1s0x14c9498c36340889:0x9b52e751f24e5b46!2sBozkurt+Hukuk+B%C3%BCrosu+Avukat+Mustafa+Emirhan+Bozkurt!8m2!3d39.4185456!4d29.9870333!16s%2Fg%2F11lcp_bc1y!3m5!1s0x14c9498c36340889:0x9b52e751f24e5b46!8m2!3d39.4185456!4d29.9870333!16s%2Fg%2F11lcp_bc1y';

  /**
   * Gömülü harita. Google'ın işletme kaydı için verdiği resmi embed adresi:
   * koordinat değil yer kimliği taşıdığı için haritada büronun kendi pini ve
   * adı görünüyor, isimsiz bir işaretçi değil.
   *
   * Angular iframe src'sini güvenlik gereği engelliyor; sabit ve bize ait olan
   * bu tek URL için bypass ediliyor. Kullanıcıdan gelen hiçbir veri buraya
   * girmiyor, dolayısıyla enjeksiyon yüzeyi yok.
   */
  protected readonly mapEmbed: SafeResourceUrl = inject(DomSanitizer).bypassSecurityTrustResourceUrl(
    'https://www.google.com/maps/embed?pb=!1m14!1m8!1m3!1d3082.246695811444!2d29.9870333!3d39.4185456!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x14c9498c36340889%3A0x9b52e751f24e5b46!2sBozkurt%20Hukuk%20B%C3%BCrosu%20Avukat%20Mustafa%20Emirhan%20Bozkurt!5e0!3m2!1str!2str!4v1787755049814!5m2!1str!2str',
  );

  ngAfterViewInit(): void {
    this.zone.runOutsideAngular(() => {
      this.mm = gsap.matchMedia();

      // Perdenin tutulması
      this.mm.add('(min-width: 769px) and (prefers-reduced-motion: no-preference)', () => {
        const trigger = ScrollTrigger.create({
          // Bölümün tamamı değil, yalnızca beyanı taşıyan blok tutuluyor.
          trigger: this.holdRef.nativeElement,
          start: 'top top',
          end: '+=55%',
          pin: true,
          pinSpacing: true,
          anticipatePin: 1,
        });

        return () => trigger.kill();
      });

      // Manyetik CTA. Yalnızca gerçek imleci olan cihazlarda anlamlı.
      this.mm.add(
        '(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)',
        () => {
          const magnet = this.magnetRef.nativeElement;

          // quickTo, render döngüsünün tamamen dışında yazar.
          const moveX = gsap.quickTo(magnet, 'x', { duration: 0.62, ease: 'expo.out' });
          const moveY = gsap.quickTo(magnet, 'y', { duration: 0.62, ease: 'expo.out' });

          const onMove = (event: PointerEvent) => {
            const rect = magnet.getBoundingClientRect();
            const dx = event.clientX - (rect.left + rect.width / 2);
            const dy = event.clientY - (rect.top + rect.height / 2);
            // Çekim çok hafif: hareket fark edilir ama gösteriş yapmaz.
            moveX(gsap.utils.clamp(-26, 26, dx * 0.16));
            moveY(gsap.utils.clamp(-14, 14, dy * 0.16));
          };

          const onLeave = () => {
            moveX(0);
            moveY(0);
          };

          const section = this.host.nativeElement;
          section.addEventListener('pointermove', onMove);
          section.addEventListener('pointerleave', onLeave);

          return () => {
            section.removeEventListener('pointermove', onMove);
            section.removeEventListener('pointerleave', onLeave);
            gsap.set(magnet, { clearProps: 'x,y' });
          };
        },
      );
    });
  }

  ngOnDestroy(): void {
    this.mm?.revert();
    this.mm = null;
  }
}
