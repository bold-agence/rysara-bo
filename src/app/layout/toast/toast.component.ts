import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ToastService } from '../../core/ui/toast.service';

/**
 * Message de confirmation du template (bandeau noir en bas de l'écran). Le texte est aussi annoncé
 * aux lecteurs d'écran par une zone `role="status"` toujours présente.
 */
@Component({
  selector: 'ry-toast',
  templateUrl: './toast.component.html',
  styleUrl: './toast.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ToastComponent {
  protected readonly toast = inject(ToastService);
}
