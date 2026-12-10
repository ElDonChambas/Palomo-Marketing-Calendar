import {
  Component,
  computed,
  effect,
  ElementRef,
  HostListener,
  inject,
  input,
  OnDestroy,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  ApprovalFields,
  CompressedImageResult,
  Newsletter,
  PresenceEditor,
} from '../../../models/calendar.models';
import { CalendarService } from '../../../services/calendar.service';
import {
  createLocalPreviewUrl,
  ImageCompressionService,
  revokeLocalPreviewUrl,
} from '../../../services/image-compression.service';
import {
  DEFAULT_APPROVAL_FIELDS,
  normalizeApprovalFields,
} from '../../../utils/approval-helpers';
import { isValidCloudFolderLocation } from '../../../utils/date-helpers';
import { ApprovalStatusBarComponent } from './approval-status-bar.component';

@Component({
  selector: 'app-newsletter-section',
  standalone: true,
  imports: [FormsModule, ApprovalStatusBarComponent],
  template: `
    <section
      #sectionRoot
      class="rounded-xl border border-slate-200 bg-white shadow-sm"
      (focusin)="onSectionFocusIn()"
      (focusout)="onSectionFocusOut($event)"
    >
      <div class="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
        <div class="flex items-center gap-2.5">
          <span class="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-100 text-emerald-800">
            <svg class="h-4 w-4" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
              <path d="M2.003 5.884L10 9.882l7.997-3.998A2 2 0 0016 4H4a2 2 0 00-1.997 1.884z" />
              <path d="M18 8.118l-8 4-8-4V14a2 2 0 002 2h12a2 2 0 002-2V8.118z" />
            </svg>
          </span>
          <div>
            <h2 class="text-sm font-semibold text-slate-900">Newsletter</h2>
            <p class="text-xs text-slate-500">
              Email subject, preview text, copy, and full-length preview image (click preview to zoom)
            </p>
          </div>
        </div>

        <div class="flex items-center gap-2">
          @if (isDirty()) {
            <span class="rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-medium text-amber-800 border border-amber-200">
              Unsaved changes
            </span>
          }
          @if (effectiveEditable() && hasAnyContent()) {
            <button
              type="button"
              class="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
              [disabled]="!effectiveEditable() || isSaving()"
              (click)="clearAllFields()"
            >
              Clear Newsletter
            </button>
          }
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
            <strong>{{ locker.name }}</strong> is currently editing Newsletter. Controls are locked until they finish.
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

      <div class="px-5 pt-5">
        <app-approval-status-bar
          [controlId]="'nl-' + dateStr()"
          [value]="approvalState()"
          [disabled]="!effectiveEditable() || isSaving()"
          (valueChange)="onApprovalChange($event)"
        />
      </div>

      <div class="grid gap-5 p-5 lg:grid-cols-3">
        <div class="space-y-4 lg:col-span-2">
          <div>
            <label for="nl-subject" class="block text-xs font-medium text-slate-700">
              Subject Line
            </label>
            <input
              id="nl-subject"
              type="text"
              class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#2A3B45] focus:outline-none focus:ring-1 focus:ring-[#2A3B45] disabled:bg-slate-100 disabled:text-slate-500"
              placeholder="e.g., Introducing the Spring 2027 Suede Collection"
              [ngModel]="subjectLine()"
              (ngModelChange)="onFieldChange(subjectLine, $event)"
              [disabled]="!effectiveEditable() || isSaving()"
            />
          </div>

          <div>
            <label for="nl-preview-text" class="block text-xs font-medium text-slate-700">
              Preview Text
            </label>
            <input
              id="nl-preview-text"
              type="text"
              class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#2A3B45] focus:outline-none focus:ring-1 focus:ring-[#2A3B45] disabled:bg-slate-100 disabled:text-slate-500"
              placeholder="Short inbox preheader snippet..."
              [ngModel]="previewText()"
              (ngModelChange)="onFieldChange(previewText, $event)"
              [disabled]="!effectiveEditable() || isSaving()"
            />
          </div>

          <div>
            <label for="nl-cloud-url" class="block text-xs font-medium text-slate-700">
              Cloud Folder URL (Google Drive / Dropbox / OneDrive / L:\\DesignDuramas)
              @if (hasAnyContent()) {
                <span class="text-rose-600">*</span>
              }
            </label>
            <input
              id="nl-cloud-url"
              type="text"
              class="mt-1 w-full rounded-lg border bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#2A3B45] focus:outline-none focus:ring-1 focus:ring-[#2A3B45] disabled:bg-slate-100 disabled:text-slate-500"
              [class.border-rose-400]="hasUrlError()"
              [class.border-slate-300]="!hasUrlError()"
              placeholder="https://drive.google.com/... or L:\\DesignDuramas"
              [ngModel]="cloudFolderUrl()"
              (ngModelChange)="onFieldChange(cloudFolderUrl, $event)"
              [disabled]="!effectiveEditable() || isSaving()"
            />
            @if (hasUrlError()) {
              <p class="mt-1 text-xs font-medium text-rose-600">
                A valid Cloud Folder URL or network drive path is required whenever newsletter content or preview image is present.
              </p>
            }
          </div>

          <div>
            <label for="nl-copy" class="block text-xs font-medium text-slate-700">
              Full Newsletter Copy
            </label>
            <textarea
              id="nl-copy"
              rows="6"
              class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#2A3B45] focus:outline-none focus:ring-1 focus:ring-[#2A3B45] disabled:bg-slate-100 disabled:text-slate-500"
              placeholder="Full email headline, editorial body copy, CTA button labels..."
              [ngModel]="fullCopy()"
              (ngModelChange)="onFieldChange(fullCopy, $event)"
              [disabled]="!effectiveEditable() || isSaving()"
            ></textarea>
          </div>
        </div>

        <!-- Full Newsletter Preview Image Column -->
        <div class="flex flex-col rounded-xl border border-slate-200 bg-slate-50/70 p-4">
          <div class="flex items-center justify-between gap-2">
            <h3 class="text-xs font-semibold uppercase tracking-wider text-slate-700">
              Preview Image
            </h3>
            @if (effectiveEditable()) {
              <label
                class="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 transition"
                [class.cursor-pointer]="!isSaving() && !isUploading()"
                [class.hover:bg-slate-100]="!isSaving() && !isUploading()"
                [class.opacity-50]="isSaving() || isUploading()"
                [class.cursor-not-allowed]="isSaving() || isUploading()"
              >
                <input
                  type="file"
                  accept="image/*"
                  class="sr-only"
                  [disabled]="!effectiveEditable() || isSaving() || isUploading()"
                  (change)="onUploadPreview($event)"
                />
                <span>{{ previewImageUrl() ? 'Replace Image' : '+ Upload Preview' }}</span>
              </label>
            }
          </div>

          @if (isUploading()) {
            <p class="mt-2 text-xs font-medium text-sky-700">
              Compressing WebP preview...
            </p>
          }

          @if (uploadError()) {
            <p class="mt-2 rounded-md border border-rose-200 bg-rose-50 px-2.5 py-2 text-xs text-rose-700">
              {{ uploadError() }}
            </p>
          }

          @if (previewImageUrl(); as imgUrl) {
            <div class="mt-3 flex-1 flex flex-col">
              <button
                type="button"
                class="group relative overflow-hidden rounded-lg border border-slate-200 bg-white text-left shadow-xs focus:outline-none focus:ring-2 focus:ring-[#2A3B45]"
                (click)="openLightbox()"
                title="Click to open full-screen zoom preview"
              >
                <img
                  [src]="imgUrl"
                  alt="Newsletter full preview"
                  class="max-h-72 w-full object-cover object-top transition group-hover:opacity-95"
                />
                <span class="absolute bottom-2 right-2 rounded-md bg-slate-900/80 px-2 py-1 text-[11px] font-medium text-white shadow">
                  Click to Zoom
                </span>
              </button>

              @if (previewCompressionInfo()) {
                <p class="mt-2 text-[11px] font-medium text-emerald-700">
                  {{ previewCompressionInfo() }}
                </p>
              }

              @if (effectiveEditable()) {
                <button
                  type="button"
                  class="mt-2 self-start text-xs font-medium text-rose-700 hover:underline disabled:cursor-not-allowed disabled:opacity-40"
                  [disabled]="!effectiveEditable() || isSaving()"
                  (click)="removePreviewImage()"
                >
                  Remove Preview Image
                </button>
              }
            </div>
          } @else {
            <div class="mt-3 flex flex-1 flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-white p-6 text-center min-h-[12rem]">
              <p class="text-xs font-medium text-slate-600">No newsletter preview uploaded</p>
              <p class="mt-1 text-[11px] text-slate-400">
                Upload a full email export image (.jpg, .png, .webp)
              </p>
            </div>
          }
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
            <span>Save Newsletter</span>
          }
        </button>
      </div>
    </section>

    <!-- Lightbox / Zoom Preview Modal -->
    @if (lightboxOpen() && previewImageUrl()) {
      <div
        class="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/85 p-4 sm:p-8"
        role="dialog"
        aria-modal="true"
        aria-label="Newsletter Preview Lightbox"
        (click)="closeLightbox()"
      >
        <div
          class="relative flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl bg-white shadow-2xl"
          (click)="$event.stopPropagation()"
        >
          <div class="flex shrink-0 items-center justify-between gap-3 border-b border-slate-200 bg-[#2A3B45] px-4 py-3 text-white">
            <span class="text-sm font-semibold truncate">
              {{ subjectLine().trim() || 'Newsletter Full Preview' }}
            </span>
            <button
              type="button"
              class="rounded-md p-1 text-slate-300 transition hover:bg-white/10 hover:text-white"
              aria-label="Close Zoom Preview"
              (click)="closeLightbox()"
            >
              <svg class="h-5 w-5" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                <path
                  fill-rule="evenodd"
                  d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z"
                  clip-rule="evenodd"
                />
              </svg>
            </button>
          </div>
          <div class="flex-1 overflow-y-auto bg-slate-100 p-4 palomo-scroll">
            <img
              [src]="previewImageUrl()!"
              alt="Zoomed newsletter preview"
              class="mx-auto max-w-full rounded-lg shadow"
            />
          </div>
        </div>
      </div>
    }
  `,
})
export class NewsletterSectionComponent implements OnDestroy {
  private readonly calendarService = inject(CalendarService);
  private readonly imageCompression = inject(ImageCompressionService);

  readonly sectionRoot = viewChild<ElementRef<HTMLElement>>('sectionRoot');

  readonly dateStr = input.required<string>();
  readonly newsletter = input<Newsletter | undefined>(undefined);
  readonly canEdit = input.required<boolean>();
  readonly lockedBy = input<PresenceEditor | null>(null);

  readonly editingFocus = output<boolean>();
  readonly saved = output<void>();

  readonly subjectLine = signal<string>('');
  readonly previewText = signal<string>('');
  readonly fullCopy = signal<string>('');
  readonly cloudFolderUrl = signal<string>('');
  readonly previewImageUrl = signal<string | null>(null);
  readonly previewStoragePath = signal<string | null>(null);
  readonly previewCompressionInfo = signal<string | null>(null);
  readonly approvalState = signal<ApprovalFields>({ ...DEFAULT_APPROVAL_FIELDS });

  readonly isDirty = signal<boolean>(false);
  readonly isSaving = signal<boolean>(false);
  readonly isUploading = signal<boolean>(false);
  readonly uploadError = signal<string | null>(null);
  readonly showValidationErrors = signal<boolean>(false);
  readonly errorMessage = signal<string | null>(null);
  readonly successMessage = signal<string | null>(null);
  readonly conflictError = signal<string | null>(null);
  readonly lightboxOpen = signal<boolean>(false);

  private expectedUpdatedAt: string | null = null;
  private hydratedBaseline = '';
  private syncedDate = '';
  private pendingDeletedStoragePaths: string[] = [];
  private pendingPreview: { compressed: CompressedImageResult; previewUrl: string } | null = null;

  readonly effectiveEditable = computed<boolean>(() => this.canEdit() && this.lockedBy() === null);

  readonly hasAnyContent = computed<boolean>(() => {
    return (
      this.subjectLine().trim().length > 0 ||
      this.previewText().trim().length > 0 ||
      this.fullCopy().trim().length > 0 ||
      (this.previewImageUrl()?.trim().length ?? 0) > 0 ||
      this.cloudFolderUrl().trim().length > 0
    );
  });

  readonly hasUrlError = computed<boolean>(() => {
    return (
      this.showValidationErrors() &&
      this.hasAnyContent() &&
      !isValidCloudFolderLocation(this.cloudFolderUrl())
    );
  });

  constructor() {
    effect(() => {
      const currentDate = this.dateStr();
      const incoming = this.newsletter();
      if (currentDate !== this.syncedDate || !this.isDirty()) {
        if (currentDate !== this.syncedDate) {
          this.revokePendingPreview();
          this.pendingDeletedStoragePaths = [];
        }
        this.hydrateFromNewsletter(currentDate, incoming);
      }
    });
  }

  ngOnDestroy(): void {
    this.revokePendingPreview();
  }

  @HostListener('document:keydown.escape')
  onEscapeKey(): void {
    if (this.lightboxOpen()) {
      this.closeLightbox();
    }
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

  onFieldChange(target: { set(v: string): void }, value: string): void {
    if (!this.effectiveEditable() || this.isSaving()) {
      return;
    }
    target.set(value);
    this.markDirty();
  }

  onApprovalChange(approval: ApprovalFields): void {
    if (!this.effectiveEditable() || this.isSaving()) {
      return;
    }
    this.approvalState.set(approval);
    this.markDirty();
  }

  openLightbox(): void {
    if (this.previewImageUrl()) {
      this.lightboxOpen.set(true);
    }
  }

  closeLightbox(): void {
    this.lightboxOpen.set(false);
  }

  clearAllFields(): void {
    if (!this.effectiveEditable() || this.isSaving()) {
      return;
    }
    this.cleanupCurrentPreview();
    this.subjectLine.set('');
    this.previewText.set('');
    this.fullCopy.set('');
    this.cloudFolderUrl.set('');
    this.previewImageUrl.set(null);
    this.previewStoragePath.set(null);
    this.previewCompressionInfo.set(null);
    this.approvalState.set({ ...DEFAULT_APPROVAL_FIELDS });
    this.markDirty();
  }

  async onUploadPreview(event: Event): Promise<void> {
    const inputEl = event.target as HTMLInputElement;
    const file = inputEl.files?.[0];
    inputEl.value = '';

    if (!file || !this.effectiveEditable() || this.isSaving()) {
      return;
    }

    const activeDate = this.dateStr();
    this.isUploading.set(true);
    this.uploadError.set(null);

    try {
      const compressed = await this.imageCompression.compressToWebp(file);
      const previewUrl = await createLocalPreviewUrl(compressed.file);

      if (this.syncedDate !== activeDate) {
        revokeLocalPreviewUrl(previewUrl);
        return;
      }

      this.cleanupCurrentPreview();
      this.pendingPreview = { compressed, previewUrl };
      this.previewImageUrl.set(previewUrl);
      this.previewStoragePath.set(null);
      this.previewCompressionInfo.set(compressed.summaryText);
      this.markDirty();
    } catch (error) {
      this.uploadError.set(
        error instanceof Error ? error.message : 'Failed to compress newsletter preview.',
      );
    } finally {
      this.isUploading.set(false);
    }
  }

  removePreviewImage(): void {
    if (!this.effectiveEditable() || this.isSaving()) {
      return;
    }
    this.cleanupCurrentPreview();
    this.previewImageUrl.set(null);
    this.previewStoragePath.set(null);
    this.previewCompressionInfo.set(null);
    this.approvalState.set({ ...DEFAULT_APPROVAL_FIELDS });
    this.markDirty();
  }

  async onReload(): Promise<void> {
    this.errorMessage.set(null);
    this.conflictError.set(null);
    this.showValidationErrors.set(false);
    this.pendingDeletedStoragePaths = [];
    this.revokePendingPreview();
    this.isDirty.set(false);
    await this.calendarService.loadDayDetail(this.dateStr());
    this.hydrateFromNewsletter(this.dateStr(), this.newsletter());
    this.editingFocus.emit(false);
  }

  async onSave(forceOverwrite = false): Promise<boolean> {
    if (!this.effectiveEditable() || !this.isDirty() || this.isSaving()) {
      return false;
    }

    this.showValidationErrors.set(true);
    this.errorMessage.set(null);
    this.successMessage.set(null);
    this.conflictError.set(null);

    if (this.hasAnyContent() && !isValidCloudFolderLocation(this.cloudFolderUrl())) {
      this.errorMessage.set(
        'A valid Cloud Folder URL or network drive path is required when saving a newsletter.',
      );
      return false;
    }

    this.isSaving.set(true);
    let uploadedStoragePath: string | null = null;
    try {
      let resolvedPreviewUrl = this.previewImageUrl();
      let resolvedStoragePath = this.previewStoragePath();
      let resolvedCompressionInfo = this.previewCompressionInfo();

      if (this.pendingPreview && this.previewImageUrl() === this.pendingPreview.previewUrl) {
        const uploaded = await this.imageCompression.uploadCompressedFile(
          this.pendingPreview.compressed,
          this.dateStr(),
          'newsletter',
        );
        uploadedStoragePath = uploaded.storage_path;
        resolvedStoragePath = uploaded.storage_path;
        resolvedPreviewUrl = uploaded.public_url;
        resolvedCompressionInfo = uploaded.compression_info;
      }

      const approval = this.approvalState();
      const payload: Newsletter = {
        day_date: this.dateStr(),
        subject_line: this.subjectLine(),
        preview_text: this.previewText(),
        full_copy: this.fullCopy(),
        preview_image_url: resolvedPreviewUrl,
        preview_storage_path: resolvedStoragePath,
        preview_compression_info: resolvedCompressionInfo,
        cloud_folder_url: this.cloudFolderUrl().trim() || null,
        workflow_stage: approval.workflow_stage,
        brand_manager_status: approval.brand_manager_status,
        brand_owner_status: approval.brand_owner_status,
        revision_notes: approval.revision_notes,
      };

      const result = await this.calendarService.saveNewsletter(
        this.dateStr(),
        payload,
        this.expectedUpdatedAt,
        forceOverwrite,
      );

      if (!result.ok) {
        if (uploadedStoragePath) {
          await this.bestEffortDeletePaths([uploadedStoragePath]);
        }
        this.restorePendingPreviewInDraft();
        if (result.conflict) {
          this.conflictError.set(
            result.error ?? 'Newsletter was updated by another editor. Reload or overwrite.',
          );
        } else {
          this.errorMessage.set(result.error ?? 'Failed to save newsletter.');
        }
        return false;
      }

      this.revokePendingPreview();

      const toDelete = [...this.pendingDeletedStoragePaths];
      this.pendingDeletedStoragePaths = [];
      await this.bestEffortDeletePaths(toDelete);

      this.hydrateFromNewsletter(this.dateStr(), result.data ?? undefined);
      this.successMessage.set(result.data ? 'Newsletter saved.' : 'Newsletter cleared.');
      this.editingFocus.emit(false);
      this.saved.emit();
      return true;
    } catch (error) {
      if (uploadedStoragePath) {
        await this.bestEffortDeletePaths([uploadedStoragePath]);
      }
      this.restorePendingPreviewInDraft();
      this.errorMessage.set(
        error instanceof Error ? error.message : 'Failed to save newsletter.',
      );
      return false;
    } finally {
      this.isSaving.set(false);
    }
  }

  private hydrateFromNewsletter(dateStr: string, incoming: Newsletter | undefined): void {
    this.syncedDate = dateStr;
    this.subjectLine.set(incoming?.subject_line ?? '');
    this.previewText.set(incoming?.preview_text ?? '');
    this.fullCopy.set(incoming?.full_copy ?? '');
    this.cloudFolderUrl.set(incoming?.cloud_folder_url ?? '');
    this.previewImageUrl.set(incoming?.preview_image_url ?? null);
    this.previewStoragePath.set(incoming?.preview_storage_path ?? null);
    this.previewCompressionInfo.set(incoming?.preview_compression_info ?? null);
    this.approvalState.set(normalizeApprovalFields(incoming));
    this.expectedUpdatedAt = incoming?.updated_at ?? null;
    this.hydratedBaseline = this.buildDraftSnapshot();
    this.isDirty.set(false);
    this.showValidationErrors.set(false);
    this.conflictError.set(null);
    this.errorMessage.set(null);
  }

  private buildDraftSnapshot(): string {
    const approval = this.approvalState();
    return JSON.stringify({
      subject_line: this.subjectLine(),
      preview_text: this.previewText(),
      full_copy: this.fullCopy(),
      cloud_folder_url: this.cloudFolderUrl(),
      preview_image_url: this.previewImageUrl() ?? null,
      preview_storage_path: this.previewStoragePath() ?? null,
      preview_compression_info: this.previewCompressionInfo() ?? null,
      workflow_stage: approval.workflow_stage,
      brand_manager_status: approval.brand_manager_status,
      brand_owner_status: approval.brand_owner_status,
      revision_notes: approval.revision_notes,
    });
  }

  private markDirty(): void {
    const dirty =
      this.buildDraftSnapshot() !== this.hydratedBaseline ||
      this.pendingPreview !== null ||
      this.pendingDeletedStoragePaths.length > 0;
    this.isDirty.set(dirty);
    this.errorMessage.set(null);
    this.successMessage.set(null);
    if (dirty && this.effectiveEditable()) {
      this.editingFocus.emit(true);
    }
  }

  private cleanupCurrentPreview(): void {
    if (this.pendingPreview) {
      this.revokePendingPreview();
      return;
    }
    const existingPath = this.previewStoragePath();
    if (existingPath && !this.pendingDeletedStoragePaths.includes(existingPath)) {
      this.pendingDeletedStoragePaths.push(existingPath);
    }
  }

  private revokePendingPreview(): void {
    if (this.pendingPreview) {
      revokeLocalPreviewUrl(this.pendingPreview.previewUrl);
      this.pendingPreview = null;
    }
  }

  private restorePendingPreviewInDraft(): void {
    if (!this.pendingPreview) {
      return;
    }
    this.previewImageUrl.set(this.pendingPreview.previewUrl);
    this.previewStoragePath.set(null);
    this.previewCompressionInfo.set(this.pendingPreview.compressed.summaryText);
  }

  private async bestEffortDeletePaths(paths: string[]): Promise<void> {
    for (const path of paths) {
      try {
        await this.imageCompression.deleteMedia(path);
      } catch (err) {
        console.error('Newsletter image deletion failed:', path, err);
      }
    }
  }
}
