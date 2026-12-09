import { computed, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthUser } from '../../models/calendar.models';
import { AUTH_SERVICE, IAuthService } from '../../services/auth.service';
import { CalendarService } from '../../services/calendar.service';
import { ImageCompressionService } from '../../services/image-compression.service';
import { SupabaseService } from '../../services/supabase.service';
import { DateRangePickerComponent } from './date-range-picker.component';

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

describe('DateRangePickerComponent', () => {
  let fixture: ComponentFixture<DateRangePickerComponent>;
  let component: DateRangePickerComponent;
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
      imports: [DateRangePickerComponent],
      providers: [
        { provide: SupabaseService, useValue: createEmptySupabaseMock() },
        { provide: AUTH_SERVICE, useValue: authStub },
        { provide: ImageCompressionService, useValue: { deleteMedia: vi.fn() } },
      ],
    }).compileComponents();

    calendarService = TestBed.inject(CalendarService);
    fixture = TestBed.createComponent(DateRangePickerComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('isOpen', true);
    fixture.detectChanges();
  });

  it('renders only the allowed Shopify-style sidebar presets and excludes BFCM/Black Friday/Cyber Monday', () => {
    const sidebar = fixture.nativeElement.querySelector(
      'aside[aria-label="Date Range Presets"]',
    ) as HTMLElement;
    expect(sidebar).not.toBeNull();

    // Expand Quarters menu so Q1-Q4 are also rendered and inspected
    const quartersBtn = Array.from(sidebar.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Quarters'),
    );
    expect(quartersBtn).toBeDefined();
    quartersBtn!.click();
    fixture.detectChanges();

    const buttonLabels = Array.from(sidebar.querySelectorAll('button')).map((b) =>
      (b.textContent ?? '').replace(/[▾▸]/g, '').trim(),
    );

    expect(buttonLabels).toEqual([
      'Full Year',
      'Today',
      'This Month',
      'This Week',
      'Quarters',
      'Q1',
      'Q2',
      'Q3',
      'Q4',
      'Custom Range',
    ]);

    const dialogText = (fixture.nativeElement.textContent ?? '').toLowerCase();
    expect(dialogText).not.toContain('bfcm');
    expect(dialogText).not.toContain('black friday');
    expect(dialogText).not.toContain('cyber monday');
  });

  it('renders dual side-by-side calendars and bounds navigation to 2026-01..2028-12', () => {
    expect(component.leftCalendar().label).toBe('January 2027');
    expect(component.rightCalendar().label).toBe('February 2027');

    // Navigate to lower bound: Jan 2026
    component.onStartInputChange('2026-01-01');
    fixture.detectChanges();
    expect(component.leftCalendar().label).toBe('January 2026');
    expect(component.rightCalendar().label).toBe('February 2026');
    expect(component.canGoPrev()).toBe(false);
    const prevBtn = fixture.nativeElement.querySelector(
      'button[aria-label="Previous month"]',
    ) as HTMLButtonElement;
    expect(prevBtn.disabled).toBe(true);

    // Navigate to upper bound: Nov 2028 + Dec 2028
    component.onStartInputChange('2028-12-15');
    fixture.detectChanges();
    expect(component.leftCalendar().label).toBe('November 2028');
    expect(component.rightCalendar().label).toBe('December 2028');
    expect(component.canGoNext()).toBe(false);
    const nextBtn = fixture.nativeElement.querySelector(
      'button[aria-label="Next month"]',
    ) as HTMLButtonElement;
    expect(nextBtn.disabled).toBe(true);
  });

  it('reverts draft on Cancel without mutating CalendarService.filters and commits on Apply', async () => {
    const closedSpy = vi.fn();
    component.closed.subscribe(closedSpy);

    const buttons = Array.from(
      fixture.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>,
    );
    const quartersBtn = buttons.find((b) => b.textContent?.includes('Quarters'))!;
    quartersBtn.click();
    fixture.detectChanges();

    const q2Btn = Array.from(
      fixture.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>,
    ).find((b) => b.textContent?.trim() === 'Q2')!;
    q2Btn.click();
    fixture.detectChanges();

    expect(component.draftStartDate()).toBe('2027-04-01');
    expect(component.draftEndDate()).toBe('2027-06-30');
    // Active filter is still full_year before Apply
    expect(calendarService.filters().preset).toBe('full_year');

    const cancelBtn = Array.from(
      fixture.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>,
    ).find((b) => b.textContent?.trim() === 'Cancel')!;
    cancelBtn.click();
    fixture.detectChanges();

    expect(closedSpy).toHaveBeenCalledTimes(1);
    expect(calendarService.filters().preset).toBe('full_year');
    expect(component.draftStartDate()).toBe('2027-01-01');

    // Now select Q3 and Apply
    quartersBtn.click();
    fixture.detectChanges();
    const q3Btn = Array.from(
      fixture.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>,
    ).find((b) => b.textContent?.trim() === 'Q3')!;
    q3Btn.click();
    fixture.detectChanges();

    const applyBtn = Array.from(
      fixture.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>,
    ).find((b) => b.textContent?.trim() === 'Apply')!;
    applyBtn.click();
    await fixture.whenStable();

    expect(closedSpy).toHaveBeenCalledTimes(2);
    expect(calendarService.filters().preset).toBe('q3');
    expect(calendarService.filters().startDate).toBe('2027-07-01');
    expect(calendarService.filters().endDate).toBe('2027-09-30');
  });
});
