import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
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
    <div class="submit-page">
      <h1>Submit Video</h1>
      <p class="muted">Suggest an individual YouTube video, short, or song for admin review.</p>

      @if (submitted()) {
        <div class="panel">
          <h2>Submission Received</h2>
          <p class="muted">An admin will review your submission before it is published.</p>
          <button type="button" class="btn-primary" (click)="resetForm()">Submit Another</button>
        </div>
      } @else {
        <div class="panel">
          <div class="input-row">
            <input
              type="text"
              [(ngModel)]="youtubeUrl"
              placeholder="Search YouTube or paste URL..."
            />
            <button type="button" class="btn-outline" (click)="search()" [disabled]="searching()">
              {{ searching() ? 'Searching...' : 'Search' }}
            </button>
          </div>

          @if (results().length > 0) {
            <div class="list">
              @for (r of results(); track r.id) {
                <button type="button" class="row-card" (click)="pickResult(r)">
                  <img [src]="r.thumbnail" [alt]="r.title" class="thumb" />
                  <div class="meta">
                    <strong>{{ r.title }}</strong>
                    <span class="muted">{{ r.channelName }}</span>
                  </div>
                </button>
              }
            </div>
          }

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
              [class.active]="!suggestNew() && selectedGroupId() === null"
              (click)="suggestNew.set(false); selectedGroupId.set(null)"
            >
              None
            </button>
            @for (g of groups(); track g.id) {
              <button
                type="button"
                class="chip"
                [class.active]="!suggestNew() && selectedGroupId() === g.id"
                (click)="suggestNew.set(false); selectedGroupId.set(g.id)"
              >
                <app-group-avatar [iconName]="g.iconName" [iconColor]="g.iconColor" [size]="18" />
                {{ g.name }}
              </button>
            }
            <button
              type="button"
              class="chip"
              [class.active]="suggestNew()"
              (click)="suggestNew.set(true); selectedGroupId.set(null)"
            >
              Suggest New
            </button>
          </div>

          @if (suggestNew()) {
            <input
              type="text"
              [(ngModel)]="suggestedGroupName"
              placeholder="Suggested group name"
            />
          }

          <textarea
            [(ngModel)]="note"
            rows="2"
            placeholder="Note for admin (optional)"
          ></textarea>

          @if (error()) {
            <p class="error-text">{{ error() }}</p>
          }

          <button type="button" class="btn-primary" (click)="submit()" [disabled]="submitting()">
            {{ submitting() ? 'Submitting...' : 'Submit' }}
          </button>
        </div>
      }
    </div>
  `,
  styles: [
    `
      .submit-page { max-width: 720px; margin: 0 auto; padding: 20px 16px; display: grid; gap: 14px; }
      .muted { color: var(--ct-on-surface-muted, #9aa0a6); font-size: 0.9rem; }
      .panel { background: var(--ct-surface, #1a1d24); border: 1px solid var(--ct-surface-border, rgba(255,255,255,0.1)); border-radius: 12px; padding: 16px; display: grid; gap: 12px; }
      .input-row { display: flex; gap: 8px; }
      input, textarea { width: 100%; padding: 10px 12px; border-radius: 8px; border: 1px solid var(--ct-surface-border, rgba(255,255,255,0.14)); background: var(--ct-surface-variant, #111318); color: inherit; }
      .chips-row { display: flex; flex-wrap: wrap; gap: 8px; }
      .chip { display: inline-flex; align-items: center; gap: 6px; padding: 6px 12px; border-radius: 999px; border: 1px solid var(--ct-surface-border, rgba(255,255,255,0.14)); background: transparent; color: inherit; cursor: pointer; }
      .chip.active { background: var(--ct-accent, #ff8a3d); color: #111; border-color: transparent; font-weight: 600; }
      .btn-primary { padding: 10px 16px; border-radius: 8px; border: none; background: var(--ct-accent, #ff8a3d); color: #111; font-weight: 600; cursor: pointer; }
      .btn-outline { padding: 8px 14px; border-radius: 8px; border: 1px solid var(--ct-surface-border, rgba(255,255,255,0.2)); background: transparent; color: inherit; cursor: pointer; }
      .list { display: grid; gap: 8px; }
      .row-card { display: flex; align-items: center; gap: 10px; padding: 8px; border-radius: 8px; border: none; background: var(--ct-surface-variant, #14171d); color: inherit; text-align: left; cursor: pointer; }
      .thumb { width: 72px; aspect-ratio: 16/9; object-fit: cover; border-radius: 6px; }
      .meta { display: grid; gap: 2px; min-width: 0; }
      .error-text { color: #ef5350; margin: 0; }
    `,
  ],
})
export class SubmitVideoComponent implements OnInit {
  private readonly service = inject(CuratedVideosService);
  private readonly route = inject(ActivatedRoute);

  youtubeUrl = '';
  suggestedGroupName = '';
  note = '';

  readonly mediaKind = signal<string>('VIDEO');
  readonly selectedGroupId = signal<string | null>(null);
  readonly suggestNew = signal(false);
  readonly groups = signal<VideoGroup[]>([]);
  readonly results = signal<YoutubeSearchResult[]>([]);
  readonly searching = signal(false);
  readonly submitting = signal(false);
  readonly submitted = signal(false);
  readonly error = signal<string | null>(null);

  ngOnInit(): void {
    const kind = this.route.snapshot.queryParamMap.get('kind')?.toUpperCase();
    if (kind === 'SHORT' || kind === 'SONG' || kind === 'VIDEO') {
      this.mediaKind.set(kind);
    }
    void this.service.fetchPublicGroups().then((list) => this.groups.set(list));
  }

  async search(): Promise<void> {
    const q = this.youtubeUrl.trim();
    if (!q) return;
    this.searching.set(true);
    try {
      this.results.set((await this.service.searchYoutube(q, 5)).slice(0, 5));
    } finally {
      this.searching.set(false);
    }
  }

  pickResult(r: YoutubeSearchResult): void {
    this.youtubeUrl = r.url || `https://www.youtube.com/watch?v=${r.id}`;
    if (r.isShort) this.mediaKind.set('SHORT');
    this.results.set([]);
  }

  async submit(): Promise<void> {
    if (!this.youtubeUrl.trim()) return;
    this.submitting.set(true);
    this.error.set(null);
    try {
      await this.service.submitVideoRequest({
        youtubeUrl: this.youtubeUrl.trim(),
        mediaKind: this.mediaKind(),
        groupId: this.suggestNew() ? undefined : (this.selectedGroupId() ?? undefined),
        suggestedGroupName: this.suggestNew()
          ? this.suggestedGroupName.trim()
          : undefined,
        note: this.note.trim() || undefined,
      });
      this.submitted.set(true);
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'Submission failed');
    } finally {
      this.submitting.set(false);
    }
  }

  resetForm(): void {
    this.youtubeUrl = '';
    this.suggestedGroupName = '';
    this.note = '';
    this.submitted.set(false);
  }
}
