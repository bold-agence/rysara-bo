import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { send } from '../http/send';
import { AdminSettings, UpdateSettingsRequest } from './settings.model';

/**
 * Appels de l'API pour les paramètres de l'hôtel (`/admin/settings`, settings.manage). Toutes les
 * méthodes rejettent une ApiError.
 */
@Injectable({ providedIn: 'root' })
export class SettingsApi {
  private readonly http = inject(HttpClient);

  get(): Promise<AdminSettings> {
    return send(this.http.get<AdminSettings>('/admin/settings'));
  }

  /** N'envoyer que les champs changés ; renvoie les paramètres enregistrés. */
  update(request: UpdateSettingsRequest): Promise<AdminSettings> {
    return send(this.http.patch<AdminSettings>('/admin/settings', request));
  }
}
