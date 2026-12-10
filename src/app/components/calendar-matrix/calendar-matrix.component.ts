import { Component, computed, inject, output } from '@angular/core';
import { DayApprovalIndicator, GridVisualCategory, Season } from '../../models/calendar.models';
import { CalendarService } from '../../services/calendar.service';
import {
  deriveDayApprovalIndicator,
  getDayApprovalIndicatorTitle,
} from '../../utils/approval-helpers';
import {
  deriveSeasonFromDate,
  getDayOfWeekShort,
  getDaysInMonth,
  isWeekendDate,
  resolveVisualCategory,
  toIsoDate,
} from '../../utils/date-helpers';

const MONTH_ABBRS = [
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

export interface MatrixDayCell {
  dayNumber: number;
  isValid: boolean;
  isoDate: string | null;
  weekdayShort: string;
  season: Season | null;
  seasonBarColor: string;
  visualCategory: GridVisualCategory | 'Invalid';
  cellBackground: string;
  isTradeShow: boolean;
  isWeekendTradeShow: boolean;
  isSeasonStart: boolean;
  isKeyEvent: boolean;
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

export interface MatrixMonthRow {
  month: number; // 1..12
  label: string;
  cells: MatrixDayCell[];
}

export interface CompactMatchingDay {
  isoDate: string;
  monthLabel: string;
  dayNumber: number;
  weekdayShort: string;
  season: Season;
  seasonBarColor: string;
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
}

@Component({
  selector: 'app-calendar-matrix',
  standalone: true,
  templateUrl: './calendar-matrix.component.html',
})
export class CalendarMatrixComponent {
  private readonly calendarService = inject(CalendarService);

  readonly daySelected = output<string>();

  readonly selectedYear = this.calendarService.selectedYear;
  readonly filterMode = this.calendarService.filterMode;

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

  readonly monthRows = computed<MatrixMonthRow[]>(() => {
    const year = this.selectedYear();
    const daysMap = this.calendarService.daysByDate();
    const metaMap = this.calendarService.metaPostsByDate();
    const adsMap = this.calendarService.adCampaignsByDate();
    const nlMap = this.calendarService.newslettersByDate();
    const notesMap = this.calendarService.notesByDate();
    const filteredDates = this.calendarService.filteredDateSet();

    const rows: MatrixMonthRow[] = [];

    for (let month = 1; month <= 12; month++) {
      const daysInMonth = getDaysInMonth(year, month);
      const cells: MatrixDayCell[] = [];

      for (let dayNum = 1; dayNum <= 31; dayNum++) {
        if (dayNum > daysInMonth) {
          cells.push({
            dayNumber: dayNum,
            isValid: false,
            isoDate: null,
            weekdayShort: '',
            season: null,
            seasonBarColor: 'transparent',
            visualCategory: 'Invalid',
            cellBackground: '#CBD5E1',
            isTradeShow: false,
            isWeekendTradeShow: false,
            isSeasonStart: false,
            isKeyEvent: false,
            title: null,
            subtitle: null,
            metaCount: 0,
            adsCount: 0,
            hasNewsletter: false,
            notesCount: 0,
            approvalIndicator: 'none',
            approvalIndicatorTitle: '',
            isFilteredMatch: false,
          });
          continue;
        }

        const isoDate = toIsoDate(year, month, dayNum);
        const dayRecord = daysMap[isoDate];
        const season = dayRecord?.season ?? deriveSeasonFromDate(isoDate);
        const visualCategory = resolveVisualCategory(dayRecord, isoDate);
        const isTradeShow = visualCategory === 'Trade Show / Event';
        const isWeekendTradeShow = isTradeShow && isWeekendDate(isoDate);
        const isSeasonStart = visualCategory === 'Season Start';

        const dayMeta = metaMap[isoDate] ?? [];
        const dayAds = adsMap[isoDate] ?? [];
        const dayNl = nlMap[isoDate];
        const approvalIndicator = deriveDayApprovalIndicator([
          ...dayMeta,
          ...dayAds,
          ...(dayNl ? [dayNl] : []),
        ]);

        cells.push({
          dayNumber: dayNum,
          isValid: true,
          isoDate,
          weekdayShort: getDayOfWeekShort(isoDate),
          season,
          seasonBarColor: SEASON_HEX[season],
          visualCategory,
          cellBackground: this.resolveCellBackground(visualCategory, season, isWeekendTradeShow),
          isTradeShow,
          isWeekendTradeShow,
          isSeasonStart,
          isKeyEvent: dayRecord?.is_key_event ?? false,
          title: dayRecord?.title ?? null,
          subtitle: dayRecord?.subtitle ?? null,
          metaCount: dayMeta.length,
          adsCount: dayAds.length,
          hasNewsletter: Boolean(dayNl),
          notesCount: notesMap[isoDate]?.length ?? 0,
          approvalIndicator,
          approvalIndicatorTitle: getDayApprovalIndicatorTitle(approvalIndicator),
          isFilteredMatch: filteredDates.has(isoDate),
        });
      }

      rows.push({
        month,
        label: MONTH_ABBRS[month - 1],
        cells,
      });
    }

    return rows;
  });

  readonly matchingDayCards = computed<CompactMatchingDay[]>(() => {
    const cards: CompactMatchingDay[] = [];
    for (const row of this.monthRows()) {
      for (const cell of row.cells) {
        if (!cell.isValid || !cell.isFilteredMatch || !cell.isoDate || !cell.season) {
          continue;
        }
        if (cell.visualCategory === 'Invalid') {
          continue;
        }
        cards.push({
          isoDate: cell.isoDate,
          monthLabel: row.label,
          dayNumber: cell.dayNumber,
          weekdayShort: cell.weekdayShort,
          season: cell.season,
          seasonBarColor: cell.seasonBarColor,
          visualCategory: cell.visualCategory,
          cellBackground: cell.cellBackground,
          isTradeShow: cell.isTradeShow,
          isSeasonStart: cell.isSeasonStart,
          title: cell.title,
          subtitle: cell.subtitle,
          metaCount: cell.metaCount,
          adsCount: cell.adsCount,
          hasNewsletter: cell.hasNewsletter,
          notesCount: cell.notesCount,
          approvalIndicator: cell.approvalIndicator,
          approvalIndicatorTitle: cell.approvalIndicatorTitle,
        });
      }
    }
    return cards;
  });

  onCellClick(cell: MatrixDayCell): void {
    if (!cell.isValid || !cell.isoDate) {
      return;
    }
    this.daySelected.emit(cell.isoDate);
  }

  onCompactCardClick(isoDate: string): void {
    this.daySelected.emit(isoDate);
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
