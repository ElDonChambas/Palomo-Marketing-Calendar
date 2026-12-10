import { Component, computed, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  ApprovalDecision,
  ApprovalFields,
  WorkflowStage,
} from '../../../models/calendar.models';
import {
  APPROVAL_DECISION_OPTIONS,
  deriveApprovalStatus,
  getDerivedStatusBadgeClass,
  getDerivedStatusLabel,
  normalizeApprovalFields,
  WORKFLOW_STAGE_OPTIONS,
} from '../../../utils/approval-helpers';

@Component({
  selector: 'app-approval-status-bar',
  standalone: true,
  imports: [FormsModule],
  template: `
    <div
      class="rounded-lg border p-3 transition-colors"
      [class.border-rose-200]="isRejected()"
      [class.bg-rose-50/50]="isRejected()"
      [class.border-emerald-200]="!isRejected() && derivedStatus() === 'fully_approved'"
      [class.bg-emerald-50/40]="!isRejected() && derivedStatus() === 'fully_approved'"
      [class.border-slate-200]="!isRejected() && derivedStatus() !== 'fully_approved'"
      [class.bg-white]="!isRejected() && derivedStatus() !== 'fully_approved'"
      data-testid="approval-status-bar"
    >
      <div class="flex flex-wrap items-center justify-between gap-2.5">
        <div class="flex flex-wrap items-center gap-2">
          <span class="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Status & Approvals
          </span>
          <span
            class="inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-bold"
            [class]="derivedBadgeClass()"
            data-testid="derived-approval-badge"
          >
            {{ derivedLabel() }}
          </span>
        </div>

        <div class="flex flex-wrap items-center gap-3">
          <!-- Production Stage Selector -->
          <div class="flex items-center gap-1.5">
            <label
              [for]="'stage-' + controlId()"
              class="text-[11px] font-medium text-slate-600"
            >
              Stage
            </label>
            <select
              [id]="'stage-' + controlId()"
              class="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-800 focus:border-[#2A3B45] focus:outline-none focus:ring-1 focus:ring-[#2A3B45] disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500"
              [ngModel]="normalized().workflow_stage"
              (ngModelChange)="onStageChange($event)"
              [disabled]="disabled()"
              data-testid="workflow-stage-select"
            >
              @for (opt of stageOptions; track opt.value) {
                <option [value]="opt.value">{{ opt.label }}</option>
              }
            </select>
          </div>

          <!-- Brand Manager (Fabricio) Independent Sign-Off -->
          <div class="flex items-center gap-1.5">
            <span class="text-[11px] font-semibold text-slate-700" title="Brand Manager">
              Fabricio (BM):
            </span>
            <div
              class="inline-flex overflow-hidden rounded-md border border-slate-300 bg-slate-50"
              role="group"
              aria-label="Brand Manager (Fabricio) approval"
            >
              @for (opt of decisionOptions; track opt.value) {
                <button
                  type="button"
                  class="px-2 py-0.5 text-[11px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-55"
                  [class]="decisionButtonClass(normalized().brand_manager_status, opt.value)"
                  [attr.aria-pressed]="normalized().brand_manager_status === opt.value"
                  [attr.data-testid]="'fabricio-' + opt.value"
                  [disabled]="disabled()"
                  (click)="onDecisionChange('brand_manager_status', opt.value)"
                >
                  {{ opt.label }}
                </button>
              }
            </div>
          </div>

          <!-- Brand Owner (REP) Independent Sign-Off -->
          <div class="flex items-center gap-1.5">
            <span class="text-[11px] font-semibold text-slate-700" title="Brand Owner">
              REP (Owner):
            </span>
            <div
              class="inline-flex overflow-hidden rounded-md border border-slate-300 bg-slate-50"
              role="group"
              aria-label="Brand Owner (REP) approval"
            >
              @for (opt of decisionOptions; track opt.value) {
                <button
                  type="button"
                  class="px-2 py-0.5 text-[11px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-55"
                  [class]="decisionButtonClass(normalized().brand_owner_status, opt.value)"
                  [attr.aria-pressed]="normalized().brand_owner_status === opt.value"
                  [attr.data-testid]="'rep-' + opt.value"
                  [disabled]="disabled()"
                  (click)="onDecisionChange('brand_owner_status', opt.value)"
                >
                  {{ opt.label }}
                </button>
              }
            </div>
          </div>
        </div>
      </div>

      <!-- Shared Revision Notes (shown when either Fabricio or REP rejects, or if previous notes remain) -->
      @if (showRevisionNotes()) {
        <div class="mt-3 border-t border-rose-200/80 pt-2.5">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <label
              [for]="'rev-notes-' + controlId()"
              class="block text-xs font-semibold"
              [class.text-rose-800]="isRejected()"
              [class.text-slate-700]="!isRejected()"
            >
              @if (isRejected()) {
                Revision Notes for Design Team ({{ rejectedByLabel() }})
              } @else {
                Previous Revision Notes
              }
            </label>
            @if (!isRejected() && normalized().revision_notes.trim().length > 0 && !disabled()) {
              <button
                type="button"
                class="text-[11px] font-medium text-slate-500 hover:text-rose-700 hover:underline"
                (click)="onNotesChange('')"
              >
                Clear notes
              </button>
            }
          </div>

          <textarea
            [id]="'rev-notes-' + controlId()"
            rows="2"
            class="mt-1 w-full rounded-lg border bg-white px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#2A3B45] focus:outline-none focus:ring-1 focus:ring-[#2A3B45] disabled:bg-slate-100 disabled:text-slate-500"
            [class.border-rose-300]="isRejected()"
            [class.border-slate-300]="!isRejected()"
            placeholder="Describe the requested adjustments or feedback for the design team..."
            [ngModel]="normalized().revision_notes"
            (ngModelChange)="onNotesChange($event)"
            [disabled]="disabled()"
            data-testid="revision-notes-textarea"
          ></textarea>
        </div>
      }
    </div>
  `,
})
export class ApprovalStatusBarComponent {
  readonly controlId = input.required<string>();
  readonly value = input<Partial<ApprovalFields> | null | undefined>(undefined);
  readonly disabled = input<boolean>(false);

  readonly valueChange = output<ApprovalFields>();

  readonly stageOptions = WORKFLOW_STAGE_OPTIONS;
  readonly decisionOptions = APPROVAL_DECISION_OPTIONS;

  readonly normalized = computed<ApprovalFields>(() => normalizeApprovalFields(this.value()));
  readonly derivedStatus = computed(() => deriveApprovalStatus(this.normalized()));
  readonly derivedLabel = computed(() => getDerivedStatusLabel(this.derivedStatus()));
  readonly derivedBadgeClass = computed(() => getDerivedStatusBadgeClass(this.derivedStatus()));

  readonly isRejected = computed<boolean>(
    () =>
      this.normalized().brand_manager_status === 'rejected' ||
      this.normalized().brand_owner_status === 'rejected',
  );

  readonly showRevisionNotes = computed<boolean>(
    () => this.isRejected() || this.normalized().revision_notes.trim().length > 0,
  );

  readonly rejectedByLabel = computed<string>(() => {
    const n = this.normalized();
    const parts: string[] = [];
    if (n.brand_manager_status === 'rejected') {
      parts.push('Fabricio');
    }
    if (n.brand_owner_status === 'rejected') {
      parts.push('REP');
    }
    return parts.length > 0 ? `Rejected by ${parts.join(' & ')}` : 'Rejected';
  });

  onStageChange(stage: WorkflowStage): void {
    if (this.disabled()) {
      return;
    }
    this.valueChange.emit({
      ...this.normalized(),
      workflow_stage: stage,
    });
  }

  onDecisionChange(
    field: 'brand_manager_status' | 'brand_owner_status',
    decision: ApprovalDecision,
  ): void {
    if (this.disabled()) {
      return;
    }
    const current = this.normalized();
    if (current[field] === decision) {
      return;
    }
    this.valueChange.emit({
      ...current,
      [field]: decision,
    });
  }

  onNotesChange(notes: string): void {
    if (this.disabled()) {
      return;
    }
    this.valueChange.emit({
      ...this.normalized(),
      revision_notes: notes,
    });
  }

  decisionButtonClass(current: ApprovalDecision, target: ApprovalDecision): string {
    if (current !== target) {
      return 'bg-transparent text-slate-600 hover:bg-slate-200/70';
    }
    switch (target) {
      case 'approved':
        return 'bg-emerald-600 text-white';
      case 'rejected':
        return 'bg-rose-600 text-white';
      case 'pending':
        return 'bg-slate-600 text-white';
    }
  }
}

