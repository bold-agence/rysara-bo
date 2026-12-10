import { bootstrapApplication } from '@angular/platform-browser';
import { AppComponent } from './app/app';
import { appConfig } from './app/app.config';
import { showStartupError } from './app/core/config/startup-error';

bootstrapApplication(AppComponent, appConfig).catch((error: unknown) => showStartupError(error));
