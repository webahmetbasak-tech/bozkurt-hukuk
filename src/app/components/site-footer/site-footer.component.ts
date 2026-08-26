import { ChangeDetectionStrategy, Component } from '@angular/core';

/**
 * 04 Footer.
 *
 * Kapanış sönümlenmez, oturur. Sayfanın son hissi taşınan histir.
 * Sürüm damgası, derleme numarası, saat ya da hava durumu şeridi yok:
 * bunlar pazarlama sayfasında değil, geliştirici araçlarında yaşar.
 */
@Component({
  selector: 'app-site-footer',
  standalone: true,
  templateUrl: './site-footer.component.html',
  styleUrl: './site-footer.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SiteFooterComponent {
  protected readonly year = new Date().getFullYear();

  protected readonly phoneDisplay = '+90 506 648 32 23';
  protected readonly phoneHref = 'tel:+905066483223';
  protected readonly email = 'av.mustafaemirhanbozkurt@gmail.com';
  protected readonly addressLines: readonly string[] = [
    'Erbaylar Yokuşu, Alipaşa Mah.',
    'Ordu Evi Sok. Yılmaz Öztunç Apt.',
    'No:4 Kat:3 D:8',
    '43100 Kütahya Merkez / Kütahya',
  ];
}
