import { computed, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthUser } from '../../models/calendar.models';
import { AUTH_SERVICE, IAuthService } from '../../services/auth.service';
import { CalendarService } from '../../services/calendar.service';
import { ImageCompressionService } from '../../services/image-compression.service';
import { SupabaseService } from '../../services/supabase.service';
import { MobileCalendarComponent } from './mobile-calendar.component';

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

describe('MobileCalendarComponent', () => {
  let fixture: ComponentFixture<MobileCalendarComponent>;
  let component: MobileCalendarComponent;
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
      imports: [MobileCalendarComponent],
      providers: [
        { provide: SupabaseService, useValue: createEmptySupabaseMock() },
        { provide: AUTH_SERVICE, useValue: authStub },
        { provide: ImageCompressionService, useValue: { deleteMedia: vi.fn() } },
      ],
    }).compileComponents();

    calendarService = TestBed.inject(CalendarService);
    await calendarService.loadYearData(2027);

    fixture = TestBed.createComponent(MobileCalendarComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('renders 7-column Month Grid by default and switches to Agenda List view with filtered days', () => {
    expect(component.viewMode()).toBe('month');
    expect(fixture.nativeElement.textContent).toContain('January 2027');
    expect(fixture.nativeElement.textContent).toContain("New Year's Day");

    // Switch to Agenda List
    const agendaBtn = Array.from(
      fixture.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>,
    ).find((b) => b.textContent?.trim() === 'Agenda List')!;
    agendaBtn.click();
    fixture.detectChanges();

    expect(component.viewMode()).toBe('agenda');
    expect(fixture.nativeElement.textContent).toContain('Welcome Edition — Fall/Winter 2027-2028 PARIS');

    // Filter to trade_shows only -> Agenda List displays only Jan 21-24 and Jan 26-28 (7 days)
    calendarService.setFilters({ keyEventFilter: 'trade_shows' });
    fixture.detectChanges();
    expect(component.agendaDays()).toHaveLength(7);

    // Emit daySelected when clicking an agenda item
    const selectedSpy = vi.fn();
    component.daySelected.subscribe(selectedSpy);
    const parisBtn = Array.from(
      fixture.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>,
    ).find((b) => b.textContent?.includes('PARIS'))!;
    parisBtn.click();
    expect(selectedSpy).toHaveBeenCalledWith('2027-01-21');
  });

  it('hides month controls and renders all matching days across 12 months in only_matching mode', () => {
    calendarService.setFilters({ keyEventFilter: 'trade_shows' });
    calendarService.setFilterMode('only_matching');
    fixture.detectChanges();

    // Month stepper, month strip, and Month Grid | Agenda List toggle are hidden
    expect(fixture.nativeElement.querySelector('[aria-label="Previous month"]')).toBeNull();
    expect(
      fixture.nativeElement.querySelector('[aria-label="Mobile Calendar View Mode"]'),
    ).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('Matching Days — 2027');

    // Displays all 14 trade show days across JAN, JUN, and JUL in chronological order
    const cards = fixture.nativeElement.querySelectorAll(
      '[data-testid="mobile-matching-day"]',
    ) as NodeListOf<HTMLButtonElement>;
    expect(cards).toHaveLength(14);
    expect(cards[0].getAttribute('data-date')).toBe('2027-01-21');
    expect(cards[0].textContent).toContain('JAN · THU');
    expect(cards[7].getAttribute('data-date')).toBe('2027-06-24');
    expect(cards[13].getAttribute('data-date')).toBe('2027-07-23');

    const selectedSpy = vi.fn();
    component.daySelected.subscribe(selectedSpy);
    cards[7].click();
    expect(selectedSpy).toHaveBeenCalledWith('2027-06-24');

    // Empty state when 0 days match
    calendarService.setFilters({ seasons: ['Fall'], keyEventFilter: 'trade_shows' });
    fixture.detectChanges();
    expect(
      fixture.nativeElement.querySelectorAll('[data-testid="mobile-matching-day"]'),
    ).toHaveLength(0);
    expect(fixture.nativeElement.textContent).toContain('No days match the selected filters.');
  });
});
