import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of, Subject, throwError } from 'rxjs';
import { vi } from 'vitest';
import { ApiService } from '../../../core/api/api.service';
import { AuthService } from '../../../core/auth/auth.service';
import { UserSyncService } from '../../../core/services/user-sync.service';
import { ContentPreferencesService } from '../../../core/services/content-preferences.service';
import { VideoLibraryService } from '../../videos/services/video-library.service';
import {
  channelLanguageCodes,
  normalizeChannel,
  normalizeChannelRequest,
} from '../models/channel.model';
import { ChannelService } from './channel.service';

describe('ChannelService (requests & YouTube search)', () => {
  let service: ChannelService;
  let apiMock: {
    get: ReturnType<typeof vi.fn>;
    post: ReturnType<typeof vi.fn>;
    delete: ReturnType<typeof vi.fn>;
  };
  let isAdminSig: ReturnType<typeof signal<boolean>>;
  let authenticated: ReturnType<typeof signal<boolean>>;
  let canSync: ReturnType<typeof signal<boolean>>;
  let currentUserSig: ReturnType<typeof signal<{ id: string; email: string } | null>>;
  let preferredLanguages: ReturnType<typeof signal<string[]>>;
  let history: ReturnType<typeof signal<{ video: { id: string; channelId: string } }[]>>;

  beforeEach(() => {
    localStorage.clear();
    apiMock = {
      get: vi.fn().mockReturnValue(of([])),
      post: vi.fn().mockReturnValue(of({})),
      delete: vi.fn().mockReturnValue(of({})),
    };
    isAdminSig = signal(false);
    authenticated = signal(false);
    canSync = signal(false);
    currentUserSig = signal<{ id: string; email: string } | null>(null);
    preferredLanguages = signal<string[]>([]);
    history = signal<{ video: { id: string; channelId: string } }[]>([]);

    TestBed.configureTestingModule({
      providers: [
        ChannelService,
        { provide: ContentPreferencesService, useValue: { preferredLanguages } },
        { provide: VideoLibraryService, useValue: { currentProfileHistory: history } },
        { provide: ApiService, useValue: apiMock },
        {
          provide: AuthService,
          useValue: {
            currentUser: currentUserSig,
            sessionNeedsSignIn: signal(false),
            isAuthenticated: authenticated,
            canSync,
            isAdmin: isAdminSig,
            markSessionRejected: vi.fn(),
          },
        },
        {
          provide: UserSyncService,
          useValue: {
            remoteState: signal(null),
            pendingOps: signal({}),
            acknowledgementVersion: 0,
            enqueueSubscription: vi.fn(),
            userCacheKey: (k: string) => k,
          },
        },
      ],
    });
    service = TestBed.inject(ChannelService);
  });

  it('shares public channel requests and caches only successful responses', async () => {
    const response = new Subject<unknown>();
    apiMock.get.mockReturnValue(response);
    const first = service.fetchChannels();
    const second = service.fetchChannels();
    expect(apiMock.get).toHaveBeenCalledTimes(1);
    response.next([]);
    await Promise.all([first, second]);
    await service.fetchChannels();
    expect(apiMock.get).toHaveBeenCalledTimes(1);
    apiMock.get.mockReturnValue(of([]));
    await service.fetchChannels(true);
    expect(apiMock.get).toHaveBeenCalledTimes(2);
  });

  it('loads subscriptions on sign-in and reuses them until explicit refresh or account change', async () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(1_000_000);
    try {
      currentUserSig.set({ id: 'u1', email: 'u@example.com' });
      authenticated.set(true); canSync.set(true);
      apiMock.get.mockReturnValue(of({ channelIds: ['c1'] }));
      TestBed.flushEffects();
      await service.loadSubscriptions();
      expect(apiMock.get).toHaveBeenCalledTimes(1);

      now.mockReturnValue(1_120_000);
      await service.toggleSubscribe('c2');
      await service.loadSubscriptions();
      expect(service.subscribedIds()).toEqual(['c1', 'c2']);
      expect(apiMock.get).toHaveBeenCalledTimes(1);

      await service.loadSubscriptions(true);
      expect(apiMock.get).toHaveBeenCalledTimes(2);
      currentUserSig.set({ id: 'u2', email: 'u2@example.com' });
      TestBed.flushEffects();
      await service.loadSubscriptions();
      expect(apiMock.get).toHaveBeenCalledTimes(3);
    } finally {
      now.mockRestore();
    }
  });

  it('loads after a previously expired session becomes available', async () => {
    currentUserSig.set({ id: 'u1', email: 'u@example.com' });
    authenticated.set(true);
    TestBed.flushEffects();
    expect(apiMock.get).not.toHaveBeenCalled();
    canSync.set(true);
    TestBed.flushEffects();
    await service.loadSubscriptions();
    expect(apiMock.get).toHaveBeenCalledTimes(1);
  });

  it('retries a failed startup only on explicit refresh', async () => {
    currentUserSig.set({ id: 'u1', email: 'u@example.com' });
    authenticated.set(true); canSync.set(true);
    apiMock.get.mockReturnValueOnce(throwError(() => new Error('offline')))
      .mockReturnValue(of({ channelIds: ['c1'] }));
    await service.loadSubscriptions();
    await service.loadSubscriptions();
    expect(apiMock.get).toHaveBeenCalledTimes(1);
    await service.loadSubscriptions(true);
    expect(apiMock.get).toHaveBeenCalledTimes(2);
    expect(service.subscribedIds()).toEqual(['c1']);
  });

  it('retries a snapshot invalidated by a concurrent follow change', async () => {
    currentUserSig.set({ id: 'u1', email: 'u@example.com' });
    authenticated.set(true); canSync.set(true);
    const response = new Subject<unknown>();
    apiMock.get.mockReturnValueOnce(response).mockReturnValue(of({ channelIds: ['c1'] }));
    const loading = service.loadSubscriptions();
    await service.toggleSubscribe('c2');
    response.next({ channelIds: ['stale'] });
    await loading;
    await service.loadSubscriptions();
    expect(apiMock.get).toHaveBeenCalledTimes(2);
    expect(service.subscribedIds()).toEqual(['c1']);
  });

  it('retries public channels after a failed request', async () => {
    apiMock.get.mockReturnValueOnce(throwError(() => new Error('offline')));
    await service.fetchChannels();
    await service.fetchChannels();
    expect(apiMock.get).toHaveBeenCalledTimes(2);
  });

  it('reactively ranks public and followed channels without changing the admin source list', () => {
    service.channels.set([
      normalizeChannel({ id: 'fr', title: 'Alpha', language: 'fr' }),
      normalizeChannel({ id: 'ta', title: 'Zeta', language: 'ta' }),
      normalizeChannel({ id: 'hidden', title: 'Hidden', isActive: false }),
    ]);
    service.subscribedIds.set(['fr', 'ta', 'hidden']);
    preferredLanguages.set(['ta']);
    expect(service.rankedChannels().map(({ id }) => id)).toEqual(['ta', 'fr']);
    history.set([{ video: { id: 'one', channelId: 'fr' } }]);
    expect(service.subscribedChannels().map(({ id }) => id)).toEqual(['fr', 'ta']);
    expect(service.channels().map(({ id }) => id)).toEqual(['fr', 'ta', 'hidden']);
  });

  it('normalizes legacy channel requests without channelName', () => {
    const normalized = normalizeChannelRequest({
      id: 'req-1',
      channelUrl: '@grace',
      notes: 'Grace Fellowship',
      submittedBy: 'user@example.com',
      status: 'pending',
    });
    expect(normalized.channelName).toBe('Grace Fellowship');
    expect(normalized.status).toBe('PENDING');
    expect(normalized.submittedBy).toBe('user@example.com');
  });

  it('skips YouTube search for queries shorter than 2 characters', async () => {
    const results = await service.searchYouTubeChannels('a');
    expect(results).toEqual([]);
    expect(apiMock.get).not.toHaveBeenCalled();
  });

  it('normalizes YouTube channel search results with isExisting flag', async () => {
    apiMock.get.mockReturnValue(
      of([
        {
          id: 'UC_existing',
          name: 'Existing Church',
          handle: '@existing',
          subscriberCount: 1200,
          isExisting: true,
        },
      ]),
    );
    const results = await service.searchYouTubeChannels('Existing');
    expect(apiMock.get).toHaveBeenCalledWith('/api/channels/search-youtube', {
      q: 'Existing',
    });
    expect(results).toHaveLength(1);
    expect(results[0].isExisting).toBe(true);
    expect(results[0].subscriberCount).toBe(1200);
  });

  it('does not call fetchRequests for non-admins after submitRequest', async () => {
    apiMock.post.mockReturnValue(of({ id: 'req-1' }));
    const res = await service.submitRequest('Grace TV', '@gracetv', 'Great sermons');
    expect(res).toEqual({ ok: true });
    expect(apiMock.post).toHaveBeenCalledWith('/api/channels/request', {
      channelUrl: '@gracetv',
      channelName: 'Grace TV',
      notes: 'Great sermons',
    });
    expect(apiMock.get).not.toHaveBeenCalledWith('/api/channels/requests');
  });

  it('surfaces backend conflict message on submitRequest error', async () => {
    apiMock.post.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 409,
            error: { message: 'A pending request for this channel already exists.' },
          }),
      ),
    );
    const res = await service.submitRequest('Grace TV', '@gracetv');
    expect(res).toEqual({
      ok: false,
      error: 'A pending request for this channel already exists.',
    });
  });

  it('fetches requests only when user is admin', async () => {
    await service.fetchRequests();
    expect(apiMock.get).not.toHaveBeenCalled();

    isAdminSig.set(true);
    apiMock.get.mockReturnValue(
      of([
        {
          id: 'r1',
          channelUrl: '@new',
          channelName: 'New Channel',
          submittedBy: 'a@b.com',
          status: 'PENDING',
        },
      ]),
    );
    await service.fetchRequests();
    expect(apiMock.get).toHaveBeenCalledWith('/api/channels/requests');
    expect(service.channelRequests()).toHaveLength(1);
    expect(service.channelRequests()[0].channelName).toBe('New Channel');
  });

  it('refreshPendingRequestsSummary updates pendingRequestsSummary for admins', async () => {
    isAdminSig.set(true);
    apiMock.get.mockReturnValueOnce(
      of({ channelRequests: 2, videoRequests: 3, total: 5 }),
    );
    await service.refreshPendingRequestsSummary();
    expect(apiMock.get).toHaveBeenCalledWith('/api/channels/requests/summary');
    expect(service.pendingRequestsSummary()).toEqual({
      channelRequests: 2,
      videoRequests: 3,
      total: 5,
    });

    isAdminSig.set(false);
    await service.refreshPendingRequestsSummary();
    expect(service.pendingRequestsSummary()).toEqual({
      channelRequests: 0,
      videoRequests: 0,
      total: 0,
    });
  });

  it('approveRequest and rejectRequest refresh pendingRequestsSummary', async () => {
    isAdminSig.set(true);
    apiMock.post.mockReturnValue(of({ ok: true }));
    apiMock.get.mockReturnValue(of([]));

    const approved = await service.approveRequest('req-1');
    expect(approved.ok).toBe(true);
    expect(apiMock.get).toHaveBeenCalledWith('/api/channels/requests/summary');

    apiMock.get.mockClear();
    const rejected = await service.rejectRequest('req-2', 'duplicate');
    expect(rejected.ok).toBe(true);
    expect(apiMock.get).toHaveBeenCalledWith('/api/channels/requests/summary');
  });

  it('parses languages array alongside language and deduplicates channelLanguageCodes', () => {
    const ch = normalizeChannel({
      id: 'multi',
      title: 'Multilingual Ministry',
      language: 'en',
      languages: ['EN', 'ta', 'hi', 'ta'],
    });
    expect(ch.language).toBe('en');
    expect(ch.languages).toEqual(['EN', 'ta', 'hi']);
    expect(channelLanguageCodes(ch)).toEqual(['EN', 'ta', 'hi']);

    const fallback = normalizeChannel({
      id: 'lang-only',
      title: 'Tamil Only',
      languages: ['ta', 'ml'],
    });
    expect(fallback.language).toBe('ta');
    expect(channelLanguageCodes(fallback)).toEqual(['ta', 'ml']);
  });

  it('persists favourites per account email and guest scope in localStorage', () => {
    expect(service.favouriteIds()).toEqual([]);
    expect(service.isFavourite('ch-1')).toBe(false);

    service.toggleFavourite('ch-1');
    expect(service.favouriteIds()).toEqual(['ch-1']);
    expect(service.isFavourite('ch-1')).toBe(true);
    expect(localStorage.getItem('favourite_channel_ids_guest')).toBe(
      JSON.stringify(['ch-1']),
    );

    currentUserSig.set({ id: 'u1', email: 'Alice@Example.com' });
    TestBed.flushEffects();
    expect(service.favouriteIds()).toEqual([]);

    service.toggleFavourite('ch-2');
    expect(service.favouriteIds()).toEqual(['ch-2']);
    expect(
      localStorage.getItem(
        `favourite_channel_ids_${encodeURIComponent('alice@example.com')}`,
      ),
    ).toBe(JSON.stringify(['ch-2']));

    currentUserSig.set({ id: 'u2', email: 'bob@example.com' });
    TestBed.flushEffects();
    expect(service.favouriteIds()).toEqual([]);

    currentUserSig.set(null);
    TestBed.flushEffects();
    expect(service.favouriteIds()).toEqual(['ch-1']);

    service.toggleFavourite('ch-1');
    expect(service.favouriteIds()).toEqual([]);
  });
});
