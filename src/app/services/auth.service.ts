import {
  computed,
  DestroyRef,
  inject,
  Injectable,
  InjectionToken,
  Signal,
  signal,
} from '@angular/core';
import type { User } from '@supabase/supabase-js';
import { AuthUser } from '../models/calendar.models';
import { SupabaseService } from './supabase.service';

export interface IAuthService {
  readonly currentUser: Signal<AuthUser | null>;
  readonly isAuthenticated: Signal<boolean>;
  login(email: string, password: string): Promise<{ ok: boolean; error?: string }>;
  logout(): Promise<void>;
}

export const AUTH_SERVICE = new InjectionToken<IAuthService>('AUTH_SERVICE', {
  providedIn: 'root',
  factory: () => inject(AuthService),
});

const USER_AVATAR_PALETTE = [
  '#1E3A5F',
  '#5B7FA6',
  '#7DA06C',
  '#B46535',
  '#6D4C7D',
  '#2A6F68',
] as const;

@Injectable({ providedIn: 'root' })
export class AuthService implements IAuthService {
  private readonly supabase = inject(SupabaseService);
  private readonly destroyRef = inject(DestroyRef);

  private authMutationToken = 0;
  private readonly currentUserSignal = signal<AuthUser | null>(null);

  readonly currentUser: Signal<AuthUser | null> = this.currentUserSignal.asReadonly();
  readonly isAuthenticated: Signal<boolean> = computed(() => this.currentUserSignal() !== null);

  constructor() {
    const {
      data: { subscription },
    } = this.supabase.client.auth.onAuthStateChange((_event, session) => {
      this.authMutationToken++;
      this.currentUserSignal.set(session?.user ? this.mapSupabaseUser(session.user) : null);
    });

    this.destroyRef.onDestroy(() => {
      subscription.unsubscribe();
    });

    void this.restoreSession();
  }

  async login(email: string, password: string): Promise<{ ok: boolean; error?: string }> {
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      return { ok: false, error: 'Please enter both email and password.' };
    }

    this.authMutationToken++;

    try {
      const { data, error } = await this.supabase.client.auth.signInWithPassword({
        email: trimmedEmail,
        password,
      });

      if (error) {
        return { ok: false, error: this.formatAuthError(error.message) };
      }

      if (!data.user) {
        return { ok: false, error: 'Unable to sign in. Please try again.' };
      }

      this.currentUserSignal.set(this.mapSupabaseUser(data.user));
      return { ok: true };
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Unable to reach authentication service.';
      return { ok: false, error: this.formatAuthError(message) };
    }
  }

  async logout(): Promise<void> {
    this.authMutationToken++;
    try {
      await this.supabase.client.auth.signOut();
    } catch {
      // Ensure local auth state still clears on transient network/storage failures.
    } finally {
      this.currentUserSignal.set(null);
    }
  }

  private async restoreSession(): Promise<void> {
    const tokenAtStart = this.authMutationToken;
    try {
      const { data, error } = await this.supabase.client.auth.getSession();
      if (error || tokenAtStart !== this.authMutationToken) {
        return;
      }
      this.currentUserSignal.set(
        data.session?.user ? this.mapSupabaseUser(data.session.user) : null,
      );
    } catch {
      // Ignore initial session restoration errors and remain signed out.
    }
  }

  private mapSupabaseUser(sbUser: User): AuthUser {
    const metadata = (sbUser.user_metadata ?? {}) as Record<string, unknown>;
    const email = sbUser.email?.trim() ?? '';

    // Must match SQL public.current_auth_display_name() priority & fallback order.
    const name =
      this.readMetadataString(metadata, ['name', 'full_name', 'display_name']) ??
      (email || 'Team Member');

    // Never read top-level sbUser.role (Supabase sets it to 'authenticated').
    const role =
      this.readMetadataString(metadata, ['job_title', 'role', 'title']) ?? 'Team Member';

    return {
      id: sbUser.id,
      email,
      name,
      role,
      initials: this.computeInitials(name),
      color: this.computeColor(email.toLowerCase() || sbUser.id),
    };
  }

  private readMetadataString(
    metadata: Record<string, unknown>,
    keys: readonly string[],
  ): string | null {
    for (const key of keys) {
      const value = metadata[key];
      if (typeof value === 'string') {
        const trimmed = value.trim();
        if (trimmed.length > 0) {
          return trimmed;
        }
      }
    }
    return null;
  }

  private computeInitials(name: string): string {
    const parts = name.trim().split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
    }
    if (parts.length === 1) {
      return parts[0].slice(0, 2).toUpperCase();
    }
    return 'TM';
  }

  private computeColor(seed: string): string {
    let hash = 0;
    for (let i = 0; i < seed.length; i++) {
      hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
    }
    return USER_AVATAR_PALETTE[hash % USER_AVATAR_PALETTE.length];
  }

  private formatAuthError(message: string): string {
    const normalized = message.toLowerCase();
    if (normalized.includes('invalid login credentials')) {
      return 'Invalid email or password.';
    }
    if (normalized.includes('email not confirmed')) {
      return 'Please confirm your email address before signing in.';
    }
    return message || 'Invalid email or password.';
  }
}
