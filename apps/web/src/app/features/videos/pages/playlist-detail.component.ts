import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { map } from 'rxjs';
import { ModalSheetComponent } from '../../../shared/ui/modal-sheet.component';
import { ToastService } from '../../../shared/ui/toast.service';
import { Video } from '../models/video.model';
import { PlaylistService } from '../services/playlist.service';
import { VideoLibraryService } from '../services/video-library.service';

interface RemovedPlaylistTrack {
  playlistId: string;
  playlistTitle: string;
  video: Video;
  index: number;
}

@Component({
  selector: 'app-playlist-detail-page',
  standalone: true,
  imports: [RouterLink, FormsModule, ModalSheetComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="playlist-detail max-width-box">
      @if (!playlist()) {
        <div class="state-card">
          <span class="material-symbols-rounded state-icon" aria-hidden="true">playlist_remove</span>
          <h2>Playlist not found</h2>
          <p class="muted">This playlist may have been deleted or has not synced yet.</p>
          <a class="pill-chip active" routerLink="/playlists">Back to Playlists</a>
        </div>
      } @else {
        @let pl = playlist()!;
        <header class="detail-head">
          <div class="cover-box">
            @if (pl.thumbnailUrl) {
              <img class="cover-img" [src]="pl.thumbnailUrl" [alt]="pl.title" />
            } @else {
              <div class="cover-placeholder" aria-hidden="true">
                <span class="material-symbols-rounded">playlist_play</span>
              </div>
            }
          </div>

          <div class="head-meta">
            <h1 class="font-display">{{ pl.title }}</h1>
            @if (pl.description) {
              <p class="desc">{{ pl.description }}</p>
            }
            <p class="sub" aria-live="polite">
              @if (normalizedQuery()) {
                {{ filteredTracks().length }} of {{ pl.videoCount }}
                {{ pl.videoCount === 1 ? 'video' : 'videos' }}
              } @else {
                {{ pl.videoCount }} {{ pl.videoCount === 1 ? 'video' : 'videos' }}
              }
            </p>

            <div class="head-actions">
              <button
                type="button"
                class="pill-chip active"
                [disabled]="pl.videos.length === 0"
                [attr.aria-label]="'Play all videos in ' + pl.title"
                (click)="playAll()"
              >
                <span class="material-symbols-rounded btn-icon" aria-hidden="true">play_arrow</span>
                Play All
              </button>
              <button
                type="button"
                class="pill-chip"
                [disabled]="pl.videos.length === 0"
                [attr.aria-label]="'Queue all videos in ' + pl.title"
                (click)="queueAll()"
              >
                <span class="material-symbols-rounded btn-icon" aria-hidden="true">queue_music</span>
                Queue All
              </button>
              <button type="button" class="pill-chip" (click)="openEdit()">
                <span class="material-symbols-rounded btn-icon" aria-hidden="true">edit</span>
                Edit
              </button>
              <button
                type="button"
                class="pill-chip danger-outline"
                (click)="deleteConfirmOpen.set(true)"
              >
                <span class="material-symbols-rounded btn-icon" aria-hidden="true">delete</span>
                Delete
              </button>
            </div>
          </div>
        </header>

        @if (recentlyRemoved(); as removed) {
          <div class="undo-banner" role="status" aria-live="polite">
            <span class="undo-text">
              Removed <strong>{{ removed.video.title }}</strong> from {{ removed.playlistTitle }}.
            </span>
            <div class="undo-actions">
              <button type="button" class="pill-chip active undo-btn" (click)="undoRemove()">
                Undo
              </button>
              <button
                type="button"
                class="icon-btn small-btn"
                aria-label="Dismiss undo notice"
                (click)="recentlyRemoved.set(null)"
              >
                <span class="material-symbols-rounded" aria-hidden="true">close</span>
              </button>
            </div>
          </div>
        }

        @if (pl.videos.length > 0) {
          <div class="filter-bar" role="search">
            <span class="material-symbols-rounded search-icon" aria-hidden="true">search</span>
            <input
              type="search"
              class="search-input"
              placeholder="Filter videos in this playlist..."
              aria-label="Filter videos in this playlist"
              [ngModel]="searchQuery()"
              (ngModelChange)="searchQuery.set($event)"
            />
            @if (searchQuery()) {
              <button
                type="button"
                class="icon-btn small-btn"
                aria-label="Clear filter"
                (click)="searchQuery.set('')"
              >
                <span class="material-symbols-rounded" aria-hidden="true">close</span>
              </button>
            }
          </div>
        }

        @if (pl.videos.length === 0) {
          <div class="state-card">
            <span class="material-symbols-rounded state-icon" aria-hidden="true">video_library</span>
            <h2>No videos in this playlist</h2>
            <p class="muted">Use "Save to playlist" on any video to add it here.</p>
            <a class="pill-chip active" routerLink="/feed">Browse Videos</a>
          </div>
        } @else if (filteredTracks().length === 0) {
          <div class="state-card" role="status">
            <span class="material-symbols-rounded state-icon" aria-hidden="true">search_off</span>
            <h2>No matching videos</h2>
            <p class="muted">No videos match "{{ searchQuery().trim() }}".</p>
            <button type="button" class="pill-chip" (click)="searchQuery.set('')">
              Clear filter
            </button>
          </div>
        } @else {
          <div class="track-list" role="list" [attr.aria-label]="'Videos in ' + pl.title">
            @for (entry of filteredTracks(); track entry.video.id) {
              @let video = entry.video;
              @let idx = entry.index;
              <div class="track-row" role="listitem">
                <span class="track-index" aria-hidden="true">{{ idx + 1 }}</span>

                <a
                  class="track-main"
                  [routerLink]="['/watch', video.id]"
                  [queryParams]="{ playlist: pl.id }"
                >
                  <div class="thumb-wrap">
                    <img
                      class="track-thumb"
                      [src]="video.thumbnailUrl"
                      [alt]="video.title"
                      loading="lazy"
                    />
                    @if (video.duration && video.duration !== '0:00') {
                      <span class="dur-badge">{{ video.duration }}</span>
                    }
                  </div>
                  <div class="track-meta">
                    <span class="track-title">{{ video.title }}</span>
                    <span class="track-channel">{{ video.channelTitle }}</span>
                  </div>
                </a>

                <div class="track-controls">
                  <button
                    type="button"
                    class="icon-btn small-btn"
                    [attr.aria-label]="'Move ' + video.title + ' up'"
                    [title]="normalizedQuery() ? 'Clear filter to reorder' : 'Move up'"
                    [disabled]="!!normalizedQuery() || idx === 0"
                    (click)="move(idx, idx - 1)"
                  >
                    <span class="material-symbols-rounded" aria-hidden="true">arrow_upward</span>
                  </button>
                  <button
                    type="button"
                    class="icon-btn small-btn"
                    [attr.aria-label]="'Move ' + video.title + ' down'"
                    [title]="normalizedQuery() ? 'Clear filter to reorder' : 'Move down'"
                    [disabled]="!!normalizedQuery() || idx === pl.videos.length - 1"
                    (click)="move(idx, idx + 1)"
                  >
                    <span class="material-symbols-rounded" aria-hidden="true">arrow_downward</span>
                  </button>
                  <button
                    type="button"
                    class="icon-btn small-btn danger-btn"
                    [attr.aria-label]="'Remove ' + video.title + ' from playlist'"
                    title="Remove from playlist"
                    (click)="removeVideo(video)"
                  >
                    <span class="material-symbols-rounded" aria-hidden="true">close</span>
                  </button>
                </div>
              </div>
            }
          </div>
        }

        @if (editOpen()) {
          <app-modal-sheet title="Edit Playlist" (closed)="editOpen.set(false)">
            <form class="playlist-form" (ngSubmit)="saveEdit()" novalidate>
              <label class="field">
                <span>Title</span>
                <input
                  type="text"
                  class="text-input"
                  [class.input-error]="editError()"
                  name="title"
                  maxlength="120"
                  [attr.aria-invalid]="!!editError()"
                  [attr.aria-describedby]="editError() ? 'edit-playlist-error' : null"
                  [ngModel]="editTitle()"
                  (ngModelChange)="onEditTitleInput($event)"
                  required
                />
              </label>
              @if (editError()) {
                <p id="edit-playlist-error" class="form-error" role="alert">
                  {{ editError() }}
                </p>
              }
              <label class="field">
                <span>Description</span>
                <textarea
                  class="text-input"
                  name="description"
                  rows="3"
                  maxlength="500"
                  [ngModel]="editDescription()"
                  (ngModelChange)="editDescription.set($event)"
                ></textarea>
              </label>
              <div class="modal-actions">
                <button
                  type="button"
                  class="pill-chip"
                  (click)="editOpen.set(false)"
                >
                  Cancel
                </button>
                <button type="submit" class="pill-chip active">Save</button>
              </div>
            </form>
          </app-modal-sheet>
        }

        @if (deleteConfirmOpen()) {
          <app-modal-sheet
            title="Delete Playlist"
            (closed)="deleteConfirmOpen.set(false)"
          >
            <div class="confirm-body">
              <p class="confirm-text">
                Delete <strong>{{ pl.title }}</strong>? This cannot be undone.
              </p>
              <div class="modal-actions">
                <button
                  type="button"
                  class="pill-chip"
                  (click)="deleteConfirmOpen.set(false)"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  class="pill-chip danger-chip"
                  (click)="deletePlaylist()"
                >
                  Delete
                </button>
              </div>
            </div>
          </app-modal-sheet>
        }
      }
    </div>
  `,
  styles: [
    `
      .playlist-detail {
        padding-top: var(--space-4);
        padding-bottom: var(--space-10);
        display: flex;
        flex-direction: column;
        gap: var(--space-5);
      }

      .detail-head {
        display: flex;
        flex-direction: column;
        gap: var(--space-4);
        padding: var(--space-4);
        background-color: var(--surface);
        border: 1px solid var(--surface-border);
        border-radius: var(--radius-lg);
      }

      @media (min-width: 720px) {
        .detail-head {
          flex-direction: row;
          align-items: flex-start;
        }
      }

      .cover-box {
        width: 100%;
        max-width: 300px;
        aspect-ratio: 16 / 9;
        border-radius: var(--radius-md);
        overflow: hidden;
        background-color: var(--surface-variant);
        flex-shrink: 0;
      }

      .cover-img {
        width: 100%;
        height: 100%;
        object-fit: cover;
        display: block;
      }

      .cover-placeholder {
        width: 100%;
        height: 100%;
        display: grid;
        place-items: center;
        color: var(--on-surface-muted);
      }

      .cover-placeholder .material-symbols-rounded {
        font-size: 48px;
      }

      .head-meta {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: var(--space-2);
      }

      .head-meta h1 {
        margin: 0;
        font-size: var(--text-headline-md);
        font-weight: 700;
        line-height: 1.3;
      }

      .desc {
        margin: 0;
        font-size: var(--text-body-md);
        color: var(--on-surface-muted);
        white-space: pre-wrap;
      }

      .sub,
      .muted {
        margin: 0;
        font-size: var(--text-body-sm);
        color: var(--on-surface-muted);
      }

      .head-actions {
        display: flex;
        flex-wrap: wrap;
        gap: var(--space-2);
        margin-top: var(--space-1);
      }

      .head-actions .pill-chip:disabled {
        opacity: 0.45;
        cursor: not-allowed;
      }

      .btn-icon {
        font-size: 18px;
      }

      @media (hover: hover) {
        .danger-outline:hover {
          border-color: var(--error);
          color: var(--error);
        }
      }

      .undo-banner {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: var(--space-3);
        flex-wrap: wrap;
        padding: var(--space-2) var(--space-3);
        border-radius: var(--radius-md);
        background-color: var(--surface);
        border: 1px solid var(--surface-border);
      }

      .undo-text {
        font-size: var(--text-body-sm);
        color: var(--on-surface);
      }

      .undo-actions {
        display: flex;
        align-items: center;
        gap: var(--space-1);
      }

      .undo-btn {
        padding: 4px 12px;
        font-size: var(--text-label-md);
      }

      .filter-bar {
        display: flex;
        align-items: center;
        gap: var(--space-2);
        padding: 0 var(--space-3);
        border-radius: var(--radius-pill);
        background-color: var(--surface);
        border: 1px solid var(--surface-border);
        min-height: var(--control-md);
      }

      .filter-bar:focus-within {
        border-color: var(--accent);
      }

      .search-icon {
        font-size: 20px;
        color: var(--on-surface-muted);
        flex-shrink: 0;
      }

      .search-input {
        flex: 1;
        min-width: 0;
        border: 0;
        background: transparent;
        color: var(--on-surface);
        font-size: var(--text-body-md);
        padding: var(--space-2) 0;
      }

      .search-input:focus:not(:focus-visible) {
        outline: none;
      }

      .track-list {
        display: flex;
        flex-direction: column;
        gap: var(--space-2);
      }

      .track-row {
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 10px;
        background-color: var(--surface);
        border: 1px solid var(--surface-border);
        border-radius: var(--radius-md);
      }

      .track-index {
        width: 24px;
        text-align: center;
        font-size: var(--text-body-sm);
        font-weight: 600;
        color: var(--on-surface-muted);
        flex-shrink: 0;
      }

      .track-main {
        flex: 1;
        min-width: 0;
        display: flex;
        align-items: center;
        gap: var(--space-3);
      }

      .thumb-wrap {
        position: relative;
        width: clamp(96px, 24vw, 152px);
        aspect-ratio: 16 / 9;
        border-radius: var(--radius-sm);
        overflow: hidden;
        background-color: var(--surface-variant);
        flex-shrink: 0;
      }

      .track-thumb {
        width: 100%;
        height: 100%;
        object-fit: cover;
        display: block;
      }

      .dur-badge {
        position: absolute;
        right: var(--space-1);
        bottom: var(--space-1);
        padding: 1px 5px;
        border-radius: var(--radius-xs);
        font-size: 10px;
        font-weight: 600;
        background-color: color-mix(in srgb, var(--scrim) 85%, transparent);
        color: var(--on-scrim);
      }

      .track-meta {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: var(--space-1);
      }

      .track-title {
        font-size: var(--text-body-md);
        font-weight: 600;
        line-height: 1.35;
        color: var(--on-surface);
        display: -webkit-box;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
        overflow: hidden;
      }

      .track-channel {
        font-size: var(--text-label-md);
        color: var(--on-surface-muted);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .track-controls {
        display: flex;
        align-items: center;
        gap: 2px;
        flex-shrink: 0;
      }

      .small-btn {
        width: var(--control-sm);
        height: var(--control-sm);
      }

      .small-btn:disabled {
        opacity: 0.35;
        cursor: not-allowed;
      }

      .small-btn .material-symbols-rounded {
        font-size: 18px;
      }

      @media (hover: hover) {
        .danger-btn:hover {
          color: var(--error);
        }
      }

      .state-card {
        background-color: var(--surface);
        border: 1px solid var(--surface-border);
        border-radius: var(--radius-lg);
        padding: 36px var(--space-6);
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 10px;
        text-align: center;
      }

      .state-icon {
        font-size: 40px;
        color: var(--on-surface-muted);
      }

      .playlist-form,
      .confirm-body {
        display: flex;
        flex-direction: column;
        gap: var(--space-3);
      }

      .field {
        display: flex;
        flex-direction: column;
        gap: 6px;
        font-size: var(--text-body-sm);
        font-weight: 600;
        color: var(--on-surface);
      }

      .text-input {
        width: 100%;
        padding: 10px var(--space-3);
        border-radius: var(--radius-sm);
        border: 1px solid var(--surface-border);
        background-color: var(--bg);
        color: var(--on-surface);
        font-size: var(--text-body-md);
        font-weight: 400;
        resize: vertical;
      }

      .text-input:focus {
        border-color: var(--accent);
      }

      .text-input:focus:not(:focus-visible) {
        outline: none;
      }

      .text-input.input-error {
        border-color: var(--error);
      }

      .form-error {
        margin: -4px 0 0;
        font-size: var(--text-label-md);
        color: var(--error);
      }

      .confirm-text {
        margin: 0;
        font-size: var(--text-body-md);
        color: var(--on-surface);
      }

      .modal-actions {
        display: flex;
        justify-content: flex-end;
        gap: var(--space-2);
      }

      .danger-chip {
        background-color: var(--error);
        border-color: var(--error);
        color: var(--on-error);
      }
    `,
  ],
})
export class PlaylistDetailComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  readonly playlistService = inject(PlaylistService);
  private readonly library = inject(VideoLibraryService);
  private readonly toast = inject(ToastService);

  readonly playlistId = toSignal(
    this.route.paramMap.pipe(map((p) => p.get('id') ?? '')),
    { initialValue: this.route.snapshot.paramMap.get('id') ?? '' },
  );

  readonly playlist = computed(() =>
    this.playlistService.playlistById(this.playlistId()),
  );

  readonly searchQuery = signal<string>('');
  readonly normalizedQuery = computed(() => this.searchQuery().trim().toLowerCase());
  readonly filteredTracks = computed(() => {
    const pl = this.playlist();
    if (!pl) return [];
    const q = this.normalizedQuery();
    return pl.videos
      .map((video, index) => ({ video, index }))
      .filter(
        ({ video }) =>
          !q ||
          video.title.toLowerCase().includes(q) ||
          video.channelTitle.toLowerCase().includes(q),
      );
  });

  readonly editOpen = signal<boolean>(false);
  readonly editTitle = signal<string>('');
  readonly editDescription = signal<string>('');
  readonly editError = signal<string | null>(null);
  readonly deleteConfirmOpen = signal<boolean>(false);
  readonly recentlyRemoved = signal<RemovedPlaylistTrack | null>(null);

  playAll(): void {
    const pl = this.playlist();
    if (!pl || pl.videos.length === 0) return;
    void this.router.navigate(['/watch', pl.videos[0].id], {
      queryParams: { playlist: pl.id },
    });
  }

  queueAll(): void {
    const pl = this.playlist();
    if (!pl || pl.videos.length === 0) return;
    for (const v of pl.videos) {
      this.library.addToQueue(v);
    }
    this.toast.show(
      `Queued ${pl.videos.length} ${pl.videos.length === 1 ? 'video' : 'videos'} from "${pl.title}"`,
      'success',
    );
  }

  openEdit(): void {
    const pl = this.playlist();
    if (!pl) return;
    this.editTitle.set(pl.title);
    this.editDescription.set(pl.description ?? '');
    this.editError.set(null);
    this.editOpen.set(true);
  }

  onEditTitleInput(value: string): void {
    this.editTitle.set(value);
    if (this.editError()) {
      this.editError.set(null);
    }
  }

  saveEdit(): void {
    const pl = this.playlist();
    if (!pl) return;
    const ok = this.playlistService.updatePlaylist(pl.id, {
      title: this.editTitle(),
      description: this.editDescription(),
    });
    if (!ok) {
      this.editError.set('Please enter a valid playlist title.');
      this.toast.show('Please enter a valid playlist title', 'error');
      return;
    }
    this.editOpen.set(false);
    this.editError.set(null);
    this.toast.show('Playlist updated', 'success');
  }

  deletePlaylist(): void {
    const pl = this.playlist();
    if (!pl) return;
    this.playlistService.deletePlaylist(pl.id);
    this.deleteConfirmOpen.set(false);
    this.toast.show(`Deleted "${pl.title}"`, 'info');
    void this.router.navigate(['/playlists']);
  }

  move(fromIndex: number, toIndex: number): void {
    const pl = this.playlist();
    if (!pl || this.normalizedQuery()) return;
    const ok = this.playlistService.reorderVideos(pl.id, fromIndex, toIndex);
    if (ok) {
      this.toast.show('Playlist order updated', 'info');
    }
  }

  removeVideo(video: Video): void {
    const pl = this.playlist();
    if (!pl) return;
    const index = pl.videos.findIndex((v) => v.id === video.id);
    const ok = this.playlistService.removeVideoFromPlaylist(pl.id, video.id);
    if (ok) {
      this.recentlyRemoved.set({
        playlistId: pl.id,
        playlistTitle: pl.title,
        video,
        index: index >= 0 ? index : pl.videos.length,
      });
      this.toast.show(`Removed from ${pl.title}`, 'info');
    }
  }

  undoRemove(): void {
    const removed = this.recentlyRemoved();
    if (!removed) return;
    const ok = this.playlistService.insertVideoAt(
      removed.playlistId,
      removed.video,
      removed.index,
    );
    this.recentlyRemoved.set(null);
    if (ok) {
      this.toast.show(`Restored to ${removed.playlistTitle}`, 'success');
    }
  }
}
