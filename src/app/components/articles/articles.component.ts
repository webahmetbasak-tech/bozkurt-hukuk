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

interface Article {
  readonly folio: string;
  readonly topic: string;
  readonly title: string;
  readonly excerpt: string;
  readonly image: string;
}

/**
 * 03 Makaleler.
 *
 * Cihaz: parallax. Görseller ve metin farklı hızlarda ilerliyor; bölüm böylece
 * yassı bir kart ızgarası değil, katmanlı bir sayfa gibi okunuyor.
 *
 * DİKKAT: Aşağıdaki başlıklar ve özetler YER TUTUCUDUR. Gerçek makaleler
 * yazılana kadar yayına alınmamalı. Bir avukatın adına yayımlanmamış yazı
 * göstermek uydurulmuş bir kayıt olurdu, o yüzden içerik bilinçli olarak
 * genel hukuk konusu başlıkları düzeyinde tutuldu ve tarih verilmedi.
 */
@Component({
  selector: 'app-articles',
  standalone: true,
  templateUrl: './articles.component.html',
  styleUrl: './articles.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ArticlesComponent implements AfterViewInit, OnDestroy {
  private readonly zone = inject(NgZone);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  private ctx: gsap.Context | null = null;
  private mm: gsap.MatchMedia | null = null;

  protected readonly articles: readonly Article[] = [
    {
      folio: '01',
      topic: 'İş Hukuku',
      title: 'İş sözleşmesinin feshinde ihbar ve kıdem',
      excerpt:
        'Feshin geçerli sayılması için aranan koşullar, ihbar sürelerinin hesabı ve kıdem tazminatına hak kazanma halleri.',
      image: 'assets/img/article-1.avif',
    },
    {
      folio: '02',
      topic: 'Aile Hukuku',
      title: 'Boşanma davasında velayetin belirlenmesi',
      excerpt:
        'Velayet kararında mahkemenin gözettiği ölçütler, çocuğun üstün yararı ilkesi ve kişisel ilişki kurulması.',
      image: 'assets/img/article-2.avif',
    },
    {
      folio: '03',
      topic: 'Gayrimenkul Hukuku',
      title: 'Tapu iptali ve tescil davasında ispat',
      excerpt:
        'Muris muvazaası, hile ve ehliyetsizlik iddialarında delil düzeni ile dava açma sürelerine ilişkin esaslar.',
      image: 'assets/img/article-3.avif',
    },
  ];

  ngAfterViewInit(): void {
    this.zone.runOutsideAngular(() => {
      this.mm = gsap.matchMedia();

      this.mm.add('(prefers-reduced-motion: no-preference)', () => {
        this.ctx = gsap.context(() => {
          const items = gsap.utils.toArray<HTMLElement>('[data-article]');

          items.forEach((item, index) => {
            const media = item.querySelector<HTMLElement>('[data-article-media] img');
            const body = item.querySelector<HTMLElement>('[data-article-body]');

            // Parallax: görsel kendi çerçevesinin içinde ters yönde kayıyor.
            if (media) {
              gsap.fromTo(
                media,
                { yPercent: -8 },
                {
                  yPercent: 8,
                  ease: 'none',
                  scrollTrigger: {
                    trigger: item,
                    start: 'top bottom',
                    end: 'bottom top',
                    scrub: 1,
                  },
                },
              );
            }

            // Metin görselden biraz farklı hızda: katman hissi buradan geliyor.
            if (body) {
              gsap.fromTo(
                body,
                { y: 46 },
                {
                  y: -18,
                  ease: 'none',
                  scrollTrigger: {
                    trigger: item,
                    start: 'top bottom',
                    end: 'bottom top',
                    scrub: 1.4,
                  },
                },
              );
            }

            gsap.fromTo(
              item,
              { opacity: 0, y: 40 },
              {
                opacity: 1,
                y: 0,
                duration: 1.1,
                ease: 'expo.out',
                delay: index * 0.06,
                scrollTrigger: { trigger: item, start: 'top 88%', once: true },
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
