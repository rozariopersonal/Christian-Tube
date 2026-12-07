import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { ReaderAppearanceService } from '../../../core/services/reader-appearance.service';
import { Song, songHasTransliteration } from '../models/song.model';
import { SongsService } from '../services/songs.service';

@Component({
  selector: 'app-song-reader',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="max-width-box song-reader-page ca-page-forward">
      @if (loading()) {
        <div class="state-card">
          <span class="material-symbols-rounded state-ico">lyrics</span>
          <p class="muted">Loading song lyrics...</p>
        </div>
      } @else if (!song()) {
        <div class="state-card">
          <span class="material-symbols-rounded state-ico">music_off</span>
          <h3>Song not found</h3>
          <p class="muted">This song could not be loaded.</p>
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
                  <button
                    type="button"
                    class="pill-chip"
                    [class.active]="showRoman()"
                    (click)="showRoman.set(!showRoman())"
                  >
                    <span class="material-symbols-rounded">translate</span>
                    <span>{{ showRoman() ? 'Native' : 'Romanized' }}</span>
                  </button>
                }
                <div class="font-stepper">
                  <button
                    type="button"
                    class="step-btn"
                    aria-label="Decrease font size"
                    (click)="appearance.stepFontSize(-1)"
                  >
                    A-
                  </button>
                  <span class="font-size-val">{{ appearance.fontSize() }}px</span>
                  <button
                    type="button"
                    class="step-btn"
                    aria-label="Increase font size"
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
                  [style.fontSize.px]="appearance.fontSize()"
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
        color: var(--accent);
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
        align-items: center;
        gap: 8px;
      }

      .font-stepper {
        display: inline-flex;
        align-items: center;
        border-radius: var(--radius-pill);
        background-color: var(--surface-variant);
        border: 1px solid var(--surface-border);
        overflow: hidden;
      }

      .step-btn {
        border: none;
        background: transparent;
        color: var(--on-surface);
        padding: 6px 10px;
        font-size: 13px;
        font-weight: 600;
        cursor: pointer;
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
        color: var(--accent);
        user-select: none;
      }

      .stanza-text {
        flex: 1;
        min-width: 0;
        margin: 0;
        white-space: pre-line;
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
    `,
  ],
})
export class SongReaderComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly songsService = inject(SongsService);
  readonly appearance = inject(ReaderAppearanceService);

  readonly song = signal<Song | null>(null);
  readonly loading = signal(true);
  readonly showRoman = signal(false);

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

  async ngOnInit(): Promise<void> {
    const id = this.route.snapshot.paramMap.get('id') ?? '';
    if (id) {
      const loaded = await this.songsService.getSong(id);
      this.song.set(loaded);
    }
    this.loading.set(false);
  }
}
