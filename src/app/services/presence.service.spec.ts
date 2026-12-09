import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthUser } from '../models/calendar.models';
import { PresenceService } from './presence.service';
import { SupabaseService } from './supabase.service';

interface MockChannel {
  topic: string;
  on: ReturnType<typeof vi.fn>;
  subscribe: ReturnType<typeof vi.fn>;
  track: ReturnType<typeof vi.fn>;
  untrack: ReturnType<typeof vi.fn>;
  presenceState: ReturnType<typeof vi.fn>;
  triggerSync: () => void;
  setPresenceState: (state: Record<string, unknown[]>) => void;
}

const RODRIGO: AuthUser = {
  id: 'mvp-rodrigo',
  email: 'rodrigo@palomo1953.com',
  name: 'Rodrigo Palomo',
  role: 'Creative & Brand Director',
  initials: 'RP',
  color: '#1E3A5F',
};

describe('PresenceService', () => {
  let service: PresenceService;
  let removeChannelMock: ReturnType<typeof vi.fn>;
  let channelMockFactory: ReturnType<typeof vi.fn>;
  let latestChannel: MockChannel;

  function createMockChannel(topic: string): MockChannel {
    let syncHandler: (() => void) | null = null;
    let state: Record<string, unknown[]> = {};

    const ch: MockChannel = {
      topic,
      on: vi.fn((_type: string, _filter: unknown, cb: () => void) => {
        syncHandler = cb;
        return ch;
      }),
      subscribe: vi.fn((cb: (status: string) => void) => {
        cb('SUBSCRIBED');
        return ch;
      }),
      track: vi.fn().mockResolvedValue('ok'),
      untrack: vi.fn().mockResolvedValue('ok'),
      presenceState: vi.fn(() => state),
      triggerSync: () => {
        syncHandler?.();
      },
      setPresenceState: (nextState: Record<string, unknown[]>) => {
        state = nextState;
      },
    };
    latestChannel = ch;
    return ch;
  }

  beforeEach(() => {
    removeChannelMock = vi.fn().mockResolvedValue('ok');
    channelMockFactory = vi.fn((topic: string) => createMockChannel(topic));

    TestBed.configureTestingModule({
      providers: [
        {
          provide: SupabaseService,
          useValue: {
            client: {
              channel: channelMockFactory,
              removeChannel: removeChannelMock,
            },
          },
        },
      ],
    });

    service = TestBed.inject(PresenceService);
  });

  it('observes other editors without tracking when user is unauthenticated', async () => {
    await service.joinDay('2027-01-14', null);

    expect(channelMockFactory).toHaveBeenCalledWith(
      'day:2027-01-14',
      expect.objectContaining({
        config: { presence: { key: expect.stringMatching(/^viewer:/) } },
      }),
    );
    expect(latestChannel.track).not.toHaveBeenCalled();

    latestChannel.setPresenceState({
      'fabricio@palomo1953.com:tab-1': [
        {
          instanceId: 'other-tab-1',
          email: 'fabricio@palomo1953.com',
          name: 'Fabricio Palomo',
          initials: 'FP',
          color: '#5B7FA6',
          activeSection: 'meta_posts',
          updatedAt: '2027-01-14T12:00:00Z',
        },
      ],
    });
    latestChannel.triggerSync();

    expect(service.activeEditors()).toHaveLength(1);
    expect(service.activeEditors()[0].email).toBe('fabricio@palomo1953.com');
    expect(service.sectionLocks().meta_posts?.name).toBe('Fabricio Palomo');
    expect(service.sectionLocks().paid_ads).toBeNull();

    await service.setActiveSection('header');
    expect(latestChannel.track).not.toHaveBeenCalled();

    await service.leaveDay();
    expect(latestChannel.untrack).not.toHaveBeenCalled();
    expect(removeChannelMock).toHaveBeenCalledWith(latestChannel);
  });

  it('tracks authenticated user, updates activeSection, and excludes self from activeEditors and sectionLocks', async () => {
    await service.joinDay('2027-03-01', RODRIGO);

    expect(channelMockFactory).toHaveBeenCalledWith(
      'day:2027-03-01',
      expect.objectContaining({
        config: { presence: { key: expect.stringMatching(/^rodrigo@palomo1953\.com:/) } },
      }),
    );

    expect(latestChannel.track).toHaveBeenCalledWith(
      expect.objectContaining({
        email: 'rodrigo@palomo1953.com',
        activeSection: null,
      }),
    );

    await service.setActiveSection('paid_ads');
    expect(latestChannel.track).toHaveBeenLastCalledWith(
      expect.objectContaining({
        email: 'rodrigo@palomo1953.com',
        activeSection: 'paid_ads',
      }),
    );

    // Presence state includes self (same email in another tab) AND two teammates
    latestChannel.setPresenceState({
      'rodrigo@palomo1953.com:other-tab': [
        {
          instanceId: 'rodrigo-tab-2',
          email: 'rodrigo@palomo1953.com',
          name: 'Rodrigo Palomo',
          initials: 'RP',
          color: '#1E3A5F',
          activeSection: 'paid_ads',
          updatedAt: '2027-03-01T10:00:00Z',
        },
      ],
      'design@palomo1953.com:1': [
        {
          instanceId: 'design-tab-1',
          email: 'design@palomo1953.com',
          name: 'Palomo Design',
          initials: 'PD',
          color: '#7DA06C',
          activeSection: 'newsletter',
          updatedAt: '2027-03-01T10:01:00Z',
        },
      ],
      'marketing@palomo1953.com:1': [
        {
          instanceId: 'mkt-tab-1',
          email: 'marketing@palomo1953.com',
          name: 'Palomo Marketing',
          initials: 'PM',
          color: '#B46535',
          activeSection: 'notes',
          updatedAt: '2027-03-01T10:02:00Z',
        },
      ],
    });
    latestChannel.triggerSync();

    expect(service.activeEditors().map((e) => e.email)).toEqual([
      'design@palomo1953.com',
      'marketing@palomo1953.com',
    ]);
    expect(service.sectionLocks().paid_ads).toBeNull();
    expect(service.sectionLocks().newsletter?.email).toBe('design@palomo1953.com');
    expect(service.sectionLocks().notes?.email).toBe('marketing@palomo1953.com');

    await service.leaveDay();
    expect(latestChannel.untrack).toHaveBeenCalledTimes(1);
    expect(removeChannelMock).toHaveBeenCalledWith(latestChannel);
    expect(service.activeEditors()).toEqual([]);
    expect(service.sectionLocks().newsletter).toBeNull();
  });

  it('cleans up channel on ngOnDestroy', async () => {
    await service.joinDay('2027-05-09', RODRIGO);
    const joinedChannel = latestChannel;

    service.ngOnDestroy();
    await Promise.resolve();
    await Promise.resolve();

    expect(joinedChannel.untrack).toHaveBeenCalled();
    expect(removeChannelMock).toHaveBeenCalledWith(joinedChannel);
  });
});
