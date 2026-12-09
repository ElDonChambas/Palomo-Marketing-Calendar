import { computed, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthUser } from '../../models/calendar.models';
import { AUTH_SERVICE, IAuthService } from '../../services/auth.service';
import { CalendarService } from '../../services/calendar.service';
import { ImageCompressionService } from '../../services/image-compression.service';
import { SupabaseService } from '../../services/supabase.service';
import { CalendarMatrixComponent } from './calendar-matrix.component';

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

describe('CalendarMatrixComponent', () => {
  let fixture: ComponentFixture<CalendarMatrixComponent>;
  let component: CalendarMatrixComponent;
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
      imports: [CalendarMatrixComponent],
      providers: [
        { provide: SupabaseService, useValue: createEmptySupabaseMock() },
        { provide: AUTH_SERVICE, useValue: authStub },
        { provide: ImageCompressionService, useValue: { deleteMedia: vi.fn() } },
      ],
    }).compileComponents();

    calendarService = TestBed.inject(CalendarService);
    await calendarService.loadYearData(2027);

    fixture = TestBed.createComponent(CalendarMatrixComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('renders 12 month rows (JAN-DEC) with 31 columns each and dynamic weekday headers', () => {
    const rows = fixture.nativeElement.querySelectorAll('[data-month]') as NodeListOf<HTMLElement>;
    expect(rows).toHaveLength(12);
    expect(Array.from(rows).map((r) => r.getAttribute('data-month'))).toEqual([
      'JAN',
      'FEB',
      'MAR',
      'APR',
      'MAY',
      'JUN',
      'JUL',
      'AUG',
      'SEP',
      'OCT',
      'NOV',
      'DEC',
    ]);

    for (const row of Array.from(rows)) {
      const cells = row.querySelectorAll('button');
      expect(cells).toHaveLength(31);
    }

    const text = fixture.nativeElement.textContent ?? '';
    expect(text).toContain('1 FRI');
    expect(text).toContain('2 SAT');
    expect(text).toContain('3 SUN');
  });

  it('disables Feb 29 in 2026/2027 and activates Feb 29 in leap year 2028', async () => {
    // 2027: Feb 29-31 disabled
    expect(fixture.nativeElement.querySelector('button[data-date="2027-02-29"]')).toBeNull();
    const feb2027Row = fixture.nativeElement.querySelector('[data-month="FEB"]') as HTMLElement;
    const disabled2027 = feb2027Row.querySelectorAll('button[disabled]');
    expect(disabled2027).toHaveLength(3);

    // 2028: Feb 29 active, only Feb 30-31 disabled
    await calendarService.setYear(2028);
    fixture.detectChanges();
    const leapCell = fixture.nativeElement.querySelector(
      'button[data-date="2028-02-29"]',
    ) as HTMLButtonElement | null;
    expect(leapCell).not.toBeNull();
    expect(leapCell!.disabled).toBe(false);
    const feb2028Row = fixture.nativeElement.querySelector('[data-month="FEB"]') as HTMLElement;
    expect(feb2028Row.querySelectorAll('button[disabled]')).toHaveLength(2);

    // 2026: Feb 29 disabled again
    await calendarService.setYear(2026);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('button[data-date="2026-02-29"]')).toBeNull();
  });

  it('renders micro-indicators, dims non-matching cells when filtered, and emits daySelected on click', () => {
    calendarService.metaPostsByDate.set({
      '2027-01-21': [
        {
          id: 'mp-1',
          day_date: '2027-01-21',
          sort_order: 0,
          cloud_folder_url: 'https://drive.google.com/1',
          caption: 'Paris Trade Show',
          media_items: [],
        },
      ],
    });
    calendarService.adCampaignsByDate.set({
      '2027-01-21': [
        {
          id: 'ad-1',
          day_date: '2027-01-21',
          sort_order: 0,
          campaign_name: 'Ad 1',
          funnel_stage: 'TOF',
          main_caption: '',
          ad_notes: '',
          cloud_folder_url: 'https://drive.google.com/a1',
          creatives: [],
        },
        {
          id: 'ad-2',
          day_date: '2027-01-21',
          sort_order: 1,
          campaign_name: 'Ad 2',
          funnel_stage: 'BOF',
          main_caption: '',
          ad_notes: '',
          cloud_folder_url: 'https://drive.google.com/a2',
          creatives: [],
        },
      ],
    });
    calendarService.newslettersByDate.set({
      '2027-01-21': {
        day_date: '2027-01-21',
        subject_line: 'Paris Dispatch',
        preview_text: '',
        full_copy: '',
        preview_image_url: null,
        preview_storage_path: null,
        cloud_folder_url: 'https://drive.google.com/nl',
      },
    });
    calendarService.notesByDate.set({
      '2027-01-21': [
        {
          id: 'n-1',
          day_date: '2027-01-21',
          sort_order: 0,
          title: 'Prep',
          content: 'Check samples',
          author_name: 'Rodrigo Palomo',
          author_email: 'rodrigo@palomo1953.com',
          created_at: '2027-01-21T08:00:00Z',
        },
      ],
    });
    fixture.detectChanges();

    const jan21Cell = fixture.nativeElement.querySelector(
      'button[data-date="2027-01-21"]',
    ) as HTMLButtonElement;
    expect(jan21Cell.textContent).toContain('Welcome Edition — Fall/Winter 2027-2028 PARIS');
    expect(jan21Cell.textContent).toContain('IG');
    expect(jan21Cell.textContent).toContain('AD 2');
    expect(jan21Cell.textContent).toContain('NL');
    expect(jan21Cell.textContent).toContain('N');

    // Filter to Fall only -> Jan 21 (Winter) dims with opacity-25 while Nov 26 (Fall) stays crisp
    calendarService.setFilters({ seasons: ['Fall'] });
    fixture.detectChanges();

    const nov26Cell = fixture.nativeElement.querySelector(
      'button[data-date="2027-11-26"]',
    ) as HTMLButtonElement;
    expect(jan21Cell.classList.contains('opacity-25')).toBe(true);
    expect(nov26Cell.classList.contains('opacity-25')).toBe(false);

    // Clicking valid day emits daySelected; clicking disabled cell does not
    const selectedSpy = vi.fn();
    component.daySelected.subscribe(selectedSpy);
    jan21Cell.click();
    expect(selectedSpy).toHaveBeenCalledWith('2027-01-21');

    const disabledCell = fixture.nativeElement.querySelector(
      '[data-month="FEB"] button[disabled]',
    ) as HTMLButtonElement;
    disabledCell.click();
    expect(selectedSpy).toHaveBeenCalledTimes(1);
  });

  it('switches to compact gap-free matching cards in only_matching mode and renders empty state when 0 match', () => {
    calendarService.setFilters({ keyEventFilter: 'trade_shows' });
    calendarService.setFilterMode('only_matching');
    fixture.detectChanges();

    // 12x31 matrix is hidden
    expect(fixture.nativeElement.querySelectorAll('[data-month]')).toHaveLength(0);

    // Only the 14 trade show days in 2027 render in chronological order
    const compactCards = fixture.nativeElement.querySelectorAll(
      '[data-testid="compact-matching-day"]',
    ) as NodeListOf<HTMLButtonElement>;
    expect(compactCards).toHaveLength(14);
    expect(compactCards[0].getAttribute('data-date')).toBe('2027-01-21');
    expect(compactCards[0].textContent).toContain('JAN 21 · THU');
    expect(compactCards[13].getAttribute('data-date')).toBe('2027-07-23');

    const selectedSpy = vi.fn();
    component.daySelected.subscribe(selectedSpy);
    compactCards[0].click();
    expect(selectedSpy).toHaveBeenCalledWith('2027-01-21');

    // 0 matching days -> empty state panel
    calendarService.setFilters({ seasons: ['Fall'], keyEventFilter: 'trade_shows' });
    fixture.detectChanges();
    expect(
      fixture.nativeElement.querySelectorAll('[data-testid="compact-matching-day"]'),
    ).toHaveLength(0);
    expect(fixture.nativeElement.textContent).toContain('No days match the selected filters.');

    // Switching back to highlight restores 12x31 matrix with opacity-25 dimming
    calendarService.setFilterMode('highlight');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('[data-month]')).toHaveLength(12);
    const jan21Cell = fixture.nativeElement.querySelector(
      'button[data-date="2027-01-21"]',
    ) as HTMLButtonElement;
    expect(jan21Cell.classList.contains('opacity-25')).toBe(true);
  });
});
