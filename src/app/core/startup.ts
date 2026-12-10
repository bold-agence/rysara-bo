import { EnvironmentProviders, inject, provideAppInitializer } from '@angular/core';
import { SessionService } from './auth/session.service';
import { RuntimeConfigService } from './config/runtime-config.service';

/**
 * Avant le premier affichage, dans cet ordre : configuration (config.json, sans laquelle rien ne
 * démarre), puis reprise de la session depuis le cookie (pas de passage par la page de connexion
 * pour une personne déjà connectée).
 */
export function provideStartup(): EnvironmentProviders {
  return provideAppInitializer(async () => {
    const config = inject(RuntimeConfigService);
    const session = inject(SessionService);
    await config.load();
    await session.restore();
  });
}
