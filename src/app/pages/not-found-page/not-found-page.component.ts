import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { LocalizedPathPipe } from '../../i18n/localized-path.pipe';
import { site } from '../../seo/site-paths';

@Component({
  selector: 'app-not-found-page',
  imports: [RouterLink, TranslocoPipe, LocalizedPathPipe],
  templateUrl: './not-found-page.component.html',
  styleUrl: './not-found-page.component.scss',
})
export class NotFoundPageComponent {
  protected readonly site = site;
}
