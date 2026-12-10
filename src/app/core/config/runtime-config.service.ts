import { HttpBackend, HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { RuntimeConfig, isRuntimeConfig } from './runtime-config.model';

/**
 * Adresse de config.json, relative à la balise <base> : le back-office peut être servi dans un
 * sous-dossier sans rien changer.
 */
export const RUNTIME_CONFIG_PATH = 'config.json';

/**
 * Configuration d'exécution, chargée une fois avant le démarrage de l'application
 * (voir provideRuntimeConfig). Sans elle, l'application ne démarre pas : il n'y a aucune valeur
 * par défaut.
 */
@Injectable({ providedIn: 'root' })
export class RuntimeConfigService {
  /** Sans les intercepteurs : config.json n'est pas une requête vers l'API. */
  private readonly http = new HttpClient(inject(HttpBackend));
  private loaded: RuntimeConfig | null = null;

  /** Configuration chargée. Lève une erreur si elle est lue avant la fin du chargement. */
  get config(): RuntimeConfig {
    if (!this.loaded) {
      throw new Error('Runtime configuration read before it was loaded.');
    }
    return this.loaded;
  }

  async load(): Promise<RuntimeConfig> {
    const value = await firstValueFrom(
      this.http.get<unknown>(RUNTIME_CONFIG_PATH, {
        headers: { 'Cache-Control': 'no-cache' },
      }),
    );
    if (!isRuntimeConfig(value)) {
      throw new Error(`Invalid ${RUNTIME_CONFIG_PATH}: apiUrl and siteUrl are required.`);
    }
    this.loaded = value;
    return value;
  }
}
