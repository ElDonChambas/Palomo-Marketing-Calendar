import {
  Component,
  computed,
  DestroyRef,
  effect,
  HostListener,
  inject,
  OnDestroy,
  OnInit,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import {
  AuditLogEntry,
  DetailSection,
  SupportedYear,
} from '../../models/calendar.models';
import { AUTH_SERVICE } from '../../services/auth.service';
import { CalendarService } from '../../services/calendar.service';
import { PresenceService } from '../../services/presence.service';
import {
  deriveSeasonFromDate,
  formatDayDetailHeading,
  isDateEditable,
  isValidSupportedDate,
} from '../../utils/date-helpers';
import { HistoryDrawerComponent } from './history-drawer.component';
import { MetaPostsSectionComponent } from './sections/meta-posts-section.component';
import { NewsletterSectionComponent } from './sections/newsletter-section.component';
import { NotesSectionComponent } from './sections/notes-section.component';
import { OverviewSectionComponent } from './sections/overview-section.component';
import { PaidAdsSectionComponent } from './sections/paid-ads-section.component';

const SECTION_LABELS: Record<DetailSection, string> = {
  header: 'Day Overview',
  meta_posts: 'Meta Posts',
  paid_ads: 'Paid Ads',
  newsletter: 'Newsletter',
  notes: 'Notes',
};

@Component({
  selector: 'app-day-detail',
  standalone: true,
  imports: [
    HistoryDrawerComponent,
    OverviewSectionComponent,
    MetaPostsSectionComponent,
    PaidAdsSectionComponent,
    NewsletterSectionComponent,
    NotesSectionComponent,
  ],
  templateUrl: './day-detail.component.html',
})
export class DayDetailComponent implements OnInit, OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly calendarService = inject(CalendarService);
  private readonly authService = inject(AUTH_SERVICE);
  private readonly presenceService = inject(PresenceService);

  readonly dateStr = signal<string>('');
  readonly isLoadingDetail = signal<boolean>(false);
  readonly historyOpen = signal<boolean>(false);
  readonly isLoadingHistory = signal<boolean>(false);
  readonly auditLogs = signal<AuditLogEntry[]>([]);

  readonly overviewSection = viewChild(OverviewSectionComponent);
  readonly metaPostsSection = viewChild(MetaPostsSectionComponent);
  readonly paidAdsSection = viewChild(PaidAdsSectionComponent);
  readonly newsletterSection = viewChild(NewsletterSectionComponent);
  readonly notesSection = viewChild(NotesSectionComponent);

  readonly unsavedDialogOpen = signal<boolean>(false);
  readonly isSavingBeforeLeave = signal<boolean>(false);
  readonly unsavedDialogError = signal<string | null>(null);

  private activeFocusSection: DetailSection | null = null;
  private lastJoinedKey: string | null = null;
  private bypassGuardOnce = false;
  private pendingDeactivatePromise: Promise<boolean> | null = null;
  private pendingDeactivateResolver: ((allow: boolean) => void) | null = null;

  readonly hasUnsavedChanges = computed<boolean>(() =>
    Boolean(
      this.overviewSection()?.isDirty() ||
        this.metaPostsSection()?.isDirty() ||
        this.paidAdsSection()?.isDirty() ||
        this.newsletterSection()?.isDirty() ||
        this.notesSection()?.isDirty(),
    ),
  );

  readonly dirtySectionLabels = computed<string[]>(() => {
    const labels: string[] = [];
    if (this.overviewSection()?.isDirty()) {
      labels.push('Public Day Overview');
    }
    if (this.metaPostsSection()?.isDirty()) {
      labels.push('Meta Posts');
    }
    if (this.paidAdsSection()?.isDirty()) {
      labels.push('Paid Ads');
    }
    if (this.newsletterSection()?.isDirty()) {
      labels.push('Newsletter');
    }
    if (this.notesSection()?.isDirty()) {
      labels.push('Notes & Action Log');
    }
    return labels;
  });

  readonly dayRecord = computed(() => {
    const d = this.dateStr();
    return d ? this.calendarService.daysByDate()[d] : undefined;
  });

  readonly metaPosts = computed(() => {
    const d = this.dateStr();
    return d ? (this.calendarService.metaPostsByDate()[d] ?? []) : [];
  });

  readonly adCampaigns = computed(() => {
    const d = this.dateStr();
    return d ? (this.calendarService.adCampaignsByDate()[d] ?? []) : [];
  });

  readonly newsletter = computed(() => {
    const d = this.dateStr();
    return d ? this.calendarService.newslettersByDate()[d] : undefined;
  });

  readonly notes = computed(() => {
    const d = this.dateStr();
    return d ? (this.calendarService.notesByDate()[d] ?? []) : [];
  });

  readonly isAuthenticated = this.authService.isAuthenticated;
  readonly isDateAllowed = computed(() => {
    const d = this.dateStr();
    return d ? isDateEditable(d) : false;
  });

  readonly canEdit = computed(() => this.isAuthenticated() && this.isDateAllowed());

  readonly readOnlyReason = computed<string | null>(() => {
    if (this.canEdit()) {
      return null;
    }
    if (!this.isAuthenticated()) {
      return 'Read-Only Preview — Log in to edit Dec 2026 & 2027';
    }
    return 'Read-Only Preview — Jan–Nov 2026 & 2028 are locked';
  });

  readonly headingText = computed(() => {
    const d = this.dateStr();
    return d ? formatDayDetailHeading(d) : '';
  });

  readonly resolvedSeason = computed(() => {
    const d = this.dateStr();
    if (!d) {
      return 'Winter';
    }
    return this.dayRecord()?.season ?? deriveSeasonFromDate(d);
  });

  readonly activeEditors = this.presenceService.activeEditors;
  readonly sectionLocks = this.presenceService.sectionLocks;

  readonly lastModifiedText = computed<string>(() => {
    const logs = this.auditLogs();
    if (logs.length > 0) {
      const latest = logs[0];
      return `Updated by ${latest.user_name} · ${this.formatShortTimestamp(latest.created_at)}`;
    }
    const day = this.dayRecord();
    if (day?.updated_by && day?.updated_at) {
      return `Updated by ${day.updated_by} · ${this.formatShortTimestamp(day.updated_at)}`;
    }
    return 'No modifications yet';
  });

  constructor() {
    // Re-sync Realtime Presence if auth state changes while Day Detail is open
    effect(() => {
      const d = this.dateStr();
      const user = this.authService.currentUser();
      if (!d || !isValidSupportedDate(d)) {
        return;
      }
      const nextKey = `${d}::${user?.email ?? 'anon'}`;
      if (nextKey !== this.lastJoinedKey) {
        this.lastJoinedKey = nextKey;
        void this.presenceService.joinDay(d, user);
      }
    });
  }

  ngOnInit(): void {
    this.route.paramMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((params) => {
        const paramDate = params.get('date') ?? '';
        if (!isValidSupportedDate(paramDate)) {
          void this.router.navigateByUrl('/');
          return;
        }
        void this.activateDate(paramDate);
      });
  }

  ngOnDestroy(): void {
    this.lastJoinedKey = null;
    this.settlePendingDeactivate(false);
    void this.presenceService.leaveDay();
  }

  @HostListener('window:beforeunload', ['$event'])
  onBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.hasUnsavedChanges()) {
      event.preventDefault();
      event.returnValue = '';
    }
  }

  @HostListener('document:keydown.escape')
  onEscapeKey(): void {
    if (this.unsavedDialogOpen() && !this.isSavingBeforeLeave()) {
      this.onStay();
    }
  }

  goBack(): void {
    if (!this.hasUnsavedChanges()) {
      void this.router.navigateByUrl('/');
      return;
    }
    if (this.pendingDeactivatePromise || this.unsavedDialogOpen()) {
      return;
    }
    this.unsavedDialogError.set(null);
    this.unsavedDialogOpen.set(true);
  }

  canDeactivate(): boolean | Promise<boolean> {
    if (this.bypassGuardOnce) {
      this.bypassGuardOnce = false;
      return true;
    }
    if (!this.hasUnsavedChanges()) {
      return true;
    }
    if (this.pendingDeactivatePromise) {
      return this.pendingDeactivatePromise;
    }

    if (!this.unsavedDialogOpen()) {
      this.unsavedDialogError.set(null);
      this.unsavedDialogOpen.set(true);
    }
    this.pendingDeactivatePromise = new Promise<boolean>((resolve) => {
      this.pendingDeactivateResolver = resolve;
    });
    return this.pendingDeactivatePromise;
  }

  async onSaveAndLeave(): Promise<void> {
    if (this.isSavingBeforeLeave()) {
      return;
    }

    this.isSavingBeforeLeave.set(true);
    this.unsavedDialogError.set(null);

    try {
      const dirtySections = [
        this.overviewSection(),
        this.metaPostsSection(),
        this.paidAdsSection(),
        this.newsletterSection(),
        this.notesSection(),
      ].filter((section): section is NonNullable<typeof section> => Boolean(section?.isDirty()));

      let allSucceeded = true;
      for (const section of dirtySections) {
        const saved = await section.onSave(false);
        if (!saved) {
          allSucceeded = false;
        }
      }

      if (allSucceeded && !this.hasUnsavedChanges()) {
        this.unsavedDialogOpen.set(false);
        this.unsavedDialogError.set(null);
        await this.completeLeaveNavigation();
        return;
      }

      this.unsavedDialogError.set(
        'Could not save all changes. Please review the errors in the highlighted section(s).',
      );
    } finally {
      this.isSavingBeforeLeave.set(false);
    }
  }

  async onLeaveWithoutSaving(): Promise<void> {
    if (this.isSavingBeforeLeave()) {
      return;
    }
    this.unsavedDialogOpen.set(false);
    this.unsavedDialogError.set(null);
    await this.completeLeaveNavigation();
  }

  onStay(): void {
    if (this.isSavingBeforeLeave()) {
      return;
    }
    this.unsavedDialogOpen.set(false);
    this.unsavedDialogError.set(null);
    this.settlePendingDeactivate(false);
  }

  private async completeLeaveNavigation(): Promise<void> {
    if (this.pendingDeactivateResolver) {
      this.settlePendingDeactivate(true);
      return;
    }

    this.bypassGuardOnce = true;
    try {
      const navigated = await this.router.navigateByUrl('/');
      if (!navigated) {
        this.bypassGuardOnce = false;
      }
    } catch {
      this.bypassGuardOnce = false;
    }
  }

  private settlePendingDeactivate(allow: boolean): void {
    if (this.pendingDeactivateResolver) {
      const resolve = this.pendingDeactivateResolver;
      this.pendingDeactivateResolver = null;
      this.pendingDeactivatePromise = null;
      resolve(allow);
    }
  }

  openHistory(): void {
    this.historyOpen.set(true);
    const d = this.dateStr();
    if (d) {
      void this.refreshAuditLogs(d);
    }
  }

  closeHistory(): void {
    this.historyOpen.set(false);
  }

  onSectionEditingFocus(section: DetailSection, isFocused: boolean): void {
    if (isFocused) {
      if (this.activeFocusSection !== section) {
        this.activeFocusSection = section;
        void this.presenceService.setActiveSection(section);
      }
      return;
    }

    if (this.activeFocusSection === section) {
      this.activeFocusSection = null;
      void this.presenceService.setActiveSection(null);
    }
  }

  onSectionSaved(): void {
    const d = this.dateStr();
    if (d) {
      void this.refreshAuditLogs(d);
    }
  }

  sectionLabel(section: DetailSection | null): string {
    if (!section) {
      return 'Viewing';
    }
    return SECTION_LABELS[section] ?? section;
  }

  seasonBadgeClass(): string {
    switch (this.resolvedSeason()) {
      case 'Winter':
        return 'bg-[#5B7FA6]/15 text-[#365475] border-[#5B7FA6]/30';
      case 'Spring':
        return 'bg-[#7DA06C]/15 text-[#426135] border-[#7DA06C]/30';
      case 'Summer':
        return 'bg-[#E2B454]/20 text-[#7A5912] border-[#E2B454]/40';
      case 'Fall':
        return 'bg-[#B46535]/15 text-[#7B3F1B] border-[#B46535]/30';
    }
  }

  private async activateDate(dateStr: string): Promise<void> {
    this.dateStr.set(dateStr);
    this.activeFocusSection = null;
    this.isLoadingDetail.set(true);

    try {
      const targetYear = Number(dateStr.slice(0, 4)) as SupportedYear;
      if (this.calendarService.selectedYear() !== targetYear) {
        await this.calendarService.setYear(targetYear);
      } else if (Object.keys(this.calendarService.daysByDate()).length === 0) {
        await this.calendarService.loadYearData(targetYear);
      }

      await Promise.all([
        this.calendarService.loadDayDetail(dateStr),
        this.refreshAuditLogs(dateStr),
      ]);
    } finally {
      this.isLoadingDetail.set(false);
    }
  }

  private async refreshAuditLogs(dateStr: string): Promise<void> {
    this.isLoadingHistory.set(true);
    try {
      const logs = await this.calendarService.loadDayAuditLogs(dateStr);
      if (this.dateStr() === dateStr) {
        this.auditLogs.set(logs);
      }
    } finally {
      this.isLoadingHistory.set(false);
    }
  }

  private formatShortTimestamp(iso: string): string {
    const parsed = new Date(iso);
    if (Number.isNaN(parsed.getTime())) {
      return iso;
    }
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(parsed);
  }
}
