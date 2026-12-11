import { Routes } from '@angular/router';
import {
  PermissionRouteData,
  anonymousOnly,
  authenticatedOnly,
  permissionGuard,
  redirectToHome,
  redirectToLogin,
} from './core/auth/guards';
import { AuthLayoutComponent } from './layout/auth-layout/auth-layout.component';
import { unsavedChangesGuard } from './core/navigation/unsaved-changes.guard';
import { ShellComponent } from './layout/shell/shell.component';
import { ForgotPasswordPageComponent } from './pages/forgot-password/forgot-password-page.component';
import { LoginPageComponent } from './pages/login/login-page.component';

/**
 * Routes du back-office (adresses en anglais, titres en français). Trois groupes, essayés dans
 * l'ordre :
 * 1. liens reçus par e-mail (nouveau mot de passe, invitation) : avec ou sans session ;
 * 2. sans session : connexion, mot de passe oublié ; toute autre adresse renvoie vers la connexion,
 *    avec retour à l'adresse demandée (lien d'un e-mail vers une réservation, par exemple) ;
 * 3. avec session : les écrans, dans le cadre du back-office. Chaque module ajoute ici sa route,
 *    avec `canActivate: [permissionGuard]` et `data: { permissions: [...] }`, et son entrée dans
 *    NAV_ITEMS (core/navigation/nav-items.ts).
 */
export const routes: Routes = [
  // Une route par lien d'e-mail (et non un groupe à chemin vide) : sinon l'adresse « / »
  // correspondrait à ce groupe, sans page, au lieu d'aller à l'accueil ou à la connexion.
  {
    path: 'reset-password',
    component: AuthLayoutComponent,
    children: [
      {
        path: '',
        title: 'Nouveau mot de passe',
        loadComponent: () =>
          import('./pages/reset-password/reset-password-page.component').then(
            (m) => m.ResetPasswordPageComponent,
          ),
      },
    ],
  },
  {
    path: 'accept-invitation',
    component: AuthLayoutComponent,
    children: [
      {
        path: '',
        title: 'Invitation',
        loadComponent: () =>
          import('./pages/accept-invitation/accept-invitation-page.component').then(
            (m) => m.AcceptInvitationPageComponent,
          ),
      },
    ],
  },
  {
    path: '',
    component: AuthLayoutComponent,
    canMatch: [anonymousOnly],
    children: [
      {
        // Pages d'entrée sans session : dans le bundle principal, affichées sans attendre un
        // second téléchargement (le code des formulaires, commun aux autres pages, y est aussi).
        path: 'login',
        title: 'Connexion',
        component: LoginPageComponent,
      },
      {
        path: 'forgot-password',
        title: 'Mot de passe oublié',
        component: ForgotPasswordPageComponent,
      },
      { path: '**', redirectTo: redirectToLogin },
    ],
  },
  {
    path: '',
    component: ShellComponent,
    canMatch: [authenticatedOnly],
    children: [
      { path: '', pathMatch: 'full', redirectTo: redirectToHome },
      { path: 'login', redirectTo: redirectToHome },
      { path: 'forgot-password', redirectTo: redirectToHome },
      {
        path: 'dashboard',
        title: 'Tableau de bord',
        canActivate: [permissionGuard],
        data: { permissions: ['dashboard.view'] } satisfies PermissionRouteData,
        loadComponent: () =>
          import('./pages/dashboard/dashboard-page.component').then(
            (m) => m.DashboardPageComponent,
          ),
      },
      {
        path: 'reservations',
        canActivate: [permissionGuard],
        data: {
          permissions: ['reservations.view', 'reservations.manage'],
        } satisfies PermissionRouteData,
        children: [
          {
            path: '',
            title: 'Réservations',
            loadComponent: () =>
              import('./pages/reservations/reservations-page.component').then(
                (m) => m.ReservationsPageComponent,
              ),
          },
          {
            // Aussi l'adresse des liens des e-mails de l'API (ADMIN_URL/reservations/RY-0001).
            path: ':reference',
            title: 'Fiche réservation',
            loadComponent: () =>
              import('./pages/reservation-detail/reservation-detail-page.component').then(
                (m) => m.ReservationDetailPageComponent,
              ),
          },
        ],
      },
      {
        path: 'availability',
        title: 'Disponibilités',
        canActivate: [permissionGuard],
        data: {
          permissions: ['availability.view', 'availability.edit'],
        } satisfies PermissionRouteData,
        loadComponent: () =>
          import('./pages/availability/availability-page.component').then(
            (m) => m.AvailabilityPageComponent,
          ),
      },
      {
        path: 'accommodations',
        canActivate: [permissionGuard],
        data: {
          permissions: [
            'accommodations.content',
            'accommodations.pricing',
            'accommodations.visibility',
          ],
        } satisfies PermissionRouteData,
        children: [
          {
            path: '',
            title: 'Hébergements',
            loadComponent: () =>
              import('./pages/accommodations/accommodations-page.component').then(
                (m) => m.AccommodationsPageComponent,
              ),
          },
          {
            path: ':id',
            title: 'Fiche hébergement',
            canDeactivate: [unsavedChangesGuard],
            loadComponent: () =>
              import('./pages/accommodation-detail/accommodation-detail-page.component').then(
                (m) => m.AccommodationDetailPageComponent,
              ),
          },
        ],
      },
      {
        path: 'extras',
        title: 'Services',
        canActivate: [permissionGuard],
        data: { permissions: ['extras.manage'] } satisfies PermissionRouteData,
        loadComponent: () =>
          import('./pages/extras/extras-page.component').then((m) => m.ExtrasPageComponent),
      },
      {
        path: 'settings',
        title: 'Paramètres',
        canActivate: [permissionGuard],
        canDeactivate: [unsavedChangesGuard],
        data: { permissions: ['settings.manage'] } satisfies PermissionRouteData,
        loadComponent: () =>
          import('./pages/settings/settings-page.component').then((m) => m.SettingsPageComponent),
      },
      {
        path: 'messages',
        canActivate: [permissionGuard],
        data: { permissions: ['messages.read', 'messages.reply'] } satisfies PermissionRouteData,
        children: [
          {
            path: '',
            title: 'Messages',
            loadComponent: () =>
              import('./pages/messages/messages-page.component').then(
                (m) => m.MessagesPageComponent,
              ),
          },
          {
            // Aussi l'adresse du lien de l'e-mail « Nouveau message » (ADMIN_URL/messages/12).
            path: ':id',
            title: 'Message',
            loadComponent: () =>
              import('./pages/message-detail/message-detail-page.component').then(
                (m) => m.MessageDetailPageComponent,
              ),
          },
        ],
      },
      {
        path: 'users',
        canActivate: [permissionGuard],
        data: { permissions: ['users.manage'] } satisfies PermissionRouteData,
        children: [
          {
            path: '',
            title: 'Utilisateurs',
            loadComponent: () =>
              import('./pages/users/users-page.component').then((m) => m.UsersPageComponent),
          },
          {
            path: ':id',
            title: 'Fiche utilisateur',
            loadComponent: () =>
              import('./pages/user-detail/user-detail-page.component').then(
                (m) => m.UserDetailPageComponent,
              ),
          },
        ],
      },
      {
        path: 'account',
        title: 'Mon compte',
        loadComponent: () =>
          import('./pages/account/account-page.component').then((m) => m.AccountPageComponent),
      },
      {
        path: 'forbidden',
        title: 'Accès refusé',
        loadComponent: () =>
          import('./pages/forbidden/forbidden-page.component').then(
            (m) => m.ForbiddenPageComponent,
          ),
      },
      {
        path: '**',
        title: 'Page introuvable',
        loadComponent: () =>
          import('./pages/not-found/not-found-page.component').then((m) => m.NotFoundPageComponent),
      },
    ],
  },
];
