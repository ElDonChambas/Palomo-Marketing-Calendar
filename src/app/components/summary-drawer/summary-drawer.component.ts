import { Component, computed, effect, inject, input, output, signal } from '@angular/core';
import {
  ApprovalDecision,
  ApprovalFields,
  FunnelStage,
  MetaPost,
} from '../../models/calendar.models';
import { CalendarService } from '../../services/calendar.service';
import {
  deriveApprovalStatus,
  getDecisionBadgeClass,
  getDecisionLabel,
  getDecisionShortSymbol,
  getDerivedStatusBadgeClass,
  getDerivedStatusLabel,
  isItemRejected,
  matchesSummaryApprovalFilter,
  normalizeApprovalFields,
  SUMMARY_APPROVAL_FILTER_OPTIONS,
  SummaryApprovalFilter,
} from '../../utils/approval-helpers';
import { parseIsoDate } from '../../utils/date-helpers';

export type SummaryTab = 'meta' | 'ads' | 'newsletter' | 'notes';

const SHORT_MONTH_LABELS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

@Component({
  selector: 'app-summary-drawer',
  standalone: true,
  templateUrl: './summary-drawer.component.html',
})
export class SummaryDrawerComponent {
  private readonly calendarService = inject(CalendarService);

  readonly forceCollapsed = input<boolean>(false);
  readonly daySelected = output<string>();

  readonly isExpanded = signal<boolean>(false);
  readonly activeTab = signal<SummaryTab>('meta');
  readonly statusFilter = signal<SummaryApprovalFilter>('all');

  readonly statusFilterOptions = SUMMARY_APPROVAL_FILTER_OPTIONS;
  readonly metrics = this.calendarService.summaryMetrics;

  readonly filteredMetaPosts = computed(() =>
    this.metrics().metaPosts.filter((p) => matchesSummaryApprovalFilter(p, this.statusFilter())),
  );

  readonly filteredAdCampaigns = computed(() =>
    this.metrics().adCampaigns.filter((a) => matchesSummaryApprovalFilter(a, this.statusFilter())),
  );

  readonly filteredNewsletters = computed(() =>
    this.metrics().newsletters.filter((n) => matchesSummaryApprovalFilter(n, this.statusFilter())),
  );

  readonly approvalOverview = computed(() => {
    const m = this.metrics();
    const allApprovable: Array<Partial<ApprovalFields>> = [
      ...m.metaPosts,
      ...m.adCampaigns,
      ...m.newsletters,
    ];
    let needsRevisions = 0;
    let pendingApproval = 0;
    let fullyApproved = 0;

    for (const item of allApprovable) {
      const derived = deriveApprovalStatus(item);
      if (derived === 'needs_revisions') {
        needsRevisions++;
      } else if (derived === 'fully_approved') {
        fullyApproved++;
      } else if (
        derived === 'pending_approval' ||
        derived === 'approved_fabricio' ||
        derived === 'approved_rep'
      ) {
        pendingApproval++;
      }
    }

    return { needsRevisions, pendingApproval, fullyApproved };
  });

  readonly summaryText = computed(() => {
    const m = this.metrics();
    const metaLabel = m.metaPostCount === 1 ? 'Meta Post' : 'Meta Posts';
    const adsLabel = m.adCampaignCount === 1 ? 'Paid Ad' : 'Paid Ads';
    const nlLabel = m.newsletterCount === 1 ? 'Newsletter' : 'Newsletters';
    const notesLabel = m.noteCount === 1 ? 'Note' : 'Notes';

    return `${m.metaPostCount} ${metaLabel} · ${m.adCampaignCount} ${adsLabel} · ${m.newsletterCount} ${nlLabel} · ${m.noteCount} ${notesLabel} planned for selected dates`;
  });

  constructor() {
    effect(() => {
      if (this.forceCollapsed()) {
        this.isExpanded.set(false);
      }
    });
  }

  toggleExpanded(): void {
    this.isExpanded.update((open) => !open);
  }

  setActiveTab(tab: SummaryTab): void {
    this.activeTab.set(tab);
  }

  setStatusFilter(filter: SummaryApprovalFilter): void {
    this.statusFilter.set(filter);
  }

  activeTabCountForFilter(filter: SummaryApprovalFilter): number {
    const tab = this.activeTab();
    const m = this.metrics();
    const list: Array<Partial<ApprovalFields>> =
      tab === 'meta'
        ? m.metaPosts
        : tab === 'ads'
          ? m.adCampaigns
          : tab === 'newsletter'
            ? m.newsletters
            : [];
    return list.filter((item) => matchesSummaryApprovalFilter(item, filter)).length;
  }

  onSelectDay(dayDate: string): void {
    this.isExpanded.set(false);
    this.daySelected.emit(dayDate);
  }

  formatShortDate(dateStr: string): string {
    const parsed = parseIsoDate(dateStr);
    if (Number.isNaN(parsed.getTime())) {
      return dateStr;
    }
    return `${SHORT_MONTH_LABELS[parsed.getMonth()]} ${parsed.getDate()}`;
  }

  hasVideoMedia(post: MetaPost): boolean {
    return post.media_items.some((item) => item.media_type === 'video');
  }

  statusLabel(item: Partial<ApprovalFields>): string {
    return getDerivedStatusLabel(deriveApprovalStatus(item));
  }

  statusBadgeClass(item: Partial<ApprovalFields>): string {
    return getDerivedStatusBadgeClass(deriveApprovalStatus(item));
  }

  managerDecision(item: Partial<ApprovalFields>): ApprovalDecision {
    return normalizeApprovalFields(item).brand_manager_status;
  }

  ownerDecision(item: Partial<ApprovalFields>): ApprovalDecision {
    return normalizeApprovalFields(item).brand_owner_status;
  }

  decisionClass(decision: ApprovalDecision): string {
    return getDecisionBadgeClass(decision);
  }

  decisionSymbol(decision: ApprovalDecision): string {
    return getDecisionShortSymbol(decision);
  }

  decisionLabel(decision: ApprovalDecision): string {
    return getDecisionLabel(decision);
  }

  isRejected(item: Partial<ApprovalFields>): boolean {
    return isItemRejected(item);
  }

  revisionNotes(item: Partial<ApprovalFields>): string {
    return normalizeApprovalFields(item).revision_notes.trim();
  }

  funnelBadgeClass(stage: FunnelStage): string {
    switch (stage) {
      case 'TOF':
        return 'bg-sky-100 text-sky-800 border-sky-200';
      case 'TOM':
        return 'bg-indigo-100 text-indigo-800 border-indigo-200';
      case 'MOF':
        return 'bg-amber-100 text-amber-800 border-amber-200';
      case 'BOF':
        return 'bg-emerald-100 text-emerald-800 border-emerald-200';
    }
  }
}
