import { computed, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SEED_2027_DAYS } from '../data/seed-2027';
import {
  AdCampaign,
  AuthUser,
  CalendarDay,
  DayNote,
  MetaPost,
  Newsletter,
} from '../models/calendar.models';
import { AUTH_SERVICE, IAuthService } from './auth.service';
import { CalendarService } from './calendar.service';
import { ImageCompressionService } from './image-compression.service';
import { SupabaseService } from './supabase.service';

interface RecordedQuery {
  table: string;
  op: 'select' | 'insert' | 'upsert' | 'delete';
  payload?: unknown;
  filters: Array<{ method: string; args: unknown[] }>;
}

const RODRIGO: AuthUser = {
  id: 'mvp-rodrigo',
  email: 'rodrigo@palomo1953.com',
  name: 'Rodrigo Palomo',
  role: 'Creative & Brand Director',
  initials: 'RP',
  color: '#1E3A5F',
};

function createSupabaseMock(
  handler: (q: RecordedQuery) => { data: unknown; error: { message: string } | null },
) {
  const queries: RecordedQuery[] = [];

  const from = vi.fn((table: string) => {
    const query: RecordedQuery = { table, op: 'select', filters: [] };

    const builder: Record<string, unknown> = {
      select: vi.fn((cols?: string) => {
        if (query.op === 'select') {
          query.filters.push({ method: 'select', args: [cols] });
        }
        return builder;
      }),
      insert: vi.fn((payload: unknown) => {
        query.op = 'insert';
        query.payload = payload;
        return builder;
      }),
      upsert: vi.fn((payload: unknown) => {
        query.op = 'upsert';
        query.payload = payload;
        return builder;
      }),
      delete: vi.fn(() => {
        query.op = 'delete';
        return builder;
      }),
      eq: vi.fn((...args: unknown[]) => {
        query.filters.push({ method: 'eq', args });
        return builder;
      }),
      gte: vi.fn((...args: unknown[]) => {
        query.filters.push({ method: 'gte', args });
        return builder;
      }),
      lte: vi.fn((...args: unknown[]) => {
        query.filters.push({ method: 'lte', args });
        return builder;
      }),
      not: vi.fn((...args: unknown[]) => {
        query.filters.push({ method: 'not', args });
        return builder;
      }),
      order: vi.fn((...args: unknown[]) => {
        query.filters.push({ method: 'order', args });
        return builder;
      }),
      maybeSingle: vi.fn(() => {
        queries.push(query);
        return Promise.resolve(handler(query));
      }),
      single: vi.fn(() => {
        queries.push(query);
        return Promise.resolve(handler(query));
      }),
      then: (
        onFulfilled?: (val: { data: unknown; error: { message: string } | null }) => unknown,
        onRejected?: (err: unknown) => unknown,
      ) => {
        queries.push(query);
        return Promise.resolve(handler(query)).then(onFulfilled, onRejected);
      },
    };

    return builder;
  });

  return {
    queries,
    supabaseMock: {
      bucket: 'marketing-previews',
      connectionStatus: signal<'connected' | 'offline'>('connected'),
      lastError: signal<string | null>(null),
      client: { from },
    },
  };
}

describe('CalendarService', () => {
  let currentUserSignal: ReturnType<typeof signal<AuthUser | null>>;
  let deleteMediaMock: ReturnType<typeof vi.fn>;
  let queryHandler: (q: RecordedQuery) => { data: unknown; error: { message: string } | null };
  let queries: RecordedQuery[];
  let supabaseMock: ReturnType<typeof createSupabaseMock>['supabaseMock'];
  let service: CalendarService;

  beforeEach(() => {
    currentUserSignal = signal<AuthUser | null>(null);
    deleteMediaMock = vi.fn().mockResolvedValue(undefined);
    queryHandler = () => ({ data: [], error: null });

    const created = createSupabaseMock((q) => queryHandler(q));
    queries = created.queries;
    supabaseMock = created.supabaseMock;

    const authStub: IAuthService = {
      currentUser: currentUserSignal.asReadonly(),
      isAuthenticated: computed(() => currentUserSignal() !== null),
      login: async () => ({ ok: true }),
      logout: async () => {
        currentUserSignal.set(null);
      },
    };

    TestBed.configureTestingModule({
      providers: [
        { provide: SupabaseService, useValue: supabaseMock },
        { provide: AUTH_SERVICE, useValue: authStub },
        {
          provide: ImageCompressionService,
          useValue: { deleteMedia: deleteMediaMock },
        },
      ],
    });

    service = TestBed.inject(CalendarService);
  });

  describe('2027 seed fallback & year loading', () => {
    it('falls back to SEED_2027_DAYS when Supabase returns zero calendar_days for 2027', async () => {
      await service.loadYearData(2027);

      expect(service.usingSeedFallback()).toBe(true);
      expect(Object.keys(service.daysByDate())).toHaveLength(SEED_2027_DAYS.length);
      expect(service.daysByDate()['2027-01-01']?.title).toBe("New Year's Day");
      expect(service.daysByDate()['2027-11-26']?.title).toBe('Black Friday');
      expect(supabaseMock.connectionStatus()).toBe('connected');
    });

    it('falls back to SEED_2027_DAYS and marks offline on DB error in 2027', async () => {
      queryHandler = (q) => {
        if (q.table === 'calendar_days') {
          return { data: null, error: { message: 'relation "calendar_days" does not exist' } };
        }
        return { data: [], error: null };
      };

      await service.loadYearData(2027);

      expect(service.usingSeedFallback()).toBe(true);
      expect(Object.keys(service.daysByDate())).toHaveLength(54);
      expect(supabaseMock.connectionStatus()).toBe('offline');
      expect(supabaseMock.lastError()).toContain('calendar_days');
    });

    it('does not seed 2027 events when loading empty 2026 or 2028', async () => {
      await service.loadYearData(2028);
      expect(service.usingSeedFallback()).toBe(false);
      expect(Object.keys(service.daysByDate())).toHaveLength(0);
    });
  });

  describe('authentication & read-only write guards', () => {
    it('blocks all section saves when unauthenticated', async () => {
      const overviewRes = await service.saveDayOverview('2027-01-14', {
        title: 'Test',
        subtitle: null,
        category: 'Campaign ideas',
        season: 'Winter',
        is_season_start: false,
        is_key_event: false,
      });
      expect(overviewRes.ok).toBe(false);
      expect(overviewRes.error).toContain('logged in');

      const metaRes = await service.saveMetaPosts('2027-01-14', []);
      expect(metaRes.ok).toBe(false);

      const adsRes = await service.saveAdCampaigns('2027-01-14', []);
      expect(adsRes.ok).toBe(false);

      const nlRes = await service.saveNewsletter('2027-01-14', {
        day_date: '2027-01-14',
        subject_line: 'Sub',
        preview_text: '',
        full_copy: '',
        preview_image_url: null,
        preview_storage_path: null,
        cloud_folder_url: 'https://drive.google.com/nl',
      });
      expect(nlRes.ok).toBe(false);

      const notesRes = await service.saveDayNotes('2027-01-14', []);
      expect(notesRes.ok).toBe(false);
      expect(queries).toHaveLength(0);
    });

    it('blocks writes on Jan-Nov 2026 and all of 2028 even when logged in', async () => {
      currentUserSignal.set(RODRIGO);

      const jan2026 = await service.saveDayOverview('2026-01-15', {
        title: 'Locked',
        subtitle: null,
        category: 'None',
        season: 'Winter',
        is_season_start: false,
        is_key_event: false,
      });
      expect(jan2026.ok).toBe(false);
      expect(jan2026.error).toContain('read-only');

      const nov2026 = await service.saveDayNotes('2026-11-30', []);
      expect(nov2026.ok).toBe(false);

      const leap2028 = await service.saveMetaPosts('2028-02-29', []);
      expect(leap2028.ok).toBe(false);
      expect(queries).toHaveLength(0);
    });

    it('permits writes on December 2026 when authenticated', async () => {
      currentUserSignal.set(RODRIGO);

      queryHandler = (q) => {
        if (q.table === 'calendar_days' && q.op === 'select') {
          return { data: null, error: null };
        }
        if (q.table === 'calendar_days' && q.op === 'upsert') {
          return {
            data: {
              ...(q.payload as Record<string, unknown>),
              id: 'day-dec-2026',
              updated_at: '2026-12-01T10:00:00Z',
            },
            error: null,
          };
        }
        return { data: null, error: null };
      };

      const res = await service.saveDayOverview(
        '2026-12-15',
        {
          title: 'Pre-Holiday Teaser',
          subtitle: null,
          category: 'Campaign ideas',
          season: 'Fall',
          is_season_start: false,
          is_key_event: true,
        },
        null,
      );

      expect(res.ok).toBe(true);
      expect(res.data?.updated_at).toBe('2026-12-01T10:00:00Z');
      expect(service.daysByDate()['2026-12-15']?.title).toBe('Pre-Holiday Teaser');

      const auditInsert = queries.find((q) => q.table === 'audit_logs' && q.op === 'insert');
      expect(auditInsert).toBeDefined();
      expect((auditInsert?.payload as { user_name: string }).user_name).toBe('Rodrigo Palomo');
    });
  });

  describe('optimistic locking, validation, empty newsletter clearing & audit logs', () => {
    beforeEach(() => {
      currentUserSignal.set(RODRIGO);
    });

    it('detects updated_at conflict in saveDayOverview and allows forceOverwrite', async () => {
      queryHandler = (q) => {
        if (q.table === 'calendar_days' && q.op === 'select') {
          return { data: { updated_at: '2027-01-14T15:00:00Z' }, error: null };
        }
        if (q.table === 'calendar_days' && q.op === 'upsert') {
          return {
            data: {
              ...(q.payload as Record<string, unknown>),
              updated_at: '2027-01-14T15:05:00Z',
            },
            error: null,
          };
        }
        return { data: null, error: null };
      };

      const conflict = await service.saveDayOverview(
        '2027-01-14',
        {
          title: 'Launch Day',
          subtitle: null,
          category: 'Campaign ideas',
          season: 'Winter',
          is_season_start: false,
          is_key_event: true,
        },
        '2027-01-14T14:00:00Z',
      );
      expect(conflict.ok).toBe(false);
      expect(conflict.conflict).toBe(true);

      const forced = await service.saveDayOverview(
        '2027-01-14',
        {
          title: 'Launch Day',
          subtitle: null,
          category: 'Campaign ideas',
          season: 'Winter',
          is_season_start: false,
          is_key_event: true,
        },
        '2027-01-14T14:00:00Z',
        true,
      );
      expect(forced.ok).toBe(true);
      expect(forced.data?.updated_at).toBe('2027-01-14T15:05:00Z');
    });

    it('enforces mandatory Cloud Folder URL when Meta post has media and detects concurrent row deletion via snapshot', async () => {
      const postWithMedia: MetaPost = {
        id: 'post-1',
        day_date: '2027-03-01',
        sort_order: 0,
        cloud_folder_url: '',
        caption: 'Spring Loafers',
        media_items: [
          {
            id: 'm1',
            storage_path: '2027-03-01/meta/m1.webp',
            public_url: 'https://cdn.test/m1.webp',
            media_type: 'image',
            file_name: 'm1.webp',
          },
        ],
      };

      const invalidUrlRes = await service.saveMetaPosts('2027-03-01', [postWithMedia]);
      expect(invalidUrlRes.ok).toBe(false);
      expect(invalidUrlRes.error).toContain('Cloud Folder URL');

      // Snapshot originally had post-1 + post-2, but post-2 was concurrently deleted in DB!
      queryHandler = (q) => {
        if (q.table === 'meta_posts' && q.op === 'select') {
          return { data: [{ id: 'post-1', updated_at: '2027-03-01T10:00:00Z' }], error: null };
        }
        return { data: null, error: null };
      };

      const validPost: MetaPost = {
        ...postWithMedia,
        cloud_folder_url: 'https://drive.google.com/drive/folders/spring',
      };
      const conflictRes = await service.saveMetaPosts(
        '2027-03-01',
        [validPost],
        'post-1:2027-03-01T10:00:00Z|post-2:2027-03-01T10:00:00Z',
      );
      expect(conflictRes.ok).toBe(false);
      expect(conflictRes.conflict).toBe(true);
    });

    it('validates AdCampaign required fields and detects snapshot conflict', async () => {
      const missingName: AdCampaign = {
        id: 'ad-1',
        day_date: '2027-03-01',
        sort_order: 0,
        campaign_name: '   ',
        funnel_stage: 'TOF',
        main_caption: 'Caption',
        ad_notes: '',
        cloud_folder_url: 'https://drive.google.com/ads',
        creatives: [],
      };
      expect((await service.saveAdCampaigns('2027-03-01', [missingName])).ok).toBe(false);

      const missingUrl: AdCampaign = {
        ...missingName,
        campaign_name: 'Spring TOF',
        cloud_folder_url: 'not-a-url',
      };
      expect((await service.saveAdCampaigns('2027-03-01', [missingUrl])).ok).toBe(false);

      queryHandler = (q) => {
        if (q.table === 'ad_campaigns' && q.op === 'select') {
          return { data: [{ id: 'ad-1', updated_at: '2027-03-01T12:00:00Z' }], error: null };
        }
        return { data: null, error: null };
      };
      const validAd: AdCampaign = {
        ...missingName,
        campaign_name: 'Spring TOF',
        cloud_folder_url: 'https://drive.google.com/ads',
      };
      const conflict = await service.saveAdCampaigns(
        '2027-03-01',
        [validAd],
        'ad-1:2027-03-01T11:00:00Z',
      );
      expect(conflict.conflict).toBe(true);
    });

    it('deletes empty newsletter row, cleans up stored preview image, and inserts audit log', async () => {
      service.newslettersByDate.set({
        '2027-04-01': {
          id: 'nl-1',
          day_date: '2027-04-01',
          subject_line: 'Old Subject',
          preview_text: '',
          full_copy: '',
          preview_image_url: 'https://cdn.test/nl.webp',
          preview_storage_path: '2027-04-01/newsletter/old.webp',
          cloud_folder_url: 'https://drive.google.com/nl',
        },
      });

      queryHandler = (q) => {
        if (q.table === 'newsletters' && q.op === 'select') {
          return {
            data: {
              id: 'nl-1',
              updated_at: '2027-04-01T09:00:00Z',
              preview_storage_path: '2027-04-01/newsletter/old.webp',
            },
            error: null,
          };
        }
        return { data: null, error: null };
      };

      const emptyNl: Newsletter = {
        day_date: '2027-04-01',
        subject_line: '   ',
        preview_text: '',
        full_copy: '',
        preview_image_url: null,
        preview_storage_path: null,
        cloud_folder_url: '',
      };

      const res = await service.saveNewsletter('2027-04-01', emptyNl, '2027-04-01T09:00:00Z');
      expect(res.ok).toBe(true);
      expect(res.data).toBeNull();
      expect(service.newslettersByDate()['2027-04-01']).toBeUndefined();
      expect(deleteMediaMock).toHaveBeenCalledWith('2027-04-01/newsletter/old.webp');

      const deleteOp = queries.find((q) => q.table === 'newsletters' && q.op === 'delete');
      expect(deleteOp).toBeDefined();

      const auditOp = queries.find(
        (q) => q.table === 'audit_logs' && q.op === 'insert',
      );
      expect((auditOp?.payload as { action_summary: string }).action_summary).toBe(
        'Cleared newsletter',
      );
    });

    it('detects concurrent note changes via snapshot fingerprint and saves notes with audit log', async () => {
      const note: DayNote = {
        id: 'note-1',
        day_date: '2027-05-09',
        sort_order: 0,
        title: 'Brief',
        content: 'Confirm US shipping cutoff',
        author_name: 'Rodrigo Palomo',
        author_email: 'rodrigo@palomo1953.com',
        created_at: '2027-05-01T10:00:00Z',
      };

      queryHandler = (q) => {
        if (q.table === 'day_notes' && q.op === 'select') {
          return { data: [{ id: 'note-1', updated_at: '2027-05-01T11:00:00Z' }], error: null };
        }
        if (q.table === 'calendar_days' && q.op === 'select') {
          return { data: { date: '2027-05-09' }, error: null };
        }
        if (q.table === 'day_notes' && q.op === 'upsert') {
          return {
            data: [{ ...note, updated_at: '2027-05-01T12:00:00Z' }],
            error: null,
          };
        }
        return { data: null, error: null };
      };

      const conflict = await service.saveDayNotes(
        '2027-05-09',
        [note],
        'note-1:2027-05-01T10:00:00Z',
      );
      expect(conflict.conflict).toBe(true);

      const saved = await service.saveDayNotes(
        '2027-05-09',
        [note],
        'note-1:2027-05-01T11:00:00Z',
      );
      expect(saved.ok).toBe(true);
      expect(service.notesByDate()['2027-05-09']).toHaveLength(1);
      expect(
        queries.some((q) => q.table === 'audit_logs' && q.op === 'insert'),
      ).toBe(true);
    });
  });

  describe('applyDateRangeAndYear, filteredDateSet, and summaryMetrics', () => {
    beforeEach(async () => {
      await service.loadYearData(2027);

      const days = { ...service.daysByDate() };
      service.daysByDate.set(days);

      service.metaPostsByDate.set({
        '2027-01-21': [
          {
            id: 'mp-1',
            day_date: '2027-01-21',
            sort_order: 0,
            cloud_folder_url: 'https://drive.google.com/1',
            caption: 'Paris Day 1',
            media_items: [],
          },
        ],
        '2027-11-26': [
          {
            id: 'mp-2',
            day_date: '2027-11-26',
            sort_order: 0,
            cloud_folder_url: 'https://drive.google.com/2',
            caption: 'Black Friday Post',
            media_items: [],
          },
        ],
      });

      service.adCampaignsByDate.set({
        '2027-11-26': [
          {
            id: 'ad-1',
            day_date: '2027-11-26',
            sort_order: 0,
            campaign_name: 'BFCM Retargeting',
            funnel_stage: 'BOF',
            main_caption: 'Shop now',
            ad_notes: '',
            cloud_folder_url: 'https://drive.google.com/bf',
            creatives: [],
          },
        ],
      });

      service.newslettersByDate.set({
        '2027-05-09': {
          id: 'nl-1',
          day_date: '2027-05-09',
          subject_line: "Mother's Day Edit",
          preview_text: 'Handcrafted classics',
          full_copy: 'Copy',
          preview_image_url: null,
          preview_storage_path: null,
          cloud_folder_url: 'https://drive.google.com/md',
        },
      });

      service.notesByDate.set({
        '2027-01-02': [
          {
            id: 'n-1',
            day_date: '2027-01-02',
            sort_order: 0,
            title: 'Saturday Drop',
            content: 'Boots highlight',
            author_name: 'Rodrigo Palomo',
            author_email: 'rodrigo@palomo1953.com',
            created_at: '2027-01-02T08:00:00Z',
          },
        ],
      });
    });

    it('switches year without overwriting custom range when applyDateRangeAndYear crosses years', async () => {
      await service.applyDateRangeAndYear(
        { startDate: '2026-12-01', endDate: '2026-12-31' },
        'custom',
      );

      expect(service.selectedYear()).toBe(2026);
      expect(service.filters().startDate).toBe('2026-12-01');
      expect(service.filters().endDate).toBe('2026-12-31');
      expect(service.filters().preset).toBe('custom');
      expect(service.filteredDateSet().size).toBe(31);
    });

    it('filters summaryMetrics accurately by Season, Category (including Weekend), and Key Event filter', () => {
      // Full year baseline
      expect(service.summaryMetrics().metaPostCount).toBe(2);
      expect(service.summaryMetrics().adCampaignCount).toBe(1);
      expect(service.summaryMetrics().newsletterCount).toBe(1);
      expect(service.summaryMetrics().noteCount).toBe(1);

      // Season filter: Fall only -> matches Black Friday (2027-11-26)
      service.setFilters({ seasons: ['Fall'] });
      expect(service.summaryMetrics().metaPostCount).toBe(1);
      expect(service.summaryMetrics().metaPosts[0].id).toBe('mp-2');
      expect(service.summaryMetrics().adCampaignCount).toBe(1);
      expect(service.summaryMetrics().newsletterCount).toBe(0);
      expect(service.summaryMetrics().noteCount).toBe(0);

      // Category filter: Weekend only -> 2027-01-02 is Saturday (note n-1)
      service.resetFilters();
      service.setFilters({ categories: ['Weekend'] });
      expect(service.filteredDateSet().has('2027-01-02')).toBe(true);
      expect(service.filteredDateSet().has('2027-01-01')).toBe(false);
      expect(service.summaryMetrics().noteCount).toBe(1);
      expect(service.summaryMetrics().metaPostCount).toBe(0);

      // Key Event filter: trade_shows vs major_retail
      service.resetFilters();
      service.setFilters({ keyEventFilter: 'trade_shows' });
      expect(service.filteredDateSet().size).toBe(14);
      expect(service.summaryMetrics().metaPostCount).toBe(1);
      expect(service.summaryMetrics().metaPosts[0].id).toBe('mp-1');

      service.setFilters({ keyEventFilter: 'major_retail' });
      expect(service.filteredDateSet().has('2027-11-26')).toBe(true);
      expect(service.filteredDateSet().has('2027-01-21')).toBe(false);
      expect(service.summaryMetrics().adCampaignCount).toBe(1);
      expect(service.summaryMetrics().newsletterCount).toBe(1);
    });
  });

  describe('R3 filterMode, R5.1 network drive paths, and R1.3 ensureCalendarDayExists updated_by', () => {
    it('toggles filterMode between highlight and only_matching without resetting active filters', () => {
      expect(service.filterMode()).toBe('highlight');
      service.setFilters({
        seasons: ['Fall'],
        categories: ['Holiday'],
        keyEventFilter: 'major_retail',
      });

      service.setFilterMode('only_matching');
      expect(service.filterMode()).toBe('only_matching');
      expect(service.filters().seasons).toEqual(['Fall']);
      expect(service.filters().categories).toEqual(['Holiday']);
      expect(service.filters().keyEventFilter).toBe('major_retail');

      service.setFilterMode('highlight');
      expect(service.filterMode()).toBe('highlight');
      expect(service.filters().seasons).toEqual(['Fall']);
    });

    it('accepts network drive paths like L:\\DesignDuramas in Meta Posts, Paid Ads, and Newsletter saves', async () => {
      currentUserSignal.set(RODRIGO);
      queryHandler = (q) => {
        if (q.table === 'calendar_days' && q.op === 'select') {
          return { data: { date: '2027-03-01' }, error: null };
        }
        if (q.op === 'upsert') {
          return {
            data: Array.isArray(q.payload) ? q.payload : q.payload,
            error: null,
          };
        }
        return { data: null, error: null };
      };

      const metaRes = await service.saveMetaPosts('2027-03-01', [
        {
          id: 'mp-net',
          day_date: '2027-03-01',
          sort_order: 0,
          cloud_folder_url: 'L:\\DesignDuramas',
          caption: 'Network folder post',
          media_items: [
            {
              id: 'm1',
              storage_path: '2027-03-01/meta/m1.webp',
              public_url: 'https://cdn.test/m1.webp',
              media_type: 'image',
              file_name: 'm1.webp',
            },
          ],
        },
      ]);
      expect(metaRes.ok).toBe(true);

      const adRes = await service.saveAdCampaigns('2027-03-01', [
        {
          id: 'ad-net',
          day_date: '2027-03-01',
          sort_order: 0,
          campaign_name: 'Network Drive Ad',
          funnel_stage: 'TOF',
          main_caption: 'Spring',
          ad_notes: '',
          cloud_folder_url: '\\\\nas\\DesignDuramas\\Ads',
          creatives: [],
        },
      ]);
      expect(adRes.ok).toBe(true);

      const nlRes = await service.saveNewsletter('2027-03-01', {
        day_date: '2027-03-01',
        subject_line: 'Spring Edit',
        preview_text: 'Preview',
        full_copy: 'Copy',
        preview_image_url: null,
        preview_storage_path: null,
        cloud_folder_url: 'L:\\DesignDuramas\\Newsletters',
      });
      expect(nlRes.ok).toBe(true);
    });

    it('sets updated_by on seedOrLocal branch inside ensureCalendarDayExists', async () => {
      currentUserSignal.set(RODRIGO);
      await service.loadYearData(2027); // Loads SEED_2027_DAYS including 2027-01-01

      queryHandler = (q) => {
        if (q.table === 'calendar_days' && q.op === 'select') {
          return { data: null, error: null };
        }
        if (q.table === 'calendar_days' && q.op === 'upsert') {
          return { data: q.payload, error: null };
        }
        return { data: null, error: null };
      };

      const ensured = await service.ensureCalendarDayExists('2027-01-01');
      expect(ensured.updated_by).toBe('Rodrigo Palomo');

      const upsertQuery = queries.find((q) => q.table === 'calendar_days' && q.op === 'upsert');
      expect((upsertQuery?.payload as CalendarDay).updated_by).toBe('Rodrigo Palomo');
    });
  });
});
