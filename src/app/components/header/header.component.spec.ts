import { computed, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthUser } from '../../models/calendar.models';
import { AUTH_SERVICE, IAuthService } from '../../services/auth.service';
import { CalendarService } from '../../services/calendar.service';
import { ImageCompressionService } from '../../services/image-compression.service';
import { SupabaseService } from '../../services/supabase.service';
import { HeaderComponent } from './header.component';

const RODRIGO: AuthUser = {
  id: 'mvp-rodrigo',
  email: 'rodrigo@palomo1953.com',
  name: 'Rodrigo Palomo',
  role: 'Creative & Brand Director',
  initials: 'RP',
  color: '#1E3A5F',
};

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

describe('HeaderComponent', () => {
  let fixture: ComponentFixture<HeaderComponent>;
  let component: HeaderComponent;
  let calendarService: CalendarService;
  let userSig: ReturnType<typeof signal<AuthUser | null>>;
  let logoutMock: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    userSig = signal<AuthUser | null>(null);
    logoutMock = vi.fn(async () => {
      userSig.set(null);
    });

    const authStub: IAuthService = {
      currentUser: userSig.asReadonly(),
      isAuthenticated: computed(() => userSig() !== null),
      login: async () => ({ ok: true }),
      logout: logoutMock as () => Promise<void>,
    };

    await TestBed.configureTestingModule({
      imports: [HeaderComponent],
      providers: [
        { provide: SupabaseService, useValue: createEmptySupabaseMock() },
        { provide: AUTH_SERVICE, useValue: authStub },
        { provide: ImageCompressionService, useValue: { deleteMedia: vi.fn() } },
      ],
    }).compileComponents();

    calendarService = TestBed.inject(CalendarService);
    fixture = TestBed.createComponent(HeaderComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('displays PALOMO 1953 | 2027, switches years via Year Selector, and updates Read-Only Preview badge rules', async () => {
    expect(fixture.nativeElement.textContent).toContain('PALOMO 1953 | 2027');
    expect(fixture.nativeElement.textContent).toContain('Read-Only Preview');

    // Log in on 2027 -> Read-Only Preview disappears
    userSig.set(RODRIGO);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).not.toContain('Read-Only Preview');

    // Switch to 2028 -> Read-Only Preview reappears even when logged in
    const btn2028 = Array.from(
      fixture.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>,
    ).find((b) => b.textContent?.trim() === '2028')!;
    btn2028.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(calendarService.selectedYear()).toBe(2028);
    expect(fixture.nativeElement.textContent).toContain('PALOMO 1953 | 2028');
    expect(fixture.nativeElement.textContent).toContain('Read-Only Preview');

    // Switch to 2026 -> Read-Only Preview shown because Jan-Nov 2026 are locked
    const btn2026 = Array.from(
      fixture.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>,
    ).find((b) => b.textContent?.trim() === '2026')!;
    btn2026.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(calendarService.selectedYear()).toBe(2026);
    expect(fixture.nativeElement.textContent).toContain('PALOMO 1953 | 2026');
    expect(fixture.nativeElement.textContent).toContain('Read-Only Preview');
  });

  it('emits openLogin when logged out and shows user badge + Log Out dropdown when logged in', async () => {
    const openLoginSpy = vi.fn();
    component.openLogin.subscribe(openLoginSpy);

    const loginBtn = Array.from(
      fixture.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>,
    ).find((b) => b.textContent?.trim() === 'Log In')!;
    loginBtn.click();
    expect(openLoginSpy).toHaveBeenCalledTimes(1);

    userSig.set(RODRIGO);
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('RP');
    expect(fixture.nativeElement.textContent).toContain('Rodrigo Palomo');

    const userBadgeBtn = Array.from(
      fixture.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>,
    ).find((b) => b.textContent?.includes('Rodrigo Palomo'))!;
    userBadgeBtn.click();
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Creative & Brand Director');
    const logoutBtn = fixture.nativeElement.querySelector(
      'button[role="menuitem"]',
    ) as HTMLButtonElement;
    expect(logoutBtn.textContent).toContain('Log Out');
    logoutBtn.click();
    await fixture.whenStable();

    expect(logoutMock).toHaveBeenCalledTimes(1);
  });
});
