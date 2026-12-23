import { Injectable, computed, inject, signal } from '@angular/core';
import { ReleaseDataService } from '../../../core/api/release-data.service';
import {
  WhatsNewRelease,
  normalizeWhatsNewVersion,
  parseWhatsNewPayload,
} from '../models/whats-new.models';
import { compareWhatsNewVersions } from '../models/whats-new-versions';
import { BUILT_WHATS_NEW } from '../whats-new-history.generated';

export const WHATS_NEW_CACHE_KEY = 'whats_new_cached_json';
export const LAST_SEEN_WHATS_NEW_VERSION_KEY = 'last_seen_whats_new_version';

@Injectable({ providedIn: 'root' })
export class WhatsNewService {
  private readonly releasesApi = inject(ReleaseDataService);

  readonly releases = signal<readonly WhatsNewRelease[]>([]);
  readonly loading = signal<boolean>(false);
  readonly error = signal<string | null>(null);
  readonly usedCache = signal<boolean>(false);
  readonly lastSeenVersion = signal<string | null>(this.readLastSeenVersion());
  readonly currentVersion = signal<string | null>(this.builtVersion());

  readonly latestRelease = computed<WhatsNewRelease | null>(
    () => this.releases()[0] ?? null,
  );

  readonly hasUnseenUpdate = computed<boolean>(() => {
    const latest = this.latestRelease();
    if (!latest) return false;
    const seen = this.lastSeenVersion();
    if (!seen) return false;
    return compareWhatsNewVersions(latest.version, seen) === 1;
  });

  readonly recentReleases = computed(() => {
    const current = this.currentVersion() ?? this.latestRelease()?.version ?? null;
    const seen = this.lastSeenVersion();
    if (!current) return [];
    const all = this.releases();
    const updated = compareWhatsNewVersions(current, seen) === 1;
    return all.filter((release) => {
      const upper = compareWhatsNewVersions(release.version, current);
      if (upper === null || upper > 0) return false;
      if (!updated) return upper === 0;
      return release.showOnUpdate && compareWhatsNewVersions(release.version, seen) === 1;
    }).sort((a, b) => compareWhatsNewVersions(b.version, a.version) ?? 0);
  });

  async load(version?: string): Promise<WhatsNewRelease | null> {
    this.loading.set(true);
    this.error.set(null);
    this.usedCache.set(false);

    let parsed: WhatsNewRelease[] = [];

    try {
      const remote = this.builtVersion()
        ? BUILT_WHATS_NEW
        : await this.releasesApi.getJson<unknown>('whats_new.json', false);
      parsed = parseWhatsNewPayload(remote);
      if (parsed.length > 0) {
        this.writeCache(remote);
      }
    } catch {
      const cached = this.readCache();
      if (cached.length > 0) {
        parsed = cached;
        this.usedCache.set(true);
      } else {
        this.error.set('Could not load release notes right now. Please try again.');
      }
    } finally {
      this.loading.set(false);
    }

    if (parsed.length === 0) {
      const cached = this.readCache();
      if (cached.length > 0) {
        parsed = cached;
        this.usedCache.set(true);
        this.error.set(null);
      }
    }

    this.releases.set(parsed);
    return this.findRelease(parsed, version);
  }

  markSeen(version: string): void {
    const trimmed = version.trim();
    if (!trimmed) return;
    this.lastSeenVersion.set(trimmed);
    try {
      localStorage.setItem(LAST_SEEN_WHATS_NEW_VERSION_KEY, trimmed);
    } catch {
      // ignore storage errors
    }
  }

  isVersionSeen(version: string): boolean {
    const seen = this.lastSeenVersion();
    if (!seen) return false;
    return normalizeWhatsNewVersion(seen) === normalizeWhatsNewVersion(version);
  }

  shouldShowForUpdate(currentVersion: string, showOnUpdate: boolean): boolean {
    if (!showOnUpdate) return false;
    const seen = this.lastSeenVersion();
    if (!seen || !seen.trim()) return false;
    return compareWhatsNewVersions(currentVersion, seen) === 1;
  }

  isUnseenVersion(version: string): boolean {
    const seen = this.lastSeenVersion();
    return seen !== null && compareWhatsNewVersions(version, seen) === 1;
  }

  private builtVersion(): string | null {
    if (!BUILT_WHATS_NEW || typeof BUILT_WHATS_NEW !== 'object') return null;
    const version = (BUILT_WHATS_NEW as Record<string, unknown>)['currentVersion'];
    return typeof version === 'string' && compareWhatsNewVersions(version, version) === 0
      ? version : null;
  }

  private findRelease(
    list: readonly WhatsNewRelease[],
    version?: string,
  ): WhatsNewRelease | null {
    if (list.length === 0) return null;
    if (version && version.trim()) {
      const target = normalizeWhatsNewVersion(version);
      return list.find((r) => normalizeWhatsNewVersion(r.version) === target) ?? null;
    }
    return list[0];
  }

  private readCache(): WhatsNewRelease[] {
    try {
      const raw = localStorage.getItem(WHATS_NEW_CACHE_KEY);
      if (!raw) return [];
      return parseWhatsNewPayload(JSON.parse(raw));
    } catch {
      return [];
    }
  }

  private writeCache(payload: unknown): void {
    try {
      localStorage.setItem(WHATS_NEW_CACHE_KEY, JSON.stringify(payload));
    } catch {
      // ignore quota/private-mode errors
    }
  }

  private readLastSeenVersion(): string | null {
    try {
      const value = localStorage.getItem(LAST_SEEN_WHATS_NEW_VERSION_KEY)?.trim();
      return value || null;
    } catch {
      return null;
    }
  }
}
