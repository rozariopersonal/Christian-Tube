import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { ModalSheetComponent } from '../../../shared/ui/modal-sheet.component';
import { ToastService } from '../../../shared/ui/toast.service';
import { UserPlaylist } from '../models/playlist.model';
import { PlaylistService } from '../services/playlist.service';
import { VideoLibraryService } from '../services/video-library.service';

@Component({
  selector: 'app-playlists-page',
  standalone: true,
  imports: [RouterLink, FormsModule, ModalSheetComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="playlists-page max-width-box max-width-box--standard">
      <header class="page-head">
        <div>
          <h1 class="font-display">Playlists</h1>
          <p class="sub" aria-live="polite">
            @if (normalizedQuery()) {
              {{ filteredPlaylists().length }} of {{ playlistService.playlists().length }}
              {{ playlistService.playlists().length === 1 ? 'playlist' : 'playlists' }}
            } @else {
              {{ playlistService.playlists().length }}
              {{ playlistService.playlists().length === 1 ? 'playlist' : 'playlists' }}
            }
          </p>
        </div>
        <button
          type="button"
          class="pill-chip active"
          (click)="openCreate()"
        >
          <span class="material-symbols-rounded btn-icon" aria-hidden="true">add</span>
          New Playlist
        </button>
      </header>

      @if (recentlyDeleted(); as deleted) {
        <div class="undo-banner" role="status" aria-live="polite">
          <span class="undo-text">
            Deleted <strong>{{ deleted.title }}</strong>.
          </span>
          <div class="undo-actions">
            <button type="button" class="pill-chip active undo-btn" (click)="undoDelete()">
              Undo
            </button>
            <button
              type="button"
              class="icon-btn small-btn"
              aria-label="Dismiss undo notice"
              (click)="recentlyDeleted.set(null)"
            >
              <span class="material-symbols-rounded" aria-hidden="true">close</span>
            </button>
          </div>
        </div>
      }

      @if (playlistService.playlists().length > 0) {
        <div class="filter-bar" role="search">
          <span class="material-symbols-rounded search-icon" aria-hidden="true">search</span>
          <input
            type="search"
            class="search-input"
            placeholder="Filter playlists..."
            aria-label="Filter playlists"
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

      @if (playlistService.playlists().length === 0) {
        <div class="state-card">
          <span class="material-symbols-rounded state-icon" aria-hidden="true">playlist_play</span>
          <h2>No playlists yet</h2>
          <p class="muted">
            Organize sermons and teachings into personal playlists synced across your devices.
          </p>
          <button type="button" class="pill-chip active" (click)="openCreate()">
            <span class="material-symbols-rounded btn-icon" aria-hidden="true">add</span>
            New Playlist
          </button>
        </div>
      } @else if (filteredPlaylists().length === 0) {
        <div class="state-card" role="status">
          <span class="material-symbols-rounded state-icon" aria-hidden="true">search_off</span>
          <h2>No matching playlists</h2>
          <p class="muted">No playlists match "{{ searchQuery().trim() }}".</p>
          <button type="button" class="pill-chip" (click)="searchQuery.set('')">
            Clear filter
          </button>
        </div>
      } @else {
        <div class="playlist-grid" role="list" aria-label="Playlists">
          @for (pl of filteredPlaylists(); track pl.id) {
            <article class="playlist-card" role="listitem">
              <a
                class="cover-link"
                [routerLink]="['/playlists', pl.id]"
                [attr.aria-label]="'Open playlist ' + pl.title"
              >
                @if (pl.thumbnailUrl) {
                  <img class="cover-img" [src]="pl.thumbnailUrl" [alt]="pl.title" loading="lazy" />
                } @else {
                  <div class="cover-placeholder" aria-hidden="true">
                    <span class="material-symbols-rounded">playlist_play</span>
                  </div>
                }
                <span class="count-badge" [attr.aria-label]="pl.videoCount + (pl.videoCount === 1 ? ' video' : ' videos')">
                  <span class="material-symbols-rounded" aria-hidden="true">playlist_play</span>
                  {{ pl.videoCount }}
                </span>
              </a>

              <div class="card-body">
                <a class="card-title" [routerLink]="['/playlists', pl.id]">
                  {{ pl.title }}
                </a>
                @if (pl.description) {
                  <p class="card-desc">{{ pl.description }}</p>
                }
                <div class="card-actions">
                  <button
                    type="button"
                    class="pill-chip active"
                    [disabled]="pl.videos.length === 0"
                    [attr.aria-label]="'Play all videos in ' + pl.title"
                    (click)="playAll(pl)"
                  >
                    <span class="material-symbols-rounded btn-icon" aria-hidden="true">play_arrow</span>
                    Play All
                  </button>
                  <button
                    type="button"
                    class="icon-btn small-btn"
                    [disabled]="pl.videos.length === 0"
                    [attr.aria-label]="'Queue all videos in ' + pl.title"
                    title="Queue all"
                    (click)="queueAll(pl)"
                  >
                    <span class="material-symbols-rounded" aria-hidden="true">queue_music</span>
                  </button>
                  <button
                    type="button"
                    class="icon-btn small-btn"
                    [attr.aria-label]="'Edit playlist ' + pl.title"
                    title="Edit playlist"
                    (click)="openEdit(pl)"
                  >
                    <span class="material-symbols-rounded" aria-hidden="true">edit</span>
                  </button>
                  <button
                    type="button"
                    class="icon-btn small-btn danger-btn"
                    [attr.aria-label]="'Delete playlist ' + pl.title"
                    title="Delete playlist"
                    (click)="confirmDelete(pl)"
                  >
                    <span class="material-symbols-rounded" aria-hidden="true">delete</span>
                  </button>
                </div>
              </div>
            </article>
          }
        </div>
      }

      @if (formOpen()) {
        <app-modal-sheet
          [title]="editingPlaylist() ? 'Edit Playlist' : 'New Playlist'"
          (closed)="closeForm()"
        >
          <form class="playlist-form" (ngSubmit)="submitForm()" novalidate>
            <label class="field">
              <span>Title</span>
              <input
                type="text"
                class="text-input"
                [class.input-error]="formError()"
                name="title"
                placeholder="Playlist title"
                maxlength="120"
                [attr.aria-invalid]="!!formError()"
                [attr.aria-describedby]="formError() ? 'playlist-form-error' : null"
                [ngModel]="formTitle()"
                (ngModelChange)="onTitleInput($event)"
                required
              />
            </label>
            @if (formError()) {
              <p id="playlist-form-error" class="form-error" role="alert">
                {{ formError() }}
              </p>
            }
            <label class="field">
              <span>Description</span>
              <textarea
                class="text-input"
                name="description"
                rows="3"
                placeholder="Optional description"
                maxlength="500"
                [ngModel]="formDescription()"
                (ngModelChange)="formDescription.set($event)"
              ></textarea>
            </label>
            <div class="modal-actions">
              <button type="button" class="pill-chip" (click)="closeForm()">
                Cancel
              </button>
              <button type="submit" class="pill-chip active">
                {{ editingPlaylist() ? 'Save' : 'Create' }}
              </button>
            </div>
          </form>
        </app-modal-sheet>
      }

      @if (deletingPlaylist(); as target) {
        <app-modal-sheet title="Delete Playlist" (closed)="deletingPlaylist.set(null)">
          <div class="confirm-body">
            <p class="confirm-text">
              Delete <strong>{{ target.title }}</strong>? This removes the playlist but keeps all videos on the platform.
            </p>
            <div class="modal-actions">
              <button
                type="button"
                class="pill-chip"
                (click)="deletingPlaylist.set(null)"
              >
                Cancel
              </button>
              <button
                type="button"
                class="pill-chip danger-chip"
                (click)="executeDelete()"
              >
                Delete
              </button>
            </div>
          </div>
        </app-modal-sheet>
      }
    </div>
  `,
  styles: [
    `
      .playlists-page {
        padding-top: var(--space-4);
        padding-bottom: var(--space-10);
      }

      .page-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: var(--space-3);
        flex-wrap: wrap;
        margin-bottom: var(--space-4);
      }

      .page-head h1 {
        margin: 0;
        font-size: var(--text-headline-md);
        font-weight: 700;
      }

      .sub,
      .muted {
        margin: 2px 0 0;
        font-size: var(--text-body-sm);
        color: var(--on-surface-muted);
      }

      .btn-icon {
        font-size: 18px;
      }

      .undo-banner {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: var(--space-3);
        flex-wrap: wrap;
        padding: var(--space-2) var(--space-3);
        margin-bottom: var(--space-4);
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
        margin-bottom: var(--space-4);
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

      .playlist-grid {
        display: grid;
        gap: 18px var(--space-4);
        grid-template-columns: 1fr;
      }

      @media (min-width: 600px) {
        .playlist-grid {
          grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
        }
      }

      .playlist-card {
        display: flex;
        flex-direction: column;
        background-color: var(--surface);
        border: 1px solid var(--surface-border);
        border-radius: var(--radius-md);
        overflow: hidden;
      }

      .cover-link {
        position: relative;
        width: 100%;
        aspect-ratio: 16 / 9;
        background-color: var(--surface-variant);
        display: block;
        overflow: hidden;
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
        font-size: 42px;
      }

      .count-badge {
        position: absolute;
        right: var(--space-2);
        bottom: var(--space-2);
        display: inline-flex;
        align-items: center;
        gap: var(--space-1);
        padding: 3px var(--space-2);
        border-radius: var(--radius-xs);
        background-color: color-mix(in srgb, var(--scrim) 82%, transparent);
        color: var(--on-scrim);
        font-size: var(--text-label-md);
        font-weight: 600;
      }

      .count-badge .material-symbols-rounded {
        font-size: 16px;
      }

      .card-body {
        padding: var(--space-3) 14px 14px;
        display: flex;
        flex-direction: column;
        gap: var(--space-2);
        flex: 1;
      }

      .card-title {
        font-size: 15px;
        font-weight: 700;
        line-height: 1.3;
        color: var(--on-surface);
        display: -webkit-box;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
        overflow: hidden;
      }

      .card-desc {
        margin: 0;
        font-size: var(--text-label-md);
        color: var(--on-surface-muted);
        display: -webkit-box;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
        overflow: hidden;
      }

      .card-actions {
        margin-top: auto;
        padding-top: var(--space-1);
        display: flex;
        align-items: center;
        gap: 6px;
        flex-wrap: wrap;
      }

      .card-actions .pill-chip:disabled,
      .card-actions .icon-btn:disabled {
        opacity: 0.45;
        cursor: not-allowed;
      }

      .small-btn {
        width: 34px;
        height: 34px;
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
        line-height: 1.5;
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
export class PlaylistsComponent {
  readonly playlistService = inject(PlaylistService);
  private readonly library = inject(VideoLibraryService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);

  readonly searchQuery = signal<string>('');
  readonly normalizedQuery = computed(() => this.searchQuery().trim().toLowerCase());
  readonly filteredPlaylists = computed(() => {
    const q = this.normalizedQuery();
    const list = this.playlistService.playlists();
    if (!q) return list;
    return list.filter(
      (pl) =>
        pl.title.toLowerCase().includes(q) ||
        (pl.description?.toLowerCase().includes(q) ?? false),
    );
  });

  readonly formOpen = signal<boolean>(false);
  readonly editingPlaylist = signal<UserPlaylist | null>(null);
  readonly deletingPlaylist = signal<UserPlaylist | null>(null);
  readonly recentlyDeleted = signal<UserPlaylist | null>(null);
  readonly formTitle = signal<string>('');
  readonly formDescription = signal<string>('');
  readonly formError = signal<string | null>(null);

  openCreate(): void {
    this.editingPlaylist.set(null);
    this.formTitle.set('');
    this.formDescription.set('');
    this.formError.set(null);
    this.formOpen.set(true);
  }

  openEdit(playlist: UserPlaylist): void {
    this.editingPlaylist.set(playlist);
    this.formTitle.set(playlist.title);
    this.formDescription.set(playlist.description ?? '');
    this.formError.set(null);
    this.formOpen.set(true);
  }

  closeForm(): void {
    this.formOpen.set(false);
    this.editingPlaylist.set(null);
    this.formTitle.set('');
    this.formDescription.set('');
    this.formError.set(null);
  }

  onTitleInput(value: string): void {
    this.formTitle.set(value);
    if (this.formError()) {
      this.formError.set(null);
    }
  }

  submitForm(): void {
    const editing = this.editingPlaylist();
    if (editing) {
      const ok = this.playlistService.updatePlaylist(editing.id, {
        title: this.formTitle(),
        description: this.formDescription(),
      });
      if (!ok) {
        this.formError.set('Please enter a valid playlist title.');
        this.toast.show('Please enter a valid playlist title', 'error');
        return;
      }
      this.toast.show('Playlist updated', 'success');
      this.closeForm();
      return;
    }

    const created = this.playlistService.createPlaylist(
      this.formTitle(),
      this.formDescription(),
    );
    if (!created) {
      this.formError.set('Please enter a valid playlist title.');
      this.toast.show('Please enter a valid playlist title', 'error');
      return;
    }
    this.toast.show(`Created "${created.title}"`, 'success');
    this.closeForm();
  }

  confirmDelete(playlist: UserPlaylist): void {
    this.deletingPlaylist.set(playlist);
  }

  executeDelete(): void {
    const target = this.deletingPlaylist();
    if (!target) return;
    this.playlistService.deletePlaylist(target.id);
    this.deletingPlaylist.set(null);
    this.recentlyDeleted.set(target);
    this.toast.show(`Deleted "${target.title}"`, 'info');
  }

  undoDelete(): void {
    const deleted = this.recentlyDeleted();
    if (!deleted) return;
    const ok = this.playlistService.restorePlaylist(deleted);
    this.recentlyDeleted.set(null);
    if (ok) {
      this.toast.show(`Restored "${deleted.title}"`, 'success');
    }
  }

  playAll(playlist: UserPlaylist): void {
    if (playlist.videos.length === 0) return;
    void this.router.navigate(['/watch', playlist.videos[0].id], {
      queryParams: { playlist: playlist.id },
    });
  }

  queueAll(playlist: UserPlaylist): void {
    if (playlist.videos.length === 0) return;
    for (const v of playlist.videos) {
      this.library.addToQueue(v);
    }
    this.toast.show(
      `Queued ${playlist.videos.length} ${playlist.videos.length === 1 ? 'video' : 'videos'} from "${playlist.title}"`,
      'success',
    );
  }
}
