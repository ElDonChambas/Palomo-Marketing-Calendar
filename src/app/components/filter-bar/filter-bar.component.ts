import { Component, computed, inject } from '@angular/core';
import {
  DayCategory,
  FilterDisplayMode,
  KeyEventFilter,
  Season,
} from '../../models/calendar.models';
import { CalendarService } from '../../services/calendar.service';

@Component({
  selector: 'app-filter-bar',
  standalone: true,
  templateUrl: './filter-bar.component.html',
})
export class FilterBarComponent {
  private readonly calendarService = inject(CalendarService);

  readonly filters = this.calendarService.filters;
  readonly filterMode = this.calendarService.filterMode;
  readonly selectedYear = this.calendarService.selectedYear;
  readonly filteredDayCount = computed(() => this.calendarService.filteredDateSet().size);

  readonly seasonOptions: ReadonlyArray<{ value: Season; color: string }> = [
    { value: 'Winter', color: '#5B7FA6' },
    { value: 'Spring', color: '#7DA06C' },
    { value: 'Summer', color: '#E2B454' },
    { value: 'Fall', color: '#B46535' },
  ];

  readonly categoryOptions: ReadonlyArray<{
    value: DayCategory | 'Weekend';
    color: string;
    borderColor?: string;
  }> = [
    { value: 'Holiday', color: '#E7C582' },
    { value: 'Retail moment', color: '#E6B88A' },
    { value: 'Campaign ideas', color: '#EBEBE1' },
    { value: 'Trade Show / Event', color: '#DCE5EB', borderColor: '#2A3B45' },
    { value: 'Weekend', color: '#7EC4C1' },
  ];

  readonly keyEventOptions: ReadonlyArray<{ value: KeyEventFilter; label: string }> = [
    { value: 'all', label: 'All Days' },
    { value: 'trade_shows', label: 'Trade Shows / Welcome Edition' },
    { value: 'major_retail', label: 'Major Retail Events' },
  ];

  readonly filterModeOptions: ReadonlyArray<{ value: FilterDisplayMode; label: string }> = [
    { value: 'highlight', label: 'Highlight matching days' },
    { value: 'only_matching', label: 'Show only matching days' },
  ];

  readonly hasActiveFilters = computed(() => {
    const f = this.filters();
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

  isSeasonSelected(season: Season): boolean {
    return this.filters().seasons.includes(season);
  }

  selectAllSeasons(): void {
    this.calendarService.setFilters({ seasons: [] });
  }

  toggleSeason(season: Season): void {
    const current = this.filters().seasons;
    const next = current.includes(season)
      ? current.filter((s) => s !== season)
      : [...current, season];
    this.calendarService.setFilters({ seasons: next });
  }

  isCategorySelected(category: DayCategory | 'Weekend'): boolean {
    return this.filters().categories.includes(category);
  }

  toggleCategory(category: DayCategory | 'Weekend'): void {
    const current = this.filters().categories;
    const next = current.includes(category)
      ? current.filter((c) => c !== category)
      : [...current, category];
    this.calendarService.setFilters({ categories: next });
  }

  onKeyEventChange(value: string): void {
    const typed: KeyEventFilter =
      value === 'trade_shows' || value === 'major_retail' ? value : 'all';
    this.calendarService.setFilters({ keyEventFilter: typed });
  }

  onFilterModeChange(mode: FilterDisplayMode | string): void {
    const typed: FilterDisplayMode = mode === 'only_matching' ? 'only_matching' : 'highlight';
    this.calendarService.setFilterMode(typed);
  }

  clearFilters(): void {
    this.calendarService.resetFilters();
  }
}
