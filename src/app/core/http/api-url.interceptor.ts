import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { RuntimeConfigService } from '../config/runtime-config.service';

/**
 * Complète les chemins de l'API (`/auth/login`) avec son adresse (`apiUrl` de config.json).
 * Les adresses déjà complètes ne sont pas touchées.
 */
export const apiUrlInterceptor: HttpInterceptorFn = (request, next) => {
  if (!request.url.startsWith('/')) {
    return next(request);
  }
  const { apiUrl } = inject(RuntimeConfigService).config;
  return next(request.clone({ url: `${apiUrl}${request.url}` }));
};
