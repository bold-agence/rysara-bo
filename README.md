# rysara-bo

Back-office de l'hôtel Rysara : demandes de réservation, disponibilités, hébergements, services,
messages, équipe et paramètres. Réservé à l'équipe de l'hôtel, en français uniquement.

Angular 22, application sans rendu serveur (SPA) et sans zone.js. Toutes les données viennent de
l'API `rysara-api` ; le design reprend le back-office HTML `/ry-admin` du template
`rysara-template`.

## Prérequis

- Node.js 22.22, 24.15 ou 26 et plus (la CI utilise Node 26), npm 10 ou plus récent ;
- l'API `rysara-api` lancée en local, avec l'origine du back-office déclarée dans son `ADMIN_URL`.

## Installation

```bash
npm install
cp .env.example .env   # puis remplir .env
npm start
```

`npm install` installe aussi le hook git `pre-commit` (husky, via le script `prepare`).

## Configuration

Le back-office n'a **aucun fichier `environment`** et **aucune adresse écrite dans le code** :
adresse de l'API, adresse du site et port viennent du fichier `.env` à la racine du projet (jamais
versionné ; modèle commenté : `.env.example`, aux valeurs fictives). Une variable définie dans le
terminal l'emporte sur `.env`.

| Variable   | Rôle                                                               | Utilisée par                  |
| ---------- | ------------------------------------------------------------------ | ----------------------------- |
| `PORT`     | Port du serveur de développement (doit correspondre à `ADMIN_URL`) | `npm start`                   |
| `API_URL`  | Adresse de l'API, avec son préfixe, sans barre finale              | `npm start`, `npm run config` |
| `SITE_URL` | Adresse du site public, sans barre finale (lien « Voir le site »)  | `npm start`, `npm run config` |

**Aucune valeur par défaut** : s'il manque une variable ou si une valeur est invalide, rien ne
démarre et toutes les erreurs sont listées d'un coup, par exemple
`Invalid environment: PORT is required; API_URL is required. Copy .env.example to .env (…)`.

Fonctionnement :

1. `scripts/generate-config.mjs` valide `API_URL` et `SITE_URL` et écrit `config.json`
   (`{ "apiUrl": …, "siteUrl": … }`) : dans `public/` en développement (fichier non versionné),
   ou dans le dossier donné par `--out` au déploiement.
2. Au démarrage, l'application lit `config.json` (chemin relatif à la balise `<base>`) avant tout
   affichage. Fichier absent ou invalide : l'application ne démarre pas et affiche un message
   d'erreur, sans valeur de repli.
3. Le build ne contient donc aucune adresse : **le même build sert dans tous les environnements**,
   seul `config.json` change.

`config.json` est public (le navigateur le lit) : il ne contient jamais de secret. Le back-office
n'en a besoin d'aucun.

## Scripts

| Commande                  | Rôle                                                                      |
| ------------------------- | ------------------------------------------------------------------------- |
| `npm start`               | Vérifie `.env`, écrit `public/config.json`, lance `ng serve --port $PORT` |
| `npm run config`          | Écrit `config.json` (`-- --out <dossier>` pour choisir le dossier)        |
| `npm run build`           | Construction de production dans `dist/rysara-bo/browser`                  |
| `npm test`                | Tests unitaires (Vitest)                                                  |
| `npm run test:scripts`    | Tests des scripts Node (`node --test`)                                    |
| `npm run lint`            | ESLint sur `src/` (TypeScript et templates) et `scripts/`                 |
| `npm run format`          | Met en forme tout le projet avec Prettier                                 |
| `npm run format:check`    | Vérifie la mise en forme sans rien modifier                               |
| `npm run check:secrets`   | Cherche des secrets dans tout le dépôt (secretlint)                       |
| `npm run check:hardcoded` | Cherche des adresses, domaines, ports et e-mails réels écrits en dur      |

## Architecture

```
src/app/
  core/     services uniques, sans composant visuel : configuration, session, permissions, HTTP,
            clients de l'API (data/<module>), navigation
  layout/   cadre de l'application : barre latérale, barre du haut et menu sur téléphone, écran
            de connexion partagé, messages de confirmation
  shared/   composants, directives et pipes réutilisables (fenêtre, champ mot de passe…)
  pages/    un dossier par écran (login, dashboard, reservations, users…)
```

Règles vérifiées par ESLint (`eslint.config.js`) :

- **Frontières entre dossiers** (règle locale `ry/layer-boundaries`) : `core` n'importe rien
  d'autre ; `shared` → `core` ; `layout` → `core`, `shared` ; `pages` → `core`, `shared`, jamais
  `layout` ni une autre page (ce qui est commun va dans `shared` ou `core`).
- Préfixe `ry` pour les composants et les directives ; suffixes `Component` et `Directive`.
- **Trois fichiers par composant** (`.ts`, `.html`, `.css`) : ni template ni style en ligne,
  encapsulation des styles obligatoire.
- **Aucune adresse `http(s)` dans le code** et pas de `process.env` : tout passe par `config.json`.
- **Aucun stockage dans le navigateur** (`localStorage`, `sessionStorage`, `document.cookie`) : le
  jeton d'accès reste en mémoire ; le jeton de rafraîchissement est dans un cookie httpOnly posé par
  l'API, que le JavaScript ne voit jamais.
- Accessibilité des templates (`templateAccessibility` d'angular-eslint).

TypeScript est en mode strict (`strict`, `strictTemplates`, `noUncheckedIndexedAccess`,
`noUnusedLocals`, `noUnusedParameters`…). Les routes sont en anglais (`/reservations`,
`/availability`…), les textes affichés en français.

## Règles du dépôt

- **Rien de compromettant** : aucun mot de passe, clé, jeton, adresse e-mail réelle, domaine,
  adresse ou port de serveur dans le dépôt. Les données de test sont inventées, en `@example.com`.
- **Hook `pre-commit`** (`.husky/pre-commit`), sur les fichiers indexés :
  1. refuse tout `.env` ou `.env.*` (sauf `.env.example`), même ajouté de force
     (`scripts/check-staged-files.mjs`) ;
  2. refuse les adresses `http(s)` hors `example.com`, les ports accolés à `localhost` ou
     `127.0.0.1`, les e-mails hors `@example.com` (`scripts/check-hardcoded.mjs --staged`) ;
  3. cherche des secrets avec secretlint (via lint-staged).
- **CI** (`.github/workflows/ci.yml`), à chaque push et pull request : pas de `.env` versionné,
  secrets, adresses en dur, lint, format, tests unitaires et des scripts, build, puis écriture de
  `config.json` avec des valeurs fictives (et vérification que le script refuse de tourner sans
  elles). Le hook peut être contourné en local, la CI non.

## Déploiement

1. `npm ci && npm run build`
2. `npm run config -- --out dist/rysara-bo/browser`, avec `API_URL` et `SITE_URL` de
   l'environnement (variables du serveur ou `.env` du serveur).
3. Servir `dist/rysara-bo/browser` en fichiers statiques, en HTTPS. Toute adresse qui n'est pas un
   fichier renvoie `index.html` (routes de l'application, liens des e-mails de l'API :
   `/reservations/…`, `/messages/…`, `/reset-password?token=…`, `/accept-invitation?token=…`).

### Le back-office n'est jamais indexé

Trois protections : la balise `<meta name="robots" content="noindex, nofollow">` de `index.html`,
`robots.txt` (`Disallow: /`), et l'en-tête `X-Robots-Tag` ci-dessous, à poser sur **toutes** les
réponses (il couvre aussi `config.json`, les images et les scripts).

### En-têtes à poser par le serveur

Ils ne peuvent pas venir de l'application : c'est la configuration du serveur web (ou de
l'hébergeur) qui les ajoute. `<origine de l'API>` est l'origine (schéma, hôte, port) d'`API_URL`.

| En-tête                        | Valeur                                                                         |
| ------------------------------ | ------------------------------------------------------------------------------ |
| `X-Robots-Tag`                 | `noindex, nofollow`                                                            |
| `Content-Security-Policy`      | voir ci-dessous                                                                |
| `Strict-Transport-Security`    | `max-age=31536000; includeSubDomains`                                          |
| `X-Content-Type-Options`       | `nosniff`                                                                      |
| `Referrer-Policy`              | `no-referrer` (les liens d'invitation et de réinitialisation portent un jeton) |
| `Permissions-Policy`           | `camera=(), microphone=(), geolocation=(), payment=(), usb=()`                 |
| `Cross-Origin-Opener-Policy`   | `same-origin`                                                                  |
| `Cross-Origin-Resource-Policy` | `same-origin`                                                                  |
| `X-Frame-Options`              | `DENY` (anciens navigateurs ; `frame-ancestors` l'emporte ailleurs)            |

Politique de sécurité du contenu (CSP) de départ :

```
default-src 'none';
script-src 'self';
style-src 'self' 'unsafe-inline';
font-src 'self';
img-src 'self' <origine de l'API>;
connect-src 'self' <origine de l'API>;
manifest-src 'self';
base-uri 'self';
form-action 'self';
frame-ancestors 'none';
object-src 'none'
```

- `script-src 'self'` : aucun script en ligne. Le build n'insère pas de CSS critique en ligne
  (`inlineCritical: false` dans `angular.json`), car il passe par un attribut `onload` que cette
  politique bloquerait.
- `style-src 'unsafe-inline'` : Angular ajoute les styles des composants dans des balises `<style>`
  pendant l'exécution. Pour s'en passer, le serveur devrait poser un nonce différent à chaque
  réponse (attribut `ngCspNonce`), ce qu'un hébergement statique ne fait pas.
- `img-src` et `connect-src` seront complétés module par module si besoin (photos des
  hébergements, aperçu avant envoi) ; la politique sera vérifiée par les tests de bout en bout
  (aucune violation dans la console).

Cache : `index.html` et `config.json` en `Cache-Control: no-cache` (une nouvelle version ou une
nouvelle configuration est prise tout de suite) ; les fichiers dont le nom contient une empreinte
(`main-XXXX.js`, `styles-XXXX.css`) en `Cache-Control: public, max-age=31536000, immutable`.

## Tests

- **Unitaires** : `npm test` (Vitest, fichiers `*.spec.ts` à côté du code) et
  `npm run test:scripts` pour les scripts Node.
- **De bout en bout, captures comparées au template, largeurs de 320 à 2560 px, Lighthouse** :
  arrivent avec l'authentification (`feat/auth`). Ils tourneront contre une API lancée sur une base
  temporaire `rysara_verif`, jamais sur la base de travail.
