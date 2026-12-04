import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { LocalizedPathPipe } from '../../i18n/localized-path.pipe';
import { site } from '../../seo/site-paths';

@Component({
  selector: 'app-sitemap-page',
  imports: [RouterLink, TranslocoPipe, LocalizedPathPipe],
  templateUrl: './sitemap-page.component.html',
  styleUrl: './sitemap-page.component.scss',
})
export class SitemapPageComponent {
  protected readonly site = site;
}
