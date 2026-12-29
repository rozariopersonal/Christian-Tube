import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { AuthService } from '../../../core/auth/auth.service';
import { ContentPreferencesService } from '../../../core/services/content-preferences.service';
import { Channel, normalizeChannel } from '../models/channel.model';
import { ChannelService } from '../services/channel.service';
import { ChannelsComponent } from './channels.component';

describe('ChannelsComponent', () => {
  let fixture: ComponentFixture<ChannelsComponent>;
  let component: ChannelsComponent;
  let isAdminSig: ReturnType<typeof signal<boolean>>;
  let preferredLanguagesSig: ReturnType<typeof signal<string[]>>;
  let channelsSig: ReturnType<typeof signal<Channel[]>>;
  let isLoadingSig: ReturnType<typeof signal<boolean>>;
  let isLoadingRequestsSig: ReturnType<typeof signal<boolean>>;
  let subscribedIdsSig: ReturnType<typeof signal<string[]>>;
  let favouriteIdsSig: ReturnType<typeof signal<string[]>>;

  const sampleChannels: Channel[] = [
    normalizeChannel({
      id: 'ch-en',
      title: 'Grace Church',
      language: 'en',
      isActive: true,
    }),
    normalizeChannel({
      id: 'ch-ta-hi',
      title: 'India Gospel',
      languages: ['ta', 'hi'],
      isActive: true,
    }),
    normalizeChannel({
      id: 'ch-fr',
      title: 'Lumiere Fellowship',
      language: 'fr',
      isActive: true,
    }),
    normalizeChannel({
      id: 'ch-other',
      title: 'Unlabeled Channel',
      isActive: true,
    }),
    normalizeChannel({
      id: 'ch-susp',
      title: 'Suspended Channel',
      language: 'en',
      isActive: false,
    }),
  ];

  beforeEach(async () => {
    isAdminSig = signal(false);
    preferredLanguagesSig = signal<string[]>(['ta']);
    channelsSig = signal<Channel[]>(sampleChannels);
    isLoadingSig = signal(false);
    isLoadingRequestsSig = signal(false);
    subscribedIdsSig = signal<string[]>(['ch-fr']);
    favouriteIdsSig = signal<string[]>(['ch-ta-hi']);

    const channelServiceMock = {
      channels: channelsSig,
      rankedChannels: () => channelsSig().filter((c) => c.isActive),
      subscribedIds: subscribedIdsSig,
      favouriteIds: favouriteIdsSig,
      channelRequests: signal([]),
      isLoading: isLoadingSig,
      isLoadingRequests: isLoadingRequestsSig,
      isFavourite: (id: string) => favouriteIdsSig().includes(id),
      toggleFavourite: vi.fn((id: string) => {
        const cur = new Set(favouriteIdsSig());
        if (cur.has(id)) cur.delete(id);
        else cur.add(id);
        favouriteIdsSig.set([...cur]);
      }),
      toggleSubscribe: vi.fn(),
      toggleChannelActive: vi.fn(),
      fetchChannels: vi.fn().mockResolvedValue(undefined),
      fetchAdminChannels: vi.fn().mockResolvedValue(undefined),
      fetchRequests: vi.fn().mockResolvedValue(undefined),
      loadSubscriptions: vi.fn().mockResolvedValue(undefined),
      removeChannel: vi.fn().mockResolvedValue(true),
      approveRequest: vi.fn().mockResolvedValue({ ok: true }),
      rejectRequest: vi.fn().mockResolvedValue({ ok: true }),
    };

    await TestBed.configureTestingModule({
      imports: [ChannelsComponent],
      providers: [
        provideRouter([]),
        { provide: ChannelService, useValue: channelServiceMock },
        { provide: AuthService, useValue: { isAdmin: isAdminSig } },
        {
          provide: ContentPreferencesService,
          useValue: { preferredLanguages: preferredLanguagesSig },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(ChannelsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('shows Favourites and Following filter chips for non-admins and Suspended only for admins', () => {
    expect(component.statusFilterChips().map((c) => c.id)).toEqual([
      'all',
      'favourites',
      'following',
    ]);

    isAdminSig.set(true);
    fixture.detectChanges();
    expect(component.statusFilterChips().map((c) => c.id)).toEqual([
      'all',
      'favourites',
      'following',
      'active',
      'suspended',
    ]);
  });

  it('filters by Favourites and Following status chips', () => {
    component.statusFilter.set('favourites');
    expect(component.filteredChannels().map((c) => c.id)).toEqual(['ch-ta-hi']);

    component.statusFilter.set('following');
    expect(component.filteredChannels().map((c) => c.id)).toEqual(['ch-fr']);
  });

  it('matches all channelLanguageCodes and localized language names in search', () => {
    component.search.set('hindi');
    expect(component.filteredChannels().map((c) => c.id)).toEqual(['ch-ta-hi']);

    component.search.set('தமிழ்');
    expect(component.filteredChannels().map((c) => c.id)).toEqual(['ch-ta-hi']);

    component.search.set('français');
    expect(component.filteredChannels().map((c) => c.id)).toEqual(['ch-fr']);
  });

  it('groups channels by preferred languages first, then alphabetical, then Other languages', () => {
    const sections = component.groupedChannels();
    expect(sections.map((s) => s.label)).toEqual([
      'Tamil',
      'English',
      'French',
      'Other languages',
    ]);
    expect(sections[0].channels.map((c) => c.id)).toEqual(['ch-ta-hi']);
    expect(sections[3].isOther).toBe(true);
    expect(sections[3].channels.map((c) => c.id)).toEqual(['ch-other']);
  });

  it('exposes aria-pressed on status filter chips and tablist/tab semantics for admins', () => {
    const el = fixture.nativeElement as HTMLElement;
    const statusChips = Array.from(
      el.querySelectorAll('.status-filter-row button'),
    );
    expect(statusChips[0]?.getAttribute('aria-pressed')).toBe('true');
    expect(statusChips[1]?.getAttribute('aria-pressed')).toBe('false');

    component.statusFilter.set('favourites');
    fixture.detectChanges();
    expect(statusChips[0]?.getAttribute('aria-pressed')).toBe('false');
    expect(statusChips[1]?.getAttribute('aria-pressed')).toBe('true');

    isAdminSig.set(true);
    fixture.detectChanges();
    const tablist = el.querySelector('[role="tablist"]');
    expect(tablist).toBeTruthy();
    const tabs = Array.from(el.querySelectorAll('[role="tab"]'));
    expect(tabs.length).toBe(2);
    expect(tabs[0].getAttribute('aria-selected')).toBe('true');
    expect(tabs[1].getAttribute('aria-selected')).toBe('false');

    component.activeTab.set('requests');
    fixture.detectChanges();
    expect(tabs[0].getAttribute('aria-selected')).toBe('false');
    expect(tabs[1].getAttribute('aria-selected')).toBe('true');
  });

  it('renders ca-skeleton while loading and ca-empty-state when empty on browse and requests tabs', () => {
    const el = fixture.nativeElement as HTMLElement;

    channelsSig.set([]);
    isLoadingSig.set(true);
    fixture.detectChanges();
    expect(el.querySelector('.channels-skeleton-grid ca-skeleton')).not.toBeNull();

    isLoadingSig.set(false);
    fixture.detectChanges();
    expect(el.querySelector('ca-empty-state')?.textContent).toContain('No channels found');

    isAdminSig.set(true);
    component.activeTab.set('requests');
    isLoadingRequestsSig.set(true);
    fixture.detectChanges();
    expect(el.querySelector('.requests-skeleton ca-skeleton')).not.toBeNull();

    isLoadingRequestsSig.set(false);
    fixture.detectChanges();
    expect(el.querySelector('.requests-list ca-empty-state')?.textContent).toContain('No channel requests yet.');
  });

  it('renders Follow button with add/check icon in ChannelCardComponent', () => {
    const el = fixture.nativeElement as HTMLElement;
    const followBtns = [...el.querySelectorAll<HTMLElement>('app-channel-card ca-button.follow-btn')];
    expect(followBtns.length).toBeGreaterThan(0);
    const unfollowed = followBtns.find((b) => b.getAttribute('data-subscribed') === 'false')!;
    expect(unfollowed.classList.contains('active')).toBe(true);
    expect(unfollowed.querySelector('.btn-icon')?.textContent?.trim()).toBe('add');
  });

  it('reads tab and kind query params cleanly for admins and non-admins', async () => {
    const { ActivatedRoute, convertToParamMap } = await import('@angular/router');
    const { BehaviorSubject } = await import('rxjs');

    const queryParams$ = new BehaviorSubject(convertToParamMap({ tab: 'requests', kind: 'following' }));
    TestBed.resetTestingModule();
    isAdminSig.set(false);
    await TestBed.configureTestingModule({
      imports: [ChannelsComponent],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { queryParamMap: queryParams$.value },
            queryParamMap: queryParams$.asObservable(),
          },
        },
        {
          provide: ChannelService,
          useValue: {
            channels: channelsSig,
            rankedChannels: () => channelsSig().filter((c) => c.isActive),
            subscribedIds: subscribedIdsSig,
            favouriteIds: favouriteIdsSig,
            channelRequests: signal([]),
            isLoading: isLoadingSig,
            isLoadingRequests: isLoadingRequestsSig,
            isFavourite: (id: string) => favouriteIdsSig().includes(id),
            toggleFavourite: vi.fn(),
            toggleSubscribe: vi.fn(),
            toggleChannelActive: vi.fn(),
            fetchChannels: vi.fn().mockResolvedValue(undefined),
            fetchAdminChannels: vi.fn().mockResolvedValue(undefined),
            fetchRequests: vi.fn().mockResolvedValue(undefined),
            loadSubscriptions: vi.fn().mockResolvedValue(undefined),
            removeChannel: vi.fn().mockResolvedValue(true),
            approveRequest: vi.fn().mockResolvedValue({ ok: true }),
            rejectRequest: vi.fn().mockResolvedValue({ ok: true }),
          },
        },
        { provide: AuthService, useValue: { isAdmin: isAdminSig } },
        {
          provide: ContentPreferencesService,
          useValue: { preferredLanguages: preferredLanguagesSig },
        },
      ],
    }).compileComponents();

    const localFixture = TestBed.createComponent(ChannelsComponent);
    const localComp = localFixture.componentInstance;
    localFixture.detectChanges();

    // Non-admin stays on browse tab even when ?tab=requests, but ?kind=following applies
    expect(localComp.activeTab()).toBe('browse');
    expect(localComp.statusFilter()).toBe('following');

    // When admin hydrates, ?tab=requests activates requests tab
    isAdminSig.set(true);
    localFixture.detectChanges();
    expect(localComp.activeTab()).toBe('requests');

    // Subsequent query param change switches back to browse + suspended
    queryParams$.next(convertToParamMap({ tab: 'browse', kind: 'suspended' }));
    localFixture.detectChanges();
    expect(localComp.activeTab()).toBe('browse');
    expect(localComp.statusFilter()).toBe('suspended');
  });

  it('opens Delete Channel and Reject Request ca-dialogs and exercises admin request actions', async () => {
    isAdminSig.set(true);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;

    // Trigger Delete Channel dialog directly
    component.channelToDelete.set(sampleChannels[0]);
    fixture.detectChanges();

    let dialog = el.querySelector('ca-dialog dialog');
    expect(dialog?.textContent).toContain('Delete Channel?');
    const confirmDel = Array.from(el.querySelectorAll<HTMLButtonElement>('ca-dialog button')).find(
      (b) => b.textContent?.trim() === 'Delete',
    )!;
    confirmDel.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(component.channelToDelete()).toBeNull();

    // Switch to requests tab and open/confirm Reject dialog
    component.activeTab.set('requests');
    component.rejectReason.set('Duplicate channel');
    component.openRejectModal({
      id: 'req-1',
      channelName: 'New Ministry',
      channelUrl: 'https://youtube.com/@new',
      submittedBy: 'member@example.com',
      status: 'PENDING',
      createdAt: '2026-01-01T00:00:00.000Z',
    });
    fixture.detectChanges();

    dialog = el.querySelector('ca-dialog dialog');
    expect(dialog?.textContent).toContain('Reject Channel Request');
    const confirmRejectBtn = Array.from(
      el.querySelectorAll<HTMLButtonElement>('ca-dialog button'),
    ).find((b) => b.textContent?.trim() === 'Reject')!;
    confirmRejectBtn.click();
    await fixture.whenStable();
    expect(component.requestToReject()).toBeNull();

    await component.approveRequest({
      id: 'req-2',
      channelName: 'Second Ministry',
      channelUrl: 'https://youtube.com/@second',
      submittedBy: 'member@example.com',
      status: 'PENDING',
      createdAt: '2026-01-01T00:00:00.000Z',
    });
    component.openModal('add');
    fixture.detectChanges();
    expect(el.querySelector('app-channel-request-modal')).not.toBeNull();
  });
});
