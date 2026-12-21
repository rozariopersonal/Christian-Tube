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
    subscribedIdsSig = signal<string[]>(['ch-fr']);
    favouriteIdsSig = signal<string[]>(['ch-ta-hi']);

    const channelServiceMock = {
      channels: channelsSig,
      rankedChannels: () => channelsSig().filter((c) => c.isActive),
      subscribedIds: subscribedIdsSig,
      favouriteIds: favouriteIdsSig,
      channelRequests: signal([]),
      isLoading: signal(false),
      isLoadingRequests: signal(false),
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
});
