import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { map } from 'rxjs';
import { toApiError } from '../../core/http/api-error';
import { fieldErrorMessage } from '../../core/http/error-messages';
import { LeaveGuarded } from '../../core/navigation/unsaved-changes.guard';
import { SettingsApi } from '../../core/settings/settings-api';
import { AdminSettings } from '../../core/settings/settings.model';
import { ToastService } from '../../core/ui/toast.service';
import { ConfirmDialogComponent } from '../../shared/confirm-dialog/confirm-dialog.component';
import { PageHeaderComponent } from '../../shared/page-header/page-header.component';
import {
  FIELD_LABELS,
  HOTEL_FIELDS,
  Lang,
  SETTINGS_LIMITS,
  SettingsErrors,
  SettingsField,
  SettingsForm,
  SettingsView,
  TEMPLATE_FIELDS,
  TemplateField,
  changedFields,
  langOf,
  previewParts,
  sameEmail,
  settingsChanges,
  settingsRequest,
  toSettingsForm,
  validateSettings,
  variableLabel,
  viewFromParams,
  viewOf,
  viewToParams,
} from './settings-form';
import { FadeInDirective } from '../../shared/motion/fade-in.directive';
import { TabInkDirective } from '../../shared/motion/tab-ink.directive';
import { DetailSkeletonComponent } from '../../shared/skeleton/detail-skeleton.component';

/** Champ de l'e-mail où une variable est insérée : le dernier qui a eu le focus. */
type InsertTarget = 'subject' | 'letter';

/**
 * Écran « Paramètres » (absent du template, à son style ; choix validés) :
 * - deux onglets gardés dans l'adresse (`?vue=email`) : « Hôtel » (coordonnées, e-mail qui reçoit
 *   les notifications, horaires) et « E-mail de confirmation » (objet et lettre en français et en
 *   anglais, variables à insérer, aperçu en direct où chaque variable est montrée par son libellé) ;
 * - une barre « Enregistrer / Annuler » commune ; seuls les champs changés partent ;
 * - avant chaque enregistrement, un récapitulatif avant → après ; si l'e-mail de l'hôtel change,
 *   la nouvelle adresse est à retaper ;
 * - confirmation avant de quitter l'écran avec des modifications non enregistrées.
 */
@Component({
  selector: 'ry-settings-page',
  imports: [
    PageHeaderComponent,
    ConfirmDialogComponent,
    TabInkDirective,
    FadeInDirective,
    DetailSkeletonComponent,
  ],
  templateUrl: './settings-page.component.html',
  styleUrl: './settings-page.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'page' },
})
export class SettingsPageComponent implements LeaveGuarded {
  private readonly api = inject(SettingsApi);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly injector = inject(Injector);

  protected readonly view = toSignal(this.route.queryParams.pipe(map(viewFromParams)), {
    initialValue: 'hotel' as SettingsView,
  });

  protected readonly saved = signal<AdminSettings | null>(null);
  protected readonly form = signal<SettingsForm | null>(null);
  protected readonly loadError = signal<string | null>(null);
  protected readonly errors = signal<SettingsErrors>({});
  protected readonly saving = signal(false);
  /** Résultat du dernier enregistrement, dans la barre. */
  protected readonly notice = signal<string | null>(null);

  protected readonly lang = signal<Lang>('Fr');
  private readonly target = signal<InsertTarget>('letter');

  /** Récapitulatif ouvert avant l'envoi. */
  protected readonly reviewing = signal(false);
  protected readonly reviewError = signal<string | null>(null);
  protected readonly typedEmail = signal('');

  protected readonly leaving = signal(false);
  private leaveAnswer: ((leave: boolean) => void) | null = null;

  private readonly subjectInput = viewChild<ElementRef<HTMLInputElement>>('subjectInput');
  private readonly letterInput = viewChild<ElementRef<HTMLTextAreaElement>>('letterInput');

  protected readonly limits = SETTINGS_LIMITS;
  protected readonly labels = FIELD_LABELS;

  /** Champs de la carte « Coordonnées », avec leur aide. */
  protected readonly contactFields = [
    {
      field: 'name',
      type: 'text',
      max: SETTINGS_LIMITS.name,
      autocomplete: 'organization',
      hint: null,
    },
    {
      field: 'address',
      type: 'text',
      max: SETTINGS_LIMITS.address,
      autocomplete: 'street-address',
      hint: null,
    },
    {
      field: 'phone',
      type: 'tel',
      max: SETTINGS_LIMITS.phone,
      autocomplete: 'tel',
      hint: "Repris dans l'accusé de réception, les lettres de refus et les réponses aux messages.",
    },
    {
      field: 'whatsapp',
      type: 'tel',
      max: SETTINGS_LIMITS.phone,
      autocomplete: 'off',
      hint: 'Facultatif : vide, pas de WhatsApp.',
    },
  ] as const;

  protected readonly clean = computed(() => {
    const saved = this.saved();
    const form = this.form();
    return !saved || !form || changedFields(saved, form).length === 0;
  });

  protected readonly status = computed(() => {
    if (this.saving()) {
      return 'Enregistrement…';
    }
    return (
      this.notice() ?? (this.clean() ? 'Aucune modification' : 'Modifications non enregistrées')
    );
  });

  /** Onglets qui ont une erreur (point rouge). */
  protected readonly viewErrors = computed(() => {
    const fields = Object.keys(this.errors()) as SettingsField[];
    return {
      hotel: fields.some((field) => viewOf(field) === 'hotel'),
      email: fields.some((field) => viewOf(field) === 'email'),
    };
  });
  protected readonly langErrors = computed(() => {
    const fields = Object.keys(this.errors()).filter((field) =>
      (TEMPLATE_FIELDS as readonly string[]).includes(field),
    ) as TemplateField[];
    return {
      Fr: fields.some((field) => langOf(field) === 'Fr'),
      En: fields.some((field) => langOf(field) === 'En'),
    };
  });

  protected readonly subjectField = computed<TemplateField>(
    () => `confirmationSubject${this.lang()}`,
  );
  protected readonly letterField = computed<TemplateField>(
    () => `confirmationLetter${this.lang()}`,
  );

  /** Variables à insérer, avec leur libellé ; grisées dans l'objet si elles n'y sont pas permises. */
  protected readonly variables = computed(() => {
    const target = this.target();
    return (this.saved()?.variables ?? []).map((variable) => ({
      name: variable.name,
      code: `{${variable.name}}`,
      label: variableLabel(variable.name),
      disabled: target === 'subject' && !variable.inSubject,
    }));
  });
  protected readonly targetLabel = computed(() =>
    this.target() === 'subject' ? "dans l'objet" : 'dans la lettre',
  );

  protected readonly preview = computed(() => {
    const form = this.form();
    const variables = this.saved()?.variables ?? [];
    if (!form) {
      return null;
    }
    return {
      subject: previewParts(form[this.subjectField()], variables),
      letter: previewParts(form[this.letterField()], variables),
    };
  });

  protected readonly changes = computed(() => {
    const saved = this.saved();
    const form = this.form();
    return saved && form ? settingsChanges(saved, form) : [];
  });
  /** Nouvelle adresse de l'hôtel, si elle change. */
  protected readonly newEmail = computed(
    () => this.changes().find(({ field }) => field === 'email')?.after ?? null,
  );
  protected readonly emailConfirmed = computed(() => {
    const email = this.newEmail();
    return email === null || sameEmail(this.typedEmail(), email);
  });

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.loadError.set(null);
    try {
      const settings = await this.api.get();
      this.saved.set(settings);
      this.form.set(toSettingsForm(settings));
    } catch (error) {
      this.loadError.set(toApiError(error).message);
    }
  }

  protected show(view: SettingsView): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: viewToParams(view),
      queryParamsHandling: 'merge',
    });
  }

  protected fieldError(field: SettingsField): string | null {
    const code = this.errors()[field];
    return code ? fieldErrorMessage(code) : null;
  }

  protected set(field: SettingsField, event: Event): void {
    const value = (event.target as HTMLInputElement | HTMLTextAreaElement).value;
    this.form.update((form) => (form ? { ...form, [field]: value } : form));
    this.notice.set(null);
    if (this.errors()[field]) {
      this.errors.update((errors) =>
        Object.fromEntries(Object.entries(errors).filter(([key]) => key !== field)),
      );
    }
  }

  protected focusTarget(target: InsertTarget): void {
    this.target.set(target);
  }

  /** Insère `{nom}` à l'endroit du curseur du dernier champ utilisé (objet ou lettre). */
  protected insertVariable(name: string): void {
    const target = this.target();
    const element = (target === 'subject' ? this.subjectInput() : this.letterInput())
      ?.nativeElement;
    const field = target === 'subject' ? this.subjectField() : this.letterField();
    const value = this.form()?.[field] ?? '';
    const start = element?.selectionStart ?? value.length;
    const end = element?.selectionEnd ?? start;
    const code = `{${name}}`;
    this.form.update((form) =>
      form ? { ...form, [field]: value.slice(0, start) + code + value.slice(end) } : form,
    );
    this.notice.set(null);
    const caret = start + code.length;
    afterNextRender(
      () => {
        element?.focus();
        element?.setSelectionRange(caret, caret);
      },
      { injector: this.injector },
    );
  }

  // ── Enregistrer

  protected cancel(): void {
    const saved = this.saved();
    if (saved && !this.saving()) {
      this.form.set(toSettingsForm(saved));
      this.errors.set({});
      this.notice.set(null);
    }
  }

  /** Vérifie la saisie, puis ouvre le récapitulatif avant → après. */
  protected review(): void {
    const saved = this.saved();
    const form = this.form();
    if (!saved || !form || this.clean() || this.saving()) {
      return;
    }
    const errors = validateSettings(saved, form);
    if (Object.keys(errors).length) {
      this.showErrors(errors);
      this.notice.set('Corrigez les champs signalés.');
      return;
    }
    this.errors.set({});
    this.reviewError.set(null);
    this.typedEmail.set('');
    this.reviewing.set(true);
  }

  protected closeReview(): void {
    if (!this.saving()) {
      this.reviewing.set(false);
    }
  }

  protected async confirmSave(): Promise<void> {
    const saved = this.saved();
    const form = this.form();
    const request = saved && form ? settingsRequest(saved, form) : null;
    if (!request || this.saving() || !this.emailConfirmed()) {
      return;
    }
    this.saving.set(true);
    this.reviewError.set(null);
    try {
      const settings = await this.api.update(request);
      // Pendant l'envoi la saisie est bloquée : le formulaire est encore celui envoyé.
      this.saved.set(settings);
      this.form.set(toSettingsForm(settings));
      this.reviewing.set(false);
      this.notice.set(null);
      this.toast.show('Paramètres enregistrés');
    } catch (error) {
      const apiError = toApiError(error);
      const fields = Object.keys(apiError.fields);
      if (fields.length) {
        this.reviewing.set(false);
        this.showErrors(apiError.fields as SettingsErrors);
        this.notice.set('Rien n’a été enregistré : corrigez les champs signalés.');
      } else {
        this.reviewError.set(apiError.message);
      }
    } finally {
      this.saving.set(false);
    }
  }

  /** Affiche les erreurs et ouvre l'onglet (et la langue) de la première. */
  private showErrors(errors: SettingsErrors): void {
    this.errors.set(errors);
    const fields = [...HOTEL_FIELDS, ...TEMPLATE_FIELDS].filter((field) => errors[field]);
    const first = fields[0];
    if (!first) {
      return;
    }
    const view = viewOf(first);
    if (view !== this.view()) {
      this.show(view);
    }
    if (view === 'email') {
      const current = this.lang();
      const langs = fields
        .filter((field): field is TemplateField => viewOf(field) === 'email')
        .map(langOf);
      if (!langs.includes(current)) {
        this.lang.set(langs[0] ?? current);
      }
    }
  }

  // ── Quitter l'écran

  canLeave(): boolean | Promise<boolean> {
    if (this.clean()) {
      return true;
    }
    this.leaveAnswer?.(false);
    this.leaving.set(true);
    return new Promise<boolean>((resolve) => (this.leaveAnswer = resolve));
  }

  protected answerLeave(leave: boolean): void {
    this.leaving.set(false);
    this.leaveAnswer?.(leave);
    this.leaveAnswer = null;
  }
}
