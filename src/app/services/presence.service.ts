import { computed, inject, Injectable, OnDestroy, signal } from '@angular/core';
import { RealtimeChannel } from '@supabase/supabase-js';
import { AuthUser, DetailSection, PresenceEditor } from '../models/calendar.models';
import { SupabaseService } from './supabase.service';

interface TrackedPresencePayload {
  instanceId?: string;
  email?: string;
  name?: string;
  initials?: string;
  color?: string;
  activeSection?: DetailSection | null;
  updatedAt?: string;
}

@Injectable({ providedIn: 'root' })
export class PresenceService implements OnDestroy {
  private readonly supabase = inject(SupabaseService);

  private readonly instanceId =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `inst-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

  private channel: RealtimeChannel | null = null;
  private currentUser: AuthUser | null = null;
  private currentSection: DetailSection | null = null;

  readonly activeEditors = signal<PresenceEditor[]>([]);

  readonly sectionLocks = computed<Record<DetailSection, PresenceEditor | null>>(() => {
    const locks: Record<DetailSection, PresenceEditor | null> = {
      header: null,
      meta_posts: null,
      paid_ads: null,
      newsletter: null,
      notes: null,
    };

    for (const editor of this.activeEditors()) {
      if (editor.activeSection && locks[editor.activeSection] === null) {
        locks[editor.activeSection] = editor;
      }
    }

    return locks;
  });

  async joinDay(dateStr: string, user: AuthUser | null): Promise<void> {
    await this.leaveDay();

    this.currentUser = user;
    this.currentSection = null;

    const presenceKey = user
      ? `${user.email.toLowerCase()}:${this.instanceId}`
      : `viewer:${this.instanceId}`;

    const channel = this.supabase.client.channel(`day:${dateStr}`, {
      config: {
        presence: {
          key: presenceKey,
        },
      },
    });

    this.channel = channel;

    channel
      .on('presence', { event: 'sync' }, () => {
        if (this.channel === channel) {
          this.syncFromChannel(channel);
        }
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED' && this.channel === channel && this.currentUser) {
          void this.trackCurrentPresence(channel, this.currentUser, this.currentSection);
        }
      });
  }

  async setActiveSection(section: DetailSection | null): Promise<void> {
    this.currentSection = section;
    if (!this.channel || !this.currentUser) {
      return;
    }
    await this.trackCurrentPresence(this.channel, this.currentUser, section);
  }

  async leaveDay(): Promise<void> {
    const activeChannel = this.channel;
    const hadUser = this.currentUser !== null;

    this.channel = null;
    this.currentUser = null;
    this.currentSection = null;
    this.activeEditors.set([]);

    if (!activeChannel) {
      return;
    }

    if (hadUser) {
      try {
        await activeChannel.untrack();
      } catch {
        // Ignore untrack failures during teardown.
      }
    }

    try {
      await this.supabase.client.removeChannel(activeChannel);
    } catch {
      // Ignore channel removal failures during teardown.
    }
  }

  ngOnDestroy(): void {
    void this.leaveDay();
  }

  private async trackCurrentPresence(
    channel: RealtimeChannel,
    user: AuthUser,
    section: DetailSection | null,
  ): Promise<void> {
    try {
      await channel.track({
        instanceId: this.instanceId,
        email: user.email,
        name: user.name,
        initials: user.initials,
        color: user.color,
        activeSection: section,
        updatedAt: new Date().toISOString(),
      } satisfies TrackedPresencePayload);
    } catch {
      // Ignore transient track errors.
    }
  }

  private syncFromChannel(channel: RealtimeChannel): void {
    const state = channel.presenceState<TrackedPresencePayload>();
    const currentEmail = this.currentUser?.email.toLowerCase() ?? null;
    const byEmail = new Map<string, PresenceEditor>();

    for (const entries of Object.values(state)) {
      if (!Array.isArray(entries)) {
        continue;
      }
      for (const entry of entries) {
        if (!entry || typeof entry.email !== 'string') {
          continue;
        }
        if (entry.instanceId === this.instanceId) {
          continue;
        }
        const normalizedEmail = entry.email.toLowerCase();
        if (currentEmail && normalizedEmail === currentEmail) {
          continue;
        }

        const candidate: PresenceEditor = {
          email: entry.email,
          name: entry.name ?? entry.email,
          initials: entry.initials ?? entry.email.slice(0, 2).toUpperCase(),
          color: entry.color ?? '#2A3B45',
          activeSection: entry.activeSection ?? null,
          updatedAt: entry.updatedAt ?? '',
        };

        const existing = byEmail.get(normalizedEmail);
        if (!existing || candidate.updatedAt >= existing.updatedAt) {
          byEmail.set(normalizedEmail, candidate);
        }
      }
    }

    this.activeEditors.set(Array.from(byEmail.values()));
  }
}
