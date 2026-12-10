import { Observable, firstValueFrom } from 'rxjs';
import { toApiError } from './api-error';

/** Envoie une requête et renvoie sa réponse ; rejette toujours une ApiError. */
export async function send<T>(request: Observable<T>): Promise<T> {
  try {
    return await firstValueFrom(request);
  } catch (error) {
    throw toApiError(error);
  }
}
