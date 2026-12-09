import { Component, computed, effect, ElementRef, inject, input, output, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CalendarDay, DayCategory, PresenceEditor, Season } from '../../../models/calendar.models';
import { AUTH_SERVICE } from '../../../services/auth.service';
import { CalendarService } from '../../../services/calendar.service';
import { deriveSeasonFromDate } from '../../../utils/date-helpers';

const CATEGORY_OPTIONS: readonly DayCategory[] = [
  'None',
  'Holiday',
  'Retail moment',
  'Campaign ideas',
  'Trade Show / Event',
];

const SEASON_OPTIONS: readonly Season[] = ['Winter', 'Spring', 'Summer', 'Fall'];

@Component({
  selector: 'app-overview-section',
  standalone: true,
  imports: [FormsModule],
  template: `
    <section
      #sectionRoot
      class="rounded-xl border border-slate-200 bg-white shadow-sm"
      (focusin)="onSectionFocusIn()"
      (focusout)="onSectionFocusOut($event)"
    >
      <div class="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
        <div class="flex items-center gap-2.5">
          <span class="flex h-7 w-7 items-center justify-center rounded-lg bg-[#2A3B45]/10 text-[#2A3B45]">
            <svg class="h-4 w-4" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
              <path
                fill-rule="evenodd"
                d="M6 2a1 1 0 00-1 1v1H4a2 2 0 00-2 2v10a2 2 0 002 2h12a2 2 0 002-2V6a2 2 0 00-2-2h-1V3a1 1 0 10-2 0v1H7V3a1 1 0 00-1-1zm0 5a1 1 0 000 2h8a1 1 0 100-2H6z"
                clip-rule="evenodd"
              />
            </svg>
          </span>
          <div>
            <h2 class="text-sm font-semibold text-slate-900">Public Day Overview</h2>
            <p class="text-xs text-slate-500">Calendar title, category, season, and key event badge</p>
          </div>
        </div>

        @if (isDirty()) {
          <span class="rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-medium text-amber-800 border border-amber-200">
            Unsaved changes
          </span>
        }
      </div>

      @if (lockedBy(); as locker) {
        <div class="mx-5 mt-4 flex items-center gap-2.5 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
          <span
            class="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white"
            [style.backgroundColor]="locker.color"
          >
            {{ locker.initials }}
          </span>
          <span>
            <strong>{{ locker.name }}</strong> is currently editing Day Overview. Controls are locked until they finish.
          </span>
        </div>
      }

      @if (conflictError()) {
        <div class="mx-5 mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-900">
          <span>{{ conflictError() }}</span>
          <div class="flex items-center gap-2">
            <button
              type="button"
              class="rounded-md border border-slate-300 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-100"
              [disabled]="isSaving()"
              (click)="onReload()"
            >
              Reload
            </button>
            <button
              type="button"
              class="rounded-md bg-rose-700 px-2.5 py-1 font-medium text-white hover:bg-rose-800 disabled:opacity-50"
              [disabled]="!effectiveEditable() || isSaving()"
              (click)="onSave(true)"
            >
              Overwrite
            </button>
          </div>
        </div>
      }

      <div class="grid gap-4 p-5 sm:grid-cols-2">
        <div>
          <label for="overview-title" class="block text-xs font-medium text-slate-700">
            Public Calendar Title
          </label>
          <input
            id="overview-title"
            type="text"
            class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#2A3B45] focus:outline-none focus:ring-1 focus:ring-[#2A3B45] disabled:bg-slate-100 disabled:text-slate-500"
            placeholder="e.g., Spring Collection Launch"
            [ngModel]="title()"
            (ngModelChange)="onFieldChange(title, $event)"
            [disabled]="!effectiveEditable() || isSaving()"
          />
        </div>

        <div>
          <label for="overview-subtitle" class="block text-xs font-medium text-slate-700">
            Optional Subtitle / Sub-note
          </label>
          <input
            id="overview-subtitle"
            type="text"
            class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#2A3B45] focus:outline-none focus:ring-1 focus:ring-[#2A3B45] disabled:bg-slate-100 disabled:text-slate-500"
            placeholder="e.g., (Loafers/suede 1–31 Mar)"
            [ngModel]="subtitle()"
            (ngModelChange)="onFieldChange(subtitle, $event)"
            [disabled]="!effectiveEditable() || isSaving()"
          />
        </div>

        <div>
          <label for="overview-category" class="block text-xs font-medium text-slate-700">
            Category
          </label>
          <select
            id="overview-category"
            class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#2A3B45] focus:outline-none focus:ring-1 focus:ring-[#2A3B45] disabled:bg-slate-100 disabled:text-slate-500"
            [ngModel]="category()"
            (ngModelChange)="onFieldChange(category, $event)"
            [disabled]="!effectiveEditable() || isSaving()"
          >
            @for (option of categoryOptions; track option) {
              <option [value]="option">{{ option }}</option>
            }
          </select>
        </div>

        <div>
          <div class="flex items-center justify-between">
            <label for="overview-season" class="block text-xs font-medium text-slate-700">
              Season
            </label>
            <button
              type="button"
              class="text-[11px] font-medium text-[#2A3B45] underline-offset-2 hover:underline disabled:text-slate-400 disabled:no-underline"
              [disabled]="!effectiveEditable() || isSaving() || season() === autoSeason()"
              (click)="resetSeasonToAuto()"
            >
              Reset to auto ({{ autoSeason() }})
            </button>
          </div>
          <select
            id="overview-season"
            class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#2A3B45] focus:outline-none focus:ring-1 focus:ring-[#2A3B45] disabled:bg-slate-100 disabled:text-slate-500"
            [ngModel]="season()"
            (ngModelChange)="onFieldChange(season, $event)"
            [disabled]="!effectiveEditable() || isSaving()"
          >
            @for (option of seasonOptions; track option) {
              <option [value]="option">{{ option }}</option>
            }
          </select>
        </div>

        <div class="sm:col-span-2 flex flex-wrap items-center gap-6 pt-1">
          <label class="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              class="h-4 w-4 rounded border-slate-300 text-[#2A3B45] focus:ring-[#2A3B45] disabled:opacity-50"
              [ngModel]="isKeyEvent()"
              (ngModelChange)="onFieldChange(isKeyEvent, $event)"
              [disabled]="!effectiveEditable() || isSaving()"
            />
            <span class="font-medium">Key Event</span>
            <span class="text-xs text-slate-500">(highlights in Major Retail Events filter)</span>
          </label>
        </div>
      </div>

      <div class="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-slate-50/70 px-5 py-3 rounded-b-xl">
        <div class="min-h-[1.25rem] text-xs">
          @if (errorMessage()) {
            <span class="font-medium text-rose-600">{{ errorMessage() }}</span>
          } @else if (successMessage()) {
            <span class="font-medium text-emerald-700">{{ successMessage() }}</span>
          }
        </div>

        <button
          type="button"
          class="inline-flex items-center gap-2 rounded-lg bg-[#2A3B45] px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-[#22313A] disabled:cursor-not-allowed disabled:opacity-50"
          [disabled]="!effectiveEditable() || !isDirty() || isSaving()"
          (click)="onSave(false)"
        >
          @if (isSaving()) {
            <span>Saving...</span>
          } @else {
            <span>Save Overview</span>
          }
        </button>
      </div>
    </section>
  `,
})
export class OverviewSectionComponent {
  private readonly calendarService = inject(CalendarService);
  private readonly authService = inject(AUTH_SERVICE);

  readonly sectionRoot = viewChild<ElementRef<HTMLElement>>('sectionRoot');

  readonly dateStr = input.required<string>();
  readonly day = input<CalendarDay | undefined>(undefined);
  readonly canEdit = input.required<boolean>();
  readonly lockedBy = input<PresenceEditor | null>(null);

  readonly editingFocus = output<boolean>();
  readonly saved = output<void>();

  readonly categoryOptions = CATEGORY_OPTIONS;
  readonly seasonOptions = SEASON_OPTIONS;

  readonly title = signal<string>('');
  readonly subtitle = signal<string>('');
  readonly category = signal<DayCategory>('None');
  readonly season = signal<Season>('Winter');
  readonly isSeasonStart = signal<boolean>(false);
  readonly isKeyEvent = signal<boolean>(false);

  readonly isDirty = signal<boolean>(false);
  readonly isSaving = signal<boolean>(false);
  readonly errorMessage = signal<string | null>(null);
  readonly successMessage = signal<string | null>(null);
  readonly conflictError = signal<string | null>(null);

  private readonly expectedUpdatedAt = signal<string | null>(null);
  private syncedDate = '';
  private hydratedBaseline = '';

  readonly autoSeason = computed<Season>(() => deriveSeasonFromDate(this.dateStr()));
  readonly effectiveEditable = computed<boolean>(() => this.canEdit() && this.lockedBy() === null);

  constructor() {
    effect(() => {
      const currentDate = this.dateStr();
      const dayData = this.day();
      if (currentDate !== this.syncedDate || !this.isDirty()) {
        this.hydrateFromDay(currentDate, dayData);
        return;
      }

      if (
        this.expectedUpdatedAt() === null &&
        dayData?.updated_at &&
        dayData.title === null &&
        dayData.subtitle === null &&
        dayData.category === 'None' &&
        !dayData.is_season_start &&
        !dayData.is_key_event &&
        (dayData.updated_by == null ||
          dayData.updated_by === this.authService.currentUser()?.name)
      ) {
        this.expectedUpdatedAt.set(dayData.updated_at);
      }
    });
  }

  onSectionFocusIn(): void {
    if (this.effectiveEditable()) {
      this.editingFocus.emit(true);
    }
  }

  onSectionFocusOut(event: FocusEvent): void {
    const rootEl = this.sectionRoot()?.nativeElement;
    const nextTarget = event.relatedTarget as Node | null;
    if (rootEl && nextTarget && rootEl.contains(nextTarget)) {
      return;
    }
    if (!this.isDirty()) {
      this.editingFocus.emit(false);
    }
  }

  onFieldChange<T>(target: { set(v: T): void }, value: T): void {
    if (!this.effectiveEditable() || this.isSaving()) {
      return;
    }
    target.set(value);
    this.syncDirtyState();
  }

  resetSeasonToAuto(): void {
    if (!this.effectiveEditable() || this.isSaving()) {
      return;
    }
    this.season.set(this.autoSeason());
    this.syncDirtyState();
  }

  async onReload(): Promise<void> {
    this.errorMessage.set(null);
    this.conflictError.set(null);
    this.isDirty.set(false);
    await this.calendarService.loadDayDetail(this.dateStr());
    this.hydrateFromDay(this.dateStr(), this.day());
    this.editingFocus.emit(false);
  }

  async onSave(forceOverwrite = false): Promise<boolean> {
    if (!this.effectiveEditable() || !this.isDirty() || this.isSaving()) {
      return false;
    }

    this.isSaving.set(true);
    this.errorMessage.set(null);
    this.successMessage.set(null);
    this.conflictError.set(null);

    try {
      const result = await this.calendarService.saveDayOverview(
        this.dateStr(),
        {
          title: this.title().trim() || null,
          subtitle: this.subtitle().trim() || null,
          category: this.category(),
          season: this.season(),
          is_season_start: this.isSeasonStart(),
          is_key_event: this.isKeyEvent(),
        },
        this.expectedUpdatedAt(),
        forceOverwrite,
      );

      if (!result.ok) {
        if (result.conflict) {
          this.conflictError.set(
            result.error ?? 'Day overview was modified by another editor. Reload or overwrite.',
          );
        } else {
          this.errorMessage.set(result.error ?? 'Failed to save day overview.');
        }
        return false;
      }

      if (result.data) {
        this.hydrateFromDay(this.dateStr(), result.data);
      } else {
        this.hydratedBaseline = this.buildDraftSnapshot();
        this.isDirty.set(false);
      }

      this.successMessage.set('Day overview saved.');
      this.editingFocus.emit(false);
      this.saved.emit();
      return true;
    } catch (error) {
      this.errorMessage.set(
        error instanceof Error ? error.message : 'Failed to save day overview.',
      );
      return false;
    } finally {
      this.isSaving.set(false);
    }
  }

  private hydrateFromDay(dateStr: string, dayData: CalendarDay | undefined): void {
    this.syncedDate = dateStr;
    this.title.set(dayData?.title ?? '');
    this.subtitle.set(dayData?.subtitle ?? '');
    this.category.set(dayData?.category ?? 'None');
    this.season.set(dayData?.season ?? deriveSeasonFromDate(dateStr));
    this.isSeasonStart.set(dayData?.is_season_start ?? false);
    this.isKeyEvent.set(dayData?.is_key_event ?? false);
    this.expectedUpdatedAt.set(dayData?.updated_at ?? null);
    this.hydratedBaseline = this.buildDraftSnapshot();
    this.isDirty.set(false);
    this.conflictError.set(null);
    this.errorMessage.set(null);
  }

  private buildDraftSnapshot(): string {
    return JSON.stringify({
      title: this.title(),
      subtitle: this.subtitle(),
      category: this.category(),
      season: this.season(),
      is_season_start: this.isSeasonStart(),
      is_key_event: this.isKeyEvent(),
    });
  }

  private syncDirtyState(): void {
    const dirty = this.buildDraftSnapshot() !== this.hydratedBaseline;
    this.isDirty.set(dirty);
    this.errorMessage.set(null);
    this.successMessage.set(null);
    if (dirty && this.effectiveEditable()) {
      this.editingFocus.emit(true);
    }
  }
}
