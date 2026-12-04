import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { LocalizedPathPipe } from '../../i18n/localized-path.pipe';
import { site } from '../../seo/site-paths';

@Component({
  selector: 'app-faq-page',
  imports: [RouterLink, TranslocoPipe, LocalizedPathPipe],
  templateUrl: './faq-page.component.html',
  styleUrl: './faq-page.component.scss',
})
export class FaqPageComponent {
  protected readonly site = site;
}
