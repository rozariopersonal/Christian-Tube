import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { Video } from '../models/video.model';
import { WatchQueueService } from '../services/watch-queue.service';

@Component({
  selector: 'app-watch-queue-panel',
  standalone: true,
  imports: [],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (watchQueue.hasQueue() || showWhenEmpty()) {
      <section class="queue-box" aria-label="Watch queue">
        <div class="queue-head">
          <div class="queue-title-wrap">
            <span class="material-symbols-rounded queue-icon" aria-hidden="true">queue_music</span>
            <h2 class="section-heading">Queue ({{ watchQueue.count() }})</h2>
          </div>

          <div class="queue-head-actions">
            @if (watchQueue.hasQueue() && showAutoplay()) {
              <label class="queue-autoplay">
                <span>Autoplay</span>
                <input
                  type="checkbox"
                  role="switch"
                  class="app-selection-control"
                  [checked]="watchQueue.autoplay()"
                  (change)="onAutoplayChange($any($event.target).checked)"
                />
              </label>
            }
            @if (watchQueue.hasQueue()) {
              <button
                type="button"
                class="clear-q"
                (click)="watchQueue.clear()"
              >
                Clear
              </button>
            }
          </div>
        </div>

        @if (!watchQueue.hasQueue()) {
          <div class="queue-empty">
            <span class="material-symbols-rounded empty-icon" aria-hidden="true">queue_play_next</span>
            <p class="empty-text">Your watch queue is empty</p>
          </div>
        } @else {
          <div class="related-list" role="list">
            @for (qItem of watchQueue.queue(); track qItem.id; let idx = $index) {
              <div
                class="queue-row"
                role="listitem"
                draggable="true"
                [class.now-playing]="isCurrent(qItem.id)"
                [class.dragging]="dragIndex() === idx"
                [class.drag-over]="dragOverIndex() === idx && dragIndex() !== idx"
                (dragstart)="onDragStart(idx, $event)"
                (dragover)="onDragOver(idx, $event)"
                (dragleave)="onDragLeave(idx)"
                (drop)="onDrop(idx, $event)"
                (dragend)="onDragEnd()"
              >
                <button
                  type="button"
                  class="q-main"
                  (click)="onSelect(qItem)"
                  [attr.aria-current]="isCurrent(qItem.id) ? 'true' : null"
                >
                  <div class="rel-thumb-wrap">
                    @if (qItem.thumbnailUrl) {
                      <img
                        class="rel-thumb"
                        [src]="qItem.thumbnailUrl"
                        [alt]="qItem.title"
                        loading="lazy"
                      />
                    } @else {
                      <div class="rel-thumb rel-thumb-fallback">{{ idx + 1 }}</div>
                    }
                    @if (isCurrent(qItem.id)) {
                      <span class="rel-playing">Playing</span>
                    } @else {
                      <span class="q-idx-badge">{{ idx + 1 }}</span>
                    }
                  </div>
                  <div class="rel-meta">
                    <span class="rel-title">{{ qItem.title }}</span>
                    <span class="rel-sub">{{ qItem.channelTitle }}</span>
                  </div>
                </button>

                <div class="q-actions">
                  <button
                    type="button"
                    class="q-btn"
                    aria-label="Move up"
                    title="Move up"
                    [disabled]="idx === 0"
                    (click)="watchQueue.moveUp(idx)"
                  >
                    <span class="material-symbols-rounded" aria-hidden="true">arrow_upward</span>
                  </button>
                  <button
                    type="button"
                    class="q-btn"
                    aria-label="Move down"
                    title="Move down"
                    [disabled]="idx === lastIndex()"
                    (click)="watchQueue.moveDown(idx)"
                  >
                    <span class="material-symbols-rounded" aria-hidden="true">arrow_downward</span>
                  </button>
                  @if (!isCurrent(qItem.id) && !isAlreadyNext(qItem.id)) {
                    <button
                      type="button"
                      class="q-btn"
                      aria-label="Play next"
                      title="Play next"
                      (click)="onMoveToNext(qItem)"
                    >
                      <span class="material-symbols-rounded" aria-hidden="true">playlist_play</span>
                    </button>
                  }
                  <button
                    type="button"
                    class="q-btn q-btn-ai"
                    aria-label="Ask AI about this video"
                    title="Ask AI"
                    (click)="onAskAi(qItem)"
                  >
                    <span class="material-symbols-rounded" aria-hidden="true">auto_awesome</span>
                  </button>
                  <button
                    type="button"
                    class="q-btn"
                    aria-label="Remove from queue"
                    title="Remove"
                    (click)="watchQueue.removeAt(idx)"
                  >
                    <span class="material-symbols-rounded" aria-hidden="true">close</span>
                  </button>
                </div>
              </div>
            }
          </div>
        }
      </section>
    }
  `,
  styles: [
    `
      .queue-box {
        background-color: var(--surface);
        border: 1px solid var(--surface-border);
        border-radius: var(--radius-md);
        padding: 12px;
        display: flex;
        flex-direction: column;
        gap: 10px;
      }

      .queue-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        flex-wrap: wrap;
      }

      .queue-title-wrap {
        display: flex;
        align-items: center;
        gap: 6px;
        min-width: 0;
      }

      .queue-icon {
        font-size: 18px;
        color: var(--accent-text);
      }

      .section-heading {
        margin: 0;
        font-size: 15px;
        font-weight: 700;
      }

      .queue-head-actions {
        display: flex;
        align-items: center;
        gap: 10px;
      }

      .queue-autoplay {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        font-size: 12px;
        color: var(--on-surface-muted);
        cursor: pointer;
      }

      .clear-q {
        font-size: 12px;
        color: var(--accent-text);
        font-weight: 600;
        cursor: pointer;
        border-radius: var(--radius-xs);
        transition: opacity var(--dur-fast) var(--ease-standard);
      }

      .clear-q:active {
        opacity: 0.72;
      }

      @media (hover: hover) {
        .clear-q:hover {
          text-decoration: underline;
        }
      }

      .queue-empty {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 6px;
        padding: 20px 12px;
        color: var(--on-surface-muted);
        text-align: center;
      }

      .empty-icon {
        font-size: 28px;
        opacity: 0.7;
      }

      .empty-text {
        margin: 0;
        font-size: 13px;
      }

      .related-list {
        display: flex;
        flex-direction: column;
        gap: 8px;
        max-height: 360px;
        overflow-y: auto;
      }

      .queue-row {
        display: flex;
        flex-direction: column;
        gap: 4px;
        padding: 6px;
        border-radius: var(--radius-sm);
        border: 1px solid transparent;
        transition:
          background-color var(--dur-fast) var(--ease-standard),
          border-color var(--dur-fast) var(--ease-standard);
      }

      @media (hover: hover) {
        .queue-row:hover {
          background-color: var(--surface-variant);
        }
      }

      .queue-row.now-playing {
        background-color: var(--accent-soft);
        border-color: color-mix(in srgb, var(--accent) 45%, transparent);
        border-left: 3px solid var(--accent);
      }

      .queue-row.dragging {
        opacity: 0.5;
      }

      .queue-row.drag-over {
        border-color: var(--accent);
        background-color: var(--accent-soft);
      }

      .q-main {
        display: flex;
        align-items: flex-start;
        gap: 10px;
        width: 100%;
        min-width: 0;
        text-align: left;
        cursor: pointer;
        border-radius: var(--radius-xs);
      }

      .q-main:active {
        opacity: 0.82;
      }

      .q-main:focus-visible,
      .q-btn:focus-visible,
      .clear-q:focus-visible,
      .queue-autoplay input:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      .rel-thumb-wrap {
        position: relative;
        flex-shrink: 0;
      }

      .rel-thumb {
        width: 84px;
        aspect-ratio: 16 / 9;
        object-fit: cover;
        border-radius: var(--radius-sm);
        background-color: var(--surface-variant);
        display: block;
      }

      .rel-thumb-fallback {
        display: grid;
        place-items: center;
        font-size: 12px;
        font-weight: 700;
        color: var(--on-surface-muted);
      }

      .rel-playing,
      .q-idx-badge {
        position: absolute;
        left: 4px;
        bottom: 4px;
        padding: 1px 5px;
        border-radius: var(--radius-xs);
        font-size: 10px;
        font-weight: 700;
      }

      .rel-playing {
        background: var(--accent-text);
        color: var(--on-accent);
      }

      .q-idx-badge {
        background: color-mix(in srgb, var(--scrim) 78%, transparent);
        color: var(--on-scrim);
      }

      .rel-meta {
        display: flex;
        flex-direction: column;
        gap: 2px;
        min-width: 0;
        flex: 1;
      }

      .rel-title {
        font-size: 13px;
        font-weight: 600;
        line-height: 1.3;
        display: -webkit-box;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
        overflow: hidden;
      }

      .rel-sub {
        font-size: 12px;
        color: var(--on-surface-muted);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .q-actions {
        display: flex;
        align-items: center;
        justify-content: flex-end;
        gap: 2px;
      }

      .q-btn {
        width: 32px;
        height: 32px;
        border-radius: var(--radius-pill);
        display: grid;
        place-items: center;
        color: var(--on-surface-muted);
        cursor: pointer;
        transition:
          background-color var(--dur-fast) var(--ease-standard),
          color var(--dur-fast) var(--ease-standard),
          transform var(--dur-instant) var(--ease-standard);
      }

      .q-btn:active:not(:disabled) {
        transform: scale(0.94);
        background-color: var(--surface);
        color: var(--on-surface);
      }

      .q-btn:disabled {
        opacity: var(--opacity-disabled-fg);
        cursor: not-allowed;
      }

      @media (hover: hover) {
        .q-btn:hover:not(:disabled) {
          background-color: var(--surface);
          color: var(--on-surface);
        }

        .q-btn-ai:hover:not(:disabled) {
          color: var(--accent-text);
        }
      }

      @media (pointer: coarse) {
        .q-btn {
          min-width: var(--control-md);
          min-height: var(--control-md);
        }

        .clear-q {
          min-height: var(--control-sm);
          padding-inline: var(--space-2);
        }
      }

      .q-btn .material-symbols-rounded {
        font-size: 17px;
      }
    `,
  ],
})
export class WatchQueuePanelComponent {
  readonly watchQueue = inject(WatchQueueService);

  readonly currentVideoId = input<string | null>(null);
  readonly showWhenEmpty = input<boolean>(false);
  readonly showAutoplay = input<boolean>(false);

  readonly playVideo = output<Video>();
  readonly playNextVideo = output<Video>();
  readonly askAiForVideo = output<Video>();
  readonly autoplayChange = output<boolean>();

  readonly dragIndex = signal<number | null>(null);
  readonly dragOverIndex = signal<number | null>(null);

  readonly lastIndex = computed(() => Math.max(0, this.watchQueue.count() - 1));

  isCurrent(videoId: string): boolean {
    const active = this.currentVideoId() ?? this.watchQueue.currentVideoId();
    return active !== null && active === videoId;
  }

  isAlreadyNext(videoId: string): boolean {
    const items = this.watchQueue.queue();
    const active = this.currentVideoId() ?? this.watchQueue.currentVideoId();
    if (items.length === 0) return false;
    const activeIdx = active ? items.findIndex((item) => item.id === active) : -1;
    const nextIdx = activeIdx >= 0 ? activeIdx + 1 : 0;
    return items[nextIdx]?.id === videoId;
  }

  onSelect(video: Video): void {
    this.playVideo.emit(video);
  }

  onMoveToNext(video: Video): void {
    const active = this.currentVideoId();
    if (active) {
      this.watchQueue.setCurrentVideo(active);
    }
    this.watchQueue.playNext(video);
    this.playNextVideo.emit(video);
  }

  onAskAi(video: Video): void {
    this.askAiForVideo.emit(video);
  }

  onAutoplayChange(enabled: boolean): void {
    this.watchQueue.setAutoplay(enabled);
    this.autoplayChange.emit(enabled);
  }

  onDragStart(index: number, event: DragEvent): void {
    this.dragIndex.set(index);
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', String(index));
    }
  }

  onDragOver(index: number, event: DragEvent): void {
    if (this.dragIndex() === null) return;
    event.preventDefault();
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = 'move';
    }
    this.dragOverIndex.set(index);
  }

  onDragLeave(index: number): void {
    if (this.dragOverIndex() === index) {
      this.dragOverIndex.set(null);
    }
  }

  onDrop(targetIndex: number, event: DragEvent): void {
    event.preventDefault();
    const fromIndex = this.dragIndex();
    this.dragIndex.set(null);
    this.dragOverIndex.set(null);
    if (fromIndex === null || fromIndex === targetIndex) return;
    this.watchQueue.reorder(fromIndex, targetIndex);
  }

  onDragEnd(): void {
    this.dragIndex.set(null);
    this.dragOverIndex.set(null);
  }
}
