import { computed, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ActivatedRoute, convertToParamMap, ParamMap, Router } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DayDetailComponent } from './components/day-detail/day-detail.component';
import { MetaPostsSectionComponent } from './components/day-detail/sections/meta-posts-section.component';
import { NewsletterSectionComponent } from './components/day-detail/sections/newsletter-section.component';
import { NotesSectionComponent } from './components/day-detail/sections/notes-section.component';
import { OverviewSectionComponent } from './components/day-detail/sections/overview-section.component';
import { PaidAdsSectionComponent } from './components/day-detail/sections/paid-ads-section.component';
import { MobileCalendarComponent } from './components/mobile-calendar/mobile-calendar.component';
import { SEED_2027_DAYS } from './data/seed-2027';
import { AuthUser, DetailSection, PresenceEditor } from './models/calendar.models';
import { AUTH_SERVICE, IAuthService } from './services/auth.service';
import { CalendarService } from './services/calendar.service';
import { ImageCompressionService } from './services/image-compression.service';
import { PresenceService } from './services/presence.service';
import { SupabaseService } from './services/supabase.service';
import {
  deriveSeasonFromDate,
  getPresetRange,
  isDateEditable,
  isValidCloudFolderLocation,
  isValidSupportedDate,
} from './utils/date-helpers';

const RODRIGO: AuthUser = {
  id: 'mvp-rodrigo',
  email: 'rodrigo@palomo1953.com',
  name: 'Rodrigo Palomo',
  role: 'Creative & Brand Director',
  initials: 'RP',
  color: '#1E3A5F',
};

describe('Gate 2 Challenger Regression & Boundary Suite', () => {
  describe('Seed 2027 parity & boundary invariants', () => {
    it('contains all 54 seeded rows with valid derived seasons and supported dates', () => {
      expect(SEED_2027_DAYS).toHaveLength(54);
      const uniqueDates = new Set(SEED_2027_DAYS.map((d) => d.date));
      expect(uniqueDates.size).toBe(54);

      for (const row of SEED_2027_DAYS) {
        expect(isValidSupportedDate(row.date)).toBe(true);
        expect(isDateEditable(row.date)).toBe(true);
        expect(row.season).toBe(deriveSeasonFromDate(row.date));
      }
    });

    it('enforces exact year, leap-year, and editability boundaries across 2025–2029', () => {
      expect(isValidSupportedDate('2025-12-31')).toBe(false);
      expect(isValidSupportedDate('2026-01-01')).toBe(true);
      expect(isValidSupportedDate('2026-11-30')).toBe(true);
      expect(isValidSupportedDate('2026-12-01')).toBe(true);
      expect(isValidSupportedDate('2026-12-31')).toBe(true);
      expect(isValidSupportedDate('2027-01-01')).toBe(true);
      expect(isValidSupportedDate('2027-02-29')).toBe(false);
      expect(isValidSupportedDate('2027-12-31')).toBe(true);
      expect(isValidSupportedDate('2028-01-01')).toBe(true);
      expect(isValidSupportedDate('2028-02-29')).toBe(true);
      expect(isValidSupportedDate('2028-12-31')).toBe(true);
      expect(isValidSupportedDate('2029-01-01')).toBe(false);

      expect(isDateEditable('2026-11-30')).toBe(false);
      expect(isDateEditable('2026-12-01')).toBe(true);
      expect(isDateEditable('2026-12-31')).toBe(true);
      expect(isDateEditable('2027-01-01')).toBe(true);
      expect(isDateEditable('2027-12-31')).toBe(true);
      expect(isDateEditable('2028-01-01')).toBe(false);
      expect(isDateEditable('2028-02-29')).toBe(false);
    });

    it('clamps cross-year Today and This Week presets safely on year boundaries', () => {
      // Today on 2026-12-09
      expect(getPresetRange('today', 2027, new Date(2026, 11, 9))).toEqual({
        startDate: '2026-12-09',
        endDate: '2026-12-09',
      });

      // This Week spanning Dec 27, 2026 – Jan 2, 2027 when referenceDate is Dec 30, 2026
      expect(getPresetRange('this_week', 2027, new Date(2026, 11, 30))).toEqual({
        startDate: '2026-12-27',
        endDate: '2026-12-31',
      });

      // This Week spanning Dec 27, 2026 – Jan 2, 2027 when referenceDate is Jan 1, 2027
      expect(getPresetRange('this_week', 2027, new Date(2027, 0, 1))).toEqual({
        startDate: '2027-01-01',
        endDate: '2027-01-02',
      });

      // Out-of-bounds referenceDate 2025-12-31 clamps into 2026-01-01..2026-01-03
      expect(getPresetRange('this_week', 2027, new Date(2025, 11, 31))).toEqual({
        startDate: '2026-01-01',
        endDate: '2026-01-03',
      });
    });
  });

  describe('BUG PROBE 1: MobileCalendarComponent preserves user-selected month when non-date filters change', () => {
    it('does not reset selectedMonth back to January when toggling category or season filters while viewing November', async () => {
      const chain: Record<string, unknown> = {
        select: () => chain,
        gte: () => chain,
        lte: () => chain,
        order: () => chain,
        then: (cb: (res: { data: unknown[]; error: null }) => unknown) =>
          Promise.resolve({ data: [], error: null }).then(cb),
      };
      const userSig = signal<AuthUser | null>(null);
      const authStub: IAuthService = {
        currentUser: userSig.asReadonly(),
        isAuthenticated: computed(() => userSig() !== null),
        login: async () => ({ ok: true }),
        logout: async () => undefined,
      };

      await TestBed.configureTestingModule({
        imports: [MobileCalendarComponent],
        providers: [
          {
            provide: SupabaseService,
            useValue: {
              bucket: 'marketing-previews',
              connectionStatus: signal<'connected' | 'offline'>('connected'),
              lastError: signal<string | null>(null),
              client: { from: () => chain },
            },
          },
          { provide: AUTH_SERVICE, useValue: authStub },
          { provide: ImageCompressionService, useValue: { deleteMedia: vi.fn() } },
        ],
      }).compileComponents();

      const calendarService = TestBed.inject(CalendarService);
      await calendarService.loadYearData(2027);

      const fixture: ComponentFixture<MobileCalendarComponent> =
        TestBed.createComponent(MobileCalendarComponent);
      const component = fixture.componentInstance;
      fixture.detectChanges();

      // User navigates to November 2027 (e.g., to inspect Black Friday)
      component.selectMonth(11);
      fixture.detectChanges();
      expect(component.selectedMonth()).toBe(11);

      // User toggles a non-date filter (Category = 'Retail moment')
      calendarService.setFilters({ categories: ['Retail moment'] });
      fixture.detectChanges();
      await fixture.whenStable();

      // Regression check: selectedMonth MUST remain 11 (November), NOT snap back to 1 (January)
      expect(component.selectedMonth()).toBe(11);
    });
  });

  describe('BUG PROBE 2: CalendarService.loadYearData prevents stale out-of-order year responses from overwriting active year', () => {
    it('ignores a slower 2027 loadYearData response after switching to 2026', async () => {
      let resolve2027!: (val: { data: unknown[]; error: null }) => void;
      const slow2027Promise = new Promise<{ data: unknown[]; error: null }>((res) => {
        resolve2027 = res;
      });

      const fromMock = vi.fn((table: string) => {
        let gteDate = '';
        const builder: Record<string, unknown> = {
          select: () => builder,
          gte: (_col: string, val: string) => {
            gteDate = val;
            return builder;
          },
          lte: () => builder,
          order: () => builder,
          then: (cb: (res: { data: unknown[]; error: null }) => unknown) => {
            if (gteDate.startsWith('2027') && table === 'calendar_days') {
              return slow2027Promise.then(cb);
            }
            if (gteDate.startsWith('2026') && table === 'calendar_days') {
              return Promise.resolve({
                data: [
                  {
                    date: '2026-12-15',
                    title: 'Dec 2026 Event',
                    subtitle: null,
                    category: 'Campaign ideas',
                    season: 'Fall',
                    is_season_start: false,
                    is_key_event: false,
                  },
                ],
                error: null,
              }).then(cb);
            }
            return Promise.resolve({ data: [], error: null }).then(cb);
          },
        };
        return builder;
      });

      const userSig = signal<AuthUser | null>(null);
      TestBed.configureTestingModule({
        providers: [
          {
            provide: SupabaseService,
            useValue: {
              bucket: 'marketing-previews',
              connectionStatus: signal<'connected' | 'offline'>('connected'),
              lastError: signal<string | null>(null),
              client: { from: fromMock },
            },
          },
          {
            provide: AUTH_SERVICE,
            useValue: {
              currentUser: userSig.asReadonly(),
              isAuthenticated: computed(() => false),
              login: async () => ({ ok: true }),
              logout: async () => undefined,
            } satisfies IAuthService,
          },
          { provide: ImageCompressionService, useValue: { deleteMedia: vi.fn() } },
        ],
      });

      const service = TestBed.inject(CalendarService);

      // Start loading 2027 (slow), then immediately switch to 2026 (fast)
      const p2027 = service.loadYearData(2027);
      await service.setYear(2026);
      expect(service.selectedYear()).toBe(2026);
      expect(service.daysByDate()['2026-12-15']?.title).toBe('Dec 2026 Event');

      // Now the stale 2027 response resolves late
      resolve2027({ data: [], error: null });
      await p2027;

      // Active year is still 2026, so 2026 data must NOT be clobbered by 2027 seed fallback
      expect(service.selectedYear()).toBe(2026);
      expect(service.daysByDate()['2026-12-15']?.title).toBe('Dec 2026 Event');
      expect(service.daysByDate()['2027-01-01']).toBeUndefined();
    });
  });

  describe('BUG PROBE 3: Saving Notes/Meta/Ads on a blank day does not trigger false conflict on dirty OverviewSectionComponent', () => {
    it('allows saving Overview after saving Notes on a previously blank day without a false optimistic-lock conflict', async () => {
      let dbDayRow: Record<string, unknown> | null = null;
      const dbNotes: Record<string, unknown>[] = [];

      const fromMock = vi.fn((table: string) => {
        let op: 'select' | 'upsert' | 'insert' | 'delete' = 'select';
        let payload: unknown = null;
        let selectCols = '*';

        const builder: Record<string, unknown> = {
          select: (cols = '*') => {
            if (op === 'select') {
              selectCols = cols;
            }
            return builder;
          },
          upsert: (p: unknown) => {
            op = 'upsert';
            payload = p;
            return builder;
          },
          insert: (p: unknown) => {
            op = 'insert';
            payload = p;
            return builder;
          },
          delete: () => {
            op = 'delete';
            return builder;
          },
          eq: () => builder,
          not: () => builder,
          order: () => builder,
          maybeSingle: () => {
            if (table === 'calendar_days') {
              if (!dbDayRow) return Promise.resolve({ data: null, error: null });
              if (selectCols === 'updated_at') {
                return Promise.resolve({
                  data: { updated_at: dbDayRow['updated_at'] },
                  error: null,
                });
              }
              return Promise.resolve({ data: dbDayRow, error: null });
            }
            return Promise.resolve({ data: null, error: null });
          },
          single: () => {
            if (table === 'calendar_days' && op === 'upsert') {
              dbDayRow = {
                ...(payload as Record<string, unknown>),
                id: 'day-uuid-1',
                updated_at: '2027-01-14T10:00:00Z',
              };
              return Promise.resolve({ data: dbDayRow, error: null });
            }
            return Promise.resolve({ data: null, error: null });
          },
          then: (cb: (res: { data: unknown; error: null }) => unknown) => {
            if (table === 'day_notes' && op === 'select') {
              return Promise.resolve({ data: dbNotes, error: null }).then(cb);
            }
            if (table === 'day_notes' && op === 'upsert') {
              const rows = (payload as Record<string, unknown>[]).map((r) => ({
                ...r,
                updated_at: '2027-01-14T10:00:01Z',
              }));
              dbNotes.splice(0, dbNotes.length, ...rows);
              return Promise.resolve({ data: rows, error: null }).then(cb);
            }
            return Promise.resolve({ data: [], error: null }).then(cb);
          },
        };
        return builder;
      });

      const userSig = signal<AuthUser | null>(RODRIGO);
      const paramMapSubject = new BehaviorSubject<ParamMap>(
        convertToParamMap({ date: '2027-01-14' }),
      );

      await TestBed.configureTestingModule({
        imports: [DayDetailComponent],
        providers: [
          { provide: ActivatedRoute, useValue: { paramMap: paramMapSubject.asObservable() } },
          { provide: Router, useValue: { navigateByUrl: vi.fn().mockResolvedValue(true) } },
          {
            provide: SupabaseService,
            useValue: {
              bucket: 'marketing-previews',
              connectionStatus: signal<'connected' | 'offline'>('connected'),
              lastError: signal<string | null>(null),
              client: { from: fromMock },
            },
          },
          {
            provide: AUTH_SERVICE,
            useValue: {
              currentUser: userSig.asReadonly(),
              isAuthenticated: computed(() => userSig() !== null),
              login: async () => ({ ok: true }),
              logout: async () => undefined,
            } satisfies IAuthService,
          },
          {
            provide: PresenceService,
            useValue: {
              activeEditors: signal<PresenceEditor[]>([]).asReadonly(),
              sectionLocks: signal<Record<DetailSection, PresenceEditor | null>>({
                header: null,
                meta_posts: null,
                paid_ads: null,
                newsletter: null,
                notes: null,
              }).asReadonly(),
              joinDay: vi.fn().mockResolvedValue(undefined),
              setActiveSection: vi.fn().mockResolvedValue(undefined),
              leaveDay: vi.fn().mockResolvedValue(undefined),
            },
          },
          { provide: ImageCompressionService, useValue: { deleteMedia: vi.fn() } },
        ],
      }).compileComponents();

      const fixture = TestBed.createComponent(DayDetailComponent);
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();

      const overviewSection = fixture.debugElement.query(
        By.directive(OverviewSectionComponent),
      ).componentInstance as OverviewSectionComponent;
      const notesSection = fixture.debugElement.query(
        By.directive(NotesSectionComponent),
      ).componentInstance as NotesSectionComponent;

      // Step 1: User starts typing a title in Overview on a blank day (dirty, expectedUpdatedAt=null)
      overviewSection.onFieldChange(overviewSection.title, 'Winter Lookbook');
      expect(overviewSection.isDirty()).toBe(true);

      // Step 2: Before saving Overview, user adds a note and saves Notes first
      notesSection.addNote();
      const noteId = notesSection.draftNotes()[0].id;
      notesSection.updateNoteField(noteId, 'title', 'Prep');
      notesSection.updateNoteField(noteId, 'content', 'Confirm samples');
      await notesSection.onSave(false);
      fixture.detectChanges();

      // Step 3: User now clicks Save Overview — should succeed without a false conflict!
      await overviewSection.onSave(false);
      fixture.detectChanges();

      expect(overviewSection.conflictError()).toBeNull();
      expect(overviewSection.successMessage()).toBe('Day overview saved.');
    });
  });

  describe('Deferred Storage Cleanup Edge Cases', () => {
    it('never uploads or deletes uncommitted local previews until Save, and defers deletion of saved media until Save succeeds', async () => {
      const createSpy = vi
        .spyOn(URL, 'createObjectURL')
        .mockReturnValue('blob:https://palomo.test/uncommitted-preview');
      const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);

      const deleteMediaMock = vi.fn().mockResolvedValue(undefined);
      const webpBlob = new Blob([new Uint8Array(64)], { type: 'image/webp' });
      const compressToWebpMock = vi.fn().mockResolvedValue({
        blob: webpBlob,
        file: new File([webpBlob], 'uncommitted.webp', { type: 'image/webp' }),
        originalBytes: 2048,
        compressedBytes: 64,
        width: 800,
        height: 600,
        summaryText: 'Compressed 2.0 KB → 64 B (.webp)',
      });
      const uploadCompressedFileMock = vi.fn().mockResolvedValue({
        storage_path: '2027-01-14/meta/uncommitted.webp',
        public_url: 'https://cdn.test/uncommitted.webp',
        compression_info: 'Compressed 2.0 KB → 64 B (.webp)',
        file_name: 'uncommitted.webp',
      });

      const calendarStub = {
        saveMetaPosts: vi.fn().mockResolvedValue({ ok: true, data: [] }),
        loadDayDetail: vi.fn().mockResolvedValue(undefined),
      };

      await TestBed.configureTestingModule({
        imports: [MetaPostsSectionComponent],
        providers: [
          { provide: CalendarService, useValue: calendarStub },
          {
            provide: ImageCompressionService,
            useValue: {
              compressToWebp: compressToWebpMock,
              uploadCompressedFile: uploadCompressedFileMock,
              uploadCompressedMedia: vi.fn(),
              deleteMedia: deleteMediaMock,
            },
          },
        ],
      }).compileComponents();

      const fixture = TestBed.createComponent(MetaPostsSectionComponent);
      fixture.componentRef.setInput('dateStr', '2027-01-14');
      fixture.componentRef.setInput('canEdit', true);
      fixture.componentRef.setInput('lockedBy', null);
      fixture.componentRef.setInput('posts', [
        {
          id: 'saved-post',
          day_date: '2027-01-14',
          sort_order: 0,
          cloud_folder_url: 'https://drive.google.com/folder',
          caption: 'Existing post',
          media_items: [
            {
              id: 'saved-media',
              storage_path: '2027-01-14/meta/saved.webp',
              public_url: 'https://cdn.test/saved.webp',
              media_type: 'image',
              file_name: 'saved.webp',
            },
          ],
        },
      ]);
      fixture.detectChanges();

      const comp = fixture.componentInstance;

      // Select a new uncommitted image -> local blob: preview only, ZERO Storage upload calls!
      const fakeFile = new File([new Uint8Array(64)], 'new.png', { type: 'image/png' });
      await comp.onUploadMedia(
        { target: { files: [fakeFile], value: '' } } as unknown as Event,
        'saved-post',
        'image',
      );
      expect(compressToWebpMock).toHaveBeenCalledTimes(1);
      expect(uploadCompressedFileMock).not.toHaveBeenCalled();
      expect(createSpy).toHaveBeenCalledTimes(1);

      const uncommittedItem = comp.draftPosts()[0].media_items[1];
      expect(uncommittedItem.public_url).toBe('blob:https://palomo.test/uncommitted-preview');
      expect(uncommittedItem.storage_path).toBe('');

      // Remove uncommitted image BEFORE saving -> revokes blob: URL and issues ZERO Storage deletes
      comp.removeMediaItem('saved-post', uncommittedItem);
      expect(revokeSpy).toHaveBeenCalledWith('blob:https://palomo.test/uncommitted-preview');
      expect(deleteMediaMock).not.toHaveBeenCalled();

      // Remove the saved media item -> NOT deleted yet until Save succeeds
      const savedItem = comp.draftPosts()[0].media_items[0];
      comp.removeMediaItem('saved-post', savedItem);
      expect(deleteMediaMock).not.toHaveBeenCalled();

      // Now Save -> deferred deletion executes
      await comp.onSave(false);
      expect(uploadCompressedFileMock).not.toHaveBeenCalled();
      expect(deleteMediaMock).toHaveBeenCalledWith('2027-01-14/meta/saved.webp');

      createSpy.mockRestore();
      revokeSpy.mockRestore();
    });
  });

  describe('BUG PROBE 4 (R4 Dirty-State Revert): removing an uncommitted uploaded file before Save returns Save button to disabled', () => {
    afterEach(() => {
      vi.restoreAllMocks();
      TestBed.resetTestingModule();
    });

    it('returns MetaPostsSectionComponent isDirty to false and disables Save Meta Posts after uploading and removing an uncommitted image', async () => {
      vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:https://palomo.test/temp-meta');
      vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);

      const webpBlob = new Blob([new Uint8Array(64)], { type: 'image/webp' });
      const compressToWebpMock = vi.fn().mockResolvedValue({
        blob: webpBlob,
        file: new File([webpBlob], 'temp.webp', { type: 'image/webp' }),
        originalBytes: 1024,
        compressedBytes: 64,
        width: 800,
        height: 600,
        summaryText: 'Compressed 1 KB → 64 B (.webp)',
      });

      await TestBed.configureTestingModule({
        imports: [MetaPostsSectionComponent],
        providers: [
          {
            provide: CalendarService,
            useValue: {
              saveMetaPosts: vi.fn().mockResolvedValue({ ok: true, data: [] }),
              loadDayDetail: vi.fn().mockResolvedValue(undefined),
            },
          },
          {
            provide: ImageCompressionService,
            useValue: {
              compressToWebp: compressToWebpMock,
              uploadCompressedFile: vi.fn(),
              deleteMedia: vi.fn(),
            },
          },
        ],
      }).compileComponents();

      const fixture = TestBed.createComponent(MetaPostsSectionComponent);
      fixture.componentRef.setInput('dateStr', '2027-01-14');
      fixture.componentRef.setInput('canEdit', true);
      fixture.componentRef.setInput('lockedBy', null);
      fixture.componentRef.setInput('posts', [
        {
          id: 'saved-post',
          day_date: '2027-01-14',
          sort_order: 0,
          cloud_folder_url: 'L:\\DesignDuramas',
          caption: 'Existing caption',
          media_items: [],
        },
      ]);
      fixture.detectChanges();

      const comp = fixture.componentInstance;
      const saveBtn = Array.from(
        fixture.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>,
      ).find((b) => b.textContent?.trim() === 'Save Meta Posts')!;

      expect(comp.isDirty()).toBe(false);
      expect(saveBtn.disabled).toBe(true);

      // Select an uncommitted image -> becomes dirty and Save enables
      const fakeFile = new File([new Uint8Array(64)], 'temp.png', { type: 'image/png' });
      await comp.onUploadMedia(
        { target: { files: [fakeFile], value: '' } } as unknown as Event,
        'saved-post',
        'image',
      );
      fixture.detectChanges();
      expect(comp.isDirty()).toBe(true);
      expect(saveBtn.disabled).toBe(false);

      // Remove that exact uncommitted image before Save -> draft equals server state again
      const addedItem = comp.draftPosts()[0].media_items[0];
      comp.removeMediaItem('saved-post', addedItem);
      fixture.detectChanges();

      expect(comp.isDirty()).toBe(false);
      expect(saveBtn.disabled).toBe(true);
    });

    it('returns NewsletterSectionComponent isDirty to false and disables Save Newsletter after uploading and removing an uncommitted preview image', async () => {
      vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:https://palomo.test/temp-nl');
      vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);

      const webpBlob = new Blob([new Uint8Array(64)], { type: 'image/webp' });
      await TestBed.configureTestingModule({
        imports: [NewsletterSectionComponent],
        providers: [
          {
            provide: CalendarService,
            useValue: {
              saveNewsletter: vi.fn().mockResolvedValue({ ok: true, data: null }),
              loadDayDetail: vi.fn().mockResolvedValue(undefined),
            },
          },
          {
            provide: ImageCompressionService,
            useValue: {
              compressToWebp: vi.fn().mockResolvedValue({
                blob: webpBlob,
                file: new File([webpBlob], 'nl.webp', { type: 'image/webp' }),
                originalBytes: 1024,
                compressedBytes: 64,
                width: 800,
                height: 600,
                summaryText: 'Compressed 1 KB → 64 B (.webp)',
              }),
              uploadCompressedFile: vi.fn(),
              deleteMedia: vi.fn(),
            },
          },
        ],
      }).compileComponents();

      const fixture = TestBed.createComponent(NewsletterSectionComponent);
      fixture.componentRef.setInput('dateStr', '2027-01-14');
      fixture.componentRef.setInput('canEdit', true);
      fixture.componentRef.setInput('lockedBy', null);
      fixture.componentRef.setInput('newsletter', undefined);
      fixture.detectChanges();

      const comp = fixture.componentInstance;
      const saveBtn = Array.from(
        fixture.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>,
      ).find((b) => b.textContent?.trim() === 'Save Newsletter')!;

      expect(comp.isDirty()).toBe(false);
      expect(saveBtn.disabled).toBe(true);

      const fakeFile = new File([new Uint8Array(64)], 'nl.png', { type: 'image/png' });
      await comp.onUploadPreview({ target: { files: [fakeFile], value: '' } } as unknown as Event);
      fixture.detectChanges();
      expect(comp.isDirty()).toBe(true);
      expect(saveBtn.disabled).toBe(false);

      comp.removePreviewImage();
      fixture.detectChanges();
      expect(comp.isDirty()).toBe(false);
      expect(saveBtn.disabled).toBe(true);
    });
  });

  describe('R4 Conflict + Overwrite recovery with deferred uploads & R5 boundary checks', () => {
    afterEach(() => {
      vi.restoreAllMocks();
      TestBed.resetTestingModule();
    });

    it('recovers from an optimistic-lock conflict on Newsletter replacement: rolls back first upload, preserves blob preview, re-uploads on Overwrite, and deletes old storage_path only after Save succeeds', async () => {
      vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:https://palomo.test/nl-replacement');
      const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);

      const webpBlob = new Blob([new Uint8Array(64)], { type: 'image/webp' });
      const uploadCompressedFileMock = vi
        .fn()
        .mockResolvedValueOnce({
          storage_path: '2027-01-14/newsletter/attempt-1.webp',
          public_url: 'https://cdn.test/attempt-1.webp',
          compression_info: 'Compressed 1 KB → 64 B (.webp)',
          file_name: 'new.webp',
        })
        .mockResolvedValueOnce({
          storage_path: '2027-01-14/newsletter/attempt-2.webp',
          public_url: 'https://cdn.test/attempt-2.webp',
          compression_info: 'Compressed 1 KB → 64 B (.webp)',
          file_name: 'new.webp',
        });
      const deleteMediaMock = vi.fn().mockResolvedValue(undefined);
      const saveNewsletterMock = vi
        .fn()
        .mockResolvedValueOnce({
          ok: false,
          conflict: true,
          error: 'Newsletter was updated by another team member. Reload or overwrite.',
        })
        .mockResolvedValueOnce({
          ok: true,
          data: {
            id: 'nl-1',
            day_date: '2027-01-14',
            subject_line: 'Winter Dispatch',
            preview_text: 'Preview',
            full_copy: 'Copy',
            preview_image_url: 'https://cdn.test/attempt-2.webp',
            preview_storage_path: '2027-01-14/newsletter/attempt-2.webp',
            preview_compression_info: 'Compressed 1 KB → 64 B (.webp)',
            cloud_folder_url: 'L:\\DesignDuramas',
            updated_at: '2027-01-14T11:00:00Z',
          },
        });

      await TestBed.configureTestingModule({
        imports: [NewsletterSectionComponent],
        providers: [
          {
            provide: CalendarService,
            useValue: {
              saveNewsletter: saveNewsletterMock,
              loadDayDetail: vi.fn().mockResolvedValue(undefined),
            },
          },
          {
            provide: ImageCompressionService,
            useValue: {
              compressToWebp: vi.fn().mockResolvedValue({
                blob: webpBlob,
                file: new File([webpBlob], 'new.webp', { type: 'image/webp' }),
                originalBytes: 1024,
                compressedBytes: 64,
                width: 800,
                height: 600,
                summaryText: 'Compressed 1 KB → 64 B (.webp)',
              }),
              uploadCompressedFile: uploadCompressedFileMock,
              deleteMedia: deleteMediaMock,
            },
          },
        ],
      }).compileComponents();

      const fixture = TestBed.createComponent(NewsletterSectionComponent);
      fixture.componentRef.setInput('dateStr', '2027-01-14');
      fixture.componentRef.setInput('canEdit', true);
      fixture.componentRef.setInput('lockedBy', null);
      fixture.componentRef.setInput('newsletter', {
        id: 'nl-1',
        day_date: '2027-01-14',
        subject_line: 'Winter Dispatch',
        preview_text: 'Preview',
        full_copy: 'Copy',
        preview_image_url: 'https://cdn.test/old.webp',
        preview_storage_path: '2027-01-14/newsletter/old.webp',
        cloud_folder_url: 'L:\\DesignDuramas',
        updated_at: '2027-01-14T08:00:00Z',
      });
      fixture.detectChanges();

      const comp = fixture.componentInstance;

      // Replace persisted image -> zero upload/delete calls yet
      const newFile = new File([new Uint8Array(64)], 'new.png', { type: 'image/png' });
      await comp.onUploadPreview({ target: { files: [newFile], value: '' } } as unknown as Event);
      expect(uploadCompressedFileMock).not.toHaveBeenCalled();
      expect(deleteMediaMock).not.toHaveBeenCalled();
      expect(comp.previewImageUrl()).toBe('blob:https://palomo.test/nl-replacement');

      // First Save fails with conflict -> deletes attempt-1, keeps old.webp untouched, restores blob: preview
      const firstResult = await comp.onSave(false);
      expect(firstResult).toBe(false);
      expect(deleteMediaMock).toHaveBeenCalledTimes(1);
      expect(deleteMediaMock).toHaveBeenCalledWith('2027-01-14/newsletter/attempt-1.webp');
      expect(deleteMediaMock).not.toHaveBeenCalledWith('2027-01-14/newsletter/old.webp');
      expect(comp.previewImageUrl()).toBe('blob:https://palomo.test/nl-replacement');
      expect(revokeSpy).not.toHaveBeenCalledWith('blob:https://palomo.test/nl-replacement');
      expect(comp.conflictError()).toContain('Reload or overwrite');

      // User clicks Overwrite -> re-uploads attempt-2, saves, revokes blob:, and deletes old.webp
      const overwriteResult = await comp.onSave(true);
      expect(overwriteResult).toBe(true);
      expect(uploadCompressedFileMock).toHaveBeenCalledTimes(2);
      expect(revokeSpy).toHaveBeenCalledWith('blob:https://palomo.test/nl-replacement');
      expect(deleteMediaMock).toHaveBeenCalledWith('2027-01-14/newsletter/old.webp');
      expect(comp.isDirty()).toBe(false);
    });

    it('validates Cloud Folder URL boundary cases (C:relative, http://, UNC IP, trailing whitespace) and renders L:\\DesignDuramas in PaidAdsSectionComponent', async () => {
      expect(isValidCloudFolderLocation('L:\\DesignDuramas')).toBe(true);
      expect(isValidCloudFolderLocation('L:\\')).toBe(true);
      expect(isValidCloudFolderLocation('  L:\\DesignDuramas  ')).toBe(true);
      expect(isValidCloudFolderLocation('\\\\192.168.1.10\\Marketing')).toBe(true);
      expect(isValidCloudFolderLocation('/Volumes/Design Duramas')).toBe(true);

      expect(isValidCloudFolderLocation('http://')).toBe(false);
      expect(isValidCloudFolderLocation('https://')).toBe(false);
      expect(isValidCloudFolderLocation('C:relative')).toBe(false);
      expect(isValidCloudFolderLocation('  javascript:alert(1)  ')).toBe(false);

      await TestBed.configureTestingModule({
        imports: [PaidAdsSectionComponent],
        providers: [
          {
            provide: CalendarService,
            useValue: {
              saveAdCampaigns: vi.fn().mockResolvedValue({ ok: true, data: [] }),
              loadDayDetail: vi.fn().mockResolvedValue(undefined),
            },
          },
          {
            provide: ImageCompressionService,
            useValue: { compressToWebp: vi.fn(), uploadCompressedFile: vi.fn(), deleteMedia: vi.fn() },
          },
        ],
      }).compileComponents();

      const fixture = TestBed.createComponent(PaidAdsSectionComponent);
      fixture.componentRef.setInput('dateStr', '2027-01-14');
      fixture.componentRef.setInput('canEdit', true);
      fixture.componentRef.setInput('lockedBy', null);
      fixture.componentRef.setInput('campaigns', []);
      fixture.detectChanges();

      fixture.componentInstance.addCampaign();
      fixture.detectChanges();

      const labelEl = fixture.nativeElement.querySelector('label[for^="ad-cloud-"]') as HTMLLabelElement;
      const inputEl = fixture.nativeElement.querySelector('input[id^="ad-cloud-"]') as HTMLInputElement;
      expect(labelEl.textContent).toContain(
        'Cloud Folder URL (Google Drive / Dropbox / OneDrive / L:\\DesignDuramas)',
      );
      expect(inputEl.placeholder).toBe('https://drive.google.com/... or L:\\DesignDuramas');
    });

    it('Save & Leave across 2 dirty sections saves the valid 1st section, aborts on the invalid 2nd section, and updates dirtySectionLabels', async () => {
      const paramMapSubject = new BehaviorSubject<ParamMap>(convertToParamMap({ date: '2027-01-14' }));
      const userSig = signal<AuthUser | null>(RODRIGO);
      const saveOverviewMock = vi.fn().mockResolvedValue({
        ok: true,
        data: {
          date: '2027-01-14',
          title: 'Saved Overview',
          subtitle: null,
          category: 'None',
          season: 'Winter',
          is_season_start: false,
          is_key_event: false,
          updated_at: '2027-01-14T12:00:00Z',
        },
      });
      const saveAdsMock = vi.fn();

      await TestBed.configureTestingModule({
        imports: [DayDetailComponent],
        providers: [
          { provide: ActivatedRoute, useValue: { paramMap: paramMapSubject.asObservable() } },
          { provide: Router, useValue: { navigateByUrl: vi.fn().mockResolvedValue(true) } },
          {
            provide: CalendarService,
            useValue: {
              selectedYear: signal(2027).asReadonly(),
              daysByDate: signal({}).asReadonly(),
              metaPostsByDate: signal({}).asReadonly(),
              adCampaignsByDate: signal({}).asReadonly(),
              newslettersByDate: signal({}).asReadonly(),
              notesByDate: signal({}).asReadonly(),
              setYear: vi.fn(),
              loadYearData: vi.fn().mockResolvedValue(undefined),
              loadDayDetail: vi.fn().mockResolvedValue(undefined),
              loadDayAuditLogs: vi.fn().mockResolvedValue([]),
              saveDayOverview: saveOverviewMock,
              saveAdCampaigns: saveAdsMock,
            },
          },
          {
            provide: AUTH_SERVICE,
            useValue: {
              currentUser: userSig.asReadonly(),
              isAuthenticated: computed(() => userSig() !== null),
              login: async () => ({ ok: true }),
              logout: async () => undefined,
            } satisfies IAuthService,
          },
          {
            provide: PresenceService,
            useValue: {
              activeEditors: signal<PresenceEditor[]>([]).asReadonly(),
              sectionLocks: signal<Record<DetailSection, PresenceEditor | null>>({
                header: null,
                meta_posts: null,
                paid_ads: null,
                newsletter: null,
                notes: null,
              }).asReadonly(),
              joinDay: vi.fn().mockResolvedValue(undefined),
              setActiveSection: vi.fn().mockResolvedValue(undefined),
              leaveDay: vi.fn().mockResolvedValue(undefined),
            },
          },
          { provide: ImageCompressionService, useValue: { deleteMedia: vi.fn() } },
        ],
      }).compileComponents();

      const fixture = TestBed.createComponent(DayDetailComponent);
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();

      const overview = fixture.debugElement.query(By.directive(OverviewSectionComponent))
        .componentInstance as OverviewSectionComponent;
      const paidAds = fixture.debugElement.query(By.directive(PaidAdsSectionComponent))
        .componentInstance as PaidAdsSectionComponent;

      overview.onFieldChange(overview.title, 'Saved Overview');
      paidAds.addCampaign();
      fixture.detectChanges();

      expect(fixture.componentInstance.dirtySectionLabels()).toEqual([
        'Public Day Overview',
        'Paid Ads',
      ]);

      fixture.componentInstance.goBack();
      fixture.detectChanges();
      await fixture.componentInstance.onSaveAndLeave();
      fixture.detectChanges();

      expect(saveOverviewMock).toHaveBeenCalledTimes(1);
      expect(saveAdsMock).not.toHaveBeenCalled();
      expect(fixture.componentInstance.unsavedDialogOpen()).toBe(true);
      expect(fixture.componentInstance.dirtySectionLabels()).toEqual(['Paid Ads']);
      expect(
        fixture.nativeElement.querySelector('[data-testid="unsaved-dialog-error"]')?.textContent,
      ).toContain('Could not save all changes.');

      fixture.componentInstance.onStay();
      fixture.detectChanges();
      expect(fixture.componentInstance.unsavedDialogOpen()).toBe(false);
      expect(fixture.nativeElement.textContent).toContain('Campaign Name is required.');
    });
  });
});
