import {
  CdkDrag,
  CdkDragDrop,
  CdkDragHandle,
  CdkDragPlaceholder,
  CdkDragPreview,
  CdkDropList,
  moveItemInArray,
} from '@angular/cdk/drag-drop';
import {
  Component,
  computed,
  effect,
  ElementRef,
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
  DEFAULT_META_HASHTAGS,
  MediaItem,
  MediaType,
  MetaPost,
  PresenceEditor,
  SUGGESTED_META_HASHTAGS,
} from '../../../models/calendar.models';
import { AutoResizeTextareaDirective } from '../../../directives/auto-resize-textarea.directive';
import { CalendarService } from '../../../services/calendar.service';
import {
  createLocalPreviewUrl,
  ImageCompressionService,
  revokeLocalPreviewUrl,
  UploadedMediaResult,
} from '../../../services/image-compression.service';
import {
  DEFAULT_APPROVAL_FIELDS,
  deriveApprovalStatus,
  getDerivedStatusBadgeClass,
  getDerivedStatusLabel,
  hasNonDefaultApproval,
  normalizeApprovalFields,
} from '../../../utils/approval-helpers';
import { computeSnapshotFingerprint, isValidCloudFolderLocation } from '../../../utils/date-helpers';
import { ApprovalStatusBarComponent } from './approval-status-bar.component';

@Component({
  selector: 'app-meta-posts-section',
  standalone: true,
  imports: [
    FormsModule,
    CdkDropList,
    CdkDrag,
    CdkDragHandle,
    CdkDragPreview,
    CdkDragPlaceholder,
    ApprovalStatusBarComponent,
    AutoResizeTextareaDirective,
  ],
  template: `
    <section
      #sectionRoot
      class="rounded-xl border border-slate-200 bg-white shadow-sm"
      (focusin)="onSectionFocusIn()"
      (focusout)="onSectionFocusOut($event)"
    >
      <div class="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
        <div class="flex items-center gap-2.5">
          <span class="flex h-7 w-7 items-center justify-center rounded-lg bg-sky-100 text-sky-800">
            <svg class="h-4 w-4" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
              <path
                fill-rule="evenodd"
                d="M4 3a2 2 0 00-2 2v10a2 2 0 002 2h12a2 2 0 002-2V5a2 2 0 00-2-2H4zm12 12H4l4-8 3 6 2-4 3 6z"
                clip-rule="evenodd"
              />
            </svg>
          </span>
          <div>
            <h2 class="text-sm font-semibold text-slate-900">Meta Posts (Instagram / Facebook)</h2>
            <p class="text-xs text-slate-500">
              Drag to reorder posts or media previews · Images compressed to WebP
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
            (click)="addPost()"
          >
            + Add Meta Post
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
            <strong>{{ locker.name }}</strong> is currently editing Meta Posts. Controls are locked until they finish.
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
        @if (draftPosts().length === 0) {
          <div class="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-6 text-center">
            <p class="text-sm font-medium text-slate-700">No Meta posts scheduled for this day</p>
            <p class="mt-1 text-xs text-slate-500">Click "+ Add Meta Post" to create one, or Save to confirm removal.</p>
          </div>
        } @else {
          <div
            cdkDropList
            [cdkDropListData]="draftPosts()"
            [cdkDropListDisabled]="!effectiveEditable() || isSaving()"
            (cdkDropListDropped)="onPostDrop($event)"
            class="space-y-4"
          >
            @for (post of draftPosts(); track post.id; let postIdx = $index) {
              <div
                cdkDrag
                cdkDragLockAxis="y"
                [cdkDragDisabled]="!effectiveEditable() || isSaving()"
                class="rounded-xl border border-slate-200 bg-slate-50/60 p-4"
              >
                <div
                  *cdkDragPreview
                  class="flex w-80 items-center justify-between gap-3 rounded-xl border-2 border-[#2A3B45] bg-white px-4 py-3 shadow-xl"
                >
                  <div class="min-w-0">
                    <div class="flex items-center gap-2">
                      <span class="text-xs font-bold uppercase tracking-wider text-slate-800">
                        Post #{{ postIdx + 1 }}
                      </span>
                      <span class="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                        {{ post.media_items.length }} media
                      </span>
                    </div>
                    <p class="mt-1 truncate text-xs text-slate-500">
                      {{ post.caption.trim() || 'Moving Meta post...' }}
                    </p>
                  </div>
                  <span
                    class="shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold"
                    [class]="postStatusBadgeClass(post)"
                  >
                    {{ postStatusLabel(post) }}
                  </span>
                </div>

                <div
                  *cdkDragPlaceholder
                  class="min-h-[84px] rounded-xl border-2 border-dashed border-sky-400 bg-sky-50/60"
                ></div>

                <div class="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200/70">
                  <div class="flex items-center gap-2">
                    <button
                      type="button"
                      cdkDragHandle
                      class="cursor-grab rounded p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 active:cursor-grabbing disabled:cursor-not-allowed disabled:opacity-40"
                      [disabled]="!effectiveEditable() || isSaving()"
                      aria-label="Drag to reorder Meta post"
                      title="Drag to reorder post"
                    >
                      <svg class="h-4 w-4" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                        <path d="M7 4a1.5 1.5 0 11-3 0 1.5 1.5 0 013 0zm0 6a1.5 1.5 0 11-3 0 1.5 1.5 0 013 0zm-1.5 7.5a1.5 1.5 0 100-3 1.5 1.5 0 000 3zM16 4a1.5 1.5 0 11-3 0 1.5 1.5 0 013 0zm-1.5 7.5a1.5 1.5 0 100-3 1.5 1.5 0 000 3zm1.5 4.5a1.5 1.5 0 11-3 0 1.5 1.5 0 013 0z" />
                      </svg>
                    </button>
                    <span class="text-xs font-bold uppercase tracking-wider text-slate-700">
                      Post #{{ postIdx + 1 }}
                    </span>
                    <span class="rounded bg-slate-200/80 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                      {{ post.media_items.length }} {{ post.media_items.length === 1 ? 'media' : 'media items' }}
                    </span>
                  </div>

                  <button
                    type="button"
                    class="rounded-md px-2.5 py-1 text-xs font-medium text-rose-700 transition hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-40"
                    [disabled]="!effectiveEditable() || isSaving()"
                    (click)="removePost(post.id)"
                  >
                    Delete Post
                  </button>
                </div>

                <div class="mt-3 space-y-4">
                  <!-- Approval & Production Status -->
                  <app-approval-status-bar
                    [controlId]="'meta-' + post.id"
                    [value]="post"
                    [disabled]="!effectiveEditable() || isSaving()"
                    (valueChange)="updatePostApproval(post.id, $event)"
                  />

                  <!-- Cloud Folder URL -->
                  <div>
                    <label
                      [for]="'meta-cloud-' + post.id"
                      class="block text-xs font-medium text-slate-700"
                    >
                      Cloud Folder URL (Google Drive / Dropbox / OneDrive / L:\\DesignDuramas)
                      @if (post.media_items.length > 0) {
                        <span class="text-rose-600">*</span>
                      }
                    </label>
                    <input
                      [id]="'meta-cloud-' + post.id"
                      type="text"
                      class="mt-1 w-full rounded-lg border bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#2A3B45] focus:outline-none focus:ring-1 focus:ring-[#2A3B45] disabled:bg-slate-100 disabled:text-slate-500"
                      [class.border-rose-400]="hasPostUrlError(post)"
                      [class.border-slate-300]="!hasPostUrlError(post)"
                      placeholder="https://drive.google.com/... or L:\\DesignDuramas"
                      [ngModel]="post.cloud_folder_url ?? ''"
                      (ngModelChange)="updatePostField(post.id, 'cloud_folder_url', $event)"
                      [disabled]="!effectiveEditable() || isSaving()"
                    />
                    @if (hasPostUrlError(post)) {
                      <p class="mt-1 text-xs font-medium text-rose-600">
                        Valid Cloud Folder URL or network drive path is required whenever media items are attached.
                      </p>
                    }
                  </div>

                  <!-- Upload Actions -->
                  <div class="flex flex-wrap items-center gap-2.5">
                    <label
                      class="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition"
                      [class.cursor-pointer]="effectiveEditable() && !isSaving() && !isUploading(post.id)"
                      [class.hover:bg-slate-100]="effectiveEditable() && !isSaving() && !isUploading(post.id)"
                      [class.opacity-50]="!effectiveEditable() || isSaving() || isUploading(post.id)"
                      [class.cursor-not-allowed]="!effectiveEditable() || isSaving() || isUploading(post.id)"
                    >
                      <input
                        type="file"
                        accept="image/*"
                        multiple
                        class="sr-only"
                        [disabled]="!effectiveEditable() || isSaving() || isUploading(post.id)"
                        (change)="onUploadMedia($event, post.id, 'image')"
                      />
                      <span>+ Upload Image(s)</span>
                    </label>

                    <label
                      class="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition"
                      [class.cursor-pointer]="effectiveEditable() && !isSaving() && !isUploading(post.id)"
                      [class.hover:bg-slate-100]="effectiveEditable() && !isSaving() && !isUploading(post.id)"
                      [class.opacity-50]="!effectiveEditable() || isSaving() || isUploading(post.id)"
                      [class.cursor-not-allowed]="!effectiveEditable() || isSaving() || isUploading(post.id)"
                    >
                      <input
                        type="file"
                        accept="image/*"
                        class="sr-only"
                        [disabled]="!effectiveEditable() || isSaving() || isUploading(post.id)"
                        (change)="onUploadMedia($event, post.id, 'video')"
                      />
                      <span>+ Upload Video Cover</span>
                    </label>

                    @if (isUploading(post.id)) {
                      <span class="text-xs font-medium text-sky-700">
                        Compressing WebP preview...
                      </span>
                    }
                  </div>

                  @if (uploadErrors()[post.id]; as uploadErr) {
                    <p class="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                      {{ uploadErr }}
                    </p>
                  }

                  <!-- Media Previews Drag & Drop Strip -->
                  @if (post.media_items.length > 0) {
                    <div
                      cdkDropList
                      cdkDropListOrientation="horizontal"
                      [cdkDropListData]="post.media_items"
                      [cdkDropListDisabled]="!effectiveEditable() || isSaving()"
                      (cdkDropListDropped)="onMediaDrop(post.id, $event)"
                      class="flex flex-wrap gap-3"
                    >
                      @for (item of post.media_items; track item.id; let mediaIdx = $index) {
                        <div
                          cdkDrag
                          [cdkDragDisabled]="!effectiveEditable() || isSaving()"
                          class="group relative w-40 rounded-lg border border-slate-200 bg-white p-2 shadow-xs"
                        >
                          <div class="relative aspect-square w-full overflow-hidden rounded-md bg-slate-100">
                            <img
                              [src]="item.public_url"
                              [alt]="item.file_name"
                              class="h-full w-full object-cover"
                            />
                            @if (item.media_type === 'video') {
                              <div
                                class="absolute top-1.5 left-1.5 inline-flex items-center gap-1 rounded bg-slate-900/85 px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-white shadow"
                                data-testid="video-badge"
                              >
                                <svg class="h-3 w-3" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                                  <path d="M6.3 2.841A1.5 1.5 0 004 4.11V15.89a1.5 1.5 0 002.3 1.269l9.344-5.89a1.5 1.5 0 000-2.538L6.3 2.84z" />
                                </svg>
                                <span>VIDEO</span>
                              </div>
                            }
                            <span class="absolute bottom-1.5 left-1.5 rounded bg-black/65 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                              #{{ mediaIdx + 1 }}
                            </span>
                            @if (effectiveEditable()) {
                              <button
                                type="button"
                                class="absolute top-1.5 right-1.5 rounded-full bg-rose-600/90 p-1 text-white shadow transition hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-40"
                                aria-label="Remove media item"
                                [disabled]="!effectiveEditable() || isSaving()"
                                (click)="removeMediaItem(post.id, item)"
                              >
                                <svg class="h-3.5 w-3.5" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                                  <path
                                    fill-rule="evenodd"
                                    d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z"
                                    clip-rule="evenodd"
                                  />
                                </svg>
                              </button>
                            }
                          </div>

                          <p class="mt-1.5 truncate text-[11px] font-medium text-slate-700" [title]="item.file_name">
                            {{ item.file_name }}
                          </p>
                          @if (item.compression_info) {
                            <p class="mt-0.5 text-[10px] font-medium text-emerald-700 leading-tight">
                              {{ item.compression_info }}
                            </p>
                          }
                        </div>
                      }
                    </div>
                  }

                  <!-- Caption -->
                  <div>
                    <label
                      [for]="'meta-caption-' + post.id"
                      class="block text-xs font-medium text-slate-700"
                    >
                      Post Caption
                    </label>
                    <textarea
                      [id]="'meta-caption-' + post.id"
                      rows="3"
                      appAutoResize
                      [autoResizeValue]="post.caption"
                      [minHeightPx]="84"
                      class="mt-1 w-full resize-none overflow-hidden rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#2A3B45] focus:outline-none focus:ring-1 focus:ring-[#2A3B45] disabled:bg-slate-100 disabled:text-slate-500"
                      placeholder="Write the Instagram / Facebook caption and CTA..."
                      [ngModel]="post.caption"
                      (ngModelChange)="updatePostField(post.id, 'caption', $event)"
                      [disabled]="!effectiveEditable() || isSaving()"
                    ></textarea>
                  </div>

                  <!-- Hashtags & Click-to-Append Suggestions -->
                  <div>
                    <div class="flex flex-wrap items-center justify-between gap-2">
                      <label
                        [for]="'meta-hashtags-' + post.id"
                        class="block text-xs font-medium text-slate-700"
                      >
                        Hashtags
                      </label>
                      @if (effectiveEditable() && (post.hashtags ?? defaultHashtags).trim() !== defaultHashtags) {
                        <button
                          type="button"
                          class="text-[11px] font-medium text-slate-500 hover:text-[#2A3B45] hover:underline disabled:opacity-40"
                          [disabled]="isSaving()"
                          (click)="resetPostHashtags(post.id)"
                        >
                          Reset default hashtags
                        </button>
                      }
                    </div>
                    <textarea
                      [id]="'meta-hashtags-' + post.id"
                      rows="2"
                      appAutoResize
                      [autoResizeValue]="post.hashtags ?? defaultHashtags"
                      [minHeightPx]="56"
                      class="mt-1 w-full resize-none overflow-hidden rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-sky-900 placeholder:text-slate-400 focus:border-[#2A3B45] focus:outline-none focus:ring-1 focus:ring-[#2A3B45] disabled:bg-slate-100 disabled:text-slate-500"
                      placeholder="#palomo1953 #palomofootwear ..."
                      [ngModel]="post.hashtags ?? defaultHashtags"
                      (ngModelChange)="updatePostField(post.id, 'hashtags', $event)"
                      [disabled]="!effectiveEditable() || isSaving()"
                      data-testid="meta-hashtags-input"
                    ></textarea>

                    <div class="mt-2 flex flex-wrap items-center gap-1.5" data-testid="hashtag-suggestions">
                      <span class="text-[11px] font-medium text-slate-500">Suggested:</span>
                      @for (tag of suggestedHashtags; track tag) {
                        <button
                          type="button"
                          class="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50"
                          [class.border-sky-300]="hasHashtag(post, tag)"
                          [class.bg-sky-50]="hasHashtag(post, tag)"
                          [class.text-sky-800]="hasHashtag(post, tag)"
                          [class.border-slate-200]="!hasHashtag(post, tag)"
                          [class.bg-white]="!hasHashtag(post, tag)"
                          [class.text-slate-600]="!hasHashtag(post, tag)"
                          [class.hover:border-[#2A3B45]]="!hasHashtag(post, tag)"
                          [class.hover:text-[#2A3B45]]="!hasHashtag(post, tag)"
                          [disabled]="!effectiveEditable() || isSaving()"
                          [title]="hasHashtag(post, tag) ? 'Already added — click to remove' : 'Click to append to the end of hashtags'"
                          [attr.data-testid]="'suggested-tag-' + tag.slice(1)"
                          (click)="toggleSuggestedHashtag(post.id, tag)"
                        >
                          @if (hasHashtag(post, tag)) {
                            <span>✓</span>
                          } @else {
                            <span>+</span>
                          }
                          <span>{{ tag }}</span>
                        </button>
                      }
                    </div>
                  </div>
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
            <span>Save Meta Posts</span>
          }
        </button>
      </div>
    </section>
  `,
})
export class MetaPostsSectionComponent implements OnDestroy {
  private readonly calendarService = inject(CalendarService);
  private readonly imageCompression = inject(ImageCompressionService);

  readonly sectionRoot = viewChild<ElementRef<HTMLElement>>('sectionRoot');

  readonly dateStr = input.required<string>();
  readonly posts = input<MetaPost[]>([]);
  readonly canEdit = input.required<boolean>();
  readonly lockedBy = input<PresenceEditor | null>(null);

  readonly editingFocus = output<boolean>();
  readonly saved = output<void>();

  readonly defaultHashtags = DEFAULT_META_HASHTAGS;
  readonly suggestedHashtags = SUGGESTED_META_HASHTAGS;

  readonly draftPosts = signal<MetaPost[]>([]);
  readonly isDirty = signal<boolean>(false);
  readonly isSaving = signal<boolean>(false);
  readonly showValidationErrors = signal<boolean>(false);
  readonly errorMessage = signal<string | null>(null);
  readonly successMessage = signal<string | null>(null);
  readonly conflictError = signal<string | null>(null);
  readonly uploadingPostIds = signal<Record<string, boolean>>({});
  readonly uploadErrors = signal<Record<string, string>>({});

  private expectedSnapshot = '';
  private hydratedBaseline = '';
  private syncedDate = '';
  private pendingDeletedStoragePaths: string[] = [];
  private readonly pendingUploads = new Map<
    string,
    { compressed: CompressedImageResult; previewUrl: string }
  >();

  readonly effectiveEditable = computed<boolean>(() => this.canEdit() && this.lockedBy() === null);

  constructor() {
    effect(() => {
      const currentDate = this.dateStr();
      const incomingPosts = this.posts();
      if (currentDate !== this.syncedDate || !this.isDirty()) {
        if (currentDate !== this.syncedDate) {
          this.revokeAllPendingUploads();
          this.pendingDeletedStoragePaths = [];
        }
        this.hydrateFromPosts(currentDate, incomingPosts);
      }
    });
  }

  ngOnDestroy(): void {
    this.revokeAllPendingUploads();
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

  isUploading(postId: string): boolean {
    return this.uploadingPostIds()[postId] === true;
  }

  hasPostUrlError(post: MetaPost): boolean {
    const url = post.cloud_folder_url?.trim() ?? '';
    if (post.media_items.length > 0) {
      return this.showValidationErrors() && !isValidCloudFolderLocation(url);
    }
    return this.showValidationErrors() && url.length > 0 && !isValidCloudFolderLocation(url);
  }

  addPost(): void {
    if (!this.effectiveEditable() || this.isSaving()) {
      return;
    }
    this.draftPosts.update((list) => [...list, this.createEmptyPost(this.dateStr(), list.length)]);
    this.markDirty();
  }

  removePost(postId: string): void {
    if (!this.effectiveEditable() || this.isSaving()) {
      return;
    }
    const target = this.draftPosts().find((p) => p.id === postId);
    if (target) {
      for (const item of target.media_items) {
        this.cleanupRemovedMediaItem(item);
      }
    }
    this.draftPosts.update((list) =>
      list
        .filter((p) => p.id !== postId)
        .map((p, idx) => ({ ...p, sort_order: idx })),
    );
    this.markDirty();
  }

  updatePostField(
    postId: string,
    field: 'caption' | 'cloud_folder_url' | 'hashtags',
    value: string,
  ): void {
    if (!this.effectiveEditable() || this.isSaving()) {
      return;
    }
    this.draftPosts.update((list) =>
      list.map((p) =>
        p.id === postId
          ? {
              ...p,
              [field]: value,
            }
          : p,
      ),
    );
    this.markDirty();
  }

  hasHashtag(post: MetaPost, tag: string): boolean {
    const tokens = (post.hashtags ?? DEFAULT_META_HASHTAGS).trim().split(/\s+/).filter(Boolean);
    const target = tag.toLowerCase();
    return tokens.some((t) => t.toLowerCase() === target);
  }

  toggleSuggestedHashtag(postId: string, tag: string): void {
    if (!this.effectiveEditable() || this.isSaving()) {
      return;
    }
    this.draftPosts.update((list) =>
      list.map((p) => {
        if (p.id !== postId) {
          return p;
        }
        const current = (p.hashtags ?? DEFAULT_META_HASHTAGS).trim();
        const tokens = current ? current.split(/\s+/).filter(Boolean) : [];
        const target = tag.toLowerCase();
        const exists = tokens.some((t) => t.toLowerCase() === target);
        const nextTokens = exists
          ? tokens.filter((t) => t.toLowerCase() !== target)
          : [...tokens, tag];
        return {
          ...p,
          hashtags: nextTokens.join(' '),
        };
      }),
    );
    this.markDirty();
  }

  resetPostHashtags(postId: string): void {
    this.updatePostField(postId, 'hashtags', DEFAULT_META_HASHTAGS);
  }

  updatePostApproval(postId: string, approval: ApprovalFields): void {
    if (!this.effectiveEditable() || this.isSaving()) {
      return;
    }
    this.draftPosts.update((list) =>
      list.map((p) =>
        p.id === postId
          ? {
              ...p,
              ...approval,
            }
          : p,
      ),
    );
    this.markDirty();
  }

  postStatusLabel(post: MetaPost): string {
    return getDerivedStatusLabel(deriveApprovalStatus(post));
  }

  postStatusBadgeClass(post: MetaPost): string {
    return getDerivedStatusBadgeClass(deriveApprovalStatus(post));
  }

  onPostDrop(event: CdkDragDrop<MetaPost[]>): void {
    if (
      !this.effectiveEditable() ||
      this.isSaving() ||
      event.previousIndex === event.currentIndex
    ) {
      return;
    }
    this.draftPosts.update((list) => {
      const next = [...list];
      moveItemInArray(next, event.previousIndex, event.currentIndex);
      return next.map((p, idx) => ({ ...p, sort_order: idx }));
    });
    this.markDirty();
  }

  onMediaDrop(postId: string, event: CdkDragDrop<MediaItem[]>): void {
    if (
      !this.effectiveEditable() ||
      this.isSaving() ||
      event.previousIndex === event.currentIndex
    ) {
      return;
    }
    this.draftPosts.update((list) =>
      list.map((p) => {
        if (p.id !== postId) {
          return p;
        }
        const nextMedia = [...p.media_items];
        moveItemInArray(nextMedia, event.previousIndex, event.currentIndex);
        return { ...p, media_items: nextMedia };
      }),
    );
    this.markDirty();
  }

  async onUploadMedia(event: Event, postId: string, mediaType: MediaType): Promise<void> {
    const inputEl = event.target as HTMLInputElement;
    const files = inputEl.files ? Array.from(inputEl.files) : [];
    inputEl.value = '';

    if (files.length === 0 || !this.effectiveEditable() || this.isSaving()) {
      return;
    }

    const activeDate = this.dateStr();
    this.uploadingPostIds.update((prev) => ({ ...prev, [postId]: true }));
    this.uploadErrors.update((prev) => {
      const next = { ...prev };
      delete next[postId];
      return next;
    });

    const batchEntries: Array<{
      id: string;
      compressed: CompressedImageResult;
      previewUrl: string;
    }> = [];
    const newItems: MediaItem[] = [];

    try {
      for (const file of files) {
        const compressed = await this.imageCompression.compressToWebp(file);
        const previewUrl = await createLocalPreviewUrl(compressed.file);
        const itemId = this.generateUuid();
        batchEntries.push({ id: itemId, compressed, previewUrl });
        newItems.push({
          id: itemId,
          storage_path: '',
          public_url: previewUrl,
          media_type: mediaType,
          file_name: compressed.file.name,
          compression_info: compressed.summaryText,
        });
      }

      const postStillExists =
        this.syncedDate === activeDate && this.draftPosts().some((p) => p.id === postId);
      if (!postStillExists) {
        for (const entry of batchEntries) {
          revokeLocalPreviewUrl(entry.previewUrl);
        }
        return;
      }

      for (const entry of batchEntries) {
        this.pendingUploads.set(entry.id, {
          compressed: entry.compressed,
          previewUrl: entry.previewUrl,
        });
      }

      if (newItems.length > 0) {
        this.draftPosts.update((list) =>
          list.map((p) =>
            p.id === postId
              ? { ...p, media_items: [...p.media_items, ...newItems] }
              : p,
          ),
        );
        this.markDirty();
      }
    } catch (error) {
      for (const entry of batchEntries) {
        revokeLocalPreviewUrl(entry.previewUrl);
      }
      const msg = error instanceof Error ? error.message : 'Failed to compress image preview.';
      this.uploadErrors.update((prev) => ({ ...prev, [postId]: msg }));
    } finally {
      this.uploadingPostIds.update((prev) => {
        const next = { ...prev };
        delete next[postId];
        return next;
      });
    }
  }

  removeMediaItem(postId: string, item: MediaItem): void {
    if (!this.effectiveEditable() || this.isSaving()) {
      return;
    }
    this.cleanupRemovedMediaItem(item);
    this.draftPosts.update((list) =>
      list.map((p) =>
        p.id === postId
          ? { ...p, media_items: p.media_items.filter((m) => m.id !== item.id) }
          : p,
      ),
    );
    this.markDirty();
  }

  async onReload(): Promise<void> {
    this.errorMessage.set(null);
    this.conflictError.set(null);
    this.showValidationErrors.set(false);
    this.pendingDeletedStoragePaths = [];
    this.revokeAllPendingUploads();
    this.isDirty.set(false);
    await this.calendarService.loadDayDetail(this.dateStr());
    this.hydrateFromPosts(this.dateStr(), this.posts());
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

    const postsToPersist = this.draftPosts().filter((post) => {
      const hasCaption = post.caption.trim().length > 0;
      const hasUrl = (post.cloud_folder_url?.trim().length ?? 0) > 0;
      const hasMedia = post.media_items.length > 0;
      const trimmedHashtags = (post.hashtags ?? DEFAULT_META_HASHTAGS).trim();
      const hasCustomHashtags =
        trimmedHashtags.length > 0 && trimmedHashtags !== DEFAULT_META_HASHTAGS;
      return hasCaption || hasUrl || hasMedia || hasCustomHashtags || hasNonDefaultApproval(post);
    });

    for (const post of postsToPersist) {
      const trimmedUrl = post.cloud_folder_url?.trim() ?? '';
      if (post.media_items.length > 0 && !isValidCloudFolderLocation(trimmedUrl)) {
        this.errorMessage.set(
          'A valid Cloud Folder URL or network drive path is required whenever a Meta post has media previews.',
        );
        return false;
      }
      if (trimmedUrl.length > 0 && !isValidCloudFolderLocation(trimmedUrl)) {
        this.errorMessage.set('Cloud Folder URL must be a valid URL or network drive path.');
        return false;
      }
    }

    this.isSaving.set(true);
    const uploadedInAttempt: Array<{ itemId: string; storagePath: string; previewUrl: string }> =
      [];
    try {
      const uploadedByItemId = new Map<string, UploadedMediaResult>();
      for (const post of postsToPersist) {
        for (const item of post.media_items) {
          const pending = this.pendingUploads.get(item.id);
          if (pending) {
            const uploaded = await this.imageCompression.uploadCompressedFile(
              pending.compressed,
              this.dateStr(),
              'meta',
            );
            uploadedInAttempt.push({
              itemId: item.id,
              storagePath: uploaded.storage_path,
              previewUrl: pending.previewUrl,
            });
            uploadedByItemId.set(item.id, uploaded);
          }
        }
      }

      const normalized = postsToPersist.map((post, idx) => ({
        ...post,
        day_date: this.dateStr(),
        sort_order: idx,
        cloud_folder_url: post.cloud_folder_url?.trim() || null,
        media_items: post.media_items.map((item) => {
          const uploaded = uploadedByItemId.get(item.id);
          if (!uploaded) {
            return { ...item };
          }
          return {
            ...item,
            storage_path: uploaded.storage_path,
            public_url: uploaded.public_url,
            file_name: uploaded.file_name,
            compression_info: uploaded.compression_info,
          };
        }),
      }));

      const result = await this.calendarService.saveMetaPosts(
        this.dateStr(),
        normalized,
        this.expectedSnapshot,
        forceOverwrite,
      );

      if (!result.ok) {
        await this.bestEffortDeletePaths(uploadedInAttempt.map((u) => u.storagePath));
        this.restorePendingPreviewsInDraft();
        if (result.conflict) {
          this.conflictError.set(
            result.error ?? 'Meta Posts were updated by another editor. Reload or overwrite.',
          );
        } else {
          this.errorMessage.set(result.error ?? 'Failed to save Meta Posts.');
        }
        return false;
      }

      // Now that DB save succeeded, revoke replaced local blob URLs and delete removed persisted media
      for (const entry of uploadedInAttempt) {
        revokeLocalPreviewUrl(entry.previewUrl);
        this.pendingUploads.delete(entry.itemId);
      }
      this.revokeAllPendingUploads();

      const toDelete = [...this.pendingDeletedStoragePaths];
      this.pendingDeletedStoragePaths = [];
      await this.bestEffortDeletePaths(toDelete);

      this.hydrateFromPosts(this.dateStr(), result.data ?? []);
      this.successMessage.set('Meta Posts saved.');
      this.editingFocus.emit(false);
      this.saved.emit();
      return true;
    } catch (error) {
      await this.bestEffortDeletePaths(uploadedInAttempt.map((u) => u.storagePath));
      this.restorePendingPreviewsInDraft();
      this.errorMessage.set(
        error instanceof Error ? error.message : 'Failed to save Meta Posts.',
      );
      return false;
    } finally {
      this.isSaving.set(false);
    }
  }

  private hydrateFromPosts(dateStr: string, incoming: MetaPost[]): void {
    this.syncedDate = dateStr;
    this.expectedSnapshot = computeSnapshotFingerprint(incoming);
    this.draftPosts.set(
      incoming.length > 0
        ? incoming.map((post, idx) => ({
            ...post,
            sort_order: idx,
            hashtags: typeof post.hashtags === 'string' ? post.hashtags : DEFAULT_META_HASHTAGS,
            media_items: post.media_items.map((m) => ({ ...m })),
            ...normalizeApprovalFields(post),
          }))
        : [this.createEmptyPost(dateStr, 0)],
    );
    this.hydratedBaseline = this.buildDraftSnapshot();
    this.isDirty.set(false);
    this.showValidationErrors.set(false);
    this.conflictError.set(null);
    this.errorMessage.set(null);
  }

  private createEmptyPost(dateStr: string, sortOrder: number): MetaPost {
    return {
      id: this.generateUuid(),
      day_date: dateStr,
      sort_order: sortOrder,
      cloud_folder_url: null,
      caption: '',
      hashtags: DEFAULT_META_HASHTAGS,
      media_items: [],
      ...DEFAULT_APPROVAL_FIELDS,
    };
  }

  private buildDraftSnapshot(): string {
    return JSON.stringify(
      this.draftPosts().map((post, idx) => {
        const approval = normalizeApprovalFields(post);
        return {
          id: post.id,
          day_date: post.day_date,
          sort_order: idx,
          cloud_folder_url: post.cloud_folder_url ?? '',
          caption: post.caption,
          hashtags: typeof post.hashtags === 'string' ? post.hashtags : DEFAULT_META_HASHTAGS,
          workflow_stage: approval.workflow_stage,
          brand_manager_status: approval.brand_manager_status,
          brand_owner_status: approval.brand_owner_status,
          revision_notes: approval.revision_notes,
          media_items: post.media_items.map((m) => ({
            id: m.id,
            storage_path: m.storage_path,
            public_url: m.public_url,
            media_type: m.media_type,
            file_name: m.file_name,
            compression_info: m.compression_info ?? null,
          })),
        };
      }),
    );
  }

  private markDirty(): void {
    const dirty =
      this.buildDraftSnapshot() !== this.hydratedBaseline ||
      this.pendingUploads.size > 0 ||
      this.pendingDeletedStoragePaths.length > 0;
    this.isDirty.set(dirty);
    this.errorMessage.set(null);
    this.successMessage.set(null);
    if (dirty && this.effectiveEditable()) {
      this.editingFocus.emit(true);
    }
  }

  private cleanupRemovedMediaItem(item: MediaItem): void {
    const pending = this.pendingUploads.get(item.id);
    if (pending) {
      revokeLocalPreviewUrl(pending.previewUrl);
      this.pendingUploads.delete(item.id);
      return;
    }
    if (item.storage_path && !this.pendingDeletedStoragePaths.includes(item.storage_path)) {
      this.pendingDeletedStoragePaths.push(item.storage_path);
    }
  }

  private revokeAllPendingUploads(): void {
    for (const entry of this.pendingUploads.values()) {
      revokeLocalPreviewUrl(entry.previewUrl);
    }
    this.pendingUploads.clear();
  }

  private restorePendingPreviewsInDraft(): void {
    if (this.pendingUploads.size === 0) {
      return;
    }
    this.draftPosts.update((list) =>
      list.map((post) => ({
        ...post,
        media_items: post.media_items.map((item) => {
          const pending = this.pendingUploads.get(item.id);
          if (!pending) {
            return item;
          }
          return {
            ...item,
            storage_path: '',
            public_url: pending.previewUrl,
          };
        }),
      })),
    );
  }

  private async bestEffortDeletePaths(paths: string[]): Promise<void> {
    for (const path of paths) {
      try {
        await this.imageCompression.deleteMedia(path);
      } catch (err) {
        console.error('Storage deletion failed for path:', path, err);
      }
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
