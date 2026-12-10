import { EnvironmentProviders, inject, provideAppInitializer } from '@angular/core';
import { RuntimeConfigService } from './runtime-config.service';

/** Charge config.json avant le premier affichage ; un échec arrête le démarrage. */
export function provideRuntimeConfig(): EnvironmentProviders {
  return provideAppInitializer(() => inject(RuntimeConfigService).load());
}
