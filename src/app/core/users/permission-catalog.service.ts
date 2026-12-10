import { Injectable, inject } from '@angular/core';
import { PermissionCatalog, toCatalog } from './permission-catalog';
import { UsersApi } from './users-api';

/**
 * Catalogue des permissions (`GET /admin/permissions`), chargé une fois puis gardé en mémoire.
 * Un échec n'est pas gardé : l'appel suivant redemande à l'API.
 */
@Injectable({ providedIn: 'root' })
export class PermissionCatalogService {
  private readonly api = inject(UsersApi);
  private pending: Promise<PermissionCatalog> | null = null;

  /** Rejette une ApiError si l'API n'a pas répondu. */
  load(): Promise<PermissionCatalog> {
    this.pending ??= this.api.permissions().then(toCatalog, (error: unknown) => {
      this.pending = null;
      throw error;
    });
    return this.pending;
  }
}
