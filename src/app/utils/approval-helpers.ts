import {
  ApprovalDecision,
  ApprovalFields,
  DayApprovalIndicator,
  DerivedApprovalStatus,
  WorkflowStage,
} from '../models/calendar.models';

export type SummaryApprovalFilter =
  | 'all'
  | 'not_started'
  | 'in_progress'
  | 'pending_approval'
  | 'needs_revisions'
  | 'fully_approved';

export const WORKFLOW_STAGE_OPTIONS: ReadonlyArray<{ value: WorkflowStage; label: string }> = [
  { value: 'not_started', label: 'Not Started' },
  { value: 'in_progress', label: 'In Progress' },
  { value: 'pending_approval', label: 'Pending Approval' },
];

export const APPROVAL_DECISION_OPTIONS: ReadonlyArray<{ value: ApprovalDecision; label: string }> =
  [
    { value: 'pending', label: 'Pending' },
    { value: 'approved', label: 'Approved' },
    { value: 'rejected', label: 'Rejected' },
  ];

export const SUMMARY_APPROVAL_FILTER_OPTIONS: ReadonlyArray<{
  value: SummaryApprovalFilter;
  label: string;
}> = [
  { value: 'all', label: 'All' },
  { value: 'pending_approval', label: 'Pending Approval' },
  { value: 'needs_revisions', label: 'Needs Revisions' },
  { value: 'fully_approved', label: 'Fully Approved' },
  { value: 'in_progress', label: 'In Progress' },
  { value: 'not_started', label: 'Not Started' },
];

export const DEFAULT_APPROVAL_FIELDS: Readonly<ApprovalFields> = {
  workflow_stage: 'not_started',
  brand_manager_status: 'pending',
  brand_owner_status: 'pending',
  revision_notes: '',
};

const VALID_STAGES = new Set<string>(['not_started', 'in_progress', 'pending_approval']);
const VALID_DECISIONS = new Set<string>(['pending', 'approved', 'rejected']);

export function normalizeApprovalFields(
  item?: Partial<ApprovalFields> | null,
): ApprovalFields {
  const stage =
    typeof item?.workflow_stage === 'string' && VALID_STAGES.has(item.workflow_stage)
      ? (item.workflow_stage as WorkflowStage)
      : 'not_started';
  const manager =
    typeof item?.brand_manager_status === 'string' && VALID_DECISIONS.has(item.brand_manager_status)
      ? (item.brand_manager_status as ApprovalDecision)
      : 'pending';
  const owner =
    typeof item?.brand_owner_status === 'string' && VALID_DECISIONS.has(item.brand_owner_status)
      ? (item.brand_owner_status as ApprovalDecision)
      : 'pending';

  return {
    workflow_stage: stage,
    brand_manager_status: manager,
    brand_owner_status: owner,
    revision_notes: typeof item?.revision_notes === 'string' ? item.revision_notes : '',
  };
}

export function isItemRejected(item?: Partial<ApprovalFields> | null): boolean {
  const norm = normalizeApprovalFields(item);
  return norm.brand_manager_status === 'rejected' || norm.brand_owner_status === 'rejected';
}

export function hasNonDefaultApproval(item?: Partial<ApprovalFields> | null): boolean {
  const norm = normalizeApprovalFields(item);
  return (
    norm.workflow_stage !== 'not_started' ||
    norm.brand_manager_status !== 'pending' ||
    norm.brand_owner_status !== 'pending' ||
    norm.revision_notes.trim().length > 0
  );
}

export function deriveApprovalStatus(
  item?: Partial<ApprovalFields> | null,
): DerivedApprovalStatus {
  const norm = normalizeApprovalFields(item);
  if (norm.brand_manager_status === 'rejected' || norm.brand_owner_status === 'rejected') {
    return 'needs_revisions';
  }
  if (norm.brand_manager_status === 'approved' && norm.brand_owner_status === 'approved') {
    return 'fully_approved';
  }
  if (norm.brand_manager_status === 'approved') {
    return 'approved_fabricio';
  }
  if (norm.brand_owner_status === 'approved') {
    return 'approved_rep';
  }
  return norm.workflow_stage;
}

export function getDerivedStatusLabel(status: DerivedApprovalStatus): string {
  switch (status) {
    case 'not_started':
      return 'Not Started';
    case 'in_progress':
      return 'In Progress';
    case 'pending_approval':
      return 'Pending Approval';
    case 'approved_fabricio':
      return 'Approved by Fabricio';
    case 'approved_rep':
      return 'Approved by REP';
    case 'fully_approved':
      return 'Fully Approved';
    case 'needs_revisions':
      return 'Needs Revisions';
  }
}

export function getDerivedStatusBadgeClass(status: DerivedApprovalStatus): string {
  switch (status) {
    case 'not_started':
      return 'bg-slate-100 text-slate-600 border-slate-200';
    case 'in_progress':
      return 'bg-sky-50 text-sky-800 border-sky-200';
    case 'pending_approval':
      return 'bg-amber-50 text-amber-800 border-amber-200';
    case 'approved_fabricio':
    case 'approved_rep':
      return 'bg-teal-50 text-teal-800 border-teal-200';
    case 'fully_approved':
      return 'bg-emerald-100 text-emerald-800 border-emerald-300';
    case 'needs_revisions':
      return 'bg-rose-100 text-rose-800 border-rose-300';
  }
}

export function getDecisionBadgeClass(decision: ApprovalDecision): string {
  switch (decision) {
    case 'approved':
      return 'bg-emerald-50 text-emerald-800 border-emerald-200';
    case 'rejected':
      return 'bg-rose-50 text-rose-800 border-rose-200';
    case 'pending':
      return 'bg-slate-100 text-slate-500 border-slate-200';
  }
}

export function getDecisionShortSymbol(decision: ApprovalDecision): string {
  switch (decision) {
    case 'approved':
      return '✓';
    case 'rejected':
      return '✕';
    case 'pending':
      return '·';
  }
}

export function getDecisionLabel(decision: ApprovalDecision): string {
  switch (decision) {
    case 'approved':
      return 'Approved';
    case 'rejected':
      return 'Rejected';
    case 'pending':
      return 'Pending';
  }
}

export function matchesSummaryApprovalFilter(
  item: Partial<ApprovalFields> | null | undefined,
  filter: SummaryApprovalFilter,
): boolean {
  if (filter === 'all') {
    return true;
  }
  const derived = deriveApprovalStatus(item);
  if (filter === 'pending_approval') {
    return (
      derived === 'pending_approval' ||
      derived === 'approved_fabricio' ||
      derived === 'approved_rep'
    );
  }
  return derived === filter;
}

export function deriveDayApprovalIndicator(
  items: ReadonlyArray<Partial<ApprovalFields>>,
): DayApprovalIndicator {
  if (items.length === 0) {
    return 'none';
  }
  const statuses = items.map((item) => deriveApprovalStatus(item));
  if (statuses.some((s) => s === 'needs_revisions')) {
    return 'rejected';
  }
  if (statuses.every((s) => s === 'fully_approved')) {
    return 'approved';
  }
  if (
    statuses.some(
      (s) =>
        s === 'pending_approval' ||
        s === 'approved_fabricio' ||
        s === 'approved_rep' ||
        s === 'fully_approved',
    )
  ) {
    return 'pending';
  }
  return 'none';
}

export function getDayApprovalIndicatorTitle(indicator: DayApprovalIndicator): string {
  switch (indicator) {
    case 'rejected':
      return 'Needs Revisions — rejected item(s) on this day';
    case 'pending':
      return 'Pending Approval — awaiting sign-off';
    case 'approved':
      return 'Fully Approved — all items approved by Fabricio & REP';
    case 'none':
      return '';
  }
}

