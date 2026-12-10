import { Component, computed, effect, inject, output, signal } from '@angular/core';
import {
  DayApprovalIndicator,
  GridVisualCategory,
  MobileViewMode,
  Season,
} from '../../models/calendar.models';
import { CalendarService } from '../../services/calendar.service';
import {
  deriveDayApprovalIndicator,
  getDayApprovalIndicatorTitle,
} from '../../utils/approval-helpers';
import {
  deriveSeasonFromDate,
  getDayOfWeekFull,
  getDayOfWeekShort,
  getDaysInMonth,
  isWeekendDate,
  parseIsoDate,
  resolveVisualCategory,
  toIsoDate,
} from '../../utils/date-helpers';

const FULL_MONTH_NAMES = [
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

const SHORT_MONTH_NAMES = [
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
] as const;

const SEASON_HEX: Record<Season, string> = {
  Winter: '#5B7FA6',
  Spring: '#7DA06C',
  Summer: '#E2B454',
  Fall: '#B46535',
};

export interface MobileDayItem {
  dayNumber: number;
  monthAbbr: string;
  isoDate: string;
  weekdayShort: string;
  weekdayFull: string;
  season: Season;
  seasonColor: string;
  visualCategory: GridVisualCategory;
  cellBackground: string;
  isTradeShow: boolean;
  isSeasonStart: boolean;
  title: string | null;
  subtitle: string | null;
  metaCount: number;
  adsCount: number;
  hasNewsletter: boolean;
  notesCount: number;
  approvalIndicator: DayApprovalIndicator;
  approvalIndicatorTitle: string;
  isFilteredMatch: boolean;
}

@Component({
  selector: 'app-mobile-calendar',
  standalone: true,
  templateUrl: './mobile-calendar.component.html',
})
export class MobileCalendarComponent {
  private readonly calendarService = inject(CalendarService);

  readonly daySelected = output<string>();

  readonly selectedYear = this.calendarService.selectedYear;
  readonly filterMode = this.calendarService.filterMode;
  readonly viewMode = signal<MobileViewMode>('month');
  readonly selectedMonth = signal<number>(1); // 1..12

  readonly weekdayHeaders = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
  readonly shortMonthNames = SHORT_MONTH_NAMES;

  readonly selectedMonthLabel = computed(
    () => `${FULL_MONTH_NAMES[this.selectedMonth() - 1]} ${this.selectedYear()}`,
  );

  readonly hasActiveFilters = computed(() => {
    const f = this.calendarService.filters();
    const year = this.selectedYear();
    return (
      f.preset !== 'full_year' ||
      f.startDate !== `${year}-01-01` ||
      f.endDate !== `${year}-12-31` ||
      f.seasons.length > 0 ||
      f.categories.length > 0 ||
      f.keyEventFilter !== 'all'
    );
  });

  readonly monthDays = computed<MobileDayItem[]>(() => {
    const year = this.selectedYear();
    const month = this.selectedMonth();
    const totalDays = getDaysInMonth(year, month);
    const items: MobileDayItem[] = [];
    for (let dayNum = 1; dayNum <= totalDays; dayNum++) {
      items.push(this.buildMobileDayItem(year, month, dayNum));
    }
    return items;
  });

  readonly allMatchingDays = computed<MobileDayItem[]>(() => {
    const year = this.selectedYear();
    const filteredDates = this.calendarService.filteredDateSet();
    const items: MobileDayItem[] = [];

    for (let month = 1; month <= 12; month++) {
      const totalDays = getDaysInMonth(year, month);
      for (let dayNum = 1; dayNum <= totalDays; dayNum++) {
        const isoDate = toIsoDate(year, month, dayNum);
        if (filteredDates.has(isoDate)) {
          items.push(this.buildMobileDayItem(year, month, dayNum));
        }
      }
    }

    return items;
  });

  readonly leadingBlankSlots = computed<number[]>(() => {
    const firstWeekday = new Date(this.selectedYear(), this.selectedMonth() - 1, 1).getDay();
    return Array.from({ length: firstWeekday }, (_, i) => i);
  });

  readonly agendaDays = computed<MobileDayItem[]>(() =>
    this.monthDays().filter((day) => day.isFilteredMatch),
  );

  private readonly filterStartDate = computed(() => this.calendarService.filters().startDate);
  private lastSyncedStartDate: string | null = null;

  constructor() {
    effect(() => {
      const startDate = this.filterStartDate();
      const year = this.selectedYear();
      if (startDate === this.lastSyncedStartDate) {
        return;
      }
      const parsed = parseIsoDate(startDate);
      if (!Number.isNaN(parsed.getTime()) && parsed.getFullYear() === year) {
        this.lastSyncedStartDate = startDate;
        this.selectedMonth.set(parsed.getMonth() + 1);
      }
    });
  }

  setViewMode(mode: MobileViewMode): void {
    this.viewMode.set(mode);
  }

  selectMonth(month1to12: number): void {
    this.selectedMonth.set(month1to12);
  }

  stepMonth(delta: -1 | 1): void {
    const next = this.selectedMonth() + delta;
    if (next >= 1 && next <= 12) {
      this.selectedMonth.set(next);
    }
  }

  onSelectDay(isoDate: string): void {
    this.daySelected.emit(isoDate);
  }

  private buildMobileDayItem(year: number, month: number, dayNum: number): MobileDayItem {
    const daysMap = this.calendarService.daysByDate();
    const metaMap = this.calendarService.metaPostsByDate();
    const adsMap = this.calendarService.adCampaignsByDate();
    const nlMap = this.calendarService.newslettersByDate();
    const notesMap = this.calendarService.notesByDate();
    const filteredDates = this.calendarService.filteredDateSet();

    const isoDate = toIsoDate(year, month, dayNum);
    const dayRecord = daysMap[isoDate];
    const season = dayRecord?.season ?? deriveSeasonFromDate(isoDate);
    const visualCategory = resolveVisualCategory(dayRecord, isoDate);
    const isTradeShow = visualCategory === 'Trade Show / Event';
    const isWeekendTradeShow = isTradeShow && isWeekendDate(isoDate);

    const dayMeta = metaMap[isoDate] ?? [];
    const dayAds = adsMap[isoDate] ?? [];
    const dayNl = nlMap[isoDate];
    const approvalIndicator = deriveDayApprovalIndicator([
      ...dayMeta,
      ...dayAds,
      ...(dayNl ? [dayNl] : []),
    ]);

    return {
      dayNumber: dayNum,
      monthAbbr: SHORT_MONTH_NAMES[month - 1],
      isoDate,
      weekdayShort: getDayOfWeekShort(isoDate),
      weekdayFull: getDayOfWeekFull(isoDate),
      season,
      seasonColor: SEASON_HEX[season],
      visualCategory,
      cellBackground: this.resolveCellBackground(visualCategory, season, isWeekendTradeShow),
      isTradeShow,
      isSeasonStart: visualCategory === 'Season Start',
      title: dayRecord?.title ?? null,
      subtitle: dayRecord?.subtitle ?? null,
      metaCount: dayMeta.length,
      adsCount: dayAds.length,
      hasNewsletter: Boolean(dayNl),
      notesCount: notesMap[isoDate]?.length ?? 0,
      approvalIndicator,
      approvalIndicatorTitle: getDayApprovalIndicatorTitle(approvalIndicator),
      isFilteredMatch: filteredDates.has(isoDate),
    };
  }

  private resolveCellBackground(
    visualCategory: GridVisualCategory,
    season: Season,
    isWeekendTradeShow: boolean,
  ): string {
    if (visualCategory === 'Season Start') {
      return SEASON_HEX[season];
    }
    if (isWeekendTradeShow) {
      return 'linear-gradient(135deg, #DCE5EB 0%, #9FD3D1 100%)';
    }
    switch (visualCategory) {
      case 'Weekend':
        return '#7EC4C1';
      case 'Holiday':
        return '#E7C582';
      case 'Retail moment':
        return '#E6B88A';
      case 'Campaign ideas':
        return '#EBEBE1';
      case 'Trade Show / Event':
        return '#DCE5EB';
      case 'None':
        return '#F8FAFC';
    }
  }
}
