import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { BookCatalogItem, BookReadingProgress } from '../models/book.model';
import { BooksService } from '../services/books.service';

@Component({
  selector: 'app-book-card',
  standalone: true,
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <a class="book-card" [routerLink]="['/books', book().id]">
      <div class="cover-wrap">
        @if (activeCoverUrl(); as src) {
          <img
            class="cover"
            [src]="src"
            [alt]="book().title"
            loading="lazy"
            (error)="onCoverError()"
          />
        } @else {
          <div class="cover fallback-jacket">
            <span class="jacket-spine" aria-hidden="true"></span>
            <strong class="jacket-title">{{ book().title }}</strong>
            <span class="jacket-author">{{ book().author }}</span>
          </div>
        }
        @if (progressPercent() !== null) {
          <div
            class="cover-progress-track"
            role="progressbar"
            [attr.aria-label]="book().title + ' reading progress'"
            aria-valuemin="0"
            aria-valuemax="100"
            [attr.aria-valuenow]="roundedProgress()"
          >
            <div
              class="cover-progress-fill"
              [style.width.%]="progressPercent()"
            ></div>
          </div>
        }
      </div>
      <div class="book-meta">
        <h3 class="book-title">{{ book().title }}</h3>
        <p class="book-author">{{ book().author }}</p>
        @if (book().subject || footerLabel()) {
          <div class="book-footer">
            @if (book().subject) {
              <span class="book-subject-pill">{{ book().subject }}</span>
            }
            @if (footerLabel(); as label) {
              <span
                class="book-footer-meta"
                [class.has-progress]="progressPercent() !== null"
              >{{ label }}</span>
            }
          </div>
        }
      </div>
    </a>
  `,
  styles: [
    `
      .book-card {
        display: flex;
        flex-direction: column;
        gap: 8px;
        border-radius: var(--radius-sm);
        text-decoration: none;
        color: inherit;
        transition: transform var(--dur-fast) var(--ease-standard);
      }

      .book-card:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 4px;
      }

      .cover-wrap {
        position: relative;
        aspect-ratio: 2 / 3;
        border-radius: var(--radius-sm);
        overflow: hidden;
        background-color: var(--surface-variant);
        border: var(--border-hairline) solid var(--surface-border);
        box-shadow: var(--shadow-1);
        transition:
          border-color var(--dur-fast) var(--ease-standard),
          box-shadow var(--dur-fast) var(--ease-standard),
          transform var(--dur-fast) var(--ease-standard);
      }

      @media (hover: hover) {
        .book-card:hover .cover-wrap {
          border-color: color-mix(in srgb, var(--accent) 45%, var(--surface-border));
          box-shadow: var(--shadow-2);
          transform: translateY(-2px);
        }

        .book-card:hover img.cover {
          transform: scale(1.025);
        }
      }

      .book-card:active .cover-wrap {
        transform: scale(0.985);
      }

      .cover {
        width: 100%;
        height: 100%;
        object-fit: cover;
        display: block;
        transition: transform var(--dur-normal) var(--ease-standard);
      }

      .cover.fallback-jacket {
        position: relative;
        padding: 14px 12px 14px 18px;
        display: flex;
        flex-direction: column;
        justify-content: space-between;
        background: linear-gradient(145deg, var(--surface-elevated), var(--surface-variant));
      }

      .jacket-spine {
        position: absolute;
        left: 0;
        top: 0;
        bottom: 0;
        width: 6px;
        background-color: var(--accent);
      }

      .jacket-title {
        font-size: 13px;
        line-height: 1.3;
      }

      .jacket-author {
        font-size: 11px;
        color: var(--on-surface-muted);
      }

      .cover-progress-track {
        position: absolute;
        left: 0;
        right: 0;
        bottom: 0;
        height: 4px;
        background-color: color-mix(in srgb, var(--scrim) 35%, transparent);
      }

      .cover-progress-fill {
        height: 100%;
        background-color: var(--accent);
      }

      .book-title {
        margin: 0;
        font-size: 14px;
        font-weight: 600;
        display: -webkit-box;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
        overflow: hidden;
      }

      .book-author {
        margin: 2px 0 0;
        font-size: 12px;
        color: var(--on-surface-muted);
      }

      .book-footer {
        margin-top: 6px;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
        min-width: 0;
      }

      .book-subject-pill {
        font-size: 10px;
        font-weight: 700;
        letter-spacing: 0.04em;
        text-transform: uppercase;
        line-height: 1.2;
        padding: 2px 6px;
        border-radius: var(--radius-xs);
        background-color: var(--accent-soft);
        color: var(--accent-text);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        max-width: 100%;
      }

      .book-footer-meta {
        font-size: 11px;
        font-weight: 600;
        color: var(--on-surface-muted);
        white-space: nowrap;
        flex-shrink: 0;
        margin-left: auto;
      }

      .book-footer-meta.has-progress {
        color: var(--accent-text);
      }
    `,
  ],
})
export class BookCardComponent {
  private readonly booksService = inject(BooksService);
  readonly book = input.required<BookCatalogItem>();
  readonly progress = input<BookReadingProgress | undefined>();
  readonly coverUrl = input<string | null>(null);

  private readonly fallbackIdx = signal<number>(0);

  readonly candidateUrls = computed<string[]>(() => {
    const file = this.book().coverFile;
    if (file) {
      return this.booksService.coverUrls(file);
    }
    const explicit = this.coverUrl();
    return explicit ? [explicit] : [];
  });

  readonly activeCoverUrl = computed<string | null>(() => {
    const urls = this.candidateUrls();
    const idx = this.fallbackIdx();
    return idx < urls.length ? urls[idx] : null;
  });

  onCoverError(): void {
    this.fallbackIdx.update((i) => i + 1);
  }

  readonly progressPercent = computed(() => {
    const p = this.progress();
    if (!p || p.totalChapters <= 0) return null;
    return Math.min(100, Math.max(0, (p.chapterIndex / p.totalChapters) * 100));
  });

  readonly roundedProgress = computed(() => {
    const pct = this.progressPercent();
    return pct === null ? 0 : Math.round(pct);
  });

  readonly footerLabel = computed<string | null>(() => {
    const pct = this.progressPercent();
    if (pct !== null) {
      return `${Math.round(pct)}%`;
    }
    const pages = this.book().totalPages;
    if (pages && pages > 0) {
      return `${pages}p`;
    }
    return null;
  });
}
