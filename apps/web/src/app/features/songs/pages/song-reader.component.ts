import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { ReaderAppearanceService } from '../../../core/services/reader-appearance.service';
import { CaToastService } from '../../../shared/ui/feedback/ca-toast.service';
import { CaButtonComponent } from '../../../shared/ui/primitives/ca-button.component';
import { CaChipComponent } from '../../../shared/ui/primitives/ca-chip.component';
import {
  Song,
  formatSongShareText,
  songHasTransliteration,
} from '../models/song.model';
import { SongsService } from '../services/songs.service';

const KEY_SHOW_TRANSLITERATION = 'song_show_transliteration';

@Component({
  selector: 'app-song-reader',
  standalone: true,
  imports: [RouterLink, CaButtonComponent, CaChipComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="max-width-box song-reader-page ca-page-forward">
      @if (loading()) {
        <div class="state-card" role="status" aria-live="polite">
          <span class="material-symbols-rounded state-ico" aria-hidden="true">lyrics</span>
          <p class="muted">Loading song lyrics...</p>
        </div>
      } @else if (!song()) {
        <div class="state-card" role="alert">
          <span class="material-symbols-rounded state-ico" aria-hidden="true">music_off</span>
          <h3>Song not found</h3>
          <p class="muted">{{ loadError() || 'This song could not be loaded.' }}</p>
          <div class="state-actions">
            <ca-button variant="filled" size="sm" (clicked)="retryLoad()">
              Retry
            </ca-button>
            <a class="ca-link-btn variant-outlined size-sm" routerLink="/songs">Browse Songbook</a>
          </div>
        </div>
      } @else {
        <div class="reading-measure">
          <header class="editorial-header">
            <div class="header-top">
              <div class="badges-row">
                <span class="lang-badge">{{ song()!.language.toUpperCase() }}</span>
                @if (song()!.collection) {
                  <span class="collection-label">{{ song()!.collection }}</span>
                }
              </div>

              <div class="toolbar-pills">
                @if (hasRoman()) {
                  <ca-chip
                    variant="filter"
                    size="sm"
                    leadingIcon="translate"
                    [label]="showRoman() ? 'Native' : 'Romanized'"
                    [selected]="showRoman()"
                    (clicked)="toggleRoman()"
                  />
                }
                <ca-button
                  class="share-btn"
                  variant="outlined"
                  size="sm"
                  leadingIcon="share"
                  ariaLabel="Share song"
                  (clicked)="shareSong()"
                >
                  Share
                </ca-button>
                <div class="font-stepper" role="group" aria-label="Font size">
                  <button
                    type="button"
                    class="step-btn"
                    aria-label="Decrease font size"
                    [disabled]="appearance.fontSize() <= 13"
                    (click)="appearance.stepFontSize(-1)"
                  >
                    A-
                  </button>
                  <span class="font-size-val" aria-live="polite">{{ appearance.fontSize() }}px</span>
                  <button
                    type="button"
                    class="step-btn"
                    aria-label="Increase font size"
                    [disabled]="appearance.fontSize() >= 28"
                    (click)="appearance.stepFontSize(1)"
                  >
                    A+
                  </button>
                </div>
              </div>
            </div>

            <div class="song-title-block ca-text-swap">
              <h1 class="font-display">
                {{ showRoman() && song()!.titleRoman ? song()!.titleRoman : song()!.title }}
              </h1>
              @if (!showRoman() && song()!.titleRoman) {
                <p class="roman-title">{{ song()!.titleRoman }}</p>
              }
              @if (song()!.author) {
                <p class="meta-line">By {{ song()!.author }}</p>
              }
            </div>
          </header>

          <div class="stanzas-flow">
            @for (verse of activeVerses(); track $index) {
              <section
                class="stanza-block ca-stagger-item"
                [style.--stagger-i]="$index < 8 ? $index : 7"
              >
                <span class="stanza-num tabular-nums">{{ $index + 1 }}</span>
                <p
                  class="stanza-text"
                  [style.font-family]="appearance.activeFont().cssFamily"
                  [style.font-size.px]="appearance.fontSize()"
                  [style.line-height]="appearance.lineHeight()"
                  [style.letter-spacing.em]="appearance.letterSpacing()"
                  [style.font-weight]="appearance.isBold() ? '700' : '400'"
                  [style.font-style]="appearance.isItalic() ? 'italic' : 'normal'"
                >
                  {{ verse }}
                </p>
              </section>
            }
          </div>
        </div>
      }
    </div>
  `,
  styles: [
    `
      .song-reader-page {
        padding-top: 20px;
        padding-bottom: 56px;
      }

      .reading-measure {
        max-width: 720px;
        margin-inline: auto;
        display: flex;
        flex-direction: column;
        gap: 24px;
        min-width: 0;
      }

      .editorial-header {
        display: flex;
        flex-direction: column;
        gap: 12px;
        padding-bottom: 20px;
        border-bottom: 1px solid var(--surface-border);
      }

      .header-top {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
      }

      .badges-row {
        display: flex;
        align-items: center;
        gap: 8px;
      }

      .lang-badge {
        padding: 2px 8px;
        border-radius: 6px;
        background-color: var(--accent-soft);
        color: var(--accent-text);
        font-size: 12px;
        font-weight: 700;
      }

      .collection-label {
        font-size: 13px;
        color: var(--on-surface-muted);
        font-weight: 500;
      }

      .song-title-block h1 {
        margin: 0;
        font-size: 22px;
        font-weight: 700;
        line-height: 1.3;
        color: var(--on-surface);
        overflow-wrap: break-word;
      }

      .roman-title {
        margin: 4px 0 0;
        font-size: 14px;
        color: var(--on-surface-muted);
      }

      .meta-line {
        margin: 4px 0 0;
        font-size: 13px;
        color: var(--on-surface-muted);
      }

      .toolbar-pills {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 8px;
        max-width: 100%;
      }

      .font-stepper {
        display: inline-flex;
        align-items: center;
        border-radius: var(--radius-pill);
        background-color: var(--surface-variant);
        border: 1px solid var(--surface-border);
        overflow: hidden;
        flex-shrink: 0;
      }

      .step-btn {
        border: none;
        background: transparent;
        color: var(--on-surface);
        padding: 6px 10px;
        font-size: 13px;
        font-weight: 600;
        cursor: pointer;
        transition:
          background-color var(--dur-fast) var(--ease-standard),
          color var(--dur-fast) var(--ease-standard);
      }

      .step-btn:active:not(:disabled) {
        background-color: var(--accent-soft);
        color: var(--accent-text);
      }

      .step-btn:disabled {
        opacity: var(--opacity-disabled-fg);
        cursor: default;
      }

      .step-btn:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: -2px;
      }

      @media (hover: hover) {
        .step-btn:hover:not(:disabled) {
          background-color: var(--surface-hover);
        }
      }

      @media (pointer: coarse) {
        .step-btn {
          min-width: 44px;
          min-height: 44px;
        }

        .pill-chip {
          min-height: 44px;
        }
      }

      .font-size-val {
        font-size: 12px;
        color: var(--on-surface-muted);
        padding: 0 4px;
        font-variant-numeric: tabular-nums;
      }

      .stanzas-flow {
        display: flex;
        flex-direction: column;
        gap: 28px;
      }

      .stanza-block {
        display: flex;
        align-items: baseline;
        gap: 14px;
      }

      .stanza-num {
        width: 24px;
        flex-shrink: 0;
        font-size: 13px;
        font-weight: 700;
        color: var(--accent-text);
        user-select: none;
      }

      .stanza-text {
        flex: 1;
        min-width: 0;
        margin: 0;
        white-space: pre-line;
        overflow-wrap: break-word;
        line-height: 1.75;
        color: var(--on-surface);
        transition: font-size var(--dur-fast) var(--ease-decelerate);
      }

      .state-card {
        max-width: 420px;
        margin: 32px auto;
        padding: 24px;
        border-radius: var(--radius-lg);
        background-color: var(--surface);
        border: 1px solid var(--surface-border);
        text-align: center;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 8px;
      }

      .state-ico {
        font-size: 36px;
        color: var(--on-surface-muted);
      }

      .muted {
        margin: 0;
        font-size: 13px;
        color: var(--on-surface-muted);
      }

      .state-actions {
        display: flex;
        flex-wrap: wrap;
        justify-content: center;
        gap: 8px;
        margin-top: 8px;
      }

      .share-btn {
        display: inline-flex;
        align-items: center;
        gap: 6px;
      }

      .share-btn .material-symbols-rounded {
        font-size: 16px;
      }
    `,
  ],
})
export class SongReaderComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private readonly songsService = inject(SongsService);
  private readonly toast = inject(CaToastService);
  readonly appearance = inject(ReaderAppearanceService);

  private activeSongId = '';
  private loadRequestId = 0;

  readonly song = signal<Song | null>(null);
  readonly loading = signal(true);
  readonly loadError = signal<string | null>(null);
  readonly showRoman = signal(this.readShowRoman());

  readonly hasRoman = computed(() => {
    const s = this.song();
    return s ? songHasTransliteration(s) : false;
  });

  readonly activeVerses = computed(() => {
    const s = this.song();
    if (!s) return [];
    if (this.showRoman() && s.versesRoman.some((v) => v.trim().length > 0)) {
      return s.versesRoman;
    }
    return s.verses;
  });

  ngOnInit(): void {
    this.route.paramMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((params) => {
        const id = params.get('id') ?? '';
        this.activeSongId = id;
        void this.loadSong(id);
      });
  }

  async retryLoad(): Promise<void> {
    await this.loadSong(this.activeSongId);
  }

  toggleRoman(): void {
    const next = !this.showRoman();
    this.showRoman.set(next);
    this.writeShowRoman(next);
  }

  async shareSong(): Promise<void> {
    const s = this.song();
    if (!s) return;
    const romanized = this.showRoman() && this.hasRoman();
    const url =
      typeof window !== 'undefined' ? window.location.href : `/song/${s.id}`;
    const title = romanized && s.titleRoman?.trim() ? s.titleRoman.trim() : s.title;
    const text = formatSongShareText(s, url, romanized);

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({ title, text, url });
        return;
      } catch (error: unknown) {
        if (error instanceof DOMException && error.name === 'AbortError') {
          return;
        }
      }
    }

    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        this.toast.show('Song copied to clipboard', 'success');
        return;
      } catch {
        // Fall through to error toast
      }
    }
    this.toast.show('Unable to share song', 'error');
  }

  private async loadSong(id: string): Promise<void> {
    const requestId = ++this.loadRequestId;
    this.loading.set(true);
    this.loadError.set(null);
    if (!id) {
      this.song.set(null);
      this.loading.set(false);
      return;
    }
    try {
      const loaded = await this.songsService.getSong(id);
      if (requestId !== this.loadRequestId) return;
      this.song.set(loaded);
    } catch (err) {
      if (requestId !== this.loadRequestId) return;
      this.song.set(null);
      this.loadError.set(
        err instanceof Error ? err.message : 'Unable to load song lyrics.',
      );
    } finally {
      if (requestId === this.loadRequestId) {
        this.loading.set(false);
      }
    }
  }

  private readShowRoman(): boolean {
    try {
      const val = localStorage.getItem(KEY_SHOW_TRANSLITERATION);
      return val === '1' || val === 'true';
    } catch {
      return false;
    }
  }

  private writeShowRoman(value: boolean): void {
    try {
      localStorage.setItem(KEY_SHOW_TRANSLITERATION, value ? '1' : '0');
    } catch {
      // ignore storage errors
    }
  }
}
