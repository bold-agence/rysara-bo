import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { ApiError } from '../http/api-error';
import { AuthApi } from './auth-api';
import { PermissionCode, hasAnyPermission } from './permissions';
import { REFRESH_LOCK } from './refresh-lock';
import { safeReturnUrl } from './return-url';
import { SessionChannel } from './session-channel';
import { AccessToken, SessionResponse, UserProfile } from './session.model';

/**
 * Raison d'un retour à la page de connexion, affichée par elle :
 * - expired : session expirée ou fermée ailleurs (le jeton n'est plus accepté) ;
 * - signed-out : déconnexion (ici ou dans un autre onglet) ;
 * - signed-out-everywhere : « Me déconnecter de partout ».
 */
export type SignOutReason = 'expired' | 'signed-out' | 'signed-out-everywhere';

/**
 * Marge avant l'expiration du jeton d'accès : en deçà, il est renouvelé avant l'envoi de la
 * requête, pour qu'il n'expire pas en chemin.
 */
export const ACCESS_TOKEN_MARGIN_MS = 15_000;

/** Plus long délai accepté par setTimeout (environ 24,8 jours). */
const MAX_TIMEOUT_MS = 2_147_483_647;

/**
 * Session du back-office, sur le modèle de rysara-api :
 * - le jeton d'accès (15 min) reste **en mémoire**, jamais dans le stockage du navigateur ;
 * - le jeton de rafraîchissement est dans un cookie httpOnly que seule l'API lit ; au démarrage,
 *   `restore()` l'échange contre un jeton d'accès (la session survit à un rechargement) ;
 * - un seul rafraîchissement à la fois : une promesse partagée dans l'onglet, et le verrou
 *   `navigator.locks` entre onglets (REFRESH_LOCK) ;
 * - à la fin absolue de la session (8 h, ou 7 jours avec « Rester connecté »), retour à la
 *   connexion avec le motif « expired ».
 */
@Injectable({ providedIn: 'root' })
export class SessionService {
  private readonly api = inject(AuthApi);
  private readonly lock = inject(REFRESH_LOCK);
  private readonly channel = inject(SessionChannel);
  private readonly router = inject(Router);

  private readonly profile = signal<UserProfile | null>(null);
  private accessToken: string | null = null;
  private accessExpiresAt = 0;
  private sessionTimer: ReturnType<typeof setTimeout> | null = null;
  private pendingRefresh: Promise<boolean> | null = null;

  /** Personne connectée, ou null. */
  readonly user = this.profile.asReadonly();
  readonly isAuthenticated = computed(() => this.profile() !== null);
  readonly isSuperadmin = computed(() => this.profile()?.isSuperadmin === true);
  private readonly owned = computed<ReadonlySet<string>>(
    () => new Set(this.profile()?.permissions ?? []),
  );

  constructor() {
    this.channel.messages.pipe(takeUntilDestroyed(inject(DestroyRef))).subscribe((message) => {
      if (message === 'signed-out' && this.isAuthenticated()) {
        this.clear();
        void this.goToLogin('signed-out', false);
      } else if (message === 'signed-in' && !this.isAuthenticated() && this.onLoginPage()) {
        // Connexion dans un autre onglet : celui-ci, resté sur la connexion, entre aussi.
        void this.refresh()
          .then((ok) => (ok ? this.router.navigateByUrl(this.returnUrlOfLoginPage()) : false))
          .catch(() => false);
      }
    });
  }

  /** Vrai si la personne a au moins une des permissions (aucune demandée : vrai). */
  can(...codes: PermissionCode[]): boolean {
    return hasAnyPermission(this.owned(), codes);
  }

  /** Au démarrage : reprend la session du cookie, s'il y en a une. Ne lève jamais d'erreur. */
  async restore(): Promise<void> {
    try {
      await this.refresh();
    } catch {
      // API injoignable : la page de connexion affichera l'erreur au premier essai.
    }
  }

  /** Connexion. Rejette une ApiError (identifiants faux, trop d'essais, API injoignable…). */
  async login(email: string, password: string, rememberMe: boolean): Promise<void> {
    const session = await this.api.login(email, password, rememberMe);
    this.apply(session);
    this.channel.post('signed-in');
  }

  /** Jeton d'accès encore valable pendant la marge, sans appel à l'API. */
  freshAccessToken(): string | null {
    return this.accessToken && Date.now() < this.accessExpiresAt - ACCESS_TOKEN_MARGIN_MS
      ? this.accessToken
      : null;
  }

  /**
   * Jeton d'accès à joindre à une requête : celui en mémoire s'il est encore valable, sinon un
   * nouveau (rafraîchissement). Null si la personne n'est pas (ou plus) connectée.
   */
  async validAccessToken(): Promise<string | null> {
    const fresh = this.freshAccessToken();
    if (fresh || !this.isAuthenticated()) {
      return fresh;
    }
    return (await this.refresh()) ? this.accessToken : null;
  }

  /**
   * Échange le cookie contre un nouveau jeton d'accès. Vrai si la session continue, faux si l'API
   * l'a refusée (cookie absent, expiré ou révoqué : la session est alors vidée). Rejette une
   * ApiError si l'API n'a pas pu répondre (réseau, serveur) : la session est gardée.
   */
  refresh(): Promise<boolean> {
    this.pendingRefresh ??= this.lock
      .run(() => this.exchangeCookie())
      .finally(() => (this.pendingRefresh = null));
    return this.pendingRefresh;
  }

  /** Recharge le profil (permissions changées par un gestionnaire, par exemple). */
  async reloadProfile(): Promise<UserProfile | null> {
    if (!this.isAuthenticated()) {
      return null;
    }
    const profile = await this.api.me();
    this.profile.set(profile);
    return profile;
  }

  /** Mot de passe changé : l'API ferme les autres sessions et renvoie un nouveau jeton. */
  async changePassword(currentPassword: string, newPassword: string): Promise<void> {
    this.applyAccessToken(await this.api.changePassword(currentPassword, newPassword));
  }

  /** Déconnexion de cet appareil (et des autres onglets). Ne lève jamais d'erreur. */
  async logout(): Promise<void> {
    try {
      await this.api.logout();
    } catch {
      // Le cookie expirera de lui-même ; la session est vidée ici dans tous les cas.
    }
    this.clear();
    this.channel.post('signed-out');
    await this.goToLogin('signed-out', false);
  }

  /** « Me déconnecter de partout ». Rejette une ApiError si l'API a refusé. */
  async logoutEverywhere(): Promise<void> {
    await this.api.logoutAll();
    this.clear();
    this.channel.post('signed-out');
    await this.goToLogin('signed-out-everywhere', false);
  }

  /** Session refusée par l'API : on la vide et on renvoie vers la connexion, avec retour ici. */
  async expire(): Promise<void> {
    const wasAuthenticated = this.isAuthenticated();
    this.clear();
    if (wasAuthenticated) {
      await this.goToLogin('expired', true);
    }
  }

  private async exchangeCookie(): Promise<boolean> {
    try {
      this.apply(await this.api.refresh());
      return true;
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        // Session refusée : retour à la connexion si la personne était connectée (au démarrage,
        // sans session, il n'y a rien à faire).
        await this.expire();
        return false;
      }
      throw error;
    }
  }

  private apply(session: SessionResponse): void {
    this.applyAccessToken(session);
    this.profile.set(session.user);
    this.scheduleSessionEnd(Date.parse(session.sessionExpiresAt));
  }

  private applyAccessToken({ accessToken, expiresIn }: AccessToken): void {
    this.accessToken = accessToken;
    this.accessExpiresAt = Date.now() + expiresIn * 1000;
  }

  private scheduleSessionEnd(expiresAt: number): void {
    this.clearSessionTimer();
    if (Number.isNaN(expiresAt)) {
      return;
    }
    const delay = Math.min(Math.max(expiresAt - Date.now(), 0), MAX_TIMEOUT_MS);
    this.sessionTimer = setTimeout(() => {
      this.sessionTimer = null;
      if (Date.now() >= expiresAt) {
        void this.expire();
      } else {
        this.scheduleSessionEnd(expiresAt);
      }
    }, delay);
  }

  private clearSessionTimer(): void {
    if (this.sessionTimer !== null) {
      clearTimeout(this.sessionTimer);
      this.sessionTimer = null;
    }
  }

  private clear(): void {
    this.clearSessionTimer();
    this.accessToken = null;
    this.accessExpiresAt = 0;
    this.profile.set(null);
  }

  private onLoginPage(): boolean {
    return this.router.url === '/login' || this.router.url.startsWith('/login?');
  }

  private returnUrlOfLoginPage(): string {
    return safeReturnUrl(this.router.parseUrl(this.router.url).queryParamMap.get('returnUrl'));
  }

  private goToLogin(reason: SignOutReason, keepReturnUrl: boolean): Promise<boolean> {
    const current = this.router.url;
    const returnUrl =
      keepReturnUrl && current !== '/' && !current.startsWith('/login') ? current : undefined;
    return this.router.navigate(['/login'], { queryParams: { reason, returnUrl } });
  }
}
