import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ReleaseDataService } from '../../../core/api/release-data.service';
import { compareWhatsNewVersions } from '../models/whats-new-versions';
import {
  formatWhatsNewVersion,
  parseWhatsNewPayload,
} from '../models/whats-new.models';
import {
  LAST_SEEN_WHATS_NEW_VERSION_KEY,
  WHATS_NEW_CACHE_KEY,
  WhatsNewService,
} from './whats-new.service';

const SAMPLE_PAYLOAD = {
  releases: [
    {
      version: '2.4.0',
      showOnUpdate: true,
      items: [
        {
          id: 'perf',
          badge: 'improved',
          title: 'Faster chapter loading',
          summary: 'Chapters open more quickly.',
          detail: 'Improved caching for repeat visits.',
        },
        {
          id: 'audio',
          badge: 'new',
          important: true,
          title: 'Audio Library',
          summary: 'Stream sermon series on the go.',
          detail: 'Browse by speaker and series.',
          action: { label: 'Open Audio', route: '/audio' },
        },
        {
          id: 'crash',
          badge: 'critical_fix',
          title: 'Fixed search crash',
          summary: 'Search handles empty queries safely.',
          detail: 'Added guard for blank input.',
        },
      ],
    },
    {
      version: '2.3.0',
      showOnUpdate: false,
      items: [
        {
          id: 'notes',
          badge: 'fix',
          title: 'Saved notes sync',
          summary: 'Notes now persist reliably.',
          detail: 'Fixed an edge case on reload.',
        },
      ],
    },
  ],
};

describe('WhatsNewService', () => {
  let service: WhatsNewService;
  let releasesApi: ReleaseDataService;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    releasesApi = TestBed.inject(ReleaseDataService);
    service = TestBed.inject(WhatsNewService);
  });

  it('parses releases and sorts items by badge priority', () => {
    const parsed = parseWhatsNewPayload(SAMPLE_PAYLOAD);
    expect(parsed.length).toBe(2);
    expect(parsed[0].items.map((i) => i.badge)).toEqual([
      'new',
      'critical_fix',
      'improved',
    ]);
    expect(formatWhatsNewVersion('2.4.0')).toBe('v2.4.0');
    expect(formatWhatsNewVersion('v2.4.0')).toBe('v2.4.0');
  });

  it('loads remote payload, caches it, and matches requested version', async () => {
    vi.spyOn(releasesApi, 'getJson').mockResolvedValue(SAMPLE_PAYLOAD);

    const matched = await service.load('v2.3.0');
    expect(matched?.version).toBe('2.3.0');
    expect(service.latestRelease()?.version).toBe('2.4.0');
    expect(service.usedCache()).toBe(false);
    expect(service.error()).toBeNull();
    expect(localStorage.getItem(WHATS_NEW_CACHE_KEY)).toBeTruthy();
  });

  it('falls back gracefully to cached payload when remote fetch fails', async () => {
    localStorage.setItem(WHATS_NEW_CACHE_KEY, JSON.stringify(SAMPLE_PAYLOAD));
    vi.spyOn(releasesApi, 'getJson').mockRejectedValue(new Error('offline'));

    const latest = await service.load();
    expect(latest?.version).toBe('2.4.0');
    expect(service.usedCache()).toBe(true);
    expect(service.error()).toBeNull();
  });

  it('reports error gracefully when remote fails and no cache exists', async () => {
    vi.spyOn(releasesApi, 'getJson').mockRejectedValue(new Error('offline'));

    const latest = await service.load();
    expect(latest).toBeNull();
    expect(service.releases().length).toBe(0);
    expect(service.error()).toBeTruthy();
  });

  it('persists last seen version and computes shouldShowForUpdate', () => {
    expect(service.shouldShowForUpdate('2.4.0', true)).toBe(false);

    service.markSeen('2.3.0');
    expect(localStorage.getItem(LAST_SEEN_WHATS_NEW_VERSION_KEY)).toBe('2.3.0');
    expect(service.isVersionSeen('v2.3.0')).toBe(true);
    expect(service.shouldShowForUpdate('2.4.0', true)).toBe(true);
    expect(service.shouldShowForUpdate('2.4.0', false)).toBe(false);
    expect(service.shouldShowForUpdate('2.3.0', true)).toBe(false);
  });

  it('shows only releases between the last seen and current versions', async () => {
    vi.spyOn(releasesApi, 'getJson').mockResolvedValue({
      releases: [
        { version: '2.10.0', showOnUpdate: true, items: [] },
        { version: '2.9.0', showOnUpdate: true, items: [] },
        { version: '2.8.0', showOnUpdate: false, items: [] },
        { version: '2.7.0', showOnUpdate: true, items: [] },
      ],
    });
    service.markSeen('2.7.0');
    await service.load();
    expect(service.recentReleases().map((r) => r.version)).toEqual(['2.10.0', '2.9.0']);
    expect(service.shouldShowForUpdate('2.6.0', true)).toBe(false);
    service.markSeen('2.10.0');
    expect(service.recentReleases().map((r) => r.version)).toEqual(['2.10.0']);
    expect(compareWhatsNewVersions('2.10.0-alpha-10', '2.10.0-alpha-2')).toBe(1);
    expect(compareWhatsNewVersions('bad', '2.10.0')).toBeNull();
  });
});
