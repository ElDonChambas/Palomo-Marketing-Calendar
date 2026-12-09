import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { AuthChangeEvent, Session, User } from '@supabase/supabase-js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AUTH_SERVICE, AuthService, IAuthService } from './auth.service';
import { SupabaseService } from './supabase.service';

type AuthStateCallback = (event: AuthChangeEvent, session: Session | null) => void;

function makeSupabaseUser(overrides: Partial<User> = {}): User {
  return {
    id: 'user-uuid-1',
    app_metadata: { provider: 'email', providers: ['email'] },
    user_metadata: {
      name: 'Vanessa Jimenez',
      job_title: 'Creative & Brand Director',
    },
    aud: 'authenticated',
    role: 'authenticated',
    email: 'vanessa@palomo1953.com',
    created_at: '2026-12-01T10:00:00Z',
    ...overrides,
  } as User;
}

function createSupabaseAuthMock() {
  let authCallback: AuthStateCallback | null = null;
  const unsubscribe = vi.fn();

  const auth = {
    getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
    signInWithPassword: vi.fn().mockResolvedValue({
      data: { user: null, session: null },
      error: null,
    }),
    signOut: vi.fn().mockResolvedValue({ error: null }),
    onAuthStateChange: vi.fn((cb: AuthStateCallback) => {
      authCallback = cb;
      return { data: { subscription: { unsubscribe } } };
    }),
  };

  const supabaseStub = {
    bucket: 'marketing-previews',
    connectionStatus: signal<'connected' | 'offline'>('connected'),
    lastError: signal<string | null>(null),
    client: { auth },
  };

  return {
    auth,
    unsubscribe,
    supabaseStub,
    emitAuthState(event: AuthChangeEvent, session: Session | null) {
      authCallback?.(event, session);
    },
  };
}

describe('AuthService', () => {
  beforeEach(() => {
    TestBed.resetTestingModule();
  });

  it('resolves via AUTH_SERVICE token and starts unauthenticated when getSession returns null', async () => {
    const { supabaseStub } = createSupabaseAuthMock();
    TestBed.configureTestingModule({
      providers: [{ provide: SupabaseService, useValue: supabaseStub }],
    });

    const authService = TestBed.inject(AuthService);
    const tokenService: IAuthService = TestBed.inject(AUTH_SERVICE);
    await Promise.resolve();

    expect(tokenService).toBe(authService);
    expect(authService.currentUser()).toBeNull();
    expect(authService.isAuthenticated()).toBe(false);
  });

  it('hydrates existing Supabase session on initialization and maps user_metadata correctly', async () => {
    const { auth, supabaseStub } = createSupabaseAuthMock();
    const user = makeSupabaseUser({
      id: 'u-123',
      email: 'keyri@palomo1953.com',
      role: 'authenticated',
      user_metadata: {
        full_name: '  Keyri Rivera  ',
        job_title: '  Design Lead  ',
      },
    });
    auth.getSession.mockResolvedValueOnce({
      data: { session: { user } as Session },
      error: null,
    });

    TestBed.configureTestingModule({
      providers: [{ provide: SupabaseService, useValue: supabaseStub }],
    });

    const authService = TestBed.inject(AuthService);
    await vi.waitFor(() => expect(authService.isAuthenticated()).toBe(true));

    expect(authService.currentUser()).toEqual({
      id: 'u-123',
      email: 'keyri@palomo1953.com',
      name: 'Keyri Rivera',
      role: 'Design Lead',
      initials: 'KR',
      color: expect.stringMatching(/^#[0-9A-F]{6}$/i),
    });
  });

  it('falls back cleanly when user_metadata is missing and never reads top-level sbUser.role', async () => {
    const { auth, supabaseStub } = createSupabaseAuthMock();
    const user = makeSupabaseUser({
      id: 'u-no-meta',
      email: 'rodrigo.alegre@palomo1953.com',
      role: 'authenticated',
      user_metadata: {},
    });
    auth.signInWithPassword.mockResolvedValueOnce({
      data: { user, session: { user } as Session },
      error: null,
    });

    TestBed.configureTestingModule({
      providers: [{ provide: SupabaseService, useValue: supabaseStub }],
    });

    const authService = TestBed.inject(AuthService);
    const res = await authService.login('  rodrigo.alegre@palomo1953.com  ', 'SecretPass123!');

    expect(auth.signInWithPassword).toHaveBeenCalledWith({
      email: 'rodrigo.alegre@palomo1953.com',
      password: 'SecretPass123!',
    });
    expect(res).toEqual({ ok: true });
    expect(authService.currentUser()?.name).toBe('rodrigo.alegre@palomo1953.com');
    expect(authService.currentUser()?.role).toBe('Team Member');
    expect(authService.currentUser()?.initials).toBe('RO');
  });

  it('supports display_name and role/title metadata fallback keys', async () => {
    const { auth, supabaseStub } = createSupabaseAuthMock();
    const user = makeSupabaseUser({
      email: 'ops@palomo1953.com',
      user_metadata: {
        display_name: 'Operations Lead',
        title: 'International Trade Manager',
      },
    });
    auth.signInWithPassword.mockResolvedValueOnce({
      data: { user, session: { user } as Session },
      error: null,
    });

    TestBed.configureTestingModule({
      providers: [{ provide: SupabaseService, useValue: supabaseStub }],
    });

    const authService = TestBed.inject(AuthService);
    await authService.login('ops@palomo1953.com', 'Pass123!');

    expect(authService.currentUser()?.name).toBe('Operations Lead');
    expect(authService.currentUser()?.role).toBe('International Trade Manager');
    expect(authService.currentUser()?.initials).toBe('OL');
  });

  it('validates blank credentials and formats Supabase auth errors', async () => {
    const { auth, supabaseStub } = createSupabaseAuthMock();
    TestBed.configureTestingModule({
      providers: [{ provide: SupabaseService, useValue: supabaseStub }],
    });

    const authService = TestBed.inject(AuthService);

    expect(await authService.login('   ', 'pass')).toEqual({
      ok: false,
      error: 'Please enter both email and password.',
    });
    expect(await authService.login('user@palomo1953.com', '')).toEqual({
      ok: false,
      error: 'Please enter both email and password.',
    });
    expect(auth.signInWithPassword).not.toHaveBeenCalled();

    auth.signInWithPassword.mockResolvedValueOnce({
      data: { user: null, session: null },
      error: { message: 'Invalid login credentials' },
    });
    expect(await authService.login('user@palomo1953.com', 'wrong')).toEqual({
      ok: false,
      error: 'Invalid email or password.',
    });

    auth.signInWithPassword.mockResolvedValueOnce({
      data: { user: null, session: null },
      error: { message: 'Email not confirmed' },
    });
    expect(await authService.login('user@palomo1953.com', 'pass')).toEqual({
      ok: false,
      error: 'Please confirm your email address before signing in.',
    });
  });

  it('prevents slow initial getSession() from overwriting a newer login() or logout()', async () => {
    let resolveSession!: (val: { data: { session: Session | null }; error: null }) => void;
    const slowSessionPromise = new Promise<{ data: { session: Session | null }; error: null }>(
      (resolve) => {
        resolveSession = resolve;
      },
    );

    const { auth, supabaseStub } = createSupabaseAuthMock();
    auth.getSession.mockReturnValueOnce(slowSessionPromise);

    const loggedInUser = makeSupabaseUser({
      id: 'u-new',
      email: 'new@palomo1953.com',
      user_metadata: { name: 'New User', job_title: 'Creative & Brand Director' },
    });
    auth.signInWithPassword.mockResolvedValueOnce({
      data: { user: loggedInUser, session: { user: loggedInUser } as Session },
      error: null,
    });

    TestBed.configureTestingModule({
      providers: [{ provide: SupabaseService, useValue: supabaseStub }],
    });

    const authService = TestBed.inject(AuthService);
    const loginRes = await authService.login('new@palomo1953.com', 'Pass123!');
    expect(loginRes.ok).toBe(true);
    expect(authService.currentUser()?.email).toBe('new@palomo1953.com');

    // Now the stale initial getSession resolves with null -> must NOT overwrite the active user!
    resolveSession({ data: { session: null }, error: null });
    await Promise.resolve();
    await Promise.resolve();

    expect(authService.isAuthenticated()).toBe(true);
    expect(authService.currentUser()?.email).toBe('new@palomo1953.com');
  });

  it('updates state from onAuthStateChange, clears local state even if signOut rejects, and unsubscribes on destroy', async () => {
    const { auth, unsubscribe, supabaseStub, emitAuthState } = createSupabaseAuthMock();
    TestBed.configureTestingModule({
      providers: [{ provide: SupabaseService, useValue: supabaseStub }],
    });

    const authService = TestBed.inject(AuthService);
    const user = makeSupabaseUser();

    emitAuthState('SIGNED_IN', { user } as Session);
    expect(authService.isAuthenticated()).toBe(true);
    expect(authService.currentUser()?.name).toBe('Vanessa Jimenez');
    expect(authService.currentUser()?.role).toBe('Creative & Brand Director');

    auth.signOut.mockRejectedValueOnce(new Error('network error'));
    await authService.logout();
    expect(authService.isAuthenticated()).toBe(false);
    expect(authService.currentUser()).toBeNull();

    TestBed.resetTestingModule();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });
});
