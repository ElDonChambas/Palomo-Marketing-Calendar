import { computed, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthUser } from '../../models/calendar.models';
import { AUTH_SERVICE, IAuthService } from '../../services/auth.service';
import { CalendarService } from '../../services/calendar.service';
import { ImageCompressionService } from '../../services/image-compression.service';
import { SupabaseService } from '../../services/supabase.service';
import { FilterBarComponent } from './filter-bar.component';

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

describe('FilterBarComponent', () => {
  let fixture: ComponentFixture<FilterBarComponent>;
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
      imports: [FilterBarComponent],
      providers: [
        { provide: SupabaseService, useValue: createEmptySupabaseMock() },
        { provide: AUTH_SERVICE, useValue: authStub },
        { provide: ImageCompressionService, useValue: { deleteMedia: vi.fn() } },
      ],
    }).compileComponents();

    calendarService = TestBed.inject(CalendarService);
    await calendarService.loadYearData(2027);

    fixture = TestBed.createComponent(FilterBarComponent);
    fixture.detectChanges();
  });

  it('renders Display mode selector with English labels and preserves active filters on mode switch', () => {
    const selectEl = fixture.nativeElement.querySelector(
      '#filter-display-mode',
    ) as HTMLSelectElement | null;
    expect(selectEl).not.toBeNull();

    const optionLabels = Array.from(selectEl!.options).map((opt) => ({
      value: opt.value,
      label: opt.textContent?.trim(),
    }));
    expect(optionLabels).toEqual([
      { value: 'highlight', label: 'Highlight matching days' },
      { value: 'only_matching', label: 'Show only matching days' },
    ]);

    // Apply season, category, and key-event filters
    calendarService.setFilters({
      seasons: ['Fall'],
      categories: ['Holiday'],
      keyEventFilter: 'major_retail',
    });
    fixture.detectChanges();

    // Switch to only_matching via select element
    selectEl!.value = 'only_matching';
    selectEl!.dispatchEvent(new Event('change'));
    fixture.detectChanges();

    expect(calendarService.filterMode()).toBe('only_matching');
    expect(calendarService.filters().seasons).toEqual(['Fall']);
    expect(calendarService.filters().categories).toEqual(['Holiday']);
    expect(calendarService.filters().keyEventFilter).toBe('major_retail');

    // Switch back to highlight
    selectEl!.value = 'highlight';
    selectEl!.dispatchEvent(new Event('change'));
    fixture.detectChanges();

    expect(calendarService.filterMode()).toBe('highlight');
    expect(calendarService.filters().seasons).toEqual(['Fall']);
    expect(calendarService.filters().categories).toEqual(['Holiday']);
  });
});
