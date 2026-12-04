import { inject, Pipe, type PipeTransform } from '@angular/core';
import { LanguageService } from './language.service';
import { localizedPath } from '../seo/site-paths';

@Pipe({ name: 'localizedPath', pure: false })
export class LocalizedPathPipe implements PipeTransform {
  private readonly language = inject(LanguageService);
  transform(path: string): string {
    return localizedPath(path, this.language.activeLanguage);
  }
}
