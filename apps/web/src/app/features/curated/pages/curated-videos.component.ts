import { Component, OnInit, inject, signal } from '@angular/core';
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
    <div class="curated-page">
      <header class="page-head">
        <div>
          <h1>Curated Videos</h1>
          <p class="muted">Add individual YouTube videos, shorts, or songs without syncing channels.</p>
        </div>
        <a routerLink="/video-groups/edit" class="btn-outline">Manage Groups</a>
      </header>

      <section class="panel">
        <div class="input-row">
          <input
            type="text"
            [(ngModel)]="queryInput"
            placeholder="Search YouTube or paste URL / ID..."
            (keyup.enter)="handleInputSubmit()"
          />
          <button class="btn-outline" (click)="searchYoutube()" [disabled]="searching()">
            {{ searching() ? 'Searching...' : 'Search' }}
          </button>
          <button class="btn-primary" (click)="handleInputSubmit()" [disabled]="submitting()">
            {{ submitting() ? 'Adding...' : 'Add' }}
          </button>
        </div>

        <div class="chips-row">
          @for (k of ['VIDEO', 'SHORT', 'SONG']; track k) {
            <button
              type="button"
              class="chip"
              [class.active]="mediaKind() === k"
              (click)="mediaKind.set(k)"
            >
              {{ k }}
            </button>
          }
        </div>

        <div class="chips-row">
          <button
            type="button"
            class="chip"
            [class.active]="selectedGroupId() === null"
            (click)="selectedGroupId.set(null)"
          >
            No Group
          </button>
          @for (g of groups(); track g.id) {
            <button
              type="button"
              class="chip"
              [class.active]="selectedGroupId() === g.id"
              (click)="selectedGroupId.set(g.id)"
            >
              <app-group-avatar [iconName]="g.iconName" [iconColor]="g.iconColor" [size]="18" />
              {{ g.name }}
            </button>
          }
        </div>

        @if (error()) {
          <p class="error-text">{{ error() }}</p>
        }
      </section>

      @if (searchResults().length > 0) {
        <section class="panel">
          <h2>YouTube Results</h2>
          <div class="list">
            @for (r of searchResults(); track r.id) {
              <div class="row-card">
                <img [src]="r.thumbnail" [alt]="r.title" class="thumb" />
                <div class="meta">
                  <strong>{{ r.title }}</strong>
                  <span class="muted">{{ r.channelName }} @if (r.duration) { · {{ r.duration }} }</span>
                </div>
                <button
                  type="button"
                  class="btn-primary"
                  [disabled]="submitting()"
                  (click)="addDirect(r.id, r.isShort ? 'SHORT' : mediaKind())"
                >
                  Add
                </button>
              </div>
            }
          </div>
        </section>
      }

      <section class="panel">
        <h2>Curated Library ({{ videos().length }})</h2>
        @if (loading()) {
          <p class="muted">Loading curated videos...</p>
        } @else if (videos().length === 0) {
          <p class="muted">No curated videos yet.</p>
        } @else {
          <div class="list">
            @for (v of videos(); track v.id) {
              <a [routerLink]="['/curated-videos', v.id]" class="row-card link-card">
                <img [src]="v.thumbnailUrl" [alt]="v.title" class="thumb" />
                <div class="meta">
                  <strong>{{ v.title }}</strong>
                  <span class="muted">
                    {{ v.mediaKind || v.type || 'VIDEO' }}
                    @if (v.groupName) { · {{ v.groupName }} }
                    · {{ v.channelTitle }}
                  </span>
                </div>
                <span class="chevron">›</span>
              </a>
            }
          </div>
        }
      </section>
    </div>
  `,
  styles: [
    `
      .curated-page { max-width: 960px; margin: 0 auto; padding: 20px 16px; display: grid; gap: 16px; }
      .page-head { display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; }
      .muted { color: var(--ct-on-surface-muted, #9aa0a6); font-size: 0.9rem; }
      .panel { background: var(--ct-surface, #1a1d24); border: 1px solid var(--ct-surface-border, rgba(255,255,255,0.1)); border-radius: 12px; padding: 16px; display: grid; gap: 12px; }
      .input-row { display: flex; gap: 8px; flex-wrap: wrap; }
      .input-row input { flex: 1; min-width: 220px; padding: 10px 12px; border-radius: 8px; border: 1px solid var(--ct-surface-border, rgba(255,255,255,0.14)); background: var(--ct-surface-variant, #111318); color: inherit; }
      .chips-row { display: flex; flex-wrap: wrap; gap: 8px; }
      .chip { display: inline-flex; align-items: center; gap: 6px; padding: 6px 12px; border-radius: 999px; border: 1px solid var(--ct-surface-border, rgba(255,255,255,0.14)); background: transparent; color: inherit; cursor: pointer; }
      .chip.active { background: var(--ct-accent, #ff8a3d); color: #111; border-color: transparent; font-weight: 600; }
      .btn-primary { padding: 8px 16px; border-radius: 8px; border: none; background: var(--ct-accent, #ff8a3d); color: #111; font-weight: 600; cursor: pointer; }
      .btn-outline { padding: 8px 14px; border-radius: 8px; border: 1px solid var(--ct-surface-border, rgba(255,255,255,0.2)); background: transparent; color: inherit; text-decoration: none; cursor: pointer; }
      .list { display: grid; gap: 10px; }
      .row-card { display: flex; align-items: center; gap: 12px; padding: 10px; border-radius: 10px; background: var(--ct-surface-variant, #14171d); text-decoration: none; color: inherit; }
      .thumb { width: 96px; aspect-ratio: 16 / 9; object-fit: cover; border-radius: 6px; flex-shrink: 0; }
      .meta { flex: 1; min-width: 0; display: grid; gap: 2px; }
      .meta strong { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .error-text { color: #ef5350; margin: 0; }
      .chevron { font-size: 1.4rem; opacity: 0.6; }
    `,
  ],
})
export class CuratedVideosComponent implements OnInit {
  private readonly service = inject(CuratedVideosService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  queryInput = '';
  readonly mediaKind = signal<string>('VIDEO');
  readonly selectedGroupId = signal<string | null>(null);
  readonly groups = signal<VideoGroup[]>([]);
  readonly videos = signal<Video[]>([]);
  readonly searchResults = signal<YoutubeSearchResult[]>([]);
  readonly loading = signal(false);
  readonly searching = signal(false);
  readonly submitting = signal(false);
  readonly error = signal<string | null>(null);

  ngOnInit(): void {
    const kind = this.route.snapshot.queryParamMap.get('kind')?.toUpperCase();
    if (kind === 'SHORT' || kind === 'SONG' || kind === 'VIDEO') {
      this.mediaKind.set(kind);
    }
    void this.loadAll();
  }

  private looksLikeUrlOrId(v: string): boolean {
    const t = v.trim();
    return (
      t.includes('youtube.com') ||
      t.includes('youtu.be') ||
      /^[a-zA-Z0-9_-]{11}$/.test(t)
    );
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
    if (!q) return;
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

  async handleInputSubmit(): Promise<void> {
    const v = this.queryInput.trim();
    if (!v) return;
    if (this.looksLikeUrlOrId(v)) {
      await this.addDirect(v, this.mediaKind());
    } else {
      await this.searchYoutube();
    }
  }

  async addDirect(urlOrId: string, kind: string): Promise<void> {
    this.submitting.set(true);
    this.error.set(null);
    try {
      await this.service.addCuratedVideo({
        urlOrId,
        mediaKind: kind,
        groupId: this.selectedGroupId() ?? undefined,
      });
      this.queryInput = '';
      this.searchResults.set([]);
      await this.loadAll();
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'Failed to add video');
    } finally {
      this.submitting.set(false);
    }
  }
}
