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

| Commande                   | Rôle                                                                                                                                 |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `npm start`                | Vérifie `.env`, écrit `public/config.json`, lance `ng serve --port $PORT`                                                            |
| `npm run config`           | Écrit `config.json` (`-- --out <dossier>` pour choisir le dossier)                                                                   |
| `npm run build`            | Construction de production dans `dist/rysara-bo/browser`                                                                             |
| `npm test`                 | Tests unitaires (Vitest)                                                                                                             |
| `npm run test:scripts`     | Tests des scripts Node (`node --test`)                                                                                               |
| `npm run lint`             | ESLint sur `src/` (TypeScript et templates), `scripts/` et `e2e/`                                                                    |
| `npm run format`           | Met en forme tout le projet avec Prettier                                                                                            |
| `npm run format:check`     | Vérifie la mise en forme sans rien modifier                                                                                          |
| `npm run check:secrets`    | Cherche des secrets dans tout le dépôt (secretlint)                                                                                  |
| `npm run check:hardcoded`  | Cherche des adresses, domaines, ports et e-mails réels écrits en dur                                                                 |
| `npm run e2e`              | Build, puis parcours de bout en bout (connexion, équipe, réservations, messages, disponibilités, hébergements, services, paramètres) |
| `npm run visual:reference` | Photographie le template (références des captures, non versionnées)                                                                  |
| `npm run visual`           | Build, puis captures du back-office comparées au template                                                                            |
| `npm run flex`             | Build, puis balayage des largeurs de 320 à 2560 px                                                                                   |
| `npm run perf`             | Build, puis mesures de fluidité (tablette, processeur ralenti 2 fois)                                                                |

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

Polices et styles : Bodoni Moda et Jost (licence SIL OFL) sont hébergées dans `public/fonts/`,
sans service externe ; `src/styles/admin.css` reprend telles quelles les règles communes de la
feuille du template (`/ry-admin/admin.css`), `src/styles.css` ajoute les quelques classes du
back-office. Chaque composant garde ses propres styles.

TypeScript est en mode strict (`strict`, `strictTemplates`, `noUncheckedIndexedAccess`,
`noUnusedLocals`, `noUnusedParameters`…). Les routes sont en anglais (`/reservations`,
`/availability`…), les textes affichés en français.

## Authentification et permissions

Sur le modèle de `rysara-api` (l'API reste la seule vraie protection ; le back-office n'affiche
que ce que la personne peut faire) :

- **Jeton d'accès** (15 min) gardé **en mémoire** seulement ; **jeton de rafraîchissement** dans un
  cookie httpOnly posé par l'API (`/api/auth`), que le JavaScript ne voit jamais. Au démarrage,
  la session reprend à partir du cookie (`SessionService.restore`).
- **Un seul rafraîchissement à la fois** : promesse partagée dans l'onglet, verrou
  `navigator.locks` entre onglets (chaque onglet présente le cookie déjà renouvelé par l'autre).
  Un jeton proche de l'expiration est renouvelé avant l'envoi ; une réponse 401 (jeton expiré ou
  refusé) déclenche un rafraîchissement puis un seul nouvel essai (`auth.interceptor.ts`).
- **« Rester connecté »** (décoché par défaut, comme le template) : session de 7 jours au lieu de
  8 heures. À la fin de la session, retour à la connexion avec un message et l'adresse de retour.
- **Onglets** : connexion et déconnexion se propagent aux autres onglets (`BroadcastChannel`).
  « Me déconnecter de partout » et un changement de mot de passe ferment les autres appareils.
- **Permissions** : les 13 codes de l'API (`core/auth/permissions.ts`, comparés à l'API par
  `npm run test:scripts`), le superadmin les a toutes. Chaque écran déclare les siennes
  (`permissionGuard`, il suffit d'une) ; sans elles, la page « Accès refusé » s'affiche à la même
  adresse. Le menu ne montre que les écrans permis ; l'accueil est le premier d'entre eux (« Mon
  compte » tant qu'aucun module n'est livré). Une réponse 403 de permission recharge le profil.
- **Erreurs** : l'API renvoie des codes, traduits en français dans `core/http/error-messages.ts`
  (codes comparés à ceux de l'API par `npm run test:scripts`).
- **Liens des e-mails** : `/reset-password?token=…` et `/accept-invitation?token=…`. Le jeton
  est retiré de la barre d'adresse dès la lecture (historique, partage d'écran) ; un jeton mal formé
  n'est jamais envoyé à l'API.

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
img-src 'self' <origine de l'API> <origine du site public>;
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
- `img-src` : les photos des hébergements sont celles du site public (chemins `/assets/…` de
  `SITE_URL`), d'où `<origine du site public>` (schéma, hôte, port de `SITE_URL`).
- `img-src` et `connect-src` seront complétés module par module si besoin (aperçu avant envoi) ;
  la politique est vérifiée par les tests de bout en bout (aucune violation dans la console).

Compression : servir les fichiers texte (`.js`, `.css`, `.html`, `.json`, `.svg`) en brotli
ou gzip, de préférence précompressés (le bundle principal passe d'environ 350 ko à moins de 100 ko).

Cache : `index.html` et `config.json` en `Cache-Control: no-cache` (une nouvelle version ou une
nouvelle configuration est prise tout de suite) ; les fichiers dont le nom contient une empreinte
(`main-XXXX.js`, `styles-XXXX.css`) en `Cache-Control: public, max-age=31536000, immutable`.

## Tests

- **Unitaires** : `npm test` (Vitest, fichiers `*.spec.ts` à côté du code) et
  `npm run test:scripts` pour les scripts Node (dont la comparaison des permissions et des codes
  d'erreur avec `../rysara-api`, ou `RYSARA_API_DIR` ; ignorée si l'API est absente).
- **De bout en bout** (Playwright, dossier `e2e/`, Chrome installé sur la machine) :
  - `npm run e2e` : connexion, adresse de retour, « Rester connecté » (cookie de session ou de
    7 jours), deux onglets, « Me déconnecter de partout », jeton expiré côté API, fin de session,
    invitation et mot de passe oublié avec les vrais e-mails lus dans Mailpit, changement de mot de
    passe, liens invalides, pages 403 et 404 ; aucune violation de la CSP, aucune erreur JavaScript.
    Équipe (projet `users`) : invitation par e-mail jusqu'à la connexion, renvoi de l'invitation
    (ancien lien refusé), permissions accordées et retirées (cases grisées selon les droits de
    chacun), refus de l'API pris en compte, désactivation (sessions fermées), réactivation,
    suppression et transfert du rôle de superadmin.
    Réservations (projet `reservations`) : lien de l'e-mail « Nouvelle demande » vers la fiche,
    liste (onglets, recherche et filtres gardés dans l'adresse, pastille du menu), confirmation et
    refus avec l'e-mail relu et modifié (lu dans Mailpit), annulation sans e-mail, remise en
    attente, suppression, saisie avec estimation, modification, indisponibilité, lecture seule.
    Messages (projet `messages`) : messages envoyés par le formulaire public, lien de l'e-mail
    « Nouveau message » (le message passe lu, pastille du menu), liste (dossiers, recherche,
    sujet, non lus seulement gardés dans l'adresse), réponse (modèle non modifié refusé, aperçu,
    e-mail lu dans Mailpit, historique), modèle en anglais, marquer non lu, archiver, supprimer
    avec confirmation, lecture seule.
    Disponibilités (projet `availability`) : grille de 30 nuits (flèches gardées dans l'adresse),
    actions en un clic (vente ailleurs, « + », fermer et rouvrir une nuit) vérifiées dans l'API,
    détail d'une nuit avec lien vers la fiche, « Chambres prises par type », indisponibilité créée,
    modifiée puis levée, « Tout le mois », lecture seule sans noms de clients.
    Hébergements (projet `accommodations`) : liste avec les photos du site, ordre changé par une
    flèche, masquage confirmé puis vérifié sur la liste publique et la fiche publique (404), remise
    en ligne, fiche (textes FR/EN, surface, prix, équipement et son icône, photo principale)
    enregistrée par la barre noire et relue dans l'API, vérifications avant envoi, « Annuler »,
    confirmation avant de quitter une fiche modifiée, droits « prix seulement ».
    Services (projet `extras`) : liste et prix de l'API, onglet « Aperçu sur le site » gardé dans
    l'adresse et comparé à la route publique de l'étape 1 de la réservation, ajout (vérifications,
    service créé masqué puis mis en ligne), passage « sur demande » et retour à un prix, ordre
    changé par une flèche, suppression confirmée, refus d'un service déjà réservé avec « Masquer à
    la place », accès refusé sans le droit « Gérer les services ».
    Paramètres (projet `settings`) : valeurs de l'API, onglet « E-mail de confirmation » gardé dans
    l'adresse, horaires et WhatsApp enregistrés après le récapitulatif et relus par la route
    publique, nouvel e-mail de l'hôtel retapé puis vérifié par la notification « Nouveau message »
    reçue à cette adresse (Mailpit), variable insérée et aperçu en clair, erreur de variable,
    objet anglais repris par l'aperçu réel d'une réservation, règle WhatsApp, confirmation avant de
    quitter, accès refusé sans le droit « Gérer les paramètres de l'hôtel ».
    Tableau de bord (projet `dashboard`) : accueil et première entrée du menu avec le droit « Voir
    le tableau de bord » (les autres gardent leur premier écran permis, accès refusé), chiffres
    de l'API tels quels, « Ouvrir » et « Confirmer » (fiche ouverte avec la fenêtre de
    confirmation, la demande quitte la liste), arrivée du jour en tête, message non lu envoyé par
    le formulaire public, grille de la semaine vers Disponibilités, blocs masqués sans leur droit,
    relecture au retour sur l'onglet.
  - `npm run visual:reference` puis `npm run visual` : captures comparées au template en
    3 tailles d'écran (connexion, erreur de connexion, parties communes de la coquille, en-tête et
    styles des listes des utilisateurs, des réservations et des messages, message ouvert, grille
    des disponibilités, liste et fiche des hébergements, liste des services et leur fenêtre,
    tableau de bord : en-tête, indicateurs, « À traiter », arrivées, messages, grille). Les
    écrans sans équivalent dans le template (dont tout l'écran Paramètres) sont photographiés dans
    `e2e/visual/__screenshots__/screens/`.
  - `npm run flex` : aucune sortie d'écran de 320 à 1920 px (tous les 40 px) et à 2560 px, en
    paysage et au zoom 200 %, avec des noms et adresses très longs ; sur l'écran Services et son
    aperçu, aucun nom ne chevauche le prix.
  - `npm run perf` : sur tablette (le back-office sert sur ordinateur ou tablette), processeur
    ralenti 2 fois, réseau ralenti, cache désactivé :
    CLS < 0,05, chaque interaction < 200 ms, aucune tâche > 100 ms ni image > 100 ms pendant les
    interactions ; LCP et tâches du chargement relevés et affichés.
  - **Lighthouse mobile** (Performance ≥ 90, mesurée sur la connexion et sur le tableau de
    bord) : Lighthouse n'est pas une dépendance du projet, il se
    lance à part (`npx lighthouse@13 <adresse> --only-categories=performance`), sur le
    back-office des tests ; pour une page connectée, avec le cookie de session en en-tête
    (`--extra-headers`).

  Variables `E2E_*` dans `.env` (voir `.env.example`) : origines du back-office des tests et du
  template, adresse de l'API de test et de Mailpit. Il faut aussi `rysara-api` **construite**
  (`npm run build` dans l'API, son `.env` rempli), PostgreSQL et Mailpit lancés.

  Les tests démarrent eux-mêmes leur API : la base temporaire **`rysara_verif`** est créée,
  migrée et remplie par le seed (superadmin en `@example.com`, mot de passe tiré au hasard), l'API
  est lancée avec `ADMIN_URL = E2E_BO_URL` (vérifié par une requête CORS avant les tests), puis
  arrêtée et la base supprimée à la fin. Aucune autre base n'est acceptée, et les tests refusent de
  démarrer si le port de l'API de test est déjà pris (ils pourraient sinon parler à l'API de
  travail). L'API limite les connexions à 5 par minute : les tests les espacent, un passage complet
  prend quelques minutes.
