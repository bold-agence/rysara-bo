import { provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';
import { EnvironmentProviders } from '@angular/core';
import { authInterceptor } from '../auth/auth.interceptor';
import { apiUrlInterceptor } from './api-url.interceptor';

/**
 * Client HTTP de l'API : adresse complétée depuis config.json, puis jeton d'accès (et
 * rafraîchissement) joint par l'intercepteur d'authentification.
 */
export function provideApi(): EnvironmentProviders {
  return provideHttpClient(withFetch(), withInterceptors([apiUrlInterceptor, authInterceptor]));
}
