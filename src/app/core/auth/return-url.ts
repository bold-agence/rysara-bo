/** Pages vers lesquelles on ne revient jamais après la connexion. */
const PUBLIC_PATHS = ['/login', '/forgot-password', '/reset-password', '/accept-invitation'];

/**
 * Adresse de retour après la connexion, acceptée seulement si c'est un chemin du back-office :
 * commence par une seule barre (pas `//autre-site`, ni `/\autre-site`), et n'est pas une page
 * publique. Sinon : l'accueil.
 */
export function safeReturnUrl(value: unknown): string {
  if (typeof value !== 'string' || !value.startsWith('/') || /^\/[/\\]/.test(value)) {
    return '/';
  }
  const path = value.split(/[?#]/)[0] ?? '/';
  return PUBLIC_PATHS.some((publicPath) => path === publicPath || path.startsWith(`${publicPath}/`))
    ? '/'
    : value;
}
