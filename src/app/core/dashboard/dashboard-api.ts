import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { send } from '../http/send';
import { Dashboard } from './dashboard.model';

/** Appel de l'API pour le tableau de bord (dashboard.view). Rejette une ApiError. */
@Injectable({ providedIn: 'root' })
export class DashboardApi {
  private readonly http = inject(HttpClient);

  get(): Promise<Dashboard> {
    return send(this.http.get<Dashboard>('/admin/dashboard'));
  }
}
