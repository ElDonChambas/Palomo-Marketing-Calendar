import { Component, computed, effect, inject, input, output, signal } from '@angular/core';
import { DatePreset } from '../../models/calendar.models';
import { CalendarService } from '../../services/calendar.service';
import {
  getDaysInMonth,
  getPresetRange,
  isValidSupportedDate,
  parseIsoDate,
  toIsoDate,
} from '../../utils/date-helpers';

interface CalendarMonthView {
  year: number;
  month: number; // 1..12
  label: string;
  weeks: Array<Array<CalendarCell | null>>;
}

interface CalendarCell {
  day: number;
  isoDate: string;
  isDisabled: boolean;
}

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

const WEEKDAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

const MIN_YEAR_MONTH = 2026 * 12 + 0; // 2026-01
const MAX_YEAR_MONTH = 2028 * 12 + 11; // 2028-12

@Component({
  selector: 'app-date-range-picker',
  standalone: true,
  templateUrl: './date-range-picker.component.html',
})
export class DateRangePickerComponent {
  private readonly calendarService = inject(CalendarService);

  readonly isOpen = input<boolean>(false);
  readonly closed = output<void>();

  readonly weekdayLabels = WEEKDAY_LABELS;

  readonly draftStartDate = signal<string>('2027-01-01');
  readonly draftEndDate = signal<string>('2027-12-31');
  readonly draftPreset = signal<DatePreset>('full_year');
  readonly startInputText = signal<string>('2027-01-01');
  readonly endInputText = signal<string>('2027-12-31');
  readonly inputError = signal<string | null>(null);
  readonly quartersExpanded = signal<boolean>(false);
  readonly awaitingRangeEnd = signal<boolean>(false);
  readonly hoverDate = signal<string | null>(null);

  // Left visible month index as (year * 12 + (month - 1))
  readonly leftMonthIndex = signal<number>(2027 * 12 + 0);

  readonly canGoPrev = computed(() => this.leftMonthIndex() > MIN_YEAR_MONTH);
  readonly canGoNext = computed(() => this.leftMonthIndex() + 1 < MAX_YEAR_MONTH);

  readonly isQuarterPreset = computed(() => {
    const p = this.draftPreset();
    return p === 'q1' || p === 'q2' || p === 'q3' || p === 'q4';
  });

  readonly leftCalendar = computed<CalendarMonthView>(() =>
    this.buildMonthView(this.leftMonthIndex()),
  );

  readonly rightCalendar = computed<CalendarMonthView>(() =>
    this.buildMonthView(this.leftMonthIndex() + 1),
  );

  readonly previewRange = computed<{ start: string; end: string }>(() => {
    const start = this.draftStartDate();
    const end = this.draftEndDate();
    const hover = this.hoverDate();

    if (this.awaitingRangeEnd() && hover) {
      return hover >= start ? { start, end: hover } : { start: hover, end: start };
    }
    return start <= end ? { start, end } : { start: end, end: start };
  });

  constructor() {
    effect(() => {
      if (this.isOpen()) {
        this.syncDraftFromActiveFilters();
      }
    });
  }

  selectPreset(preset: Exclude<DatePreset, 'custom'>): void {
    const activeYear = this.calendarService.selectedYear();
    const range = getPresetRange(preset, activeYear);
    this.draftStartDate.set(range.startDate);
    this.draftEndDate.set(range.endDate);
    this.startInputText.set(range.startDate);
    this.endInputText.set(range.endDate);
    this.draftPreset.set(preset);
    this.inputError.set(null);
    this.awaitingRangeEnd.set(false);
    this.hoverDate.set(null);

    if (preset === 'q1' || preset === 'q2' || preset === 'q3' || preset === 'q4') {
      this.quartersExpanded.set(true);
    }

    this.focusCalendarsOnDate(range.startDate);
  }

  toggleQuartersMenu(): void {
    this.quartersExpanded.update((open) => !open);
  }

  selectCustomMode(): void {
    this.draftPreset.set('custom');
    this.awaitingRangeEnd.set(false);
    this.hoverDate.set(null);
  }

  navigateMonths(delta: -1 | 1): void {
    const next = this.leftMonthIndex() + delta;
    const clamped = Math.max(MIN_YEAR_MONTH, Math.min(MAX_YEAR_MONTH - 1, next));
    this.leftMonthIndex.set(clamped);
  }

  onDayClick(isoDate: string): void {
    this.inputError.set(null);
    this.draftPreset.set('custom');

    if (!this.awaitingRangeEnd()) {
      this.draftStartDate.set(isoDate);
      this.draftEndDate.set(isoDate);
      this.startInputText.set(isoDate);
      this.endInputText.set(isoDate);
      this.awaitingRangeEnd.set(true);
      this.hoverDate.set(isoDate);
      return;
    }

    const anchor = this.draftStartDate();
    const start = isoDate >= anchor ? anchor : isoDate;
    const end = isoDate >= anchor ? isoDate : anchor;
    this.draftStartDate.set(start);
    this.draftEndDate.set(end);
    this.startInputText.set(start);
    this.endInputText.set(end);
    this.awaitingRangeEnd.set(false);
    this.hoverDate.set(null);
  }

  onDayHover(isoDate: string | null): void {
    if (this.awaitingRangeEnd()) {
      this.hoverDate.set(isoDate);
    }
  }

  onStartInputChange(value: string): void {
    this.startInputText.set(value);
    const trimmed = value.trim();
    if (!isValidSupportedDate(trimmed)) {
      this.inputError.set('Enter valid dates between 2026-01-01 and 2028-12-31 (YYYY-MM-DD).');
      return;
    }
    this.inputError.set(null);
    this.draftPreset.set('custom');
    this.awaitingRangeEnd.set(false);
    this.draftStartDate.set(trimmed);
    if (trimmed > this.draftEndDate()) {
      this.draftEndDate.set(trimmed);
      this.endInputText.set(trimmed);
    }
    this.focusCalendarsOnDate(trimmed);
  }

  onEndInputChange(value: string): void {
    this.endInputText.set(value);
    const trimmed = value.trim();
    if (!isValidSupportedDate(trimmed)) {
      this.inputError.set('Enter valid dates between 2026-01-01 and 2028-12-31 (YYYY-MM-DD).');
      return;
    }
    this.inputError.set(null);
    this.draftPreset.set('custom');
    this.awaitingRangeEnd.set(false);
    this.draftEndDate.set(trimmed);
    if (trimmed < this.draftStartDate()) {
      this.draftStartDate.set(trimmed);
      this.startInputText.set(trimmed);
    }
    this.focusCalendarsOnDate(this.draftStartDate());
  }

  isStartEndpoint(isoDate: string): boolean {
    return isoDate === this.previewRange().start;
  }

  isEndEndpoint(isoDate: string): boolean {
    return isoDate === this.previewRange().end;
  }

  isStrictlyInsideRange(isoDate: string): boolean {
    const { start, end } = this.previewRange();
    return isoDate > start && isoDate < end;
  }

  onCancel(): void {
    this.syncDraftFromActiveFilters();
    this.closed.emit();
  }

  async onApply(): Promise<void> {
    const startTrimmed = this.startInputText().trim();
    const endTrimmed = this.endInputText().trim();

    if (!isValidSupportedDate(startTrimmed) || !isValidSupportedDate(endTrimmed)) {
      this.inputError.set('Please choose valid dates within 2026–2028.');
      return;
    }

    const orderedStart = startTrimmed <= endTrimmed ? startTrimmed : endTrimmed;
    const orderedEnd = startTrimmed <= endTrimmed ? endTrimmed : startTrimmed;

    await this.calendarService.applyDateRangeAndYear(
      { startDate: orderedStart, endDate: orderedEnd },
      this.draftPreset(),
    );
    this.closed.emit();
  }

  private syncDraftFromActiveFilters(): void {
    const active = this.calendarService.filters();
    this.draftStartDate.set(active.startDate);
    this.draftEndDate.set(active.endDate);
    this.startInputText.set(active.startDate);
    this.endInputText.set(active.endDate);
    this.draftPreset.set(active.preset);
    this.inputError.set(null);
    this.awaitingRangeEnd.set(false);
    this.hoverDate.set(null);
    this.quartersExpanded.set(
      active.preset === 'q1' ||
        active.preset === 'q2' ||
        active.preset === 'q3' ||
        active.preset === 'q4',
    );
    this.focusCalendarsOnDate(active.startDate);
  }

  private focusCalendarsOnDate(isoDate: string): void {
    const parsed = parseIsoDate(isoDate);
    if (Number.isNaN(parsed.getTime())) {
      return;
    }
    const rawIdx = parsed.getFullYear() * 12 + parsed.getMonth();
    // Show selected month on the left pane (or Nov when Dec 2028 so right pane is Dec 2028)
    const clamped = Math.max(MIN_YEAR_MONTH, Math.min(MAX_YEAR_MONTH - 1, rawIdx));
    this.leftMonthIndex.set(clamped);
  }

  private buildMonthView(monthIndex: number): CalendarMonthView {
    const year = Math.floor(monthIndex / 12);
    const month0 = monthIndex % 12;
    const month = month0 + 1;
    const totalDays = getDaysInMonth(year, month);
    const firstWeekday = new Date(year, month0, 1).getDay();

    const weeks: Array<Array<CalendarCell | null>> = [];
    let currentWeek: Array<CalendarCell | null> = [];

    for (let i = 0; i < firstWeekday; i++) {
      currentWeek.push(null);
    }

    for (let day = 1; day <= totalDays; day++) {
      const isoDate = toIsoDate(year, month, day);
      currentWeek.push({
        day,
        isoDate,
        isDisabled: year < 2026 || year > 2028,
      });
      if (currentWeek.length === 7) {
        weeks.push(currentWeek);
        currentWeek = [];
      }
    }

    if (currentWeek.length > 0) {
      while (currentWeek.length < 7) {
        currentWeek.push(null);
      }
      weeks.push(currentWeek);
    }

    return {
      year,
      month,
      label: `${MONTH_NAMES[month0]} ${year}`,
      weeks,
    };
  }
}
