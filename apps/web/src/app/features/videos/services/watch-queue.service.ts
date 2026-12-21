import { Injectable, computed, inject, signal } from '@angular/core';
import { Video } from '../models/video.model';
import { VideoLibraryService } from './video-library.service';

/**
 * Manages the active watch queue (add, play-next, reorder, remove, clear,
 * autoplay toggle, and skip-next resolution) on top of VideoLibraryService so
 * `library.queue()` remains the single source of truth.
 */
@Injectable({ providedIn: 'root' })
export class WatchQueueService {
  private readonly library = inject(VideoLibraryService);

  readonly queue = this.library.queue;
  readonly autoplay = this.library.autoplay;
  readonly currentVideoId = signal<string | null>(null);

  readonly count = computed(() => this.queue().length);
  readonly hasQueue = computed(() => this.queue().length > 0);

  readonly currentIndex = computed(() => {
    const id = this.currentVideoId();
    if (!id) return -1;
    return this.queue().findIndex((item) => item.id === id);
  });

  readonly currentVideo = computed<Video | null>(() => {
    const idx = this.currentIndex();
    if (idx < 0) return null;
    return this.queue()[idx] ?? null;
  });

  readonly nextUp = computed<Video | null>(() => {
    const items = this.queue();
    if (items.length === 0) return null;
    const idx = this.currentIndex();
    if (idx >= 0) {
      return items[idx + 1] ?? null;
    }
    const currentId = this.currentVideoId();
    return items.find((item) => item.id !== currentId) ?? null;
  });

  readonly hasNext = computed(() => this.nextUp() !== null);

  setCurrentVideo(videoId: string | null): void {
    this.currentVideoId.set(videoId);
  }

  isInQueue(videoId: string): boolean {
    if (!videoId) return false;
    return this.queue().some((item) => item.id === videoId);
  }

  /**
   * Appends [video] to the queue if not already present.
   * Returns true if added, false if already queued.
   */
  addToQueue(video: Video): boolean {
    if (!video.id || this.isInQueue(video.id)) return false;
    this.library.addToQueue(video);
    return true;
  }

  /**
   * Inserts [video] immediately after the current video (or at index 0 if the
   * current video is not in the queue). If [video] is already queued elsewhere,
   * it is moved without interrupting the currently playing item.
   */
  playNext(video: Video): void {
    if (!video.id) return;
    const items = this.queue();
    if (items.length === 0) {
      this.library.queue.set([video]);
      return;
    }

    const activeId = this.currentVideoId();
    if (activeId && video.id === activeId) {
      return;
    }

    const without = items.filter((item) => item.id !== video.id);
    const activeIndex = activeId ? without.findIndex((item) => item.id === activeId) : -1;
    const insertAt = activeIndex >= 0 ? activeIndex + 1 : 0;
    const updated = [...without.slice(0, insertAt), video, ...without.slice(insertAt)];
    this.library.queue.set(updated);
  }

  /**
   * Removes the item with [videoId] from the queue.
   */
  remove(videoId: string): void {
    this.library.removeFromQueue(videoId);
  }

  /**
   * Removes the item at [index] if within bounds.
   */
  removeAt(index: number): void {
    const items = this.queue();
    if (index < 0 || index >= items.length) return;
    this.library.queue.set(items.filter((_, idx) => idx !== index));
  }

  /**
   * Moves an item from [fromIndex] to [toIndex].
   */
  reorder(fromIndex: number, toIndex: number): void {
    const items = this.queue();
    if (
      fromIndex < 0 ||
      fromIndex >= items.length ||
      toIndex < 0 ||
      toIndex >= items.length ||
      fromIndex === toIndex
    ) {
      return;
    }
    const updated = [...items];
    const [moved] = updated.splice(fromIndex, 1);
    updated.splice(toIndex, 0, moved);
    this.library.queue.set(updated);
  }

  moveUp(index: number): void {
    if (index <= 0) return;
    this.reorder(index, index - 1);
  }

  moveDown(index: number): void {
    if (index < 0 || index >= this.queue().length - 1) return;
    this.reorder(index, index + 1);
  }

  /**
   * Advances to the next queued item relative to [currentId] and returns it,
   * or null if the queue has no next item.
   */
  skipNext(currentId?: string | null): Video | null {
    const activeId = currentId !== undefined ? currentId : this.currentVideoId();
    const items = this.queue();
    if (items.length === 0) return null;

    if (activeId) {
      const idx = items.findIndex((item) => item.id === activeId);
      if (idx >= 0) {
        const next = items[idx + 1] ?? null;
        if (next) this.currentVideoId.set(next.id);
        return next;
      }
    }

    const first = items.find((item) => item.id !== activeId) ?? null;
    if (first) this.currentVideoId.set(first.id);
    return first;
  }

  clear(): void {
    this.library.clearQueue();
  }

  setAutoplay(enabled: boolean): void {
    this.library.setAutoplay(enabled);
  }

  toggleAutoplay(): void {
    this.library.setAutoplay(!this.autoplay());
  }
}
