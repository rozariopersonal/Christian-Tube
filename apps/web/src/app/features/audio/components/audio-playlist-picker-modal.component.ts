import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Input,
  OnChanges,
  Output,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ToastService } from '../../../shared/ui/toast.service';
import { AudioTrack, UnifiedPlaylist } from '../models/audio.model';
import { UnifiedPlaylistService } from '../services/unified-playlist.service';

@Component({
  selector: 'app-audio-playlist-picker-modal',
  standalone: true,
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (open) {
      <div class="modal-backdrop" (click)="closed.emit()">
        <div
          class="modal-panel picker-panel"
          role="dialog"
          aria-modal="true"
          aria-label="Add to playlist"
          (click)="$event.stopPropagation()"
        >
          <header class="picker-head">
            <h2 class="font-display">
              {{ track ? 'Save track to playlist' : 'New Playlist' }}
            </h2>
            <button
              type="button"
              class="icon-btn"
              aria-label="Close"
              (click)="closed.emit()"
            >
              <span class="material-symbols-rounded">close</span>
            </button>
          </header>

          <div class="picker-body">
            @if (track) {
              <p class="track-caption">{{ track.title }}</p>

              @if (playlistService.loading()) {
                <p class="muted">Loading playlists...</p>
              } @else if (playlistService.playlists().length === 0) {
                <p class="muted">No playlists yet. Create one below.</p>
              } @else {
                <div class="playlist-list">
                  @for (pl of playlistService.playlists(); track pl.id) {
                    <button
                      type="button"
                      class="playlist-row"
                      (click)="toggleTrackInPlaylist(pl)"
                    >
                      <span class="material-symbols-rounded row-icon">
                        {{ containsTrack(pl) ? 'check_box' : 'check_box_outline_blank' }}
                      </span>
                      <span class="row-title">{{ pl.title }}</span>
                      <span class="row-count">{{ pl.itemCount }}</span>
                    </button>
                  }
                </div>
              }
            }

            <div class="create-box">
              @if (!showCreateForm() && track) {
                <button
                  type="button"
                  class="pill-chip"
                  (click)="showCreateForm.set(true)"
                >
                  <span class="material-symbols-rounded">add</span>
                  New Playlist
                </button>
              } @else {
                <form class="create-form" (ngSubmit)="createPlaylist()">
                  <input
                    type="text"
                    class="text-input"
                    name="playlistTitle"
                    placeholder="Playlist title"
                    maxlength="120"
                    [ngModel]="newTitle()"
                    (ngModelChange)="newTitle.set($event)"
                    required
                  />
                  <input
                    type="text"
                    class="text-input"
                    name="playlistDesc"
                    placeholder="Description (optional)"
                    maxlength="300"
                    [ngModel]="newDescription()"
                    (ngModelChange)="newDescription.set($event)"
                  />
                  <div class="form-actions">
                    <button type="button" class="pill-chip" (click)="closed.emit()">
                      Cancel
                    </button>
                    <button
                      type="submit"
                      class="pill-chip active"
                      [disabled]="saving() || !newTitle().trim()"
                    >
                      {{ saving() ? 'Saving...' : track ? 'Create & Add' : 'Create' }}
                    </button>
                  </div>
                </form>
              }
            </div>
          </div>
        </div>
      </div>
    }
  `,
  styles: [
    `
      .picker-panel {
        max-width: 480px;
      }

      .picker-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 14px 18px;
        border-bottom: 1px solid var(--surface-border);
      }

      .picker-head h2 {
        margin: 0;
        font-size: 17px;
        font-weight: 700;
      }

      .picker-body {
        padding: 16px 18px;
        display: flex;
        flex-direction: column;
        gap: 14px;
      }

      .track-caption {
        margin: 0;
        font-size: 13px;
        color: var(--on-surface-muted);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .muted {
        margin: 0;
        font-size: 13px;
        color: var(--on-surface-muted);
      }

      .playlist-list {
        display: flex;
        flex-direction: column;
        gap: 6px;
        max-height: 240px;
        overflow-y: auto;
      }

      .playlist-row {
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 10px 12px;
        border-radius: var(--radius-sm);
        background-color: var(--surface-variant);
        color: var(--on-surface);
        text-align: left;
      }

      .playlist-row:hover {
        background-color: var(--accent-soft);
      }

      .row-icon {
        color: var(--accent);
        font-size: 20px;
      }

      .row-title {
        flex: 1;
        min-width: 0;
        font-size: 14px;
        font-weight: 500;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .row-count {
        font-size: 12px;
        color: var(--on-surface-muted);
      }

      .create-form {
        display: flex;
        flex-direction: column;
        gap: 10px;
      }

      .text-input {
        width: 100%;
        padding: 10px 12px;
        border-radius: var(--radius-sm);
        border: 1px solid var(--surface-border);
        background-color: var(--bg);
        color: var(--on-surface);
        font-size: 14px;
      }

      .form-actions {
        display: flex;
        justify-content: flex-end;
        gap: 8px;
      }
    `,
  ],
})
export class AudioPlaylistPickerModalComponent implements OnChanges {
  readonly playlistService = inject(UnifiedPlaylistService);
  private readonly toast = inject(ToastService);

  @Input() open = false;
  @Input() track: AudioTrack | null = null;
  @Output() closed = new EventEmitter<void>();

  readonly showCreateForm = signal<boolean>(false);
  readonly newTitle = signal<string>('');
  readonly newDescription = signal<string>('');
  readonly saving = signal<boolean>(false);

  ngOnChanges(): void {
    if (this.open) {
      this.showCreateForm.set(!this.track);
      this.newTitle.set('');
      this.newDescription.set('');
      void this.playlistService.loadPlaylists();
    }
  }

  containsTrack(pl: UnifiedPlaylist): boolean {
    if (!this.track) return false;
    return pl.items.some(
      (i) => i.mediaType === 'audio' && i.itemId === this.track!.id,
    );
  }

  async toggleTrackInPlaylist(pl: UnifiedPlaylist): Promise<void> {
    if (!this.track) return;
    try {
      if (this.containsTrack(pl)) {
        await this.playlistService.removeItem(pl.id, this.track.id, 'audio');
        this.toast.show(`Removed from "${pl.title}"`, 'info');
      } else {
        await this.playlistService.addItem(pl.id, {
          mediaType: 'audio',
          itemId: this.track.id,
          title: this.track.title,
          subtitle: this.track.seriesTitle || this.track.channelName,
          thumbnailUrl: this.track.thumbnailUrl || this.track.coverUrl,
          durationSeconds: this.track.durationSeconds,
        });
        this.toast.show(`Added to "${pl.title}"`, 'success');
      }
    } catch {
      this.toast.show('Unable to update playlist. Sign in to sync playlists.', 'error');
    }
  }

  async createPlaylist(): Promise<void> {
    const title = this.newTitle().trim();
    if (!title) return;
    this.saving.set(true);
    try {
      const created = await this.playlistService.createPlaylist({
        title,
        description: this.newDescription().trim() || null,
      });
      if (this.track) {
        await this.playlistService.addItem(created.id, {
          mediaType: 'audio',
          itemId: this.track.id,
          title: this.track.title,
          subtitle: this.track.seriesTitle || this.track.channelName,
          thumbnailUrl: this.track.thumbnailUrl || this.track.coverUrl,
          durationSeconds: this.track.durationSeconds,
        });
        this.toast.show(`Created "${created.title}" & added track`, 'success');
      } else {
        this.toast.show(`Created playlist "${created.title}"`, 'success');
      }
      this.closed.emit();
    } catch {
      this.toast.show('Unable to create playlist. Sign in to create playlists.', 'error');
    } finally {
      this.saving.set(false);
    }
  }
}
