import { Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { filter, map, startWith } from 'rxjs';
import { LocalizedPathPipe } from '../../i18n/localized-path.pipe';
import { basePath, site } from '../../seo/site-paths';

@Component({
  selector: 'app-breadcrumbs',
  imports: [RouterLink, TranslocoPipe, LocalizedPathPipe],
  template: `@if (page(); as current) {
    @if (current.path) {
      <nav [attr.aria-label]="'discovery.breadcrumbs' | transloco">
        <a [routerLink]="'/' | localizedPath">{{ 'discovery.home' | transloco }}</a>
        <span aria-hidden="true">/</span>
        <span aria-current="page">{{ current.labelKey | transloco }}</span>
      </nav>
    }
  }`,
  styles: `
    :host { position: absolute; z-index: 3; top: 100px; left: 0; right: 0; }
    nav { width: min(1280px, calc(100% - 36px)); margin: auto; display: flex; flex-wrap: wrap; gap: 10px; color: #fff; font-size: .85rem; }
    a { color: inherit; text-decoration: underline; text-underline-offset: 3px; }
    @media (max-width: 640px) { :host { top: 88px; } }
  `,
})
export class BreadcrumbsComponent {
  private readonly router = inject(Router);
  protected readonly page = toSignal(this.router.events.pipe(
    filter(event => event instanceof NavigationEnd), startWith(null),
    map(() => site.pages.find(page => page.path === basePath(this.router.url))),
  ));
}
