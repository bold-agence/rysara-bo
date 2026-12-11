import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { PermissionChange, PermissionGroup, bySize } from '../../core/users/permission-catalog';
import {
  LOCK_REASONS,
  PermissionActor,
  PermissionLock,
  permissionLock,
} from '../../core/users/permission-rules';

/** Case affichée : permission du catalogue, cochée ou non, grisée ou non. */
interface PickerOption {
  readonly code: string;
  readonly label: string;
  readonly id: string;
  readonly checked: boolean;
  readonly lock: PermissionLock;
}

/**
 * Cases des permissions, groupées par module (catalogue de l'API), les groupes rangés du plus
 * petit au plus grand (`bySize`) pour aligner les lignes de la grille. Une case est grisée quand
 * l'acteur ne peut ni la donner ni la retirer (miroir de assertCanGrant) : elle garde alors son
 * état. « Réservée au superadmin » s'affiche à côté de la case concernée ; pour les autres, une
 * note commune explique le gris.
 */
@Component({
  selector: 'ry-permission-picker',
  templateUrl: './permission-picker.component.html',
  styleUrl: './permission-picker.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.on-dark-picker]': 'onDark()' },
})
export class PermissionPickerComponent {
  readonly groups = input.required<readonly PermissionGroup[]>();
  readonly selected = input.required<ReadonlySet<string>>();
  readonly actor = input.required<PermissionActor>();
  /** Préfixe des identifiants (deux grilles peuvent coexister). */
  readonly idPrefix = input.required<string>();
  /** Toutes les cases bloquées (envoi en cours). */
  readonly disabled = input(false);
  readonly onDark = input(false);
  readonly legend = input('Permissions');
  /** Légende lue seulement par les lecteurs d'écran (la carte a déjà un titre). */
  readonly hideLegend = input(false);

  /** Case cochée ou décochée (le parent l'applique à sa sélection : applyChange). */
  readonly changed = output<PermissionChange>();

  protected readonly reasons = LOCK_REASONS;
  protected readonly noteId = computed(() => `${this.idPrefix()}-locked-note`);

  protected readonly view = computed(() => {
    const actor = this.actor();
    const selected = this.selected();
    return bySize(this.groups()).map((group) => ({
      module: group.module,
      title: group.title,
      options: group.permissions.map<PickerOption>((permission) => ({
        code: permission.code,
        label: permission.label,
        id: `${this.idPrefix()}-${permission.code.replace(/[^\w-]/g, '-')}`,
        checked: selected.has(permission.code),
        lock: permissionLock(actor, permission.code),
      })),
    }));
  });

  /** Vrai si une case est grisée faute de posséder la permission (note commune affichée). */
  protected readonly hasNotOwned = computed(() =>
    this.view().some((group) => group.options.some((option) => option.lock === 'not-owned')),
  );

  protected toggle(code: string, checked: boolean): void {
    this.changed.emit({ code, checked });
  }
}
