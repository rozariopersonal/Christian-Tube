import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { GroupAvatarComponent } from '../../../shared/ui/group-avatar.component';
import { Video } from '../../videos/models/video.model';
import {
  CuratedVideosService,
  VideoGroup,
  YoutubeSearchResult,
} from '../services/curated-videos.service';

@Component({
  selector: 'app-curated-videos',
  standalone: true,
  imports: [FormsModule, RouterLink, GroupAvatarComponent],
  template: `
    <div class="curated-page max-width-box">
      <header class="page-head">
        <div class="head-left">
          <h1 class="font-display">Curated Videos</h1>
          <span class="kind-badge">Default: {{ kindLabel(defaultKind()) }}</span>
        </div>
        <button type="button" class="icon-btn" title="Refresh" (click)="loadAll()">
          <span class="material-symbols-rounded">refresh</span>
        </button>
      </header>

      <div class="search-pill-bar">
        <button type="button" class="icon-btn-sm" title="Search" (click)="searchYoutube()">
          <span class="material-symbols-rounded">search</span>
        </button>
        <input
          type="text"
          [(ngModel)]="queryInput"
          placeholder="Search YouTube or paste URL..."
          (keyup.enter)="searchYoutube()"
        />
        @if (queryInput) {
          <button type="button" class="icon-btn-sm" title="Clear" (click)="clearSearch()">
            <span class="material-symbols-rounded">close</span>
          </button>
        }
      </div>

      <div class="filter-strip">
        <button
          type="button"
          class="chip"
          [class.selected]="selectedFilter() === 'ALL'"
          (click)="selectFilter('ALL')"
        >
          All ({{ videos().length }})
        </button>
        @for (g of groups(); track g.id) {
          <button
            type="button"
            class="chip"
            [class.selected]="selectedFilter() === g.id"
            (click)="selectFilter(g.id)"
          >
            <app-group-avatar [iconName]="g.iconName" [iconColor]="g.iconColor" [size]="18" />
            {{ g.name }}
          </button>
        }
        @if (selectedGroup(); as sg) {
          <a class="chip outlined" [routerLink]="['/video-groups/edit']" [queryParams]="{ id: sg.id }">
            <span class="material-symbols-rounded sm">edit</span> Edit
          </a>
        }
        <button
          type="button"
          class="chip"
          [class.selected]="selectedFilter() === 'UNGROUPED'"
          (click)="selectFilter('UNGROUPED')"
        >
          Ungrouped
        </button>
        <a class="chip outlined" routerLink="/video-groups/edit">
          <span class="material-symbols-rounded sm">add</span> New
        </a>
      </div>

      @if (error()) {
        <p class="error-text">{{ error() }}</p>
      }

      @if (searching()) {
        <p class="muted center-msg">Searching YouTube...</p>
      } @else if (searchResults().length > 0) {
        <div class="curated-grid">
          @for (r of searchResults(); track r.id) {
            <div class="search-video-card" [class.added-card]="r.isExisting">
              <div class="svc-row" (click)="openSearchDetail(r)">
                <div class="svc-thumb-wrap">
                  <img [src]="r.thumbnail" [alt]="r.title" class="svc-thumb" />
                  @if (r.duration && r.duration !== '0:00') {
                    <span class="svc-dur">{{ r.duration }}</span>
                  }
                </div>
                <div class="svc-meta">
                  <div class="svc-title">{{ r.title }}</div>
                  <div class="svc-channel">{{ r.channelName }}</div>
                  @if (r.isExisting) {
                    <div class="svc-sub accent-text">
                      {{ r.existingGroupName || 'Ungrouped' }} · {{ r.existingMediaKind || 'VIDEO' }}
                    </div>
                  }
                </div>
              </div>
              <div class="svc-actions">
                <div class="pill-row">
                  <button
                    type="button"
                    class="action-pill"
                    [class.active]="r.existingMediaKind === 'VIDEO'"
                    [class.default-hint]="!r.isExisting && defaultKind() === 'VIDEO'"
                    [disabled]="submitting()"
                    (click)="quickAdd(r.id, 'VIDEO')"
                  >
                    <span class="material-symbols-rounded sm">play_circle</span> Video
                  </button>
                  <button
                    type="button"
                    class="action-pill"
                    [class.active]="r.existingMediaKind === 'SHORT'"
                    [class.default-hint]="!r.isExisting && defaultKind() === 'SHORT'"
                    [disabled]="submitting()"
                    (click)="quickAdd(r.id, 'SHORT')"
                  >
                    <span class="material-symbols-rounded sm">bolt</span> Short
                  </button>
                  <button
                    type="button"
                    class="action-pill"
                    [class.active]="r.existingMediaKind === 'SONG'"
                    [class.default-hint]="!r.isExisting && defaultKind() === 'SONG'"
                    [disabled]="submitting()"
                    (click)="quickAdd(r.id, 'SONG')"
                  >
                    <span class="material-symbols-rounded sm">music_note</span> Song
                  </button>
                </div>
                <button type="button" class="icon-btn-sm" title="Play & Choose Group" (click)="openSearchDetail(r)">
                  <span class="material-symbols-rounded">chevron_right</span>
                </button>
              </div>
            </div>
          }
        </div>
      } @else if (loading()) {
        <p class="muted center-msg">Loading curated videos...</p>
      } @else if (filteredVideos().length === 0) {
        <p class="muted center-msg">No curated videos here yet. Search YouTube above or tap + from Videos, Shorts, or Songs.</p>
      } @else {
        <div class="curated-grid">
          @for (v of filteredVideos(); track v.id) {
            <a
              [routerLink]="['/curated-videos', v.id]"
              [state]="{ mode: 'curated', video: v }"
              class="search-video-card link-card"
            >
              <div class="svc-row">
                <div class="svc-thumb-wrap">
                  <img [src]="v.thumbnailUrl" [alt]="v.title" class="svc-thumb" />
                  @if (v.duration && v.duration !== '0:00') {
                    <span class="svc-dur">{{ v.duration }}</span>
                  }
                </div>
                <div class="svc-meta">
                  <div class="svc-title">{{ v.title }}</div>
                  <div class="svc-channel">{{ v.channelTitle }}</div>
                  <div class="svc-sub">
                    @if (v.groupName) {
                      <app-group-avatar [iconName]="v.groupIconName" [iconColor]="v.groupIconColor" [size]="15" />
                    }
                    {{ v.groupName || 'Ungrouped' }} · {{ v.mediaKind || v.type || 'VIDEO' }}
                  </div>
                </div>
              </div>
            </a>
          }
        </div>
      }
    </div>
  `,
  styles: [
    `
      .curated-page { margin: 0 auto; padding: 16px; display: grid; gap: 12px; }
      .page-head { display: flex; justify-content: space-between; align-items: center; gap: 12px; }
      .head-left { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
      .head-left h1 { margin: 0; font-size: 1.35rem; }
      .kind-badge { padding: 4px 10px; border-radius: 16px; font-size: 12px; font-weight: 600; background: rgba(59, 130, 246, 0.14); color: var(--accent, #3B82F6); border: 1px solid rgba(59, 130, 246, 0.4); }
      .search-pill-bar { display: flex; align-items: center; gap: 8px; min-height: 44px; padding: 4px 10px; border-radius: 24px; background: var(--surface-variant); border: 1px solid var(--surface-border); }
      .search-pill-bar input { flex: 1; border: none; background: transparent; color: var(--on-surface); outline: none; font-size: 14px; min-width: 0; }
      .filter-strip { display: flex; flex-wrap: nowrap; overflow-x: auto; gap: 8px; padding-bottom: 10px; border-bottom: 1px solid var(--surface-border); }
      .chip { display: inline-flex; align-items: center; gap: 6px; height: 34px; padding: 0 12px; border-radius: 8px; border: 1px solid transparent; background: var(--surface-variant); color: var(--on-surface); font-size: 13px; font-weight: 500; cursor: pointer; white-space: nowrap; text-decoration: none; }
      .chip.selected { background: var(--accent, #3B82F6); color: #fff; font-weight: 600; }
      .chip.outlined { background: transparent; border-color: var(--surface-border); }
      .curated-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(320px, 1fr)); gap: 10px; }
      .search-video-card { background: var(--surface); border: 1px solid var(--surface-border); border-radius: 12px; overflow: hidden; color: inherit; text-decoration: none; display: flex; flex-direction: column; }
      .search-video-card.added-card { border-color: var(--accent, #3B82F6); }
      .svc-row { display: flex; gap: 12px; padding: 10px; cursor: pointer; align-items: flex-start; }
      .svc-thumb-wrap { position: relative; width: 132px; aspect-ratio: 16 / 9; border-radius: 8px; overflow: hidden; flex-shrink: 0; background: #000; }
      .svc-thumb { width: 100%; height: 100%; object-fit: cover; }
      .svc-dur { position: absolute; right: 5px; bottom: 5px; padding: 2px 5px; border-radius: 4px; background: rgba(0, 0, 0, 0.78); color: #fff; font-size: 10px; font-weight: 600; }
      .svc-meta { flex: 1; min-width: 0; display: grid; gap: 4px; }
      .svc-title { font-weight: 600; font-size: 14px; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
      .svc-channel, .svc-sub { font-size: 12px; color: var(--on-surface-muted); display: flex; align-items: center; gap: 5px; }
      .accent-text { color: var(--accent, #3B82F6); font-weight: 600; }
      .svc-actions { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 6px 8px 8px 10px; border-top: 1px solid var(--surface-border); }
      .pill-row { display: flex; flex-wrap: wrap; gap: 6px; }
      .action-pill { display: inline-flex; align-items: center; gap: 4px; padding: 5px 10px; border-radius: 18px; border: 1px solid transparent; background: var(--surface-variant); color: var(--on-surface); font-size: 12px; font-weight: 600; cursor: pointer; }
      .action-pill.active { background: rgba(59, 130, 246, 0.14); color: var(--accent, #3B82F6); border-color: var(--accent, #3B82F6); }
      .action-pill.default-hint { border-color: rgba(59, 130, 246, 0.4); }
      .icon-btn, .icon-btn-sm { background: transparent; border: none; color: var(--on-surface-muted); cursor: pointer; display: inline-flex; align-items: center; justify-content: center; padding: 6px; border-radius: 50%; }
      .material-symbols-rounded.sm { font-size: 16px; }
      .muted { color: var(--on-surface-muted); font-size: 13px; }
      .center-msg { text-align: center; padding: 28px 16px; }
      .error-text { color: #ef5350; margin: 0; }
    `,
  ],
})
export class CuratedVideosComponent implements OnInit {
  private readonly service = inject(CuratedVideosService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  queryInput = '';
  readonly defaultKind = signal<string>('VIDEO');
  readonly selectedFilter = signal<string>('ALL');
  readonly groups = signal<VideoGroup[]>([]);
  readonly videos = signal<Video[]>([]);
  readonly searchResults = signal<YoutubeSearchResult[]>([]);
  readonly loading = signal(false);
  readonly searching = signal(false);
  readonly submitting = signal(false);
  readonly error = signal<string | null>(null);

  readonly selectedGroup = computed(() => {
    const f = this.selectedFilter();
    if (f === 'ALL' || f === 'UNGROUPED') return null;
    return this.groups().find((g) => g.id === f) ?? null;
  });

  readonly filteredVideos = computed(() => {
    const f = this.selectedFilter();
    const list = this.videos();
    if (f === 'ALL') return list;
    if (f === 'UNGROUPED') return list.filter((v) => !v.groupId);
    return list.filter((v) => v.groupId === f);
  });

  ngOnInit(): void {
    const kind = this.route.snapshot.queryParamMap.get('kind')?.toUpperCase();
    if (kind === 'SHORT' || kind === 'SONG' || kind === 'VIDEO') {
      this.defaultKind.set(kind);
    }
    void this.loadAll();
  }

  kindLabel(k: string): string {
    if (k === 'SHORT') return 'Short';
    if (k === 'SONG') return 'Song';
    return 'Video';
  }

  selectFilter(val: string): void {
    this.selectedFilter.set(val);
  }

  clearSearch(): void {
    this.queryInput = '';
    this.searchResults.set([]);
  }

  async loadAll(): Promise<void> {
    this.loading.set(true);
    try {
      const [g, v] = await Promise.all([
        this.service.fetchAdminGroups(),
        this.service.fetchCuratedVideos(),
      ]);
      this.groups.set(g);
      this.videos.set(v);
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'Failed to load');
    } finally {
      this.loading.set(false);
    }
  }

  async searchYoutube(): Promise<void> {
    const q = this.queryInput.trim();
    if (!q) {
      this.searchResults.set([]);
      return;
    }
    this.searching.set(true);
    this.error.set(null);
    try {
      this.searchResults.set(await this.service.searchYoutube(q));
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'Search failed');
    } finally {
      this.searching.set(false);
    }
  }

  async quickAdd(videoId: string, kind: string): Promise<void> {
    this.submitting.set(true);
    this.error.set(null);
    const f = this.selectedFilter();
    const groupId = f !== 'ALL' && f !== 'UNGROUPED' ? f : undefined;
    try {
      await this.service.addCuratedVideo({
        videoUrlOrId: videoId,
        mediaKind: kind,
        groupId,
      });
      await this.loadAll();
      if (this.queryInput.trim()) {
        this.searchResults.set(await this.service.searchYoutube(this.queryInput.trim()));
      }
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'Failed to add video');
    } finally {
      this.submitting.set(false);
    }
  }

  openSearchDetail(r: YoutubeSearchResult): void {
    const f = this.selectedFilter();
    const groupId = f !== 'ALL' && f !== 'UNGROUPED' ? f : null;
    void this.router.navigate(['/curated-videos', r.id], {
      queryParams: { mode: 'search', kind: this.defaultKind() },
      state: {
        mode: 'search',
        searchResult: r,
        initialKind: this.defaultKind(),
        initialGroupId: groupId,
      },
    });
  }
}
