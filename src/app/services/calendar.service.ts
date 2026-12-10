import { computed, inject, Injectable, signal } from '@angular/core';
import { SEED_2027_DAYS } from '../data/seed-2027';
import {
  AdCampaign,
  AdCreativeItem,
  AuditLogEntry,
  AuthUser,
  CalendarDay,
  CalendarFilters,
  DatePreset,
  DayCategory,
  DayNote,
  DEFAULT_META_HASHTAGS,
  DetailSection,
  FilterDisplayMode,
  MediaItem,
  MetaPost,
  Newsletter,
  SaveResult,
  Season,
  SupportedYear,
} from '../models/calendar.models';
import {
  computeSnapshotFingerprint,
  deriveSeasonFromDate,
  getDaysInMonth,
  isDateEditable,
  isValidCloudFolderLocation,
  isWeekendDate,
  toIsoDate,
} from '../utils/date-helpers';
import {
  deriveApprovalStatus,
  getDerivedStatusLabel,
  normalizeApprovalFields,
} from '../utils/approval-helpers';
import { AUTH_SERVICE } from './auth.service';
import { ImageCompressionService } from './image-compression.service';
import { SupabaseService } from './supabase.service';

export interface CalendarSummaryMetrics {
  metaPostCount: number;
  adCampaignCount: number;
  newsletterCount: number;
  noteCount: number;
  metaPosts: MetaPost[];
  adCampaigns: AdCampaign[];
  newsletters: Newsletter[];
  notes: DayNote[];
}

const DEFAULT_FILTERS_2027: CalendarFilters = {
  startDate: '2027-01-01',
  endDate: '2027-12-31',
  preset: 'full_year',
  seasons: [],
  categories: [],
  keyEventFilter: 'all',
};

@Injectable({ providedIn: 'root' })
export class CalendarService {
  private readonly supabase = inject(SupabaseService);
  private readonly imageCompression = inject(ImageCompressionService);
  private readonly authService = inject(AUTH_SERVICE);
  private yearLoadToken = 0;

  readonly selectedYear = signal<SupportedYear>(2027);
  readonly daysByDate = signal<Record<string, CalendarDay>>({});
  readonly metaPostsByDate = signal<Record<string, MetaPost[]>>({});
  readonly adCampaignsByDate = signal<Record<string, AdCampaign[]>>({});
  readonly newslettersByDate = signal<Record<string, Newsletter>>({});
  readonly notesByDate = signal<Record<string, DayNote[]>>({});
  readonly isLoading = signal<boolean>(false);
  readonly usingSeedFallback = signal<boolean>(false);
  readonly filters = signal<CalendarFilters>({ ...DEFAULT_FILTERS_2027 });
  readonly filterMode = signal<FilterDisplayMode>('highlight');

  readonly filteredDateSet = computed<Set<string>>(() => {
    const year = this.selectedYear();
    const f = this.filters();
    const days = this.daysByDate();
    const matching = new Set<string>();

    for (let month = 1; month <= 12; month++) {
      const totalDays = getDaysInMonth(year, month);
      for (let dayNum = 1; dayNum <= totalDays; dayNum++) {
        const dateStr = toIsoDate(year, month, dayNum);
        if (dateStr < f.startDate || dateStr > f.endDate) {
          continue;
        }

        const dayRecord = days[dateStr];

        if (f.seasons.length > 0) {
          const season = dayRecord?.season ?? deriveSeasonFromDate(dateStr);
          if (!f.seasons.includes(season)) {
            continue;
          }
        }

        if (f.categories.length > 0) {
          const dayCategory: DayCategory = dayRecord?.category ?? 'None';
          const matchesWeekend = f.categories.includes('Weekend') && isWeekendDate(dateStr);
          const matchesDayCategory = f.categories.includes(dayCategory);
          if (!matchesWeekend && !matchesDayCategory) {
            continue;
          }
        }

        if (f.keyEventFilter === 'trade_shows') {
          if (dayRecord?.category !== 'Trade Show / Event') {
            continue;
          }
        } else if (f.keyEventFilter === 'major_retail') {
          if (!(dayRecord?.is_key_event === true && dayRecord?.category !== 'Trade Show / Event')) {
            continue;
          }
        }

        matching.add(dateStr);
      }
    }

    return matching;
  });

  readonly summaryMetrics = computed<CalendarSummaryMetrics>(() => {
    const dates = this.filteredDateSet();
    const sortedDates = Array.from(dates).sort();
    const metaMap = this.metaPostsByDate();
    const adsMap = this.adCampaignsByDate();
    const nlMap = this.newslettersByDate();
    const notesMap = this.notesByDate();

    const metaPosts: MetaPost[] = [];
    const adCampaigns: AdCampaign[] = [];
    const newsletters: Newsletter[] = [];
    const notes: DayNote[] = [];

    for (const dateStr of sortedDates) {
      const dayMeta = metaMap[dateStr];
      if (dayMeta?.length) {
        metaPosts.push(...dayMeta);
      }

      const dayAds = adsMap[dateStr];
      if (dayAds?.length) {
        adCampaigns.push(...dayAds);
      }

      const dayNewsletter = nlMap[dateStr];
      if (dayNewsletter) {
        newsletters.push(dayNewsletter);
      }

      const dayNotes = notesMap[dateStr];
      if (dayNotes?.length) {
        notes.push(...dayNotes);
      }
    }

    return {
      metaPostCount: metaPosts.length,
      adCampaignCount: adCampaigns.length,
      newsletterCount: newsletters.length,
      noteCount: notes.length,
      metaPosts,
      adCampaigns,
      newsletters,
      notes,
    };
  });

  async setYear(year: SupportedYear, options?: { preserveFilters?: boolean }): Promise<void> {
    this.selectedYear.set(year);
    if (!options?.preserveFilters) {
      this.filters.update((prev) => ({
        ...prev,
        startDate: `${year}-01-01`,
        endDate: `${year}-12-31`,
        preset: 'full_year',
      }));
    }
    await this.loadYearData(year);
  }

  async applyDateRangeAndYear(
    range: { startDate: string; endDate: string },
    preset: DatePreset,
  ): Promise<void> {
    this.filters.update((prev) => ({
      ...prev,
      startDate: range.startDate,
      endDate: range.endDate,
      preset,
    }));

    const parsedYear = Number(range.startDate.slice(0, 4));
    if (
      (parsedYear === 2026 || parsedYear === 2027 || parsedYear === 2028) &&
      parsedYear !== this.selectedYear()
    ) {
      await this.setYear(parsedYear, { preserveFilters: true });
    }
  }

  setFilters(partial: Partial<CalendarFilters>): void {
    this.filters.update((prev) => ({ ...prev, ...partial }));
  }

  setFilterMode(mode: FilterDisplayMode): void {
    this.filterMode.set(mode);
  }

  resetFilters(): void {
    const year = this.selectedYear();
    this.filters.set({
      startDate: `${year}-01-01`,
      endDate: `${year}-12-31`,
      preset: 'full_year',
      seasons: [],
      categories: [],
      keyEventFilter: 'all',
    });
  }

  async loadYearData(year: SupportedYear): Promise<void> {
    const requestToken = ++this.yearLoadToken;
    const startDate = `${year}-01-01`;
    const endDate = `${year}-12-31`;
    this.isLoading.set(true);

    try {
      const [daysRes, metaRes, adsRes, newslettersRes, notesRes] = await Promise.all([
        this.supabase.client
          .from('calendar_days')
          .select('*')
          .gte('date', startDate)
          .lte('date', endDate)
          .order('date', { ascending: true }),
        this.supabase.client
          .from('meta_posts')
          .select('*')
          .gte('day_date', startDate)
          .lte('day_date', endDate)
          .order('day_date', { ascending: true })
          .order('sort_order', { ascending: true }),
        this.supabase.client
          .from('ad_campaigns')
          .select('*')
          .gte('day_date', startDate)
          .lte('day_date', endDate)
          .order('day_date', { ascending: true })
          .order('sort_order', { ascending: true }),
        this.supabase.client
          .from('newsletters')
          .select('*')
          .gte('day_date', startDate)
          .lte('day_date', endDate)
          .order('day_date', { ascending: true }),
        this.supabase.client
          .from('day_notes')
          .select('*')
          .gte('day_date', startDate)
          .lte('day_date', endDate)
          .order('day_date', { ascending: true })
          .order('sort_order', { ascending: true }),
      ]);

      if (requestToken !== this.yearLoadToken || this.selectedYear() !== year) {
        return;
      }

      const firstError =
        daysRes.error ??
        metaRes.error ??
        adsRes.error ??
        newslettersRes.error ??
        notesRes.error;

      if (firstError) {
        this.supabase.connectionStatus.set('offline');
        this.supabase.lastError.set(firstError.message);
      } else {
        this.supabase.connectionStatus.set('connected');
        this.supabase.lastError.set(null);
      }

      if (daysRes.error || !daysRes.data || daysRes.data.length === 0) {
        if (year === 2027) {
          this.daysByDate.set(this.indexSeed2027());
          this.usingSeedFallback.set(true);
        } else {
          this.daysByDate.set({});
          this.usingSeedFallback.set(false);
        }
      } else {
        const nextDays: Record<string, CalendarDay> = {};
        for (const row of daysRes.data as CalendarDay[]) {
          nextDays[row.date] = row;
        }
        this.daysByDate.set(nextDays);
        this.usingSeedFallback.set(false);
      }

      this.metaPostsByDate.set(
        metaRes.error || !metaRes.data
          ? {}
          : this.groupMetaPosts(metaRes.data as MetaPost[]),
      );

      this.adCampaignsByDate.set(
        adsRes.error || !adsRes.data
          ? {}
          : this.groupAdCampaigns(adsRes.data as AdCampaign[]),
      );

      if (newslettersRes.error || !newslettersRes.data) {
        this.newslettersByDate.set({});
      } else {
        const nextNl: Record<string, Newsletter> = {};
        for (const nl of newslettersRes.data as Newsletter[]) {
          nextNl[nl.day_date] = this.normalizeNewsletter(nl);
        }
        this.newslettersByDate.set(nextNl);
      }

      this.notesByDate.set(
        notesRes.error || !notesRes.data
          ? {}
          : this.groupDayNotes(notesRes.data as DayNote[]),
      );
    } catch (error) {
      if (requestToken !== this.yearLoadToken || this.selectedYear() !== year) {
        return;
      }

      const message = error instanceof Error ? error.message : 'Failed to load calendar data.';
      this.supabase.connectionStatus.set('offline');
      this.supabase.lastError.set(message);

      if (year === 2027) {
        this.daysByDate.set(this.indexSeed2027());
        this.usingSeedFallback.set(true);
      } else {
        this.daysByDate.set({});
        this.usingSeedFallback.set(false);
      }
      this.metaPostsByDate.set({});
      this.adCampaignsByDate.set({});
      this.newslettersByDate.set({});
      this.notesByDate.set({});
    } finally {
      if (requestToken === this.yearLoadToken) {
        this.isLoading.set(false);
      }
    }
  }

  async loadDayDetail(dateStr: string): Promise<void> {
    try {
      const [dayRes, metaRes, adsRes, nlRes, notesRes] = await Promise.all([
        this.supabase.client
          .from('calendar_days')
          .select('*')
          .eq('date', dateStr)
          .maybeSingle(),
        this.supabase.client
          .from('meta_posts')
          .select('*')
          .eq('day_date', dateStr)
          .order('sort_order', { ascending: true }),
        this.supabase.client
          .from('ad_campaigns')
          .select('*')
          .eq('day_date', dateStr)
          .order('sort_order', { ascending: true }),
        this.supabase.client
          .from('newsletters')
          .select('*')
          .eq('day_date', dateStr)
          .maybeSingle(),
        this.supabase.client
          .from('day_notes')
          .select('*')
          .eq('day_date', dateStr)
          .order('sort_order', { ascending: true }),
      ]);

      if (!dayRes.error) {
        this.daysByDate.update((prev) => {
          const next = { ...prev };
          if (dayRes.data) {
            next[dateStr] = dayRes.data as CalendarDay;
          } else {
            const seedDay = SEED_2027_DAYS.find((d) => d.date === dateStr);
            if (seedDay && this.usingSeedFallback()) {
              next[dateStr] = { ...seedDay };
            } else {
              delete next[dateStr];
            }
          }
          return next;
        });
      }

      if (!metaRes.error) {
        const normalized = ((metaRes.data ?? []) as MetaPost[]).map((p) =>
          this.normalizeMetaPost(p),
        );
        this.metaPostsByDate.update((prev) => {
          const next = { ...prev };
          if (normalized.length > 0) {
            next[dateStr] = normalized;
          } else {
            delete next[dateStr];
          }
          return next;
        });
      }

      if (!adsRes.error) {
        const normalized = ((adsRes.data ?? []) as AdCampaign[]).map((c) =>
          this.normalizeAdCampaign(c),
        );
        this.adCampaignsByDate.update((prev) => {
          const next = { ...prev };
          if (normalized.length > 0) {
            next[dateStr] = normalized;
          } else {
            delete next[dateStr];
          }
          return next;
        });
      }

      if (!nlRes.error) {
        this.newslettersByDate.update((prev) => {
          const next = { ...prev };
          if (nlRes.data) {
            next[dateStr] = this.normalizeNewsletter(nlRes.data as Newsletter);
          } else {
            delete next[dateStr];
          }
          return next;
        });
      }

      if (!notesRes.error) {
        const rows = (notesRes.data ?? []) as DayNote[];
        this.notesByDate.update((prev) => {
          const next = { ...prev };
          if (rows.length > 0) {
            next[dateStr] = rows;
          } else {
            delete next[dateStr];
          }
          return next;
        });
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to refresh day details.';
      this.supabase.lastError.set(message);
    }
  }

  async ensureCalendarDayExists(dateStr: string): Promise<CalendarDay> {
    const { data: existing, error: fetchError } = await this.supabase.client
      .from('calendar_days')
      .select('*')
      .eq('date', dateStr)
      .maybeSingle();

    if (fetchError) {
      throw new Error(`Failed to verify calendar day ${dateStr}: ${fetchError.message}`);
    }

    if (existing) {
      const day = existing as CalendarDay;
      this.daysByDate.update((prev) => ({ ...prev, [dateStr]: day }));
      return day;
    }

    const seedOrLocal =
      this.daysByDate()[dateStr] ?? SEED_2027_DAYS.find((d) => d.date === dateStr);

    const baseRow: CalendarDay = seedOrLocal
      ? {
          date: dateStr,
          title: seedOrLocal.title,
          subtitle: seedOrLocal.subtitle,
          category: seedOrLocal.category,
          season: seedOrLocal.season,
          is_season_start: seedOrLocal.is_season_start,
          is_key_event: seedOrLocal.is_key_event,
          updated_by: this.authService.currentUser()?.name ?? null,
        }
      : {
          date: dateStr,
          title: null,
          subtitle: null,
          category: 'None',
          season: deriveSeasonFromDate(dateStr),
          is_season_start: false,
          is_key_event: false,
          updated_by: this.authService.currentUser()?.name ?? null,
        };

    const { data: created, error: upsertError } = await this.supabase.client
      .from('calendar_days')
      .upsert(baseRow, { onConflict: 'date' })
      .select()
      .single();

    if (upsertError || !created) {
      throw new Error(
        `Failed to create base calendar day ${dateStr}: ${upsertError?.message ?? 'Unknown error'}`,
      );
    }

    const day = created as CalendarDay;
    this.daysByDate.update((prev) => ({ ...prev, [dateStr]: day }));
    return day;
  }

  async saveDayOverview(
    dateStr: string,
    payload: {
      title: string | null;
      subtitle: string | null;
      category: DayCategory;
      season: Season;
      is_season_start: boolean;
      is_key_event: boolean;
    },
    expectedUpdatedAt?: string | null,
    forceOverwrite = false,
  ): Promise<SaveResult<CalendarDay>> {
    const guard = this.validateWriteAccess(dateStr);
    if (!guard.ok) {
      return { ok: false, error: guard.error };
    }

    if (!forceOverwrite && expectedUpdatedAt !== undefined) {
      const { data: fresh, error: checkError } = await this.supabase.client
        .from('calendar_days')
        .select('*')
        .eq('date', dateStr)
        .maybeSingle();

      if (checkError) {
        return { ok: false, error: checkError.message };
      }

      const existing = (fresh as CalendarDay | null) ?? null;
      const currentUpdatedAt = existing?.updated_at ?? null;
      if (currentUpdatedAt !== expectedUpdatedAt) {
        const isUntouchedBlankRowBySameUser =
          expectedUpdatedAt === null &&
          existing !== null &&
          existing.title === null &&
          existing.subtitle === null &&
          existing.category === 'None' &&
          !existing.is_season_start &&
          !existing.is_key_event &&
          existing.updated_by === guard.user.name;

        if (!isUntouchedBlankRowBySameUser) {
          return {
            ok: false,
            conflict: true,
            error: 'Day overview was updated by another team member. Reload or overwrite.',
          };
        }
      }
    }

    const row = {
      date: dateStr,
      title: payload.title?.trim() ? payload.title.trim() : null,
      subtitle: payload.subtitle?.trim() ? payload.subtitle.trim() : null,
      category: payload.category,
      season: payload.season,
      is_season_start: payload.is_season_start,
      is_key_event: payload.is_key_event,
      updated_by: guard.user.name,
    };

    const { data, error } = await this.supabase.client
      .from('calendar_days')
      .upsert(row, { onConflict: 'date' })
      .select()
      .single();

    if (error || !data) {
      return { ok: false, error: error?.message ?? 'Failed to save day overview.' };
    }

    const saved = data as CalendarDay;
    this.daysByDate.update((prev) => ({ ...prev, [dateStr]: saved }));

    const summary = saved.title
      ? `Updated day overview ("${saved.title}", ${saved.category})`
      : `Updated day overview (${saved.category})`;
    await this.recordAuditLog(guard.user, dateStr, 'header', summary);

    return { ok: true, data: saved };
  }

  async saveMetaPosts(
    dateStr: string,
    posts: MetaPost[],
    expectedSnapshot?: string | null,
    forceOverwrite = false,
  ): Promise<SaveResult<MetaPost[]>> {
    const guard = this.validateWriteAccess(dateStr);
    if (!guard.ok) {
      return { ok: false, error: guard.error };
    }

    for (const post of posts) {
      const hasMedia = post.media_items.length > 0;
      const trimmedUrl = post.cloud_folder_url?.trim() ?? '';
      if (hasMedia && !isValidCloudFolderLocation(trimmedUrl)) {
        return {
          ok: false,
          error:
            'A valid Cloud Folder URL or network drive path is required whenever a Meta post includes media.',
        };
      }
      if (!hasMedia && trimmedUrl.length > 0 && !isValidCloudFolderLocation(trimmedUrl)) {
        return {
          ok: false,
          error: 'Cloud Folder URL must be a valid URL or network drive path.',
        };
      }
    }

    if (!forceOverwrite && expectedSnapshot !== undefined && expectedSnapshot !== null) {
      const { data: freshRows, error: checkError } = await this.supabase.client
        .from('meta_posts')
        .select('id, updated_at')
        .eq('day_date', dateStr);

      if (checkError) {
        return { ok: false, error: checkError.message };
      }

      const currentSnapshot = computeSnapshotFingerprint(
        (freshRows ?? []) as Array<{ id: string; updated_at?: string | null }>,
      );
      if (currentSnapshot !== expectedSnapshot) {
        return {
          ok: false,
          conflict: true,
          error: 'Meta Posts were updated by another team member. Reload or overwrite.',
        };
      }
    }

    try {
      await this.ensureCalendarDayExists(dateStr);
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : 'Failed to prepare calendar day.',
      };
    }

    const normalizedRows = posts.map((post, index) => {
      const approval = normalizeApprovalFields(post);
      return {
        id: post.id || this.generateUuid(),
        day_date: dateStr,
        sort_order: index,
        cloud_folder_url: post.cloud_folder_url?.trim() ? post.cloud_folder_url.trim() : null,
        caption: post.caption ?? '',
        hashtags: typeof post.hashtags === 'string' ? post.hashtags : DEFAULT_META_HASHTAGS,
        media_items: post.media_items ?? [],
        workflow_stage: approval.workflow_stage,
        brand_manager_status: approval.brand_manager_status,
        brand_owner_status: approval.brand_owner_status,
        revision_notes: approval.revision_notes,
        updated_by: guard.user.name,
      };
    });

    const keptIds = normalizedRows.map((row) => row.id);

    const deleteQuery = this.supabase.client
      .from('meta_posts')
      .delete()
      .eq('day_date', dateStr);

    const { error: deleteError } =
      keptIds.length === 0
        ? await deleteQuery
        : await deleteQuery.not('id', 'in', `(${keptIds.join(',')})`);

    if (deleteError) {
      return { ok: false, error: deleteError.message };
    }

    let savedPosts: MetaPost[] = [];
    if (normalizedRows.length > 0) {
      const { data, error: upsertError } = await this.supabase.client
        .from('meta_posts')
        .upsert(normalizedRows, { onConflict: 'id' })
        .select();

      if (upsertError) {
        return { ok: false, error: upsertError.message };
      }

      savedPosts = ((data ?? []) as MetaPost[])
        .map((p) => this.normalizeMetaPost(p))
        .sort((a, b) => a.sort_order - b.sort_order);
    }

    this.metaPostsByDate.update((prev) => {
      const next = { ...prev };
      if (savedPosts.length > 0) {
        next[dateStr] = savedPosts;
      } else {
        delete next[dateStr];
      }
      return next;
    });

    await this.recordAuditLog(
      guard.user,
      dateStr,
      'meta_posts',
      `Saved ${savedPosts.length} Meta post${savedPosts.length === 1 ? '' : 's'}`,
    );

    return { ok: true, data: savedPosts };
  }

  async saveAdCampaigns(
    dateStr: string,
    campaigns: AdCampaign[],
    expectedSnapshot?: string | null,
    forceOverwrite = false,
  ): Promise<SaveResult<AdCampaign[]>> {
    const guard = this.validateWriteAccess(dateStr);
    if (!guard.ok) {
      return { ok: false, error: guard.error };
    }

    for (const campaign of campaigns) {
      if (!campaign.campaign_name.trim()) {
        return { ok: false, error: 'Each ad campaign must have a Campaign Name.' };
      }
      if (!isValidCloudFolderLocation(campaign.cloud_folder_url)) {
        return {
          ok: false,
          error: 'Each ad campaign requires a valid Cloud Folder URL or network drive path.',
        };
      }
    }

    if (!forceOverwrite && expectedSnapshot !== undefined && expectedSnapshot !== null) {
      const { data: freshRows, error: checkError } = await this.supabase.client
        .from('ad_campaigns')
        .select('id, updated_at')
        .eq('day_date', dateStr);

      if (checkError) {
        return { ok: false, error: checkError.message };
      }

      const currentSnapshot = computeSnapshotFingerprint(
        (freshRows ?? []) as Array<{ id: string; updated_at?: string | null }>,
      );
      if (currentSnapshot !== expectedSnapshot) {
        return {
          ok: false,
          conflict: true,
          error: 'Paid Ads were updated by another team member. Reload or overwrite.',
        };
      }
    }

    try {
      await this.ensureCalendarDayExists(dateStr);
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : 'Failed to prepare calendar day.',
      };
    }

    const normalizedRows = campaigns.map((campaign, index) => {
      const approval = normalizeApprovalFields(campaign);
      return {
        id: campaign.id || this.generateUuid(),
        day_date: dateStr,
        sort_order: index,
        campaign_name: campaign.campaign_name.trim(),
        funnel_stage: campaign.funnel_stage,
        main_caption: campaign.main_caption ?? '',
        ad_notes: campaign.ad_notes ?? '',
        cloud_folder_url: campaign.cloud_folder_url?.trim() ?? null,
        creatives: campaign.creatives ?? [],
        workflow_stage: approval.workflow_stage,
        brand_manager_status: approval.brand_manager_status,
        brand_owner_status: approval.brand_owner_status,
        revision_notes: approval.revision_notes,
        updated_by: guard.user.name,
      };
    });

    const keptIds = normalizedRows.map((row) => row.id);

    const deleteQuery = this.supabase.client
      .from('ad_campaigns')
      .delete()
      .eq('day_date', dateStr);

    const { error: deleteError } =
      keptIds.length === 0
        ? await deleteQuery
        : await deleteQuery.not('id', 'in', `(${keptIds.join(',')})`);

    if (deleteError) {
      return { ok: false, error: deleteError.message };
    }

    let savedCampaigns: AdCampaign[] = [];
    if (normalizedRows.length > 0) {
      const { data, error: upsertError } = await this.supabase.client
        .from('ad_campaigns')
        .upsert(normalizedRows, { onConflict: 'id' })
        .select();

      if (upsertError) {
        return { ok: false, error: upsertError.message };
      }

      savedCampaigns = ((data ?? []) as AdCampaign[])
        .map((c) => this.normalizeAdCampaign(c))
        .sort((a, b) => a.sort_order - b.sort_order);
    }

    this.adCampaignsByDate.update((prev) => {
      const next = { ...prev };
      if (savedCampaigns.length > 0) {
        next[dateStr] = savedCampaigns;
      } else {
        delete next[dateStr];
      }
      return next;
    });

    await this.recordAuditLog(
      guard.user,
      dateStr,
      'paid_ads',
      `Saved ${savedCampaigns.length} ad campaign${savedCampaigns.length === 1 ? '' : 's'}`,
    );

    return { ok: true, data: savedCampaigns };
  }

  async saveNewsletter(
    dateStr: string,
    newsletter: Newsletter,
    expectedUpdatedAt?: string | null,
    forceOverwrite = false,
  ): Promise<SaveResult<Newsletter | null>> {
    const guard = this.validateWriteAccess(dateStr);
    if (!guard.ok) {
      return { ok: false, error: guard.error };
    }

    const isEmpty =
      !newsletter.subject_line.trim() &&
      !newsletter.preview_text.trim() &&
      !newsletter.full_copy.trim() &&
      !newsletter.preview_image_url?.trim() &&
      !newsletter.cloud_folder_url?.trim();

    if (!isEmpty && !isValidCloudFolderLocation(newsletter.cloud_folder_url)) {
      return {
        ok: false,
        error: 'A valid Cloud Folder URL or network drive path is required when saving a newsletter.',
      };
    }

    interface ExistingNewsletterMeta {
      id?: string;
      updated_at?: string | null;
      preview_storage_path?: string | null;
    }

    let existingRow: ExistingNewsletterMeta | null = null;

    if (!forceOverwrite && expectedUpdatedAt !== undefined) {
      const { data: fresh, error: checkError } = await this.supabase.client
        .from('newsletters')
        .select('id, updated_at, preview_storage_path')
        .eq('day_date', dateStr)
        .maybeSingle();

      if (checkError) {
        return { ok: false, error: checkError.message };
      }

      existingRow = (fresh as ExistingNewsletterMeta | null) ?? null;
      const currentUpdatedAt = existingRow?.updated_at ?? null;
      if (currentUpdatedAt !== expectedUpdatedAt) {
        return {
          ok: false,
          conflict: true,
          error: 'Newsletter was updated by another team member. Reload or overwrite.',
        };
      }
    }

    if (isEmpty) {
      if (!existingRow) {
        const { data: existing } = await this.supabase.client
          .from('newsletters')
          .select('id, preview_storage_path')
          .eq('day_date', dateStr)
          .maybeSingle();
        existingRow = (existing as ExistingNewsletterMeta | null) ?? null;
      }

      const { error: deleteError } = await this.supabase.client
        .from('newsletters')
        .delete()
        .eq('day_date', dateStr);

      if (deleteError) {
        return { ok: false, error: deleteError.message };
      }

      const pathsToClean = new Set<string>();
      if (existingRow?.preview_storage_path) {
        pathsToClean.add(existingRow.preview_storage_path);
      }
      if (newsletter.preview_storage_path) {
        pathsToClean.add(newsletter.preview_storage_path);
      }
      for (const storagePath of pathsToClean) {
        try {
          await this.imageCompression.deleteMedia(storagePath);
        } catch (err) {
          console.error('Failed to clean up cleared newsletter preview image:', err);
        }
      }

      this.newslettersByDate.update((prev) => {
        const next = { ...prev };
        delete next[dateStr];
        return next;
      });

      await this.recordAuditLog(guard.user, dateStr, 'newsletter', 'Cleared newsletter');
      return { ok: true, data: null };
    }

    try {
      await this.ensureCalendarDayExists(dateStr);
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : 'Failed to prepare calendar day.',
      };
    }

    const approval = normalizeApprovalFields(newsletter);
    const row = {
      day_date: dateStr,
      subject_line: newsletter.subject_line.trim(),
      preview_text: newsletter.preview_text.trim(),
      full_copy: newsletter.full_copy ?? '',
      preview_image_url: newsletter.preview_image_url?.trim() || null,
      preview_storage_path: newsletter.preview_storage_path?.trim() || null,
      preview_compression_info: newsletter.preview_compression_info ?? null,
      cloud_folder_url: newsletter.cloud_folder_url?.trim() || null,
      workflow_stage: approval.workflow_stage,
      brand_manager_status: approval.brand_manager_status,
      brand_owner_status: approval.brand_owner_status,
      revision_notes: approval.revision_notes,
      updated_by: guard.user.name,
    };

    const { data, error } = await this.supabase.client
      .from('newsletters')
      .upsert(row, { onConflict: 'day_date' })
      .select()
      .single();

    if (error || !data) {
      return { ok: false, error: error?.message ?? 'Failed to save newsletter.' };
    }

    const saved = this.normalizeNewsletter(data as Newsletter);
    this.newslettersByDate.update((prev) => ({ ...prev, [dateStr]: saved }));

    const statusLabel = getDerivedStatusLabel(deriveApprovalStatus(saved));
    const summary = saved.subject_line
      ? `Updated newsletter ("${saved.subject_line}" · ${statusLabel})`
      : `Updated newsletter (${statusLabel})`;
    await this.recordAuditLog(guard.user, dateStr, 'newsletter', summary);

    return { ok: true, data: saved };
  }

  async saveDayNotes(
    dateStr: string,
    notes: DayNote[],
    expectedSnapshot?: string | null,
    forceOverwrite = false,
  ): Promise<SaveResult<DayNote[]>> {
    const guard = this.validateWriteAccess(dateStr);
    if (!guard.ok) {
      return { ok: false, error: guard.error };
    }

    if (!forceOverwrite && expectedSnapshot !== undefined && expectedSnapshot !== null) {
      const { data: freshRows, error: checkError } = await this.supabase.client
        .from('day_notes')
        .select('id, updated_at')
        .eq('day_date', dateStr);

      if (checkError) {
        return { ok: false, error: checkError.message };
      }

      const currentSnapshot = computeSnapshotFingerprint(
        (freshRows ?? []) as Array<{ id: string; updated_at?: string | null }>,
      );
      if (currentSnapshot !== expectedSnapshot) {
        return {
          ok: false,
          conflict: true,
          error: 'Notes were updated by another team member. Reload or overwrite.',
        };
      }
    }

    try {
      await this.ensureCalendarDayExists(dateStr);
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : 'Failed to prepare calendar day.',
      };
    }

    const normalizedRows = notes.map((note, index) => ({
      id: note.id || this.generateUuid(),
      day_date: dateStr,
      sort_order: index,
      title: note.title ?? '',
      content: note.content ?? '',
      author_name: note.author_name || guard.user.name,
      author_email: note.author_email || guard.user.email,
      created_at: note.created_at || new Date().toISOString(),
    }));

    const keptIds = normalizedRows.map((row) => row.id);

    const deleteQuery = this.supabase.client
      .from('day_notes')
      .delete()
      .eq('day_date', dateStr);

    const { error: deleteError } =
      keptIds.length === 0
        ? await deleteQuery
        : await deleteQuery.not('id', 'in', `(${keptIds.join(',')})`);

    if (deleteError) {
      return { ok: false, error: deleteError.message };
    }

    let savedNotes: DayNote[] = [];
    if (normalizedRows.length > 0) {
      const { data, error: upsertError } = await this.supabase.client
        .from('day_notes')
        .upsert(normalizedRows, { onConflict: 'id' })
        .select();

      if (upsertError) {
        return { ok: false, error: upsertError.message };
      }

      savedNotes = ((data ?? []) as DayNote[]).sort((a, b) => a.sort_order - b.sort_order);
    }

    this.notesByDate.update((prev) => {
      const next = { ...prev };
      if (savedNotes.length > 0) {
        next[dateStr] = savedNotes;
      } else {
        delete next[dateStr];
      }
      return next;
    });

    await this.recordAuditLog(
      guard.user,
      dateStr,
      'notes',
      `Saved ${savedNotes.length} note${savedNotes.length === 1 ? '' : 's'}`,
    );

    return { ok: true, data: savedNotes };
  }

  async loadDayAuditLogs(dateStr: string): Promise<AuditLogEntry[]> {
    const { data, error } = await this.supabase.client
      .from('audit_logs')
      .select('*')
      .eq('day_date', dateStr)
      .order('created_at', { ascending: false });

    if (error || !data) {
      if (error) {
        console.error('Failed to load audit logs:', error.message);
      }
      return [];
    }

    return data as AuditLogEntry[];
  }

  private validateWriteAccess(
    dateStr: string,
  ): { ok: true; user: AuthUser } | { ok: false; error: string } {
    const user = this.authService.currentUser();
    if (!this.authService.isAuthenticated() || !user) {
      return { ok: false, error: 'You must be logged in to save changes.' };
    }
    if (!isDateEditable(dateStr)) {
      return {
        ok: false,
        error: 'This date is read-only. Only December 2026 and 2027 can be edited.',
      };
    }
    return { ok: true, user };
  }

  private async recordAuditLog(
    user: AuthUser,
    dayDate: string,
    section: DetailSection,
    actionSummary: string,
  ): Promise<void> {
    const { error } = await this.supabase.client.from('audit_logs').insert({
      user_name: user.name,
      user_email: user.email,
      day_date: dayDate,
      section,
      action_summary: actionSummary,
    });

    if (error) {
      console.error('Failed to record audit log:', error.message);
    }
  }

  private indexSeed2027(): Record<string, CalendarDay> {
    const map: Record<string, CalendarDay> = {};
    for (const day of SEED_2027_DAYS) {
      map[day.date] = { ...day };
    }
    return map;
  }

  private groupMetaPosts(rows: MetaPost[]): Record<string, MetaPost[]> {
    const grouped: Record<string, MetaPost[]> = {};
    for (const row of rows) {
      const normalized = this.normalizeMetaPost(row);
      const list = grouped[normalized.day_date] ?? [];
      list.push(normalized);
      grouped[normalized.day_date] = list;
    }
    for (const key of Object.keys(grouped)) {
      grouped[key].sort((a, b) => a.sort_order - b.sort_order);
    }
    return grouped;
  }

  private groupAdCampaigns(rows: AdCampaign[]): Record<string, AdCampaign[]> {
    const grouped: Record<string, AdCampaign[]> = {};
    for (const row of rows) {
      const normalized = this.normalizeAdCampaign(row);
      const list = grouped[normalized.day_date] ?? [];
      list.push(normalized);
      grouped[normalized.day_date] = list;
    }
    for (const key of Object.keys(grouped)) {
      grouped[key].sort((a, b) => a.sort_order - b.sort_order);
    }
    return grouped;
  }

  private groupDayNotes(rows: DayNote[]): Record<string, DayNote[]> {
    const grouped: Record<string, DayNote[]> = {};
    for (const row of rows) {
      const list = grouped[row.day_date] ?? [];
      list.push(row);
      grouped[row.day_date] = list;
    }
    for (const key of Object.keys(grouped)) {
      grouped[key].sort((a, b) => a.sort_order - b.sort_order);
    }
    return grouped;
  }

  private normalizeMetaPost(row: MetaPost): MetaPost {
    return {
      ...row,
      caption: row.caption ?? '',
      hashtags: typeof row.hashtags === 'string' ? row.hashtags : DEFAULT_META_HASHTAGS,
      cloud_folder_url: row.cloud_folder_url ?? null,
      media_items: Array.isArray(row.media_items) ? (row.media_items as MediaItem[]) : [],
      ...normalizeApprovalFields(row),
    };
  }

  private normalizeAdCampaign(row: AdCampaign): AdCampaign {
    return {
      ...row,
      campaign_name: row.campaign_name ?? '',
      main_caption: row.main_caption ?? '',
      ad_notes: row.ad_notes ?? '',
      cloud_folder_url: row.cloud_folder_url ?? null,
      creatives: Array.isArray(row.creatives) ? (row.creatives as AdCreativeItem[]) : [],
      ...normalizeApprovalFields(row),
    };
  }

  private normalizeNewsletter(row: Newsletter): Newsletter {
    return {
      ...row,
      subject_line: row.subject_line ?? '',
      preview_text: row.preview_text ?? '',
      full_copy: row.full_copy ?? '',
      preview_image_url: row.preview_image_url ?? null,
      preview_storage_path: row.preview_storage_path ?? null,
      preview_compression_info: row.preview_compression_info ?? null,
      cloud_folder_url: row.cloud_folder_url ?? null,
      ...normalizeApprovalFields(row),
    };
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
