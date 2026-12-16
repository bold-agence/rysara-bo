import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import {
  TitleStrategy,
  provideRouter,
  withComponentInputBinding,
  withViewTransitions,
} from '@angular/router';
import { routes } from './app.routes';
import { provideApi } from './core/http/provide-api';
import { PageTitleStrategy } from './core/navigation/page-title.strategy';
import { VIEW_TRANSITIONS } from './core/navigation/view-transitions';
import { provideStartup } from './core/startup';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideApi(),
    provideStartup(),
    provideRouter(routes, withComponentInputBinding(), withViewTransitions(VIEW_TRANSITIONS)),
    { provide: TitleStrategy, useClass: PageTitleStrategy },
  ],
};
