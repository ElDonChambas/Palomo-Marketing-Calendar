import { CdkDragDrop } from '@angular/cdk/drag-drop';
import { computed, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ActivatedRoute, convertToParamMap, ParamMap, Router } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { canDeactivateDayDetail } from '../../app.routes';
import {
  AdCampaign,
  AuditLogEntry,
  AuthUser,
  CalendarDay,
  CompressedImageResult,
  DayNote,
  DetailSection,
  MediaItem,
  MetaPost,
  Newsletter,
  PresenceEditor,
  SupportedYear,
} from '../../models/calendar.models';
import { AUTH_SERVICE, IAuthService } from '../../services/auth.service';
import { CalendarService } from '../../services/calendar.service';
import { ImageCompressionService } from '../../services/image-compression.service';
import { PresenceService } from '../../services/presence.service';
import { DayDetailComponent } from './day-detail.component';
import { MetaPostsSectionComponent } from './sections/meta-posts-section.component';
import { NewsletterSectionComponent } from './sections/newsletter-section.component';
import { NotesSectionComponent } from './sections/notes-section.component';
import { OverviewSectionComponent } from './sections/overview-section.component';
import { PaidAdsSectionComponent } from './sections/paid-ads-section.component';

const RODRIGO: AuthUser = {
  id: 'user-rodrigo',
  email: 'rodrigo@palomo1953.com',
  name: 'Rodrigo Palomo',
  role: 'Creative & Brand Director',
  initials: 'RP',
  color: '#1E3A5F',
};

const FABRICIO_LOCK: PresenceEditor = {
  email: 'fabricio@palomo1953.com',
  name: 'Fabricio Palomo',
  initials: 'FP',
  color: '#5B7FA6',
  activeSection: 'meta_posts',
  updatedAt: '2027-01-14T10:00:00Z',
};

describe('DayDetailComponent', () => {
  let fixture: ComponentFixture<DayDetailComponent>;
  let component: DayDetailComponent;
  let paramMapSubject: BehaviorSubject<ParamMap>;
  let routerMock: { navigateByUrl: ReturnType<typeof vi.fn> };

  let currentUserSig: ReturnType<typeof signal<AuthUser | null>>;
  let selectedYearSig: ReturnType<typeof signal<SupportedYear>>;
  let daysByDateSig: ReturnType<typeof signal<Record<string, CalendarDay>>>;
  let metaPostsByDateSig: ReturnType<typeof signal<Record<string, MetaPost[]>>>;
  let adCampaignsByDateSig: ReturnType<typeof signal<Record<string, AdCampaign[]>>>;
  let newslettersByDateSig: ReturnType<typeof signal<Record<string, Newsletter>>>;
  let notesByDateSig: ReturnType<typeof signal<Record<string, DayNote[]>>>;

  let activeEditorsSig: ReturnType<typeof signal<PresenceEditor[]>>;
  let sectionLocksSig: ReturnType<typeof signal<Record<DetailSection, PresenceEditor | null>>>;

  let calendarMock: Record<string, ReturnType<typeof vi.fn> | unknown>;
  let presenceMock: Record<string, unknown>;
  let imageCompressionMock: Record<string, ReturnType<typeof vi.fn>>;

  let blobCounter = 0;
  let createObjectUrlSpy: ReturnType<typeof vi.spyOn>;
  let revokeObjectUrlSpy: ReturnType<typeof vi.spyOn>;

  const findButton = (label: string): HTMLButtonElement => {
    const btn = Array.from(
      fixture.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>,
    ).find((b) => b.textContent?.trim() === label);
    if (!btn) {
      throw new Error(`Button "${label}" not found`);
    }
    return btn;
  };

  beforeEach(async () => {
    blobCounter = 0;
    createObjectUrlSpy = vi
      .spyOn(URL, 'createObjectURL')
      .mockImplementation(() => `blob:https://palomo.test/local-${++blobCounter}`);
    revokeObjectUrlSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);

    paramMapSubject = new BehaviorSubject<ParamMap>(convertToParamMap({ date: '2027-01-14' }));
    routerMock = { navigateByUrl: vi.fn().mockResolvedValue(true) };

    currentUserSig = signal<AuthUser | null>(null);
    selectedYearSig = signal<SupportedYear>(2027);
    daysByDateSig = signal<Record<string, CalendarDay>>({
      '2027-01-14': {
        date: '2027-01-14',
        title: 'Winter Lookbook Shoot',
        subtitle: null,
        category: 'Campaign ideas',
        season: 'Winter',
        is_season_start: false,
        is_key_event: false,
        updated_at: '2027-01-10T10:00:00Z',
      },
    });
    metaPostsByDateSig = signal<Record<string, MetaPost[]>>({});
    adCampaignsByDateSig = signal<Record<string, AdCampaign[]>>({});
    newslettersByDateSig = signal<Record<string, Newsletter>>({});
    notesByDateSig = signal<Record<string, DayNote[]>>({});

    activeEditorsSig = signal<PresenceEditor[]>([]);
    sectionLocksSig = signal<Record<DetailSection, PresenceEditor | null>>({
      header: null,
      meta_posts: null,
      paid_ads: null,
      newsletter: null,
      notes: null,
    });

    calendarMock = {
      selectedYear: selectedYearSig.asReadonly(),
      daysByDate: daysByDateSig.asReadonly(),
      metaPostsByDate: metaPostsByDateSig.asReadonly(),
      adCampaignsByDate: adCampaignsByDateSig.asReadonly(),
      newslettersByDate: newslettersByDateSig.asReadonly(),
      notesByDate: notesByDateSig.asReadonly(),
      setYear: vi.fn(async (yr: SupportedYear) => {
        selectedYearSig.set(yr);
      }),
      loadYearData: vi.fn().mockResolvedValue(undefined),
      loadDayDetail: vi.fn().mockResolvedValue(undefined),
      loadDayAuditLogs: vi.fn().mockResolvedValue([
        {
          id: 'log-1',
          user_name: 'Rodrigo Palomo',
          user_email: 'rodrigo@palomo1953.com',
          day_date: '2027-01-14',
          section: 'header',
          action_summary: 'Updated day overview ("Winter Lookbook Shoot", Campaign ideas)',
          created_at: '2027-01-12T14:15:00Z',
        } satisfies AuditLogEntry,
      ]),
      saveDayOverview: vi.fn().mockResolvedValue({
        ok: true,
        data: {
          date: '2027-01-14',
          title: 'Updated Shoot',
          subtitle: null,
          category: 'Campaign ideas',
          season: 'Winter',
          is_season_start: false,
          is_key_event: true,
          updated_at: '2027-01-14T12:00:00Z',
        },
      }),
      saveMetaPosts: vi.fn().mockResolvedValue({ ok: true, data: [] }),
      saveAdCampaigns: vi.fn().mockResolvedValue({ ok: true, data: [] }),
      saveNewsletter: vi.fn().mockResolvedValue({ ok: true, data: null }),
      saveDayNotes: vi.fn().mockResolvedValue({ ok: true, data: [] }),
    };

    presenceMock = {
      activeEditors: activeEditorsSig.asReadonly(),
      sectionLocks: sectionLocksSig.asReadonly(),
      joinDay: vi.fn().mockResolvedValue(undefined),
      setActiveSection: vi.fn().mockResolvedValue(undefined),
      leaveDay: vi.fn().mockResolvedValue(undefined),
    };

    imageCompressionMock = {
      compressToWebp: vi.fn(async (file: File): Promise<CompressedImageResult> => {
        const webpBlob = new Blob([new Uint8Array(64)], { type: 'image/webp' });
        const webpName = file.name.replace(/\.[^.]+$/, '') + '.webp';
        return {
          blob: webpBlob,
          file: new File([webpBlob], webpName, { type: 'image/webp' }),
          originalBytes: file.size || 4200,
          compressedBytes: 64,
          width: 800,
          height: 600,
          summaryText: 'Compressed 4.2 MB → 120 KB (.webp)',
        };
      }),
      uploadCompressedFile: vi.fn(
        async (compressed: CompressedImageResult, dayDate: string, folder: string) => ({
          storage_path: `${dayDate}/${folder}/uploaded-${Date.now()}.webp`,
          public_url: `https://cdn.test/${dayDate}/${folder}/uploaded.webp`,
          compression_info: compressed.summaryText,
          file_name: compressed.file.name,
        }),
      ),
      uploadCompressedMedia: vi.fn().mockResolvedValue({
        storage_path: '2027-01-14/meta/uploaded.webp',
        public_url: 'https://cdn.test/uploaded.webp',
        compression_info: 'Compressed 4.2 MB → 120 KB (.webp)',
        file_name: 'cover.webp',
      }),
      deleteMedia: vi.fn().mockResolvedValue(undefined),
    };

    const authStub: IAuthService = {
      currentUser: currentUserSig.asReadonly(),
      isAuthenticated: computed(() => currentUserSig() !== null),
      login: async () => ({ ok: true }),
      logout: async () => {
        currentUserSig.set(null);
      },
    };

    await TestBed.configureTestingModule({
      imports: [DayDetailComponent],
      providers: [
        { provide: ActivatedRoute, useValue: { paramMap: paramMapSubject.asObservable() } },
        { provide: Router, useValue: routerMock },
        { provide: CalendarService, useValue: calendarMock },
        { provide: PresenceService, useValue: presenceMock },
        { provide: ImageCompressionService, useValue: imageCompressionMock },
        { provide: AUTH_SERVICE, useValue: authStub },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(DayDetailComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('displays formatted top-left heading, Back button navigates to / when clean, and redirects invalid dates', async () => {
    expect(fixture.nativeElement.textContent).toContain('JAN 14, 2027 · Thursday');
    expect(
      (fixture.nativeElement.querySelector('[data-testid="last-modified-badge"]') as HTMLElement)
        .textContent,
    ).toContain('Updated by Rodrigo Palomo');

    const backBtn = Array.from(
      fixture.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>,
    ).find((b) => b.textContent?.includes('Back to Calendar'))!;
    backBtn.click();
    expect(routerMock.navigateByUrl).toHaveBeenCalledWith('/');

    // Invalid date redirects to /
    paramMapSubject.next(convertToParamMap({ date: '2027-02-29' }));
    await fixture.whenStable();
    expect(routerMock.navigateByUrl).toHaveBeenCalledWith('/');
  });

  it('enforces Read-Only Preview rules and keeps all 5 section Save buttons disabled when clean, enabling only when dirty', async () => {
    // 1. Unauthenticated on 2027-01-14
    const badge = fixture.nativeElement.querySelector(
      '[data-testid="day-readonly-badge"]',
    ) as HTMLElement;
    expect(badge.textContent).toContain('Read-Only Preview — Log in to edit Dec 2026 & 2027');

    const titleInput = fixture.nativeElement.querySelector('#overview-title') as HTMLInputElement;
    expect(titleInput.disabled).toBe(true);
    expect(findButton('Save Overview').disabled).toBe(true);

    // 2. Logged in on 2027-01-14 -> controls editable, but Save buttons stay disabled while clean (R4)
    currentUserSig.set(RODRIGO);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-testid="day-readonly-badge"]')).toBeNull();
    expect(titleInput.disabled).toBe(false);
    expect(findButton('Save Overview').disabled).toBe(true);
    expect(findButton('Save Meta Posts').disabled).toBe(true);
    expect(findButton('Save Paid Ads').disabled).toBe(true);
    expect(findButton('Save Newsletter').disabled).toBe(true);
    expect(findButton('Save Notes').disabled).toBe(true);

    // Dirtying each section enables only its Save button, and saving disables it again
    const overviewSection = fixture.debugElement.query(
      By.directive(OverviewSectionComponent),
    ).componentInstance as OverviewSectionComponent;
    overviewSection.onFieldChange(overviewSection.title, 'Updated Shoot');
    fixture.detectChanges();
    expect(findButton('Save Overview').disabled).toBe(false);
    expect(findButton('Save Meta Posts').disabled).toBe(true);
    await overviewSection.onSave(false);
    fixture.detectChanges();
    expect(findButton('Save Overview').disabled).toBe(true);

    const metaSection = fixture.debugElement.query(
      By.directive(MetaPostsSectionComponent),
    ).componentInstance as MetaPostsSectionComponent;
    metaSection.addPost();
    fixture.detectChanges();
    expect(findButton('Save Meta Posts').disabled).toBe(false);
    await metaSection.onSave(false);
    fixture.detectChanges();
    expect(findButton('Save Meta Posts').disabled).toBe(true);

    const adsSection = fixture.debugElement.query(
      By.directive(PaidAdsSectionComponent),
    ).componentInstance as PaidAdsSectionComponent;
    adsSection.addCampaign();
    const cid = adsSection.draftCampaigns()[0].id;
    adsSection.updateCampaignField(cid, 'campaign_name', 'Spring Launch');
    adsSection.updateCampaignField(cid, 'cloud_folder_url', 'L:\\DesignDuramas');
    fixture.detectChanges();
    expect(findButton('Save Paid Ads').disabled).toBe(false);
    await adsSection.onSave(false);
    fixture.detectChanges();
    expect(findButton('Save Paid Ads').disabled).toBe(true);

    const nlSection = fixture.debugElement.query(
      By.directive(NewsletterSectionComponent),
    ).componentInstance as NewsletterSectionComponent;
    nlSection.onFieldChange(nlSection.subjectLine, 'Spring Dispatch');
    nlSection.onFieldChange(nlSection.cloudFolderUrl, 'L:\\DesignDuramas\\NL');
    fixture.detectChanges();
    expect(findButton('Save Newsletter').disabled).toBe(false);
    await nlSection.onSave(false);
    fixture.detectChanges();
    expect(findButton('Save Newsletter').disabled).toBe(true);

    const notesSection = fixture.debugElement.query(
      By.directive(NotesSectionComponent),
    ).componentInstance as NotesSectionComponent;
    notesSection.addNote();
    fixture.detectChanges();
    expect(findButton('Save Notes').disabled).toBe(false);
    await notesSection.onSave(false);
    fixture.detectChanges();
    expect(findButton('Save Notes').disabled).toBe(true);

    // 3. Logged in on locked 2026-06-15 -> Read-Only Preview
    paramMapSubject.next(convertToParamMap({ date: '2026-06-15' }));
    await fixture.whenStable();
    fixture.detectChanges();
    const locked2026Badge = fixture.nativeElement.querySelector(
      '[data-testid="day-readonly-badge"]',
    ) as HTMLElement;
    expect(locked2026Badge.textContent).toContain(
      'Read-Only Preview — Jan–Nov 2026 & 2028 are locked',
    );
    expect(titleInput.disabled).toBe(true);
    expect(findButton('Save Overview').disabled).toBe(true);

    // 4. Logged in on 2028-02-29 -> Read-Only Preview
    paramMapSubject.next(convertToParamMap({ date: '2028-02-29' }));
    await fixture.whenStable();
    fixture.detectChanges();
    expect(
      fixture.nativeElement.querySelector('[data-testid="day-readonly-badge"]').textContent,
    ).toContain('Read-Only Preview — Jan–Nov 2026 & 2028 are locked');

    // 5. Logged in on 2026-12-15 -> editable!
    paramMapSubject.next(convertToParamMap({ date: '2026-12-15' }));
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-testid="day-readonly-badge"]')).toBeNull();
    expect(titleInput.disabled).toBe(false);
  });

  it('shows Realtime Presence banner and soft-locks only the section edited by another user', async () => {
    currentUserSig.set(RODRIGO);
    activeEditorsSig.set([FABRICIO_LOCK]);
    sectionLocksSig.set({
      header: null,
      meta_posts: FABRICIO_LOCK,
      paid_ads: null,
      newsletter: null,
      notes: null,
    });
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const banner = fixture.nativeElement.querySelector(
      '[data-testid="presence-banner"]',
    ) as HTMLElement;
    expect(banner).not.toBeNull();
    expect(banner.textContent).toContain('Fabricio Palomo');
    expect(banner.textContent).toContain('Meta Posts');

    const saveMetaBtn = findButton('Save Meta Posts');
    const addMetaBtn = findButton('+ Add Meta Post');
    const titleInput = fixture.nativeElement.querySelector('#overview-title') as HTMLInputElement;

    expect(saveMetaBtn.disabled).toBe(true);
    expect(addMetaBtn.disabled).toBe(true);
    expect(titleInput.disabled).toBe(false);

    // Dirtying Overview enables Save Overview while Meta Posts stays locked
    const overviewSection = fixture.debugElement.query(
      By.directive(OverviewSectionComponent),
    ).componentInstance as OverviewSectionComponent;
    overviewSection.onFieldChange(overviewSection.title, 'Editable Overview');
    fixture.detectChanges();
    expect(findButton('Save Overview').disabled).toBe(false);
  });

  it('validates Cloud Folder URL (including network paths like L:\\DesignDuramas), renders VIDEO badge, reorders via CDK drop handlers, and saves independently', async () => {
    currentUserSig.set(RODRIGO);
    metaPostsByDateSig.set({
      '2027-01-14': [
        {
          id: 'mp-1',
          day_date: '2027-01-14',
          sort_order: 0,
          cloud_folder_url: '',
          caption: 'Video Reel',
          media_items: [
            {
              id: 'm-1',
              storage_path: '2027-01-14/meta/m1.webp',
              public_url: 'https://cdn.test/m1.webp',
              media_type: 'video',
              file_name: 'reel-cover.webp',
              compression_info: 'Compressed 5.0 MB → 110 KB (.webp)',
            },
            {
              id: 'm-2',
              storage_path: '2027-01-14/meta/m2.webp',
              public_url: 'https://cdn.test/m2.webp',
              media_type: 'image',
              file_name: 'still.webp',
            },
          ],
        },
        {
          id: 'mp-2',
          day_date: '2027-01-14',
          sort_order: 1,
          cloud_folder_url: 'https://drive.google.com/mp2',
          caption: 'Carousel',
          media_items: [],
        },
      ],
    });
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain(
      'Cloud Folder URL (Google Drive / Dropbox / OneDrive / L:\\DesignDuramas)',
    );

    const metaSection = fixture.debugElement.query(
      By.directive(MetaPostsSectionComponent),
    ).componentInstance as MetaPostsSectionComponent;

    // VIDEO badge rendered for video media item
    const videoBadges = fixture.nativeElement.querySelectorAll('[data-testid="video-badge"]');
    expect(videoBadges).toHaveLength(1);
    expect(videoBadges[0].textContent).toContain('VIDEO');

    // Mark dirty and attempt save without valid Cloud Folder URL on mp-1 -> blocked
    metaSection.updatePostField('mp-1', 'caption', 'Video Reel Updated');
    await metaSection.onSave(false);
    fixture.detectChanges();
    expect(calendarMock['saveMetaPosts']).not.toHaveBeenCalled();
    expect(fixture.nativeElement.textContent).toContain(
      'A valid Cloud Folder URL or network drive path is required whenever a Meta post has media previews.',
    );

    // Reorder media items inside mp-1 and reorder posts via CDK drop handlers
    metaSection.onMediaDrop('mp-1', {
      previousIndex: 0,
      currentIndex: 1,
    } as CdkDragDrop<MediaItem[]>);
    metaSection.onPostDrop({
      previousIndex: 0,
      currentIndex: 1,
    } as CdkDragDrop<MetaPost[]>);
    expect(metaSection.draftPosts().map((p) => p.id)).toEqual(['mp-2', 'mp-1']);
    expect(metaSection.draftPosts()[1].media_items.map((m) => m.id)).toEqual(['m-2', 'm-1']);

    // Provide Windows network path L:\DesignDuramas and save independently
    metaSection.updatePostField('mp-1', 'cloud_folder_url', 'L:\\DesignDuramas');
    await metaSection.onSave(false);

    expect(calendarMock['saveMetaPosts']).toHaveBeenCalledTimes(1);
    expect(calendarMock['saveDayOverview']).not.toHaveBeenCalled();
    expect(calendarMock['saveAdCampaigns']).not.toHaveBeenCalled();
    expect(calendarMock['saveNewsletter']).not.toHaveBeenCalled();
    expect(calendarMock['saveDayNotes']).not.toHaveBeenCalled();
  });

  it('defers Paid Ads image uploads until Save, revokes pre-save removals without Storage calls, and accepts L:\\DesignDuramas', async () => {
    currentUserSig.set(RODRIGO);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const paidAdsSection = fixture.debugElement.query(
      By.directive(PaidAdsSectionComponent),
    ).componentInstance as PaidAdsSectionComponent;

    paidAdsSection.addCampaign();
    fixture.detectChanges();
    const campaignId = paidAdsSection.draftCampaigns()[0].id;

    // Missing Campaign Name -> blocked
    await paidAdsSection.onSave(false);
    fixture.detectChanges();
    expect(calendarMock['saveAdCampaigns']).not.toHaveBeenCalled();
    expect(fixture.nativeElement.textContent).toContain('Campaign Name is required.');

    // Provide Campaign Name, missing Cloud Folder URL -> blocked
    paidAdsSection.updateCampaignField(campaignId, 'campaign_name', 'Winter Boots TOF');
    await paidAdsSection.onSave(false);
    fixture.detectChanges();
    expect(calendarMock['saveAdCampaigns']).not.toHaveBeenCalled();
    expect(fixture.nativeElement.textContent).toContain(
      'A valid Cloud Folder URL or network drive path is required for each ad campaign.',
    );

    // Select video cover creative -> compressed locally as blob: preview, ZERO Storage upload calls!
    const fakeFile = new File([new Uint8Array(100)], 'cover.png', { type: 'image/png' });
    await paidAdsSection.onUploadCreative(
      { target: { files: [fakeFile], value: '' } } as unknown as Event,
      campaignId,
      'video',
    );
    fixture.detectChanges();

    expect(imageCompressionMock['compressToWebp']).toHaveBeenCalledTimes(1);
    expect(imageCompressionMock['uploadCompressedFile']).not.toHaveBeenCalled();
    expect(imageCompressionMock['uploadCompressedMedia']).not.toHaveBeenCalled();
    expect(paidAdsSection.draftCampaigns()[0].creatives[0].public_url).toMatch(/^blob:/);
    expect(paidAdsSection.draftCampaigns()[0].creatives[0].storage_path).toBe('');
    expect(fixture.nativeElement.querySelectorAll('[data-testid="video-badge"]')).toHaveLength(1);

    // Remove the pre-save creative -> revokes blob: URL and issues ZERO Storage calls
    const firstCreative = paidAdsSection.draftCampaigns()[0].creatives[0];
    const firstBlobUrl = firstCreative.public_url;
    paidAdsSection.removeCreative(campaignId, firstCreative);
    expect(revokeObjectUrlSpy).toHaveBeenCalledWith(firstBlobUrl);
    expect(imageCompressionMock['deleteMedia']).not.toHaveBeenCalled();

    // Select another creative and Save with L:\DesignDuramas -> uploadCompressedFile runs now
    await paidAdsSection.onUploadCreative(
      { target: { files: [fakeFile], value: '' } } as unknown as Event,
      campaignId,
      'video',
    );
    paidAdsSection.updateCampaignField(campaignId, 'cloud_folder_url', 'L:\\DesignDuramas\\Ads');
    fixture.detectChanges();

    const saved = await paidAdsSection.onSave(false);
    expect(saved).toBe(true);
    expect(imageCompressionMock['uploadCompressedFile']).toHaveBeenCalledTimes(1);
    expect(calendarMock['saveAdCampaigns']).toHaveBeenCalledTimes(1);
    expect(calendarMock['saveMetaPosts']).not.toHaveBeenCalled();
  });

  it('defers Newsletter image upload until Save, renders lightbox zoom & updated Cloud Folder URL label, and saves Overview/Notes independently', async () => {
    currentUserSig.set(RODRIGO);
    newslettersByDateSig.set({
      '2027-01-14': {
        id: 'nl-1',
        day_date: '2027-01-14',
        subject_line: 'Winter Dispatch',
        preview_text: 'Preview',
        full_copy: 'Copy',
        preview_image_url: 'https://cdn.test/nl-preview.webp',
        preview_storage_path: '2027-01-14/newsletter/nl.webp',
        cloud_folder_url: 'https://drive.google.com/nl',
        updated_at: '2027-01-14T08:00:00Z',
      },
    });
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const nlSection = fixture.debugElement.query(
      By.directive(NewsletterSectionComponent),
    ).componentInstance as NewsletterSectionComponent;

    // Verify updated label
    const nlLabel = fixture.nativeElement.querySelector('label[for="nl-cloud-url"]') as HTMLLabelElement;
    expect(nlLabel.textContent).toContain(
      'Cloud Folder URL (Google Drive / Dropbox / OneDrive / L:\\DesignDuramas)',
    );

    // Open Lightbox Zoom Preview
    nlSection.openLightbox();
    fixture.detectChanges();
    const lightbox = fixture.nativeElement.querySelector(
      '[aria-label="Newsletter Preview Lightbox"]',
    ) as HTMLElement;
    expect(lightbox).not.toBeNull();
    expect(lightbox.className).toContain('fixed');
    expect(lightbox.className).toContain('inset-0');
    nlSection.closeLightbox();
    fixture.detectChanges();
    expect(
      fixture.nativeElement.querySelector('[aria-label="Newsletter Preview Lightbox"]'),
    ).toBeNull();

    // Selecting a new Newsletter preview image does NOT upload until Save
    const nlFile = new File([new Uint8Array(128)], 'nl-export.png', { type: 'image/png' });
    await nlSection.onUploadPreview({ target: { files: [nlFile], value: '' } } as unknown as Event);
    expect(createObjectUrlSpy).toHaveBeenCalled();
    expect(nlSection.previewImageUrl()).toMatch(/^blob:/);
    expect(imageCompressionMock['uploadCompressedFile']).not.toHaveBeenCalled();
    expect(imageCompressionMock['deleteMedia']).not.toHaveBeenCalled();

    // Clear Newsletter + Save -> triggers saveNewsletter with empty fields and deferred Storage delete
    nlSection.clearAllFields();
    await nlSection.onSave(false);
    expect(imageCompressionMock['uploadCompressedFile']).not.toHaveBeenCalled();
    expect(calendarMock['saveNewsletter']).toHaveBeenCalledWith(
      '2027-01-14',
      expect.objectContaining({
        subject_line: '',
        preview_image_url: null,
        cloud_folder_url: null,
      }),
      '2027-01-14T08:00:00Z',
      false,
    );
    expect(imageCompressionMock['deleteMedia']).toHaveBeenCalledWith(
      '2027-01-14/newsletter/nl.webp',
    );

    // Independent Overview Save (must be dirty first under R4)
    const overviewSection = fixture.debugElement.query(
      By.directive(OverviewSectionComponent),
    ).componentInstance as OverviewSectionComponent;
    overviewSection.onFieldChange(overviewSection.isKeyEvent, true);
    await overviewSection.onSave(false);
    expect(calendarMock['saveDayOverview']).toHaveBeenCalledTimes(1);

    // Independent Notes Save
    const notesSection = fixture.debugElement.query(
      By.directive(NotesSectionComponent),
    ).componentInstance as NotesSectionComponent;
    notesSection.addNote();
    const noteId = notesSection.draftNotes()[0].id;
    notesSection.updateNoteField(noteId, 'title', 'Studio Call');
    notesSection.updateNoteField(noteId, 'content', 'Pack suede samples');
    await notesSection.onSave(false);
    expect(calendarMock['saveDayNotes']).toHaveBeenCalledTimes(1);

    // Open Change History Drawer
    const historyBtn = Array.from(
      fixture.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>,
    ).find((b) => b.textContent?.includes('Change History'))!;
    historyBtn.click();
    await fixture.whenStable();
    fixture.detectChanges();
    const historyDialog = fixture.nativeElement.querySelector(
      '[aria-label="Day Change History"]',
    ) as HTMLElement;
    expect(historyDialog).not.toBeNull();
    expect(historyDialog.textContent).toContain('Rodrigo Palomo');
    expect(historyDialog.textContent).toContain('Updated day overview');
  });

  describe('Unsaved Changes confirmation guard (R5.3)', () => {
    beforeEach(async () => {
      currentUserSig.set(RODRIGO);
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    });

    it('allows immediate navigation and beforeunload when clean', () => {
      expect(component.hasUnsavedChanges()).toBe(false);
      expect(component.canDeactivate()).toBe(true);
      expect(canDeactivateDayDetail(component, {} as never, {} as never, {} as never)).toBe(true);
      expect(canDeactivateDayDetail(null as never, {} as never, {} as never, {} as never)).toBe(true);

      const beforeUnloadEvent = new Event('beforeunload', { cancelable: true }) as BeforeUnloadEvent;
      component.onBeforeUnload(beforeUnloadEvent);
      expect(beforeUnloadEvent.defaultPrevented).toBe(false);

      component.goBack();
      expect(routerMock.navigateByUrl).toHaveBeenCalledWith('/');
      expect(component.unsavedDialogOpen()).toBe(false);
    });

    it('opens Unsaved Changes dialog on goBack() when dirty and handles Stay and Leave without Saving', async () => {
      const overviewSection = fixture.debugElement.query(
        By.directive(OverviewSectionComponent),
      ).componentInstance as OverviewSectionComponent;
      const notesSection = fixture.debugElement.query(
        By.directive(NotesSectionComponent),
      ).componentInstance as NotesSectionComponent;

      overviewSection.onFieldChange(overviewSection.title, 'Unsaved Title');
      notesSection.addNote();
      fixture.detectChanges();

      expect(component.hasUnsavedChanges()).toBe(true);
      expect(component.dirtySectionLabels()).toEqual(['Public Day Overview', 'Notes & Action Log']);

      const beforeUnloadEvent = new Event('beforeunload', { cancelable: true }) as BeforeUnloadEvent;
      component.onBeforeUnload(beforeUnloadEvent);
      expect(beforeUnloadEvent.defaultPrevented).toBe(true);

      // Clicking Back opens dialog instead of navigating
      component.goBack();
      fixture.detectChanges();
      expect(routerMock.navigateByUrl).not.toHaveBeenCalled();

      const dialog = fixture.nativeElement.querySelector(
        '[data-testid="unsaved-changes-dialog"]',
      ) as HTMLElement;
      expect(dialog).not.toBeNull();
      expect(dialog.textContent).toContain('Unsaved Changes');
      expect(dialog.textContent).toContain('Public Day Overview');
      expect(dialog.textContent).toContain('Notes & Action Log');

      // 1. Stay -> closes dialog, cancels navigation, preserves edits
      findButton('Stay').click();
      fixture.detectChanges();
      expect(component.unsavedDialogOpen()).toBe(false);
      expect(routerMock.navigateByUrl).not.toHaveBeenCalled();
      expect(overviewSection.isDirty()).toBe(true);
      expect(overviewSection.title()).toBe('Unsaved Title');

      // 2. Re-open and click Leave without Saving -> navigates without saving
      component.goBack();
      fixture.detectChanges();
      findButton('Leave without Saving').click();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(component.unsavedDialogOpen()).toBe(false);
      expect(calendarMock['saveDayOverview']).not.toHaveBeenCalled();
      expect(calendarMock['saveDayNotes']).not.toHaveBeenCalled();
      expect(routerMock.navigateByUrl).toHaveBeenCalledWith('/');
      // bypassGuardOnce was set for goBack() navigation
      expect(component.canDeactivate()).toBe(true);
    });

    it('Save & Leave sequentially saves all dirty sections and completes navigation on success', async () => {
      const overviewSection = fixture.debugElement.query(
        By.directive(OverviewSectionComponent),
      ).componentInstance as OverviewSectionComponent;
      const notesSection = fixture.debugElement.query(
        By.directive(NotesSectionComponent),
      ).componentInstance as NotesSectionComponent;

      overviewSection.onFieldChange(overviewSection.title, 'Saved Before Leave');
      notesSection.addNote();
      const noteId = notesSection.draftNotes()[0].id;
      notesSection.updateNoteField(noteId, 'title', 'Handoff');
      fixture.detectChanges();

      const canLeavePromise = component.canDeactivate() as Promise<boolean>;
      // Re-entrant canDeactivate call while dialog is open returns same pending promise
      expect(component.canDeactivate()).toBe(canLeavePromise);

      fixture.detectChanges();
      findButton('Save & Leave').click();
      const allowed = await canLeavePromise;
      fixture.detectChanges();

      expect(allowed).toBe(true);
      expect(calendarMock['saveDayOverview']).toHaveBeenCalledTimes(1);
      expect(calendarMock['saveDayNotes']).toHaveBeenCalledTimes(1);
      expect(component.hasUnsavedChanges()).toBe(false);
      expect(component.unsavedDialogOpen()).toBe(false);
    });

    it('Save & Leave keeps user on day view and displays error when any dirty section fails validation or save', async () => {
      const paidAdsSection = fixture.debugElement.query(
        By.directive(PaidAdsSectionComponent),
      ).componentInstance as PaidAdsSectionComponent;

      // Add invalid Paid Ad campaign (missing campaign_name and cloud_folder_url)
      paidAdsSection.addCampaign();
      fixture.detectChanges();

      const canLeavePromise = component.canDeactivate() as Promise<boolean>;
      fixture.detectChanges();

      findButton('Save & Leave').click();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(calendarMock['saveAdCampaigns']).not.toHaveBeenCalled();
      expect(component.unsavedDialogOpen()).toBe(true);
      expect(component.hasUnsavedChanges()).toBe(true);
      expect(
        fixture.nativeElement.querySelector('[data-testid="unsaved-dialog-error"]')?.textContent,
      ).toContain('Could not save all changes. Please review the errors in the highlighted section(s).');

      // User clicks Stay to review section errors -> pending promise resolves false
      findButton('Stay').click();
      const allowed = await canLeavePromise;
      fixture.detectChanges();
      expect(allowed).toBe(false);
      expect(fixture.nativeElement.textContent).toContain('Campaign Name is required.');
    });
  });
});
