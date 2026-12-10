/**
 * Configuration d'exécution, lue au démarrage dans config.json (généré depuis le .env par
 * `npm start` ou `npm run config`). Rien de secret : le navigateur voit tout ce qui est ici.
 */
export interface RuntimeConfig {
  /** Adresse de l'API, sans barre finale (API_URL). */
  readonly apiUrl: string;
  /** Adresse du site public, sans barre finale (SITE_URL) : lien « Voir le site ». */
  readonly siteUrl: string;
}

/** Vrai si `value` a la forme de config.json (lecture prudente d'une réponse réseau). */
export function isRuntimeConfig(value: unknown): value is RuntimeConfig {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const { apiUrl, siteUrl } = value as Record<string, unknown>;
  return isAbsoluteHttpUrl(apiUrl) && isAbsoluteHttpUrl(siteUrl);
}

function isAbsoluteHttpUrl(value: unknown): value is string {
  if (typeof value !== 'string' || value === '' || value.endsWith('/')) {
    return false;
  }
  try {
    const { protocol } = new URL(value);
    return protocol === 'http:' || protocol === 'https:';
  } catch {
    return false;
  }
}
