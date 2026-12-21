import { Injectable, computed, signal } from '@angular/core';

/** Tracks shell chrome visibility overrides (e.g. fullscreen playing Shorts). */
@Injectable({ providedIn: 'root' })
export class ShellVisibilityService {
  readonly shortPlaying = signal<boolean>(false);
  readonly explicitlyHidden = signal<boolean>(false);
  readonly hideChrome = computed(
    () => this.shortPlaying() || this.explicitlyHidden(),
  );

  setShortPlaying(playing: boolean): void {
    if (this.shortPlaying() === playing) return;
    this.shortPlaying.set(playing);
  }

  setExplicitlyHidden(hidden: boolean): void {
    if (this.explicitlyHidden() === hidden) return;
    this.explicitlyHidden.set(hidden);
  }
}
