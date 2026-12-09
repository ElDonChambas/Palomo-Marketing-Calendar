import { Component, HostListener, input, output } from '@angular/core';
import { AuditLogEntry, DetailSection } from '../../models/calendar.models';
import { formatDayDetailHeading } from '../../utils/date-helpers';

const SECTION_META: Record<DetailSection, { label: string; badgeClass: string }> = {
  header: {
    label: 'Day Overview',
    badgeClass: 'bg-slate-100 text-[#2A3B45] border-slate-300',
  },
  meta_posts: {
    label: 'Meta Posts',
    badgeClass: 'bg-sky-50 text-sky-800 border-sky-200',
  },
  paid_ads: {
    label: 'Paid Ads',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  newsletter: {
    label: 'Newsletter',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  notes: {
    label: 'Notes',
    badgeClass: 'bg-purple-50 text-purple-800 border-purple-200',
  },
};

@Component({
  selector: 'app-history-drawer',
  standalone: true,
  template: `
    @if (isOpen()) {
      <div
        class="fixed inset-0 z-50 flex justify-end bg-slate-900/45 backdrop-blur-[1px]"
        role="dialog"
        aria-modal="true"
        aria-label="Day Change History"
        (click)="onBackdropClick($event)"
      >
        <aside
          class="flex h-full w-full max-w-md flex-col bg-white shadow-2xl border-l border-slate-200"
          (click)="$event.stopPropagation()"
        >
          <div class="flex items-start justify-between gap-3 border-b border-slate-200 bg-[#2A3B45] px-5 py-4 text-white">
            <div>
              <h2 class="text-base font-semibold tracking-wide">Change History</h2>
              <p class="mt-0.5 text-xs text-slate-300">
                {{ formattedDateHeading() }}
              </p>
            </div>
            <button
              type="button"
              class="rounded-md p-1.5 text-slate-300 transition hover:bg-white/10 hover:text-white"
              aria-label="Close Change History"
              (click)="closed.emit()"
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

          <div class="flex-1 overflow-y-auto p-5 palomo-scroll">
            @if (isLoading()) {
              <div class="flex items-center justify-center py-12 text-sm text-slate-500">
                Loading change history...
              </div>
            } @else if (entries().length === 0) {
              <div class="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-6 text-center">
                <p class="text-sm font-medium text-slate-700">No recorded changes yet</p>
                <p class="mt-1 text-xs text-slate-500">
                  Changes saved to Day Overview, Meta Posts, Paid Ads, Newsletter, or Notes appear here.
                </p>
              </div>
            } @else {
              <ol class="space-y-3">
                @for (entry of entries(); track entry.id) {
                  <li class="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5">
                    <div class="flex items-center justify-between gap-2">
                      <span
                        class="inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold"
                        [class]="sectionBadgeClass(entry.section)"
                      >
                        {{ sectionLabel(entry.section) }}
                      </span>
                      <time class="text-[11px] text-slate-500" [attr.datetime]="entry.created_at">
                        {{ formatTimestamp(entry.created_at) }}
                      </time>
                    </div>
                    <p class="mt-2 text-sm font-medium text-slate-800">
                      {{ entry.action_summary }}
                    </p>
                    <p class="mt-1 text-xs text-slate-500">
                      By <span class="font-medium text-slate-700">{{ entry.user_name }}</span>
                      @if (entry.user_email) {
                        <span> · {{ entry.user_email }}</span>
                      }
                    </p>
                  </li>
                }
              </ol>
            }
          </div>

          <div class="border-t border-slate-200 bg-slate-50 px-5 py-3 text-right">
            <button
              type="button"
              class="rounded-md border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100"
              (click)="closed.emit()"
            >
              Close
            </button>
          </div>
        </aside>
      </div>
    }
  `,
})
export class HistoryDrawerComponent {
  readonly isOpen = input<boolean>(false);
  readonly dateStr = input<string>('');
  readonly entries = input<AuditLogEntry[]>([]);
  readonly isLoading = input<boolean>(false);

  readonly closed = output<void>();

  @HostListener('document:keydown.escape')
  onEscapeKey(): void {
    if (this.isOpen()) {
      this.closed.emit();
    }
  }

  onBackdropClick(event: MouseEvent): void {
    if (event.target === event.currentTarget) {
      this.closed.emit();
    }
  }

  formattedDateHeading(): string {
    const d = this.dateStr();
    return d ? formatDayDetailHeading(d) : '';
  }

  sectionLabel(section: DetailSection): string {
    return SECTION_META[section]?.label ?? section;
  }

  sectionBadgeClass(section: DetailSection): string {
    return SECTION_META[section]?.badgeClass ?? 'bg-slate-100 text-slate-700 border-slate-200';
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
}
