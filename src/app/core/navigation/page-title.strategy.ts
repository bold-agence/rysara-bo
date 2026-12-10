import { Injectable, inject } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { RouterStateSnapshot, TitleStrategy } from '@angular/router';

/** Suffixe des titres d'onglet, comme le template : « Connexion · Back-office Rysara ». */
export const TITLE_SUFFIX = 'Back-office Rysara';

/** Titre de l'onglet : le `title` de la route, suivi du nom du back-office. */
@Injectable()
export class PageTitleStrategy extends TitleStrategy {
  private readonly title = inject(Title);

  override updateTitle(snapshot: RouterStateSnapshot): void {
    const page = this.buildTitle(snapshot);
    this.title.setTitle(page ? `${page} · ${TITLE_SUFFIX}` : TITLE_SUFFIX);
  }
}
