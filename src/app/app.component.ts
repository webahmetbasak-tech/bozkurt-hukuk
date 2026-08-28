import { ChangeDetectionStrategy, Component } from '@angular/core';

import { AboutComponent } from './components/about/about.component';
import { ArticlesComponent } from './components/articles/articles.component';
import { CinematicHeroComponent } from './components/cinematic-hero/cinematic-hero.component';
import { ConsultationComponent } from './components/consultation/consultation.component';
import { GalleryComponent } from './components/gallery/gallery.component';
import { PracticeAreasComponent } from './components/practice-areas/practice-areas.component';
import { SiteFooterComponent } from './components/site-footer/site-footer.component';
import { SiteNavComponent } from './components/site-nav/site-nav.component';
import { TestimonialsComponent } from './components/testimonials/testimonials.component';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [
    SiteNavComponent,
    CinematicHeroComponent,
    PracticeAreasComponent,
    AboutComponent,
    GalleryComponent,
    ArticlesComponent,
    TestimonialsComponent,
    ConsultationComponent,
    SiteFooterComponent,
  ],
  templateUrl: './app.component.html',
  styleUrl: './app.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App {}
