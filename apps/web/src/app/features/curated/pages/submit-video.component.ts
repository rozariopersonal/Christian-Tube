import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { GroupAvatarComponent } from '../../../shared/ui/group-avatar.component';
import {
  CuratedVideosService,
  VideoGroup,
  YoutubeSearchResult,
} from '../services/curated-videos.service';

@Component({
  selector: 'app-submit-video',
  standalone: true,
  imports: [FormsModule, GroupAvatarComponent],
  template: `
    <div class="submit-page max-width-box">
      <header class="page-head">
        <div class="head-left">
          <h1 class="font-display">Submit Video</h1>
          <span class="kind-badge">Default: {{ kindLabel(defaultKind()) }}</span>
        </div>
      </header>

      @if (submitted()) {
        <div class="panel center-panel">
          <span class="material-symbols-rounded ok-icon">check_circle</span>
          <h2>Submission Received</h2>
          <p class="muted">An admin will review your submission before it is published.</p>
          <button type="button" class="btn-primary" (click)="resetForm()">Submit Another</button>
        </div>
      } @else {
        <div class="search-pill-bar">
          <button type="button" class="icon-btn-sm" title="Search" (click)="search()">
            <span class="material-symbols-rounded">search</span>
          </button>
          <input
            type="text"
            [(ngModel)]="youtubeUrl"
            placeholder="Search YouTube or paste URL..."
            (keyup.enter)="search()"
          />
          @if (youtubeUrl) {
            <button type="button" class="icon-btn-sm" title="Clear" (click)="clearSearch()">
              <span class="material-symbols-rounded">close</span>
            </button>
          }
        </div>

        @if (groups().length > 0) {
          <div class="filter-strip">
            <button
              type="button"
              class="chip"
              [class.selected]="selectedGroupId() === null"
              (click)="selectedGroupId.set(null)"
            >
              Any Group
            </button>
            @for (g of groups(); track g.id) {
              <button
                type="button"
                class="chip"
                [class.selected]="selectedGroupId() === g.id"
                (click)="selectedGroupId.set(g.id)"
              >
                <app-group-avatar [iconName]="g.iconName" [iconColor]="g.iconColor" [size]="18" />
                {{ g.name }}
              </button>
            }
          </div>
        }

        @if (error()) {
          <p class="error-text">{{ error() }}</p>
        }

        @if (searching()) {
          <p class="muted center-msg">Searching YouTube...</p>
        } @else if (results().length > 0) {
          <div class="curated-grid">
            @for (r of results(); track r.id) {
              <div class="search-video-card">
                <div class="svc-row" (click)="openDetail(r)">
                  <div class="svc-thumb-wrap">
                    <img [src]="r.thumbnail" [alt]="r.title" class="svc-thumb" />
                    @if (r.duration && r.duration !== '0:00') {
                      <span class="svc-dur">{{ r.duration }}</span>
                    }
                  </div>
                  <div class="svc-meta">
                    <div class="svc-title">{{ r.title }}</div>
                    <div class="svc-channel">{{ r.channelName }}</div>
                  </div>
                </div>
                <div class="svc-actions">
                  <div class="pill-row">
                    <button
                      type="button"
                      class="action-pill"
                      [class.default-hint]="defaultKind() === 'VIDEO'"
                      [disabled]="submitting()"
                      (click)="quickSubmit(r, 'VIDEO')"
                    >
                      <span class="material-symbols-rounded sm">play_circle</span> Submit Video
                    </button>
                    <button
                      type="button"
                      class="action-pill"
                      [class.default-hint]="defaultKind() === 'SHORT'"
                      [disabled]="submitting()"
                      (click)="quickSubmit(r, 'SHORT')"
                    >
                      <span class="material-symbols-rounded sm">bolt</span> Submit Short
                    </button>
                    <button
                      type="button"
                      class="action-pill"
                      [class.default-hint]="defaultKind() === 'SONG'"
                      [disabled]="submitting()"
                      (click)="quickSubmit(r, 'SONG')"
                    >
                      <span class="material-symbols-rounded sm">music_note</span> Submit Song
                    </button>
                  </div>
                  <button type="button" class="icon-btn-sm" title="Play & Suggest Group" (click)="openDetail(r)">
                    <span class="material-symbols-rounded">chevron_right</span>
                  </button>
                </div>
              </div>
            }
          </div>
        } @else {
          <p class="muted center-msg">
            Search YouTube or paste a YouTube URL above to submit a video, short, or song for review.
          </p>
        }
      }
    </div>
  `,
  styles: [
    `
      .submit-page { margin: 0 auto; padding: 16px; display: grid; gap: 12px; }
      .page-head { display: flex; justify-content: space-between; align-items: center; }
      .head-left { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
      .head-left h1 { margin: 0; font-size: 1.35rem; }
      .kind-badge { padding: 4px 10px; border-radius: 16px; font-size: 12px; font-weight: 600; background: rgba(59, 130, 246, 0.14); color: var(--accent, #3B82F6); border: 1px solid rgba(59, 130, 246, 0.4); }
      .search-pill-bar { display: flex; align-items: center; gap: 8px; min-height: 44px; padding: 4px 10px; border-radius: 24px; background: var(--surface-variant); border: 1px solid var(--surface-border); }
      .search-pill-bar input { flex: 1; border: none; background: transparent; color: var(--on-surface); outline: none; font-size: 14px; min-width: 0; }
      .filter-strip { display: flex; flex-wrap: nowrap; overflow-x: auto; gap: 8px; padding-bottom: 10px; border-bottom: 1px solid var(--surface-border); }
      .chip { display: inline-flex; align-items: center; gap: 6px; height: 34px; padding: 0 12px; border-radius: 8px; border: 1px solid transparent; background: var(--surface-variant); color: var(--on-surface); font-size: 13px; font-weight: 500; cursor: pointer; white-space: nowrap; }
      .chip.selected { background: var(--accent, #3B82F6); color: #fff; font-weight: 600; }
      .curated-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(320px, 1fr)); gap: 10px; }
      .search-video-card { background: var(--surface); border: 1px solid var(--surface-border); border-radius: 12px; overflow: hidden; display: flex; flex-direction: column; }
      .svc-row { display: flex; gap: 12px; padding: 10px; cursor: pointer; align-items: flex-start; }
      .svc-thumb-wrap { position: relative; width: 132px; aspect-ratio: 16 / 9; border-radius: 8px; overflow: hidden; flex-shrink: 0; background: #000; }
      .svc-thumb { width: 100%; height: 100%; object-fit: cover; }
      .svc-dur { position: absolute; right: 5px; bottom: 5px; padding: 2px 5px; border-radius: 4px; background: rgba(0, 0, 0, 0.78); color: #fff; font-size: 10px; font-weight: 600; }
      .svc-meta { flex: 1; min-width: 0; display: grid; gap: 4px; }
      .svc-title { font-weight: 600; font-size: 14px; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
      .svc-channel { font-size: 12px; color: var(--on-surface-muted); }
      .svc-actions { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 6px 8px 8px 10px; border-top: 1px solid var(--surface-border); }
      .pill-row { display: flex; flex-wrap: wrap; gap: 6px; }
      .action-pill { display: inline-flex; align-items: center; gap: 4px; padding: 5px 10px; border-radius: 18px; border: 1px solid transparent; background: var(--surface-variant); color: var(--on-surface); font-size: 12px; font-weight: 600; cursor: pointer; }
      .action-pill.default-hint { border-color: rgba(59, 130, 246, 0.45); color: var(--accent, #3B82F6); }
      .icon-btn-sm { background: transparent; border: none; color: var(--on-surface-muted); cursor: pointer; display: inline-flex; align-items: center; justify-content: center; padding: 6px; border-radius: 50%; }
      .material-symbols-rounded.sm { font-size: 16px; }
      .panel.center-panel { background: var(--surface); border: 1px solid var(--surface-border); border-radius: 14px; padding: 28px; display: grid; justify-items: center; gap: 10px; text-align: center; }
      .ok-icon { font-size: 48px; color: var(--accent, #3B82F6); }
      .btn-primary { padding: 10px 18px; border-radius: 8px; border: none; background: var(--accent, #3B82F6); color: #fff; font-weight: 600; cursor: pointer; }
      .muted { color: var(--on-surface-muted); font-size: 13px; }
      .center-msg { text-align: center; padding: 28px 16px; }
      .error-text { color: #ef5350; margin: 0; }
    `,
  ],
})
export class SubmitVideoComponent implements OnInit {
  private readonly service = inject(CuratedVideosService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  youtubeUrl = '';
  readonly defaultKind = signal<string>('VIDEO');
  readonly selectedGroupId = signal<string | null>(null);
  readonly groups = signal<VideoGroup[]>([]);
  readonly results = signal<YoutubeSearchResult[]>([]);
  readonly searching = signal(false);
  readonly submitting = signal(false);
  readonly submitted = signal(false);
  readonly error = signal<string | null>(null);

  ngOnInit(): void {
    const kind = this.route.snapshot.queryParamMap.get('kind')?.toUpperCase();
    if (kind === 'SHORT' || kind === 'SONG' || kind === 'VIDEO') {
      this.defaultKind.set(kind);
    }
    void this.service.fetchPublicGroups().then((g) => this.groups.set(g));
  }

  kindLabel(k: string): string {
    if (k === 'SHORT') return 'Short';
    if (k === 'SONG') return 'Song';
    return 'Video';
  }

  clearSearch(): void {
    this.youtubeUrl = '';
    this.results.set([]);
  }

  async search(): Promise<void> {
    if (!this.youtubeUrl.trim()) {
      this.results.set([]);
      return;
    }
    this.searching.set(true);
    this.error.set(null);
    try {
      this.results.set(await this.service.searchYoutube(this.youtubeUrl));
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'Search failed');
    } finally {
      this.searching.set(false);
    }
  }

  async quickSubmit(r: YoutubeSearchResult, kind: string): Promise<void> {
    this.submitting.set(true);
    this.error.set(null);
    try {
      await this.service.submitVideoRequest({
        videoUrl: r.url ?? `https://www.youtube.com/watch?v=${r.id}`,
        youtubeVideoId: r.id,
        title: r.title,
        thumbnail: r.thumbnail,
        channelName: r.channelName,
        duration: r.duration,
        requestedKind: kind,
        groupId: this.selectedGroupId() ?? undefined,
      });
      this.submitted.set(true);
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'Submission failed');
    } finally {
      this.submitting.set(false);
    }
  }

  openDetail(r: YoutubeSearchResult): void {
    void this.router.navigate(['/curated-videos', r.id], {
      queryParams: { mode: 'submit', kind: this.defaultKind() },
      state: {
        mode: 'submit',
        searchResult: r,
        initialKind: this.defaultKind(),
        initialGroupId: this.selectedGroupId(),
      },
    });
  }

  resetForm(): void {
    this.youtubeUrl = '';
    this.results.set([]);
    this.submitted.set(false);
    this.error.set(null);
  }
}
