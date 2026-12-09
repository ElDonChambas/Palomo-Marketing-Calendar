import { Component, computed, inject, output, signal } from '@angular/core';
import { SupportedYear } from '../../models/calendar.models';
import { AUTH_SERVICE } from '../../services/auth.service';
import { CalendarService } from '../../services/calendar.service';
import { formatDateRangeLabel, SUPPORTED_YEARS } from '../../utils/date-helpers';
import { DateRangePickerComponent } from '../date-range-picker/date-range-picker.component';

@Component({
  selector: 'app-header',
  standalone: true,
  imports: [DateRangePickerComponent],
  templateUrl: './header.component.html',
})
export class HeaderComponent {
  private readonly calendarService = inject(CalendarService);
  private readonly authService = inject(AUTH_SERVICE);

  readonly openLogin = output<void>();

  readonly years = SUPPORTED_YEARS;
  readonly selectedYear = this.calendarService.selectedYear;
  readonly filters = this.calendarService.filters;
  readonly currentUser = this.authService.currentUser;
  readonly isAuthenticated = this.authService.isAuthenticated;

  readonly isDatePickerOpen = signal<boolean>(false);
  readonly isUserMenuOpen = signal<boolean>(false);

  readonly dateRangeLabel = computed(() => {
    const f = this.filters();
    return formatDateRangeLabel(f.startDate, f.endDate);
  });

  readonly showReadOnlyBadge = computed(() => {
    const year = this.selectedYear();
    return year === 2026 || year === 2028 || !this.isAuthenticated();
  });

  readonly readOnlyTooltip = computed(() => {
    if (!this.isAuthenticated()) {
      return 'Read-Only Preview — Log in to edit Dec 2026 & 2027';
    }
    const year = this.selectedYear();
    if (year === 2026) {
      return 'Read-Only Preview — Jan–Nov 2026 are locked (Dec 2026 is editable)';
    }
    if (year === 2028) {
      return 'Read-Only Preview — Jan–Nov 2026 & 2028 are locked';
    }
    return '';
  });

  readonly seasonLegend = [
    { label: 'Winter', color: '#5B7FA6' },
    { label: 'Spring', color: '#7DA06C' },
    { label: 'Summer', color: '#E2B454' },
    { label: 'Fall', color: '#B46535' },
  ] as const;

  readonly categoryLegend = [
    { label: 'Weekend', color: '#7EC4C1' },
    { label: 'Holiday', color: '#E7C582' },
    { label: 'Retail moment', color: '#E6B88A' },
    { label: 'Campaign ideas', color: '#EBEBE1' },
  ] as const;

  async selectYear(year: SupportedYear): Promise<void> {
    if (year !== this.selectedYear()) {
      await this.calendarService.setYear(year);
    }
  }

  toggleDatePicker(): void {
    this.isUserMenuOpen.set(false);
    this.isDatePickerOpen.update((open) => !open);
  }

  closeDatePicker(): void {
    this.isDatePickerOpen.set(false);
  }

  toggleUserMenu(): void {
    this.isDatePickerOpen.set(false);
    this.isUserMenuOpen.update((open) => !open);
  }

  closeUserMenu(): void {
    this.isUserMenuOpen.set(false);
  }

  onOpenLogin(): void {
    this.isDatePickerOpen.set(false);
    this.isUserMenuOpen.set(false);
    this.openLogin.emit();
  }

  async onLogout(): Promise<void> {
    this.isUserMenuOpen.set(false);
    await this.authService.logout();
  }
}
