import { Component, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { CalendarMatrixComponent } from './components/calendar-matrix/calendar-matrix.component';
import { FilterBarComponent } from './components/filter-bar/filter-bar.component';
import { HeaderComponent } from './components/header/header.component';
import { LoginModalComponent } from './components/login-modal/login-modal.component';
import { MobileCalendarComponent } from './components/mobile-calendar/mobile-calendar.component';
import { SummaryDrawerComponent } from './components/summary-drawer/summary-drawer.component';
import { CalendarService } from './services/calendar.service';
import { isValidSupportedDate } from './utils/date-helpers';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [
    RouterOutlet,
    HeaderComponent,
    FilterBarComponent,
    CalendarMatrixComponent,
    MobileCalendarComponent,
    SummaryDrawerComponent,
    LoginModalComponent,
  ],
  templateUrl: './app.component.html',
  styleUrl: './app.component.css',
})
export class App implements OnInit {
  private readonly calendarService = inject(CalendarService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  readonly loginModalOpen = signal<boolean>(false);
  readonly isDayDetailOpen = signal<boolean>(false);

  constructor() {
    this.router.events
      .pipe(
        filter((event): event is NavigationEnd => event instanceof NavigationEnd),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((event) => {
        this.isDayDetailOpen.set(event.urlAfterRedirects.startsWith('/day/'));
      });
  }

  ngOnInit(): void {
    const initialPath =
      this.router.url && this.router.url !== '/'
        ? this.router.url
        : typeof window !== 'undefined'
          ? window.location.pathname
          : '/';
    const dayMatch = /^\/day\/([^/?#]+)/.exec(initialPath);
    const hasValidDayDeepLink = dayMatch ? isValidSupportedDate(dayMatch[1]) : false;

    if (!hasValidDayDeepLink) {
      void this.calendarService.loadYearData(2027);
    }
  }

  openLoginModal(): void {
    this.loginModalOpen.set(true);
  }

  closeLoginModal(): void {
    this.loginModalOpen.set(false);
  }

  onDaySelected(dateStr: string): void {
    void this.router.navigate(['/day', dateStr]);
  }

  onRouteActivate(_component: unknown): void {
    const currentUrl =
      this.router.url && this.router.url !== '/'
        ? this.router.url
        : typeof window !== 'undefined'
          ? window.location.pathname
          : '/';
    this.isDayDetailOpen.set(currentUrl.startsWith('/day/'));
  }

  onRouteDeactivate(): void {
    this.isDayDetailOpen.set(false);
  }
}

export { App as AppComponent };
