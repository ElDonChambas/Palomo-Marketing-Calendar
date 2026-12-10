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
  AdCampaign,
  AdCreativeItem,
  ApprovalFields,
  CompressedImageResult,
  FunnelStage,
  MediaType,
  PresenceEditor,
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
  normalizeApprovalFields,
} from '../../../utils/approval-helpers';
import { computeSnapshotFingerprint, isValidCloudFolderLocation } from '../../../utils/date-helpers';
import { ApprovalStatusBarComponent } from './approval-status-bar.component';

const FUNNEL_STAGES: readonly FunnelStage[] = ['TOF', 'TOM', 'MOF', 'BOF'];

const FUNNEL_STAGE_CLASSES: Record<FunnelStage, string> = {
  TOF: 'bg-sky-100 text-sky-800 border-sky-200',
  TOM: 'bg-indigo-100 text-indigo-800 border-indigo-200',
  MOF: 'bg-amber-100 text-amber-800 border-amber-200',
  BOF: 'bg-emerald-100 text-emerald-800 border-emerald-200',
};

@Component({
  selector: 'app-paid-ads-section',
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
          <span class="flex h-7 w-7 items-center justify-center rounded-lg bg-amber-100 text-amber-800">
            <svg class="h-4 w-4" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
              <path
                fill-rule="evenodd"
                d="M18 3a1 1 0 00-1.447-.894L8.763 6H5a3 3 0 000 6h.28l1.771 5.316A1 1 0 008 18h1a1 1 0 001-1v-4.382l6.553 3.276A1 1 0 0018 15V3z"
                clip-rule="evenodd"
              />
            </svg>
          </span>
          <div>
            <h2 class="text-sm font-semibold text-slate-900">Paid Ads</h2>
            <p class="text-xs text-slate-500">
              Collapsible campaigns by funnel stage (TOF / TOM / MOF / BOF) with draggable creatives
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
            (click)="addCampaign()"
          >
            + Add Ad Campaign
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
            <strong>{{ locker.name }}</strong> is currently editing Paid Ads. Controls are locked until they finish.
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
        @if (draftCampaigns().length === 0) {
          <div class="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-6 text-center">
            <p class="text-sm font-medium text-slate-700">No Paid Ad campaigns planned for this day</p>
            <p class="mt-1 text-xs text-slate-500">
              Click "+ Add Ad Campaign" to configure TOF, TOM, MOF, or BOF creatives.
            </p>
          </div>
        } @else {
          <div class="space-y-4">
            @for (campaign of draftCampaigns(); track campaign.id; let idx = $index) {
              <div class="rounded-xl border border-slate-200 bg-slate-50/60 overflow-hidden">
                <!-- Collapsible Header -->
                <div class="flex flex-wrap items-center justify-between gap-2 bg-white px-4 py-3 border-b border-slate-200/80">
                  <button
                    type="button"
                    class="flex flex-1 items-center gap-2.5 text-left"
                    (click)="toggleCampaign(campaign.id)"
                    [attr.aria-expanded]="isExpanded(campaign.id)"
                  >
                    <svg
                      class="h-4 w-4 text-slate-500 transition-transform"
                      [class.rotate-90]="isExpanded(campaign.id)"
                      viewBox="0 0 20 20"
                      fill="currentColor"
                      aria-hidden="true"
                    >
                      <path
                        fill-rule="evenodd"
                        d="M7.293 14.707a1 1 0 010-1.414L10.586 10 7.293 6.707a1 1 0 011.414-1.414l4 4a1 1 0 010 1.414l-4 4a1 1 0 01-1.414 0z"
                        clip-rule="evenodd"
                      />
                    </svg>
                    <span
                      class="inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-bold"
                      [class]="stageBadgeClass(campaign.funnel_stage)"
                    >
                      {{ campaign.funnel_stage }}
                    </span>
                    <span class="text-sm font-semibold text-slate-900">
                      {{ campaign.campaign_name.trim() || ('Untitled Campaign #' + (idx + 1)) }}
                    </span>
                    <span
                      class="inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold"
                      [class]="campaignStatusBadgeClass(campaign)"
                    >
                      {{ campaignStatusLabel(campaign) }}
                    </span>
                    <span class="text-xs text-slate-500">
                      ({{ campaign.creatives.length }} {{ campaign.creatives.length === 1 ? 'creative' : 'creatives' }})
                    </span>
                  </button>

                  <button
                    type="button"
                    class="rounded-md px-2.5 py-1 text-xs font-medium text-rose-700 transition hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-40"
                    [disabled]="!effectiveEditable() || isSaving()"
                    (click)="removeCampaign(campaign.id)"
                  >
                    Delete Campaign
                  </button>
                </div>

                @if (isExpanded(campaign.id)) {
                  <div class="space-y-4 p-4">
                    <!-- Approval & Production Status -->
                    <app-approval-status-bar
                      [controlId]="'ad-' + campaign.id"
                      [value]="campaign"
                      [disabled]="!effectiveEditable() || isSaving()"
                      (valueChange)="updateCampaignApproval(campaign.id, $event)"
                    />

                    <div class="grid gap-4 sm:grid-cols-3">
                      <div class="sm:col-span-2">
                        <label
                          [for]="'ad-name-' + campaign.id"
                          class="block text-xs font-medium text-slate-700"
                        >
                          Campaign Name <span class="text-rose-600">*</span>
                        </label>
                        <input
                          [id]="'ad-name-' + campaign.id"
                          type="text"
                          class="mt-1 w-full rounded-lg border bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#2A3B45] focus:outline-none focus:ring-1 focus:ring-[#2A3B45] disabled:bg-slate-100 disabled:text-slate-500"
                          [class.border-rose-400]="hasCampaignNameError(campaign)"
                          [class.border-slate-300]="!hasCampaignNameError(campaign)"
                          placeholder="e.g., SS27 Loafers Prospecting"
                          [ngModel]="campaign.campaign_name"
                          (ngModelChange)="updateCampaignField(campaign.id, 'campaign_name', $event)"
                          [disabled]="!effectiveEditable() || isSaving()"
                        />
                        @if (hasCampaignNameError(campaign)) {
                          <p class="mt-1 text-xs font-medium text-rose-600">
                            Campaign Name is required.
                          </p>
                        }
                      </div>

                      <div>
                        <label
                          [for]="'ad-stage-' + campaign.id"
                          class="block text-xs font-medium text-slate-700"
                        >
                          Funnel Stage
                        </label>
                        <select
                          [id]="'ad-stage-' + campaign.id"
                          class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#2A3B45] focus:outline-none focus:ring-1 focus:ring-[#2A3B45] disabled:bg-slate-100 disabled:text-slate-500"
                          [ngModel]="campaign.funnel_stage"
                          (ngModelChange)="updateCampaignField(campaign.id, 'funnel_stage', $event)"
                          [disabled]="!effectiveEditable() || isSaving()"
                        >
                          @for (stage of funnelStages; track stage) {
                            <option [value]="stage">{{ stage }}</option>
                          }
                        </select>
                      </div>
                    </div>

                    <div>
                      <label
                        [for]="'ad-cloud-' + campaign.id"
                        class="block text-xs font-medium text-slate-700"
                      >
                        Cloud Folder URL (Google Drive / Dropbox / OneDrive / L:\\DesignDuramas) <span class="text-rose-600">*</span>
                      </label>
                      <input
                        [id]="'ad-cloud-' + campaign.id"
                        type="text"
                        class="mt-1 w-full rounded-lg border bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#2A3B45] focus:outline-none focus:ring-1 focus:ring-[#2A3B45] disabled:bg-slate-100 disabled:text-slate-500"
                        [class.border-rose-400]="hasCampaignUrlError(campaign)"
                        [class.border-slate-300]="!hasCampaignUrlError(campaign)"
                        placeholder="https://drive.google.com/... or L:\\DesignDuramas"
                        [ngModel]="campaign.cloud_folder_url ?? ''"
                        (ngModelChange)="updateCampaignField(campaign.id, 'cloud_folder_url', $event)"
                        [disabled]="!effectiveEditable() || isSaving()"
                      />
                      @if (hasCampaignUrlError(campaign)) {
                        <p class="mt-1 text-xs font-medium text-rose-600">
                          A valid Cloud Folder URL or network drive path is required for each ad campaign.
                        </p>
                      }
                    </div>

                    <div class="grid gap-4 sm:grid-cols-2">
                      <div>
                        <label
                          [for]="'ad-caption-' + campaign.id"
                          class="block text-xs font-medium text-slate-700"
                        >
                          Main Caption
                        </label>
                        <textarea
                          [id]="'ad-caption-' + campaign.id"
                          rows="3"
                          appAutoResize
                          [autoResizeValue]="campaign.main_caption"
                          [minHeightPx]="84"
                          class="mt-1 w-full resize-none overflow-hidden rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#2A3B45] focus:outline-none focus:ring-1 focus:ring-[#2A3B45] disabled:bg-slate-100 disabled:text-slate-500"
                          placeholder="Primary ad copy..."
                          [ngModel]="campaign.main_caption"
                          (ngModelChange)="updateCampaignField(campaign.id, 'main_caption', $event)"
                          [disabled]="!effectiveEditable() || isSaving()"
                        ></textarea>
                      </div>

                      <div>
                        <label
                          [for]="'ad-notes-' + campaign.id"
                          class="block text-xs font-medium text-slate-700"
                        >
                          Ad Notes (Targeting / Budget / Audience)
                        </label>
                        <textarea
                          [id]="'ad-notes-' + campaign.id"
                          rows="3"
                          class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#2A3B45] focus:outline-none focus:ring-1 focus:ring-[#2A3B45] disabled:bg-slate-100 disabled:text-slate-500"
                          placeholder="US Men 25-54, Lookalike 2%, $150/day..."
                          [ngModel]="campaign.ad_notes"
                          (ngModelChange)="updateCampaignField(campaign.id, 'ad_notes', $event)"
                          [disabled]="!effectiveEditable() || isSaving()"
                        ></textarea>
                      </div>
                    </div>

                    <!-- Creatives Section -->
                    <div class="rounded-lg border border-slate-200 bg-white p-3.5 space-y-3">
                      <div class="flex flex-wrap items-center justify-between gap-2">
                        <h3 class="text-xs font-semibold uppercase tracking-wider text-slate-700">
                          Creatives List
                        </h3>
                        <div class="flex flex-wrap items-center gap-2">
                          <label
                            class="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 transition"
                            [class.cursor-pointer]="effectiveEditable() && !isSaving() && !isUploading(campaign.id)"
                            [class.hover:bg-slate-100]="effectiveEditable() && !isSaving() && !isUploading(campaign.id)"
                            [class.opacity-50]="!effectiveEditable() || isSaving() || isUploading(campaign.id)"
                            [class.cursor-not-allowed]="!effectiveEditable() || isSaving() || isUploading(campaign.id)"
                          >
                            <input
                              type="file"
                              accept="image/*"
                              multiple
                              class="sr-only"
                              [disabled]="!effectiveEditable() || isSaving() || isUploading(campaign.id)"
                              (change)="onUploadCreative($event, campaign.id, 'image')"
                            />
                            <span>+ Upload Creative Image(s)</span>
                          </label>

                          <label
                            class="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 transition"
                            [class.cursor-pointer]="effectiveEditable() && !isSaving() && !isUploading(campaign.id)"
                            [class.hover:bg-slate-100]="effectiveEditable() && !isSaving() && !isUploading(campaign.id)"
                            [class.opacity-50]="!effectiveEditable() || isSaving() || isUploading(campaign.id)"
                            [class.cursor-not-allowed]="!effectiveEditable() || isSaving() || isUploading(campaign.id)"
                          >
                            <input
                              type="file"
                              accept="image/*"
                              class="sr-only"
                              [disabled]="!effectiveEditable() || isSaving() || isUploading(campaign.id)"
                              (change)="onUploadCreative($event, campaign.id, 'video')"
                            />
                            <span>+ Upload Video Cover</span>
                          </label>
                        </div>
                      </div>

                      @if (isUploading(campaign.id)) {
                        <p class="text-xs font-medium text-sky-700">
                          Compressing creative preview...
                        </p>
                      }

                      @if (uploadErrors()[campaign.id]; as uploadErr) {
                        <p class="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                          {{ uploadErr }}
                        </p>
                      }

                      @if (campaign.creatives.length === 0) {
                        <p class="text-xs text-slate-500">
                          No creatives uploaded yet. Upload an image or a video cover thumbnail.
                        </p>
                      } @else {
                        <div
                          cdkDropList
                          [cdkDropListData]="campaign.creatives"
                          [cdkDropListDisabled]="!effectiveEditable() || isSaving()"
                          (cdkDropListDropped)="onCreativeDrop(campaign.id, $event)"
                          class="space-y-3"
                        >
                          @for (creative of campaign.creatives; track creative.id; let cIdx = $index) {
                            <div
                              cdkDrag
                              cdkDragLockAxis="y"
                              [cdkDragDisabled]="!effectiveEditable() || isSaving()"
                              class="flex flex-col gap-3 rounded-lg border border-slate-200 bg-slate-50/70 p-3 sm:flex-row sm:items-start"
                            >
                              <div
                                *cdkDragPreview
                                class="flex w-72 items-center gap-3 rounded-lg border-2 border-[#2A3B45] bg-white px-3 py-2 shadow-xl"
                              >
                                <img
                                  [src]="creative.public_url"
                                  [alt]="creative.file_name"
                                  class="h-10 w-10 shrink-0 rounded object-cover"
                                />
                                <div class="min-w-0">
                                  <p class="truncate text-xs font-bold text-slate-800">
                                    Creative #{{ cIdx + 1 }} · {{ creative.headline || creative.file_name }}
                                  </p>
                                  <p class="truncate text-[11px] text-slate-500">
                                    Moving creative...
                                  </p>
                                </div>
                              </div>
                              <div
                                *cdkDragPlaceholder
                                class="min-h-[84px] rounded-lg border-2 border-dashed border-amber-400 bg-amber-50/60"
                              ></div>
                              <div class="flex items-start gap-2.5">
                                <button
                                  type="button"
                                  cdkDragHandle
                                  class="mt-1 cursor-grab rounded p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700 active:cursor-grabbing disabled:cursor-not-allowed disabled:opacity-40"
                                  [disabled]="!effectiveEditable() || isSaving()"
                                  aria-label="Drag to reorder creative"
                                >
                                  <svg class="h-4 w-4" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                                    <path d="M7 4a1.5 1.5 0 11-3 0 1.5 1.5 0 013 0zm0 6a1.5 1.5 0 11-3 0 1.5 1.5 0 013 0zm-1.5 7.5a1.5 1.5 0 100-3 1.5 1.5 0 000 3zM16 4a1.5 1.5 0 11-3 0 1.5 1.5 0 013 0zm-1.5 7.5a1.5 1.5 0 100-3 1.5 1.5 0 000 3zm1.5 4.5a1.5 1.5 0 11-3 0 1.5 1.5 0 013 0z" />
                                  </svg>
                                </button>

                                <div class="relative h-24 w-24 shrink-0 overflow-hidden rounded-md border border-slate-200 bg-white">
                                  <img
                                    [src]="creative.public_url"
                                    [alt]="creative.file_name"
                                    class="h-full w-full object-cover"
                                  />
                                  @if (creative.media_type === 'video') {
                                    <div
                                      class="absolute top-1 left-1 inline-flex items-center gap-0.5 rounded bg-slate-900/85 px-1.5 py-0.5 text-[9px] font-bold text-white"
                                      data-testid="video-badge"
                                    >
                                      <svg class="h-2.5 w-2.5" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                                        <path d="M6.3 2.841A1.5 1.5 0 004 4.11V15.89a1.5 1.5 0 002.3 1.269l9.344-5.89a1.5 1.5 0 000-2.538L6.3 2.84z" />
                                      </svg>
                                      <span>VIDEO</span>
                                    </div>
                                  }
                                  <span class="absolute bottom-1 left-1 rounded bg-black/65 px-1 py-0.5 text-[9px] font-semibold text-white">
                                    #{{ cIdx + 1 }}
                                  </span>
                                </div>
                              </div>

                              <div class="flex-1 space-y-2">
                                <div class="grid gap-2 sm:grid-cols-2">
                                  <div>
                                    <label
                                      [for]="'creative-headline-' + creative.id"
                                      class="block text-[11px] font-medium text-slate-600"
                                    >
                                      Headline
                                    </label>
                                    <input
                                      [id]="'creative-headline-' + creative.id"
                                      type="text"
                                      class="mt-0.5 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-[#2A3B45] focus:outline-none focus:ring-1 focus:ring-[#2A3B45] disabled:bg-slate-100 disabled:text-slate-500"
                                      placeholder="Handcrafted Goodyear Welted"
                                      [ngModel]="creative.headline"
                                      (ngModelChange)="updateCreativeField(campaign.id, creative.id, 'headline', $event)"
                                      [disabled]="!effectiveEditable() || isSaving()"
                                    />
                                  </div>
                                  <div>
                                    <label
                                      [for]="'creative-desc-' + creative.id"
                                      class="block text-[11px] font-medium text-slate-600"
                                    >
                                      Description
                                    </label>
                                    <input
                                      [id]="'creative-desc-' + creative.id"
                                      type="text"
                                      class="mt-0.5 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-[#2A3B45] focus:outline-none focus:ring-1 focus:ring-[#2A3B45] disabled:bg-slate-100 disabled:text-slate-500"
                                      placeholder="Shop the new collection"
                                      [ngModel]="creative.description"
                                      (ngModelChange)="updateCreativeField(campaign.id, creative.id, 'description', $event)"
                                      [disabled]="!effectiveEditable() || isSaving()"
                                    />
                                  </div>
                                </div>

                                <div class="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                                  <div class="flex flex-wrap items-center gap-2">
                                    <span class="font-medium text-slate-600">{{ creative.file_name }}</span>
                                    @if (creative.compression_info) {
                                      <span class="font-medium text-emerald-700">
                                        {{ creative.compression_info }}
                                      </span>
                                    }
                                  </div>
                                  @if (effectiveEditable()) {
                                    <button
                                      type="button"
                                      class="font-medium text-rose-700 hover:underline disabled:cursor-not-allowed disabled:opacity-40"
                                      [disabled]="!effectiveEditable() || isSaving()"
                                      (click)="removeCreative(campaign.id, creative)"
                                    >
                                      Remove Creative
                                    </button>
                                  }
                                </div>
                              </div>
                            </div>
                          }
                        </div>
                      }
                    </div>
                  </div>
                }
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
            <span>Save Paid Ads</span>
          }
        </button>
      </div>
    </section>
  `,
})
export class PaidAdsSectionComponent implements OnDestroy {
  private readonly calendarService = inject(CalendarService);
  private readonly imageCompression = inject(ImageCompressionService);

  readonly sectionRoot = viewChild<ElementRef<HTMLElement>>('sectionRoot');

  readonly dateStr = input.required<string>();
  readonly campaigns = input<AdCampaign[]>([]);
  readonly canEdit = input.required<boolean>();
  readonly lockedBy = input<PresenceEditor | null>(null);

  readonly editingFocus = output<boolean>();
  readonly saved = output<void>();

  readonly funnelStages = FUNNEL_STAGES;

  readonly draftCampaigns = signal<AdCampaign[]>([]);
  readonly expandedIds = signal<Record<string, boolean>>({});
  readonly isDirty = signal<boolean>(false);
  readonly isSaving = signal<boolean>(false);
  readonly showValidationErrors = signal<boolean>(false);
  readonly errorMessage = signal<string | null>(null);
  readonly successMessage = signal<string | null>(null);
  readonly conflictError = signal<string | null>(null);
  readonly uploadingCampaignIds = signal<Record<string, boolean>>({});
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
      const incoming = this.campaigns();
      if (currentDate !== this.syncedDate || !this.isDirty()) {
        if (currentDate !== this.syncedDate) {
          this.revokeAllPendingUploads();
          this.pendingDeletedStoragePaths = [];
        }
        this.hydrateFromCampaigns(currentDate, incoming);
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

  isExpanded(campaignId: string): boolean {
    return this.expandedIds()[campaignId] === true;
  }

  toggleCampaign(campaignId: string): void {
    this.expandedIds.update((prev) => ({
      ...prev,
      [campaignId]: prev[campaignId] !== true,
    }));
  }

  stageBadgeClass(stage: FunnelStage): string {
    return FUNNEL_STAGE_CLASSES[stage] ?? 'bg-slate-100 text-slate-700 border-slate-200';
  }

  campaignStatusLabel(campaign: AdCampaign): string {
    return getDerivedStatusLabel(deriveApprovalStatus(campaign));
  }

  campaignStatusBadgeClass(campaign: AdCampaign): string {
    return getDerivedStatusBadgeClass(deriveApprovalStatus(campaign));
  }

  isUploading(campaignId: string): boolean {
    return this.uploadingCampaignIds()[campaignId] === true;
  }

  hasCampaignNameError(campaign: AdCampaign): boolean {
    return this.showValidationErrors() && !campaign.campaign_name.trim();
  }

  hasCampaignUrlError(campaign: AdCampaign): boolean {
    return this.showValidationErrors() && !isValidCloudFolderLocation(campaign.cloud_folder_url);
  }

  addCampaign(): void {
    if (!this.effectiveEditable() || this.isSaving()) {
      return;
    }
    const newId = this.generateUuid();
    const newCampaign: AdCampaign = {
      id: newId,
      day_date: this.dateStr(),
      sort_order: this.draftCampaigns().length,
      campaign_name: '',
      funnel_stage: 'TOF',
      main_caption: '',
      ad_notes: '',
      cloud_folder_url: null,
      creatives: [],
      ...DEFAULT_APPROVAL_FIELDS,
    };
    this.draftCampaigns.update((list) => [...list, newCampaign]);
    this.expandedIds.update((prev) => ({ ...prev, [newId]: true }));
    this.markDirty();
  }

  removeCampaign(campaignId: string): void {
    if (!this.effectiveEditable() || this.isSaving()) {
      return;
    }
    const target = this.draftCampaigns().find((c) => c.id === campaignId);
    if (target) {
      for (const creative of target.creatives) {
        this.cleanupRemovedCreative(creative);
      }
    }
    this.draftCampaigns.update((list) =>
      list
        .filter((c) => c.id !== campaignId)
        .map((c, idx) => ({ ...c, sort_order: idx })),
    );
    this.markDirty();
  }

  updateCampaignField<K extends 'campaign_name' | 'funnel_stage' | 'main_caption' | 'ad_notes' | 'cloud_folder_url'>(
    campaignId: string,
    field: K,
    value: AdCampaign[K],
  ): void {
    if (!this.effectiveEditable() || this.isSaving()) {
      return;
    }
    this.draftCampaigns.update((list) =>
      list.map((c) => (c.id === campaignId ? { ...c, [field]: value } : c)),
    );
    this.markDirty();
  }

  updateCampaignApproval(campaignId: string, approval: ApprovalFields): void {
    if (!this.effectiveEditable() || this.isSaving()) {
      return;
    }
    this.draftCampaigns.update((list) =>
      list.map((c) => (c.id === campaignId ? { ...c, ...approval } : c)),
    );
    this.markDirty();
  }

  updateCreativeField(
    campaignId: string,
    creativeId: string,
    field: 'headline' | 'description',
    value: string,
  ): void {
    if (!this.effectiveEditable() || this.isSaving()) {
      return;
    }
    this.draftCampaigns.update((list) =>
      list.map((c) =>
        c.id === campaignId
          ? {
              ...c,
              creatives: c.creatives.map((cr) =>
                cr.id === creativeId ? { ...cr, [field]: value } : cr,
              ),
            }
          : c,
      ),
    );
    this.markDirty();
  }

  onCreativeDrop(campaignId: string, event: CdkDragDrop<AdCreativeItem[]>): void {
    if (
      !this.effectiveEditable() ||
      this.isSaving() ||
      event.previousIndex === event.currentIndex
    ) {
      return;
    }
    this.draftCampaigns.update((list) =>
      list.map((c) => {
        if (c.id !== campaignId) {
          return c;
        }
        const nextCreatives = [...c.creatives];
        moveItemInArray(nextCreatives, event.previousIndex, event.currentIndex);
        return { ...c, creatives: nextCreatives };
      }),
    );
    this.markDirty();
  }

  async onUploadCreative(event: Event, campaignId: string, mediaType: MediaType): Promise<void> {
    const inputEl = event.target as HTMLInputElement;
    const files = inputEl.files ? Array.from(inputEl.files) : [];
    inputEl.value = '';

    if (files.length === 0 || !this.effectiveEditable() || this.isSaving()) {
      return;
    }

    const activeDate = this.dateStr();
    this.uploadingCampaignIds.update((prev) => ({ ...prev, [campaignId]: true }));
    this.uploadErrors.update((prev) => {
      const next = { ...prev };
      delete next[campaignId];
      return next;
    });

    const batchEntries: Array<{
      id: string;
      compressed: CompressedImageResult;
      previewUrl: string;
    }> = [];
    const newCreatives: AdCreativeItem[] = [];

    try {
      for (const file of files) {
        const compressed = await this.imageCompression.compressToWebp(file);
        const previewUrl = await createLocalPreviewUrl(compressed.file);
        const creativeId = this.generateUuid();
        batchEntries.push({ id: creativeId, compressed, previewUrl });
        newCreatives.push({
          id: creativeId,
          storage_path: '',
          public_url: previewUrl,
          media_type: mediaType,
          headline: '',
          description: '',
          file_name: compressed.file.name,
          compression_info: compressed.summaryText,
        });
      }

      const campaignStillExists =
        this.syncedDate === activeDate &&
        this.draftCampaigns().some((c) => c.id === campaignId);
      if (!campaignStillExists) {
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

      if (newCreatives.length > 0) {
        this.draftCampaigns.update((list) =>
          list.map((c) =>
            c.id === campaignId
              ? { ...c, creatives: [...c.creatives, ...newCreatives] }
              : c,
          ),
        );
        this.markDirty();
      }
    } catch (error) {
      for (const entry of batchEntries) {
        revokeLocalPreviewUrl(entry.previewUrl);
      }
      const msg = error instanceof Error ? error.message : 'Failed to compress creative preview.';
      this.uploadErrors.update((prev) => ({ ...prev, [campaignId]: msg }));
    } finally {
      this.uploadingCampaignIds.update((prev) => {
        const next = { ...prev };
        delete next[campaignId];
        return next;
      });
    }
  }

  removeCreative(campaignId: string, creative: AdCreativeItem): void {
    if (!this.effectiveEditable() || this.isSaving()) {
      return;
    }
    this.cleanupRemovedCreative(creative);
    this.draftCampaigns.update((list) =>
      list.map((c) =>
        c.id === campaignId
          ? { ...c, creatives: c.creatives.filter((cr) => cr.id !== creative.id) }
          : c,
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
    this.hydrateFromCampaigns(this.dateStr(), this.campaigns());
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

    const currentList = this.draftCampaigns();
    for (const campaign of currentList) {
      if (!campaign.campaign_name.trim()) {
        this.expandedIds.update((prev) => ({ ...prev, [campaign.id]: true }));
        this.errorMessage.set('Each ad campaign must have a Campaign Name.');
        return false;
      }
      if (!isValidCloudFolderLocation(campaign.cloud_folder_url)) {
        this.expandedIds.update((prev) => ({ ...prev, [campaign.id]: true }));
        this.errorMessage.set(
          'Each ad campaign requires a valid Cloud Folder URL or network drive path.',
        );
        return false;
      }
    }

    this.isSaving.set(true);
    const uploadedInAttempt: Array<{
      creativeId: string;
      storagePath: string;
      previewUrl: string;
    }> = [];
    try {
      const uploadedByCreativeId = new Map<string, UploadedMediaResult>();
      for (const campaign of currentList) {
        for (const creative of campaign.creatives) {
          const pending = this.pendingUploads.get(creative.id);
          if (pending) {
            const uploaded = await this.imageCompression.uploadCompressedFile(
              pending.compressed,
              this.dateStr(),
              'ads',
            );
            uploadedInAttempt.push({
              creativeId: creative.id,
              storagePath: uploaded.storage_path,
              previewUrl: pending.previewUrl,
            });
            uploadedByCreativeId.set(creative.id, uploaded);
          }
        }
      }

      const normalized = currentList.map((c, idx) => ({
        ...c,
        day_date: this.dateStr(),
        sort_order: idx,
        campaign_name: c.campaign_name.trim(),
        cloud_folder_url: c.cloud_folder_url?.trim() || null,
        creatives: c.creatives.map((creative) => {
          const uploaded = uploadedByCreativeId.get(creative.id);
          if (!uploaded) {
            return { ...creative };
          }
          return {
            ...creative,
            storage_path: uploaded.storage_path,
            public_url: uploaded.public_url,
            file_name: uploaded.file_name,
            compression_info: uploaded.compression_info,
          };
        }),
      }));

      const result = await this.calendarService.saveAdCampaigns(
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
            result.error ?? 'Paid Ads were updated by another editor. Reload or overwrite.',
          );
        } else {
          this.errorMessage.set(result.error ?? 'Failed to save Paid Ads.');
        }
        return false;
      }

      for (const entry of uploadedInAttempt) {
        revokeLocalPreviewUrl(entry.previewUrl);
        this.pendingUploads.delete(entry.creativeId);
      }
      this.revokeAllPendingUploads();

      const toDelete = [...this.pendingDeletedStoragePaths];
      this.pendingDeletedStoragePaths = [];
      await this.bestEffortDeletePaths(toDelete);

      this.hydrateFromCampaigns(this.dateStr(), result.data ?? []);
      this.successMessage.set('Paid Ads saved.');
      this.editingFocus.emit(false);
      this.saved.emit();
      return true;
    } catch (error) {
      await this.bestEffortDeletePaths(uploadedInAttempt.map((u) => u.storagePath));
      this.restorePendingPreviewsInDraft();
      this.errorMessage.set(error instanceof Error ? error.message : 'Failed to save Paid Ads.');
      return false;
    } finally {
      this.isSaving.set(false);
    }
  }

  private hydrateFromCampaigns(dateStr: string, incoming: AdCampaign[]): void {
    this.syncedDate = dateStr;
    this.expectedSnapshot = computeSnapshotFingerprint(incoming);
    const cloned = incoming.map((c, idx) => ({
      ...c,
      sort_order: idx,
      creatives: c.creatives.map((cr) => ({ ...cr })),
      ...normalizeApprovalFields(c),
    }));
    this.draftCampaigns.set(cloned);

    const nextExpanded: Record<string, boolean> = {};
    for (const c of cloned) {
      nextExpanded[c.id] = this.expandedIds()[c.id] ?? true;
    }
    this.expandedIds.set(nextExpanded);

    this.hydratedBaseline = this.buildDraftSnapshot();
    this.isDirty.set(false);
    this.showValidationErrors.set(false);
    this.conflictError.set(null);
    this.errorMessage.set(null);
  }

  private buildDraftSnapshot(): string {
    return JSON.stringify(
      this.draftCampaigns().map((c, idx) => {
        const approval = normalizeApprovalFields(c);
        return {
          id: c.id,
          day_date: c.day_date,
          sort_order: idx,
          campaign_name: c.campaign_name,
          funnel_stage: c.funnel_stage,
          main_caption: c.main_caption,
          ad_notes: c.ad_notes,
          cloud_folder_url: c.cloud_folder_url ?? '',
          workflow_stage: approval.workflow_stage,
          brand_manager_status: approval.brand_manager_status,
          brand_owner_status: approval.brand_owner_status,
          revision_notes: approval.revision_notes,
          creatives: c.creatives.map((cr) => ({
            id: cr.id,
            storage_path: cr.storage_path,
            public_url: cr.public_url,
            media_type: cr.media_type,
            headline: cr.headline,
            description: cr.description,
            file_name: cr.file_name,
            compression_info: cr.compression_info ?? null,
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

  private cleanupRemovedCreative(creative: AdCreativeItem): void {
    const pending = this.pendingUploads.get(creative.id);
    if (pending) {
      revokeLocalPreviewUrl(pending.previewUrl);
      this.pendingUploads.delete(creative.id);
      return;
    }
    if (
      creative.storage_path &&
      !this.pendingDeletedStoragePaths.includes(creative.storage_path)
    ) {
      this.pendingDeletedStoragePaths.push(creative.storage_path);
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
    this.draftCampaigns.update((list) =>
      list.map((campaign) => ({
        ...campaign,
        creatives: campaign.creatives.map((creative) => {
          const pending = this.pendingUploads.get(creative.id);
          if (!pending) {
            return creative;
          }
          return {
            ...creative,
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
        console.error('Storage deletion failed for creative path:', path, err);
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
