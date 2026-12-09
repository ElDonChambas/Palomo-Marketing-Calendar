import { computed, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthUser } from '../../models/calendar.models';
import { AUTH_SERVICE, IAuthService } from '../../services/auth.service';
import { CalendarService } from '../../services/calendar.service';
import { ImageCompressionService } from '../../services/image-compression.service';
import { SupabaseService } from '../../services/supabase.service';
import { SummaryDrawerComponent } from './summary-drawer.component';

function createEmptySupabaseMock() {
  const chain: Record<string, unknown> = {
    select: () => chain,
    gte: () => chain,
    lte: () => chain,
    order: () => chain,
    then: (cb: (res: { data: unknown[]; error: null }) => unknown) =>
      Promise.resolve({ data: [], error: null }).then(cb),
  };
  return {
    bucket: 'marketing-previews',
    connectionStatus: signal<'connected' | 'offline'>('connected'),
    lastError: signal<string | null>(null),
    client: { from: () => chain },
  };
}

describe('SummaryDrawerComponent', () => {
  let fixture: ComponentFixture<SummaryDrawerComponent>;
  let component: SummaryDrawerComponent;
  let calendarService: CalendarService;

  beforeEach(async () => {
    const userSig = signal<AuthUser | null>(null);
    const authStub: IAuthService = {
      currentUser: userSig.asReadonly(),
      isAuthenticated: computed(() => userSig() !== null),
      login: async () => ({ ok: true }),
      logout: async () => undefined,
    };

    await TestBed.configureTestingModule({
      imports: [SummaryDrawerComponent],
      providers: [
        { provide: SupabaseService, useValue: createEmptySupabaseMock() },
        { provide: AUTH_SERVICE, useValue: authStub },
        { provide: ImageCompressionService, useValue: { deleteMedia: vi.fn() } },
      ],
    }).compileComponents();

    calendarService = TestBed.inject(CalendarService);
    await calendarService.loadYearData(2027);

    calendarService.metaPostsByDate.set({
      '2027-01-21': [
        {
          id: 'mp-1',
          day_date: '2027-01-21',
          sort_order: 0,
          cloud_folder_url: 'https://drive.google.com/mp1',
          caption: 'Paris Reel Teaser',
          media_items: [
            {
              id: 'm-1',
              storage_path: '2027-01-21/meta/v.webp',
              public_url: 'https://cdn.test/v.webp',
              media_type: 'video',
              file_name: 'v.webp',
            },
          ],
        },
      ],
      '2027-11-26': [
        {
          id: 'mp-2',
          day_date: '2027-11-26',
          sort_order: 0,
          cloud_folder_url: 'https://drive.google.com/mp2',
          caption: 'Black Friday Live',
          media_items: [],
        },
      ],
    });

    calendarService.adCampaignsByDate.set({
      '2027-11-26': [
        {
          id: 'ad-1',
          day_date: '2027-11-26',
          sort_order: 0,
          campaign_name: 'BFCM Conversion Push',
          funnel_stage: 'BOF',
          main_caption: '20% off heritage boots',
          ad_notes: '',
          cloud_folder_url: 'https://drive.google.com/ad1',
          creatives: [],
        },
      ],
    });

    calendarService.newslettersByDate.set({
      '2027-05-09': {
        id: 'nl-1',
        day_date: '2027-05-09',
        subject_line: "Mother's Day Gift Edit",
        preview_text: 'Handcrafted in El Salvador',
        full_copy: 'Full copy',
        preview_image_url: null,
        preview_storage_path: null,
        cloud_folder_url: 'https://drive.google.com/nl1',
      },
    });

    calendarService.notesByDate.set({
      '2027-01-02': [
        {
          id: 'n-1',
          day_date: '2027-01-02',
          sort_order: 0,
          title: 'Important Note',
          content: 'Confirm boots inventory',
          author_name: 'Rodrigo Palomo',
          author_email: 'rodrigo@palomo1953.com',
          created_at: '2027-01-02T09:00:00Z',
        },
      ],
    });

    fixture = TestBed.createComponent(SummaryDrawerComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('displays singular/plural collapsed summary counts and reacts immediately to CalendarService filters', () => {
    expect(fixture.nativeElement.textContent).toContain(
      '2 Meta Posts · 1 Paid Ad · 1 Newsletter · 1 Note planned for selected dates',
    );

    calendarService.setFilters({ seasons: ['Fall'] });
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain(
      '1 Meta Post · 1 Paid Ad · 0 Newsletters · 0 Notes planned for selected dates',
    );
  });

  it('expands 4 tabs reflecting filtered dates and emits daySelected on item click', () => {
    const selectedSpy = vi.fn();
    component.daySelected.subscribe(selectedSpy);

    const expandBtn = Array.from(
      fixture.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>,
    ).find((b) => b.textContent?.includes('Expand Summary'))!;
    expandBtn.click();
    fixture.detectChanges();

    expect(component.isExpanded()).toBe(true);
    expect(fixture.nativeElement.textContent).toContain('Collapse ▼');
    expect(fixture.nativeElement.textContent).toContain('Paris Reel Teaser');
    expect(fixture.nativeElement.textContent).toContain('VIDEO');

    const tabs = Array.from(
      fixture.nativeElement.querySelectorAll('[role="tab"]') as NodeListOf<HTMLButtonElement>,
    );
    expect(tabs.map((t) => t.textContent?.trim())).toEqual([
      'Meta Posts (2)',
      'Paid Ads (1)',
      'Newsletters (1)',
      'Notes Feed (1)',
    ]);

    // Switch to Paid Ads tab
    tabs[1].click();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('BFCM Conversion Push');
    expect(fixture.nativeElement.textContent).toContain('BOF');

    // Switch to Newsletters tab
    tabs[2].click();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain("Mother's Day Gift Edit");

    // Switch to Notes Feed tab and click the note item
    tabs[3].click();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Jan 2');
    expect(fixture.nativeElement.textContent).toContain('Important Note:');
    expect(fixture.nativeElement.textContent).toContain('Rodrigo Palomo');

    const noteCard = Array.from(
      fixture.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>,
    ).find((b) => b.textContent?.includes('Important Note:'))!;
    noteCard.click();
    fixture.detectChanges();

    expect(selectedSpy).toHaveBeenCalledWith('2027-01-02');
    expect(component.isExpanded()).toBe(false);
  });
});
