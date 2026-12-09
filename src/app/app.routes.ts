import { Component } from '@angular/core';
import { CanDeactivateFn, Routes } from '@angular/router';
import type { DayDetailComponent } from './components/day-detail/day-detail.component';

@Component({
  selector: 'app-empty-calendar-route',
  standalone: true,
  template: '',
})
export class EmptyCalendarRouteComponent {}

export const canDeactivateDayDetail: CanDeactivateFn<DayDetailComponent> = (component) => {
  return component ? component.canDeactivate() : true;
};

export const routes: Routes = [
  { path: '', pathMatch: 'full', component: EmptyCalendarRouteComponent },
  {
    path: 'day/:date',
    loadComponent: () =>
      import('./components/day-detail/day-detail.component').then((m) => m.DayDetailComponent),
    canDeactivate: [canDeactivateDayDetail],
  },
  { path: '**', redirectTo: '' },
];
