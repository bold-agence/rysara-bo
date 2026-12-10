/**
 * Message affiché quand l'application ne peut pas démarrer (config.json absent ou invalide, API
 * de configuration injoignable…). Écrit avec textContent, sans HTML ni style en ligne (CSP).
 */
export function showStartupError(error: unknown, doc: Document = document): void {
  console.error('Back-office failed to start.', error);
  const main = doc.createElement('main');
  main.className = 'startup-error';
  main.setAttribute('role', 'alert');
  const title = doc.createElement('h1');
  title.textContent = 'Le back-office ne peut pas démarrer.';
  const text = doc.createElement('p');
  text.textContent =
    'Sa configuration (config.json) est introuvable ou invalide. Réessayez dans un instant ; ' +
    'si le problème continue, prévenez la personne chargée du serveur.';
  main.append(title, text);
  doc.body.replaceChildren(main);
}
