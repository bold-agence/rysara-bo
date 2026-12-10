import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';

/**
 * Cadre des pages sans session (connexion, mot de passe oublié, nouveau mot de passe, invitation) :
 * l'écran partagé de la connexion du template, bandeau noir à gauche (en haut sur téléphone) et
 * formulaire à droite.
 */
@Component({
  selector: 'ry-auth-layout',
  imports: [RouterOutlet],
  templateUrl: './auth-layout.component.html',
  styleUrl: './auth-layout.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AuthLayoutComponent {}
