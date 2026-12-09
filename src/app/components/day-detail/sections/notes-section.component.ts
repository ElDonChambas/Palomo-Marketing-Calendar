import {
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DayNote, PresenceEditor } from '../../../models/calendar.models';
import { AUTH_SERVICE } from '../../../services/auth.service';
import { CalendarService } from '../../../services/calendar.service';
import { computeSnapshotFingerprint } from '../../../utils/date-helpers';

@Component({
  selector: 'app-notes-section',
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
          <span class="flex h-7 w-7 items-center justify-center rounded-lg bg-purple-100 text-purple-800">
            <svg class="h-4 w-4" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
              <path
                fill-rule="evenodd"
                d="M4 4a2 2 0 012-2h4.586A2 2 0 0112 2.586L15.414 6A2 2 0 0116 7.414V16a2 2 0 01-2 2H6a2 2 0 01-2-2V4zm2 6a1 1 0 011-1h6a1 1 0 110 2H7a1 1 0 01-1-1zm1 3a1 1 0 100 2h6a1 1 0 100-2H7z"
                clip-rule="evenodd"
              />
            </svg>
          </span>
          <div>
            <h2 class="text-sm font-semibold text-slate-900">Notes & Action Log</h2>
            <p class="text-xs text-slate-500">
              Internal team reminders, checklists, and cross-functional handoff notes
            </p>
          </div>
        </div>

        <div class="flex items-center gap-2">
          @if (isDirty()) {
            <span class="rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-medium text-amber-800 border border-amber-200">
              Unsaved changes
            </span>
          }
          <button
            type="button"
            class="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
            [disabled]="!effectiveEditable() || isSaving()"
            (click)="addNote()"
          >
            + Add Note
          </button>
        </div>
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
            <strong>{{ locker.name }}</strong> is currently editing Notes. Controls are locked until they finish.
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

      <div class="p-5">
        @if (draftNotes().length === 0) {
          <div class="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-6 text-center">
            <p class="text-sm font-medium text-slate-700">No notes added for this day yet</p>
            <p class="mt-1 text-xs text-slate-500">
              Click "+ Add Note" to leave a note for Design, Marketing, or Trade Operations.
            </p>
          </div>
        } @else {
          <div class="space-y-3">
            @for (note of draftNotes(); track note.id; let idx = $index) {
              <div class="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-3">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <div class="flex items-center gap-2 text-xs text-slate-500">
                    <span class="font-semibold text-slate-800">{{ note.author_name }}</span>
                    <span>·</span>
                    <time [attr.datetime]="note.created_at">{{ formatTimestamp(note.created_at) }}</time>
                  </div>

                  <button
                    type="button"
                    class="rounded-md px-2 py-1 text-xs font-medium text-rose-700 transition hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-40"
                    [disabled]="!effectiveEditable() || isSaving()"
                    (click)="removeNote(note.id)"
                  >
                    Delete Note
                  </button>
                </div>

                <div>
                  <label
                    [for]="'note-title-' + note.id"
                    class="block text-xs font-medium text-slate-700"
                  >
                    Note Title
                  </label>
                  <input
                    [id]="'note-title-' + note.id"
                    type="text"
                    class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#2A3B45] focus:outline-none focus:ring-1 focus:ring-[#2A3B45] disabled:bg-slate-100 disabled:text-slate-500"
                    placeholder="e.g., Asset handoff deadline"
                    [ngModel]="note.title"
                    (ngModelChange)="updateNoteField(note.id, 'title', $event)"
                    [disabled]="!effectiveEditable() || isSaving()"
                  />
                </div>

                <div>
                  <label
                    [for]="'note-content-' + note.id"
                    class="block text-xs font-medium text-slate-700"
                  >
                    Content
                  </label>
                  <textarea
                    [id]="'note-content-' + note.id"
                    rows="3"
                    class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#2A3B45] focus:outline-none focus:ring-1 focus:ring-[#2A3B45] disabled:bg-slate-100 disabled:text-slate-500"
                    placeholder="Write action items, approvals, or reminders..."
                    [ngModel]="note.content"
                    (ngModelChange)="updateNoteField(note.id, 'content', $event)"
                    [disabled]="!effectiveEditable() || isSaving()"
                  ></textarea>
                </div>
              </div>
            }
          </div>
        }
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
            <span>Save Notes</span>
          }
        </button>
      </div>
    </section>
  `,
})
export class NotesSectionComponent {
  private readonly calendarService = inject(CalendarService);
  private readonly authService = inject(AUTH_SERVICE);

  readonly sectionRoot = viewChild<ElementRef<HTMLElement>>('sectionRoot');

  readonly dateStr = input.required<string>();
  readonly notes = input<DayNote[]>([]);
  readonly canEdit = input.required<boolean>();
  readonly lockedBy = input<PresenceEditor | null>(null);

  readonly editingFocus = output<boolean>();
  readonly saved = output<void>();

  readonly draftNotes = signal<DayNote[]>([]);
  readonly isDirty = signal<boolean>(false);
  readonly isSaving = signal<boolean>(false);
  readonly errorMessage = signal<string | null>(null);
  readonly successMessage = signal<string | null>(null);
  readonly conflictError = signal<string | null>(null);

  private expectedSnapshot = '';
  private hydratedBaseline = '';
  private syncedDate = '';

  readonly effectiveEditable = computed<boolean>(() => this.canEdit() && this.lockedBy() === null);

  constructor() {
    effect(() => {
      const currentDate = this.dateStr();
      const incoming = this.notes();
      if (currentDate !== this.syncedDate || !this.isDirty()) {
        this.hydrateFromNotes(currentDate, incoming);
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

  addNote(): void {
    if (!this.effectiveEditable() || this.isSaving()) {
      return;
    }
    const user = this.authService.currentUser();
    const newNote: DayNote = {
      id: this.generateUuid(),
      day_date: this.dateStr(),
      sort_order: this.draftNotes().length,
      title: '',
      content: '',
      author_name: user?.name ?? 'Team Member',
      author_email: user?.email ?? '',
      created_at: new Date().toISOString(),
    };
    this.draftNotes.update((list) => [...list, newNote]);
    this.markDirty();
  }

  removeNote(noteId: string): void {
    if (!this.effectiveEditable() || this.isSaving()) {
      return;
    }
    this.draftNotes.update((list) =>
      list
        .filter((n) => n.id !== noteId)
        .map((n, idx) => ({ ...n, sort_order: idx })),
    );
    this.markDirty();
  }

  updateNoteField(noteId: string, field: 'title' | 'content', value: string): void {
    if (!this.effectiveEditable() || this.isSaving()) {
      return;
    }
    this.draftNotes.update((list) =>
      list.map((n) => (n.id === noteId ? { ...n, [field]: value } : n)),
    );
    this.markDirty();
  }

  async onReload(): Promise<void> {
    this.errorMessage.set(null);
    this.conflictError.set(null);
    this.isDirty.set(false);
    await this.calendarService.loadDayDetail(this.dateStr());
    this.hydrateFromNotes(this.dateStr(), this.notes());
    this.editingFocus.emit(false);
  }

  async onSave(forceOverwrite = false): Promise<boolean> {
    if (!this.effectiveEditable() || !this.isDirty() || this.isSaving()) {
      return false;
    }

    this.errorMessage.set(null);
    this.successMessage.set(null);
    this.conflictError.set(null);
    this.isSaving.set(true);

    try {
      const notesToPersist = this.draftNotes()
        .filter((n) => n.title.trim().length > 0 || n.content.trim().length > 0)
        .map((n, idx) => ({
          ...n,
          day_date: this.dateStr(),
          sort_order: idx,
          title: n.title.trim(),
          content: n.content,
        }));

      const result = await this.calendarService.saveDayNotes(
        this.dateStr(),
        notesToPersist,
        this.expectedSnapshot,
        forceOverwrite,
      );

      if (!result.ok) {
        if (result.conflict) {
          this.conflictError.set(
            result.error ?? 'Notes were updated by another editor. Reload or overwrite.',
          );
        } else {
          this.errorMessage.set(result.error ?? 'Failed to save notes.');
        }
        return false;
      }

      this.hydrateFromNotes(this.dateStr(), result.data ?? []);
      this.successMessage.set('Notes saved.');
      this.editingFocus.emit(false);
      this.saved.emit();
      return true;
    } catch (error) {
      this.errorMessage.set(error instanceof Error ? error.message : 'Failed to save notes.');
      return false;
    } finally {
      this.isSaving.set(false);
    }
  }

  formatTimestamp(iso: string): string {
    const parsed = new Date(iso);
    if (Number.isNaN(parsed.getTime())) {
      return iso;
    }
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(parsed);
  }

  private hydrateFromNotes(dateStr: string, incoming: DayNote[]): void {
    this.syncedDate = dateStr;
    this.expectedSnapshot = computeSnapshotFingerprint(incoming);
    this.draftNotes.set(
      incoming.map((n, idx) => ({
        ...n,
        sort_order: idx,
      })),
    );
    this.hydratedBaseline = this.buildDraftSnapshot();
    this.isDirty.set(false);
    this.conflictError.set(null);
    this.errorMessage.set(null);
  }

  private buildDraftSnapshot(): string {
    return JSON.stringify(
      this.draftNotes().map((n, idx) => ({
        id: n.id,
        day_date: n.day_date,
        sort_order: idx,
        title: n.title,
        content: n.content,
        author_name: n.author_name,
        author_email: n.author_email,
        created_at: n.created_at,
      })),
    );
  }

  private markDirty(): void {
    const dirty = this.buildDraftSnapshot() !== this.hydratedBaseline;
    this.isDirty.set(dirty);
    this.errorMessage.set(null);
    this.successMessage.set(null);
    if (dirty && this.effectiveEditable()) {
      this.editingFocus.emit(true);
    }
  }

  private generateUuid(): string {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
      const r = Math.floor(Math.random() * 16);
      const v = ch === 'x' ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });
  }
}
