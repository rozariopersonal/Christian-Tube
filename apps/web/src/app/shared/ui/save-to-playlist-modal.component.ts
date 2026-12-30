import {
  ChangeDetectionStrategy,
  Component,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { UserPlaylist } from '../../features/videos/models/playlist.model';
import { Video } from '../../features/videos/models/video.model';
import { PlaylistService } from '../../features/videos/services/playlist.service';
import { VideoLibraryService } from '../../features/videos/services/video-library.service';
import { CaModalSheetComponent } from './feedback/ca-modal-sheet.component';
import { CaButtonComponent } from './primitives/ca-button.component';
import { SaveToPlaylistModalService } from './save-to-playlist-modal.service';
import { CaToastService } from './feedback/ca-toast.service';

@Component({
  selector: 'app-save-to-playlist-modal',
  standalone: true,
  imports: [FormsModule, CaModalSheetComponent, CaButtonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (modal.activeVideo(); as video) {
      <ca-modal-sheet [open]="true" title="Save video to..." (closed)="close()">
        <div class="save-body">
          <p class="video-caption">{{ video.title }}</p>

          <div class="checklist" role="group" aria-label="Playlists">
            <label class="check-row">
              <input
                type="checkbox"
                [checked]="library.isWatchLater(video.id)"
                (change)="toggleWatchLater(video)"
              />
              <span class="material-symbols-rounded row-icon" aria-hidden="true">watch_later</span>
              <span class="row-label">Watch Later</span>
              <span class="row-count">{{ library.watchLater().length }}</span>
            </label>

            @for (pl of playlistService.playlists(); track pl.id) {
              <label class="check-row">
                <input
                  type="checkbox"
                  [checked]="containsVideo(pl, video.id)"
                  (change)="togglePlaylist(pl, video)"
                />
                <span class="material-symbols-rounded row-icon" aria-hidden="true">playlist_play</span>
                <span class="row-label">{{ pl.title }}</span>
                <span class="row-count">{{ pl.videoCount }}</span>
              </label>
            } @empty {
              <p class="empty-hint">No custom playlists yet. Create one below.</p>
            }
          </div>

          <div class="create-section">
            @if (!creating()) {
              <button
                type="button"
                class="new-playlist-btn"
                (click)="creating.set(true)"
              >
                <span class="material-symbols-rounded" aria-hidden="true">add</span>
                New Playlist
              </button>
            } @else {
              <form class="create-form" (ngSubmit)="createAndAdd(video)">
                <input
                  type="text"
                  class="text-input"
                  name="title"
                  aria-label="Playlist title"
                  placeholder="Playlist title"
                  maxlength="120"
                  [ngModel]="newTitle()"
                  (ngModelChange)="newTitle.set($event)"
                  required
                />
                <input
                  type="text"
                  class="text-input"
                  name="description"
                  aria-label="Description (optional)"
                  placeholder="Description (optional)"
                  maxlength="500"
                  [ngModel]="newDescription()"
                  (ngModelChange)="newDescription.set($event)"
                />
                <div class="form-actions">
                  <ca-button
                    variant="outlined"
                    size="sm"
                    (clicked)="cancelCreate()"
                  >
                    Cancel
                  </ca-button>
                  <ca-button type="submit" variant="filled" size="sm">
                    Create &amp; Add
                  </ca-button>
                </div>
              </form>
            }
          </div>
        </div>
      </ca-modal-sheet>
    }
  `,
  styles: [
    `
      .save-body {
        display: flex;
        flex-direction: column;
        gap: var(--space-3);
        min-width: 0;
      }

      .video-caption {
        margin: 0;
        font-size: var(--text-body-sm);
        color: var(--on-surface-muted);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .checklist {
        display: flex;
        flex-direction: column;
        gap: var(--space-1);
        max-height: 45dvh;
        overflow-y: auto;
      }

      .check-row {
        display: flex;
        align-items: center;
        gap: var(--space-2);
        min-height: var(--touch-desktop);
        padding: var(--space-2);
        border-radius: var(--radius-sm);
        cursor: pointer;
        user-select: none;
        min-width: 0;
        transition: background-color var(--dur-fast) var(--ease-standard);
      }

      @media (hover: hover) {
        .check-row:hover {
          background-color: var(--surface-hover);
        }
      }

      .check-row:active {
        background-color: var(--surface-variant);
      }

      .empty-hint {
        margin: var(--space-1) var(--space-2) 0;
        font-size: var(--text-body-sm);
        color: var(--on-surface-muted);
      }

      .check-row:has(input[type='checkbox']:focus-visible) {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: -2px;
      }

      .check-row input[type='checkbox'] {
        width: 18px;
        height: 18px;
        accent-color: var(--accent);
        flex-shrink: 0;
        cursor: pointer;
      }

      .check-row input[type='checkbox']:focus-visible {
        outline: none;
      }

      .row-icon {
        font-size: var(--icon-md);
        color: var(--on-surface-muted);
        flex-shrink: 0;
      }

      .row-label {
        flex: 1;
        min-width: 0;
        font-size: var(--text-body-md);
        font-weight: 500;
        color: var(--on-surface);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .row-count {
        font-size: var(--text-label-md);
        color: var(--on-surface-muted);
        flex-shrink: 0;
      }

      .create-section {
        border-top: var(--border-hairline) solid var(--surface-border);
        padding-top: var(--space-3);
      }

      .new-playlist-btn {
        display: inline-flex;
        align-items: center;
        gap: var(--space-2);
        min-height: var(--touch-desktop);
        padding: var(--space-2) var(--space-3);
        border: none;
        border-radius: var(--radius-sm);
        background: transparent;
        color: var(--accent-text);
        font-size: var(--text-label-lg);
        font-weight: 600;
        cursor: pointer;
        transition: background-color var(--dur-fast) var(--ease-standard);
      }

      @media (hover: hover) {
        .new-playlist-btn:hover {
          background-color: var(--accent-soft);
        }
      }

      .new-playlist-btn:active {
        background-color: var(--surface-hover);
      }

      .new-playlist-btn:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      .create-form {
        display: flex;
        flex-direction: column;
        gap: var(--space-2);
      }

      .text-input {
        width: 100%;
        box-sizing: border-box;
        padding: var(--space-2) var(--space-3);
        min-height: var(--control-md);
        border-radius: var(--radius-sm);
        border: var(--border-hairline) solid var(--surface-border);
        background-color: var(--surface-variant);
        color: var(--on-surface);
        font: inherit;
        font-size: var(--text-body-md);
        transition: border-color var(--dur-fast) var(--ease-standard);
      }

      .text-input::placeholder {
        color: var(--on-surface-muted);
      }

      .text-input:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 1px;
        border-color: var(--accent);
      }

      .form-actions {
        display: flex;
        flex-wrap: wrap;
        justify-content: flex-end;
        gap: var(--space-2);
      }

      .form-actions .pill-chip:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      .form-actions .pill-chip:active {
        opacity: 0.9;
      }

      @media (pointer: coarse) {
        .check-row,
        .new-playlist-btn,
        .form-actions .pill-chip {
          min-height: var(--touch-min);
        }
      }
    `,
  ],
})
export class SaveToPlaylistModalComponent {
  readonly modal = inject(SaveToPlaylistModalService);
  readonly library = inject(VideoLibraryService);
  readonly playlistService = inject(PlaylistService);
  private readonly toast = inject(CaToastService);

  readonly creating = signal<boolean>(false);
  readonly newTitle = signal<string>('');
  readonly newDescription = signal<string>('');

  containsVideo(playlist: UserPlaylist, videoId: string): boolean {
    return playlist.videos.some((v) => v.id === videoId);
  }

  toggleWatchLater(video: Video): void {
    const added = this.library.toggleWatchLater(video);
    this.toast.show(
      added ? 'Saved to Watch Later' : 'Removed from Watch Later',
      'success',
    );
  }

  togglePlaylist(playlist: UserPlaylist, video: Video): void {
    if (this.containsVideo(playlist, video.id)) {
      const ok = this.playlistService.removeVideoFromPlaylist(
        playlist.id,
        video.id,
      );
      if (ok) {
        this.toast.show(`Removed from ${playlist.title}`, 'info');
      }
    } else {
      const ok = this.playlistService.addVideoToPlaylist(playlist.id, video);
      if (ok) {
        this.toast.show(`Added to ${playlist.title}`, 'success');
      }
    }
  }

  createAndAdd(video: Video): void {
    const created = this.playlistService.createPlaylist(
      this.newTitle(),
      this.newDescription(),
      video,
    );
    if (!created) {
      this.toast.show('Please enter a valid playlist title', 'error');
      return;
    }
    this.toast.show(`Created "${created.title}" and added video`, 'success');
    this.cancelCreate();
  }

  cancelCreate(): void {
    this.creating.set(false);
    this.newTitle.set('');
    this.newDescription.set('');
  }

  close(): void {
    this.cancelCreate();
    this.modal.close();
  }
}
