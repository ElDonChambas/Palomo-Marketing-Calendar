import { Component, computed, effect, inject, input, output, signal } from '@angular/core';
import { FunnelStage, MetaPost } from '../../models/calendar.models';
import { CalendarService } from '../../services/calendar.service';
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

  readonly metrics = this.calendarService.summaryMetrics;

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
