import { NgTemplateOutlet } from '@angular/common';
import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  HostListener,
  OnInit,
  TemplateRef,
  ViewChild,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { combineLatest } from 'rxjs';
import { ScreenClassService } from '../../../core/layout/screen-class.service';
import { HeaderSlotService } from '../../../core/services/header-slot.service';
import { DictionaryService } from '../../../core/services/dictionary.service';
import { ReaderAppearanceService } from '../../../core/services/reader-appearance.service';
import { ReaderFullscreenService } from '../../../core/services/reader-fullscreen.service';
import { ReaderSpreadFooterComponent } from '../../../shared/ui/reader-spread-footer.component';
import { computeSpreadMetrics, scrollToSpreadPage } from '../../../shared/ui/spread-pager';
import {
  InlineToolbarAnchor,
  ReaderParagraphPart,
  SelectedReaderSentence,
  TextSelectionAnchor,
  buildReaderParagraphParts,
  computeElementToolbarAnchor,
  defaultReaderToolbarAnchor,
  selectionMatchesColor,
} from '../../../shared/ui/text-highlight.util';
import { contrastColorFor } from '../../../shared/ui/highlight-palette';
import { ReaderNoteSheetComponent } from '../../../shared/ui/reader-note-sheet.component';
import { TextSelectionPopoverComponent } from '../../../shared/ui/text-selection-popover.component';
import { ReaderAutoFullscreenToggleComponent } from '../../../shared/ui/reader-auto-fullscreen-toggle.component';
import { BookAppearanceSheetComponent } from '../../books/components/book-appearance-sheet.component';
import { DictionarySheetComponent } from '../../books/components/dictionary-sheet.component';
import { ScriptureVerseSheetComponent } from '../../books/components/scripture-verse-sheet.component';
import {
  BookHighlightsService,
  ReaderNote,
} from '../../books/services/book-highlights.service';
import {
  ParsedScriptureRef,
  ScriptureRefParserService,
} from '../../books/services/scripture-ref-parser.service';
import {
  ArticleData,
  ArticleLine,
  formatArticleDate,
  isArticleQuote,
} from '../models/article.model';
import { ArticlesService } from '../services/articles.service';
import { ArticleControlsComponent } from '../widgets/article-controls.component';
import { ArticleCollectionsService } from '../services/article-collections.service';
import { articleShareUrl, formatArticleShareText, shareArticleText } from '../services/article-share';
import { CaToastService } from '../../../shared/ui/feedback/ca-toast.service';

@Component({
  selector: 'app-article-reader',
  standalone: true,
  imports: [
    NgTemplateOutlet,
    ArticleControlsComponent,
    ReaderSpreadFooterComponent,
    ReaderNoteSheetComponent,
    TextSelectionPopoverComponent,
    ReaderAutoFullscreenToggleComponent,
    BookAppearanceSheetComponent,
    DictionarySheetComponent,
    ScriptureVerseSheetComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ng-template #topbarCenter>
      <div class="tb-article-pill">
        <span class="material-symbols-rounded tb-ic">article</span>
        <span class="tb-title-text">{{ article()?.title || 'Article' }}</span>
      </div>
    </ng-template>

    <ng-template #topbarRight>
      <div class="tb-font-stepper" aria-label="Font size">
        <button
          type="button"
          class="tb-font-btn"
          aria-label="Decrease font size"
          title="Decrease font size"
          (click)="appearance.stepFontSize(-1)"
        >
          −
        </button>
        <span class="tb-font-val">{{ appearance.fontSize() }}</span>
        <button
          type="button"
          class="tb-font-btn"
          aria-label="Increase font size"
          title="Increase font size"
          (click)="appearance.stepFontSize(1)"
        >
          +
        </button>
      </div>
      <div class="tb-actions-pill">
        <button
          type="button"
          class="tb-action-btn"
          title="Display & Themes"
          aria-label="Display & Themes"
          (click)="showAppearance.set(true)"
        >
          <span class="material-symbols-rounded">palette</span>
        </button>
        <div class="tb-menu-wrap">
          <button
            type="button"
            class="tb-action-btn"
            aria-label="More article options"
            title="Share & Focus Mode"
            (click)="menuOpen.set(!menuOpen())"
          >
            <span class="material-symbols-rounded">more_vert</span>
          </button>
          @if (menuOpen()) {
            <div class="tb-overflow-menu" (click)="menuOpen.set(false)">
              <button
                type="button"
                class="tb-menu-item"
                (click)="shareArticle()"
              >
                <span class="material-symbols-rounded">share</span>
                Share Article
              </button>
              <button
                type="button"
                class="tb-menu-item"
                (click)="immersive.set(true)"
              >
                <span class="material-symbols-rounded">fullscreen</span>
                Focus Mode
              </button>
            </div>
          }
        </div>
      </div>
    </ng-template>

    <div
      class="article-page"
      [attr.data-paper]="appearance.paperTheme()"
      [class.spread-mode]="isPaginated()"
      [class.immersive]="immersive()"
      (pointerdown)="readerFullscreen.noteActivity('article')"
      (wheel)="readerFullscreen.noteActivity('article')"
      (touchstart)="readerFullscreen.noteActivity('article')"
      (click)="clearSelectionPopover()"
    >
      @if (!immersive() && screen.isCompact()) {
        <header class="reader-bar">
          <div class="bar-inner">
            <div class="bar-title">
              <span class="material-symbols-rounded">article</span>
              <span class="title-text">{{ article()?.title || 'Article' }}</span>
            </div>

            <div class="bar-actions">
              <button
                type="button"
                class="icon-btn"
                title="Share article link"
                aria-label="Share article link"
                (click)="shareArticle()"
              >
                <span class="material-symbols-rounded">share</span>
              </button>
              <button
                type="button"
                class="icon-btn aa-btn"
                title="Display & Layout"
                aria-label="Display & Layout"
                (click)="showAppearance.set(true)"
              >
                Aa
              </button>
              <button
                type="button"
                class="icon-btn"
                title="Focus mode (F)"
                aria-label="Focus mode"
                (click)="immersive.set(true)"
              >
                <span class="material-symbols-rounded">fullscreen</span>
              </button>
              <app-reader-auto-fullscreen-toggle />
            </div>
          </div>
        </header>
      } @else if (immersive()) {
        <button
          type="button"
          class="exit-focus-btn"
          title="Exit focus mode (Esc / F)"
          aria-label="Exit focus mode"
          (click)="immersive.set(false)"
        >
          <span class="material-symbols-rounded">fullscreen_exit</span>
        </button>
      }

      @if (!loading() && !error() && article()) {
        <div
          class="reading-progress-track"
          [class.below-bar]="!immersive() && screen.isCompact()"
          role="progressbar"
          aria-label="Reading progress"
          [attr.aria-valuenow]="roundedReadingProgress()"
          aria-valuemin="0"
          aria-valuemax="100"
        >
          <div
            class="reading-progress-fill"
            [style.width.%]="readingProgress()"
          ></div>
        </div>
      }

      <div
        class="reader-content"
        [class.reader-content-measure]="!isPaginated()"
        [attr.data-margin]="appearance.bookMargin()"
      >
        @if (loading()) {
          <div class="reader-skeleton" aria-label="Loading article">
            <div class="sk-eyebrow"></div>
            <div class="sk-title"></div>
            <div class="sk-meta"></div>
            @for (_ of skeletons; track $index) {
              <div class="sk-para" [class.short]="$index % 3 === 2"></div>
            }
          </div>
        } @else if (error()) {
          <div class="error-state ca-text-swap" role="alert">
            <span class="material-symbols-rounded error-icon" aria-hidden="true">wifi_off</span>
            <p class="status-msg">{{ error() }}</p>
            <button type="button" class="retry-btn" (click)="retryLoad()">
              <span class="material-symbols-rounded" aria-hidden="true">refresh</span>
              Retry
            </button>
          </div>
        } @else if (article(); as art) {
          <div class="spread-viewport ca-page-forward" #spreadViewport>
            <div class="spread-track" [attr.data-cols]="isPaginated() ? effectiveCols() : 1">
            <header class="article-hero ca-text-swap">
              <h1 class="hero-title font-display">{{ art.title }}</h1>
              <div class="hero-meta">
                <span>{{ art.author }}</span>
                @if (art.date) {
                  <span>·</span>
                  <span>{{ formatDate(art.date) }}</span>
                }
              </div>
              <app-article-controls [articleKey]="collections.key(lang(), art.id)" [reader]="true"
                [title]="art.title" [articleUrl]="articlesService.articlePublicUrl(art.id, lang())" />
            </header>

            <article
              class="article-body"
              [style.font-family]="appearance.activeFont().cssFamily"
              [style.font-size.px]="appearance.fontSize()"
              [style.line-height]="appearance.lineHeight()"
              [style.letter-spacing.em]="appearance.letterSpacing()"
              [style.text-align]="appearance.bookAlign()"
              (dblclick)="lookupFromSelection()"
            >
            @for (item of parsedLines(); track $index) {
              @if (item.line.isHeading) {
                <h2
                  class="article-heading"
                  [class.ca-stagger-item]="!isPaginated() && $index < 8"
                  [style.--stagger-i]="$index"
                >{{ item.line.text }}</h2>
              } @else if (isQuoteLine(item.line)) {
                @let quoteNote = noteForLine($index);
                <blockquote
                  class="article-quote"
                  [class.ca-stagger-item]="!isPaginated() && $index < 8"
                  [style.--stagger-i]="$index"
                >
                  <span class="quote-glyph" aria-hidden="true">“</span>
                  <div class="quote-body">
                    <p
                      class="article-para quote-text"
                      [attr.data-hl-scope]="articleScopeKey()"
                      [attr.data-hl-line]="$index"
                    >
                      <ng-container
                        [ngTemplateOutlet]="articleParaSentencesTpl"
                        [ngTemplateOutletContext]="{ lineIdx: $index, parts: item.parts }"
                      />
                    </p>
                    @if (quoteNote) {
                      <p class="para-note" (click)="$event.stopPropagation()">{{ quoteNote }}</p>
                    }
                  </div>
                </blockquote>
              } @else {
                @let lineNote = noteForLine($index);
                <div class="article-para-wrap">
                  <p
                    class="article-para"
                    [class.ca-stagger-item]="!isPaginated() && $index < 8"
                    [style.--stagger-i]="$index"
                    [attr.data-hl-scope]="articleScopeKey()"
                    [attr.data-hl-line]="$index"
                  >
                    <ng-container
                      [ngTemplateOutlet]="articleParaSentencesTpl"
                      [ngTemplateOutletContext]="{ lineIdx: $index, parts: item.parts }"
                    />
                  </p>
                  @if (lineNote) {
                    <p class="para-note" (click)="$event.stopPropagation()">{{ lineNote }}</p>
                  }
                </div>
              }
            }
          </article>

          <ng-template #articleParaSentencesTpl let-lineIdx="lineIdx" let-parts="parts">
            @for (part of parts; track $index) {
              @if (part.kind === 'gap') {
                <span>{{ part.text }}</span>
              } @else {
                @let badgeNote = sentenceOverlappingNote(lineIdx, part);
                @let cardNote = sentenceEndingNote(lineIdx, part);
                <span
                  class="sentence-span"
                  [class.sentence-selected]="isSentenceSelected(lineIdx, part.sentenceIndex)"
                  (click)="onSentenceClick($event, lineIdx, part)"
                >
                  @for (tok of part.tokens; track $index) {
                    @if (tok.ref) {
                      <button
                        type="button"
                        class="scripture-link"
                        [class.inline-hl]="!!tok.highlightColor"
                        [style.background-color]="tok.highlightColor ?? null"
                        [style.color]="tok.highlightColor ? contrastColor(tok.highlightColor) : null"
                        (click)="$event.stopPropagation(); activeScriptureRef.set(tok.ref!)"
                      >
                        {{ tok.text }}
                      </button>
                    } @else if (tok.highlightColor) {
                      <mark
                        class="inline-hl"
                        [style.background-color]="tok.highlightColor"
                        [style.color]="contrastColor(tok.highlightColor)"
                      >{{ tok.text }}</mark>
                    } @else {
                      <span>{{ tok.text }}</span>
                    }
                  }
                  @if (badgeNote) {
                    <button
                      type="button"
                      class="sentence-note-badge"
                      aria-label="Edit sentence note"
                      title="Edit note"
                      (click)="openSavedNote($event, badgeNote)"
                    >
                      <span class="material-symbols-rounded" aria-hidden="true">sticky_note_2</span>
                    </button>
                  }
                </span>
                @if (cardNote) {
                  <span
                    class="sentence-note-card"
                    role="button"
                    tabindex="0"
                    aria-label="View or edit sentence note"
                    (click)="openSavedNote($event, cardNote)"
                    (keydown.enter)="openSavedNote($event, cardNote)"
                  >
                    <span class="material-symbols-rounded sentence-note-card-ic" aria-hidden="true">sticky_note_2</span>
                    <span class="sentence-note-card-text">{{ cardNote.note }}</span>
                  </span>
                }
              }
            }
          </ng-template>
            <footer class="article-footer">
              <span class="footer-label">End of article</span>
              <button
                type="button"
                class="footer-share-btn"
                (click)="shareArticle()"
              >
                <span class="material-symbols-rounded" aria-hidden="true">share</span>
                Share
              </button>
            </footer>
          </div>
          </div>
        }
      </div>

      @if (isPaginated() && article() && !loading() && !error()) {
        <app-reader-spread-footer
          [label]="article()!.title"
          [page]="spreadPage()"
          [totalPages]="spreadTotalPages()"
          (prevPage)="goToSpreadPage(spreadPage() - 1)"
          (nextPage)="goToSpreadPage(spreadPage() + 1)"
        />
      }

      @if (hasActiveSelection()) {
        <app-text-selection-popover
          [anchor]="activeToolbarAnchor() ?? defaultToolbarAnchor"
          [floatingSheet]="true"
          [selectedCount]="activeSelectionCount()"
          [selectionUnitLabel]="'sentence'"
          [referenceLabel]="article()?.title || 'Article'"
          [activeColor]="activeSelectionColor()"
          [showClear]="activeSelectionHasHighlight()"
          [showAskAi]="false"
          [showNote]="activeTargetLineIndex() !== null"
          [hasNote]="activeTargetHasNote()"
          [showCopy]="true"
          [showShare]="true"
          [showClose]="true"
          (highlight)="highlightSelection($event)"
          (clear)="clearSelectionHighlight()"
          (openNote)="openNoteEditor()"
          (copy)="copySelection()"
          (share)="shareSelection()"
          (closed)="clearSelectionPopover()"
        />
      }

      @if (showNoteModal() && noteTarget(); as target) {
        <app-reader-note-sheet
          title="Article Note"
          ariaLabel="Article note"
          [previewText]="target.previewText"
          [initialText]="noteDraft()"
          [hasExistingNote]="hasExistingNote()"
          (saved)="saveNote($event)"
          (deleted)="deleteNote()"
          (closed)="closeNoteModal()"
        />
      }

      @if (showAppearance()) {
        <app-book-appearance-sheet (closed)="showAppearance.set(false)" />
      }

      @if (activeScriptureRef(); as sRef) {
        <app-scripture-verse-sheet
          [ref]="sRef"
          [language]="lang()"
          (closed)="activeScriptureRef.set(null)"
        />
      }

      @if (lookupWord(); as word) {
        <app-dictionary-sheet
          [word]="word"
          (closed)="lookupWord.set(null)"
        />
      }
    </div>
  `,
  styles: [
    `
      .article-page {
        min-height: calc(100dvh - var(--shell-top-offset));
        background-color: var(--reader-bg, var(--bg));
        color: var(--reader-fg, var(--on-surface));
        transition: background-color 180ms ease, color 180ms ease;
      }

      .reader-bar {
        position: sticky;
        top: var(--shell-top-offset);
        z-index: var(--z-topbar);
        background-color: color-mix(in srgb, var(--reader-bg, var(--bg)) 90%, transparent);
        backdrop-filter: blur(var(--blur-md));
        -webkit-backdrop-filter: blur(var(--blur-md));
        border-bottom: 1px solid var(--reader-border, var(--surface-border));
      }

      .bar-inner {
        height: var(--topbar-height);
        width: 100%;
        padding-inline: clamp(16px, 3vw, 32px);
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }

      .tb-article-pill {
        display: inline-flex;
        align-items: center;
        gap: 8px;
        height: 34px;
        padding: 0 14px;
        border-radius: var(--radius-pill);
        background-color: var(--surface-variant);
        border: 1px solid var(--surface-border);
        min-width: 0;
        max-width: 100%;
        font-weight: 700;
        font-size: 13px;
        color: var(--on-surface);
      }

      .tb-ic {
        font-size: 17px;
        color: var(--on-surface-muted);
        flex-shrink: 0;
      }

      .tb-title-text {
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        min-width: 0;
      }

      .tb-font-stepper {
        display: inline-flex;
        align-items: center;
        height: 32px;
        padding: 0 2px;
        border-radius: var(--radius-pill);
        background-color: var(--surface-variant);
        border: 1px solid var(--surface-border);
      }

      .tb-font-btn {
        width: 26px;
        height: 28px;
        border-radius: var(--radius-pill);
        display: grid;
        place-items: center;
        color: var(--on-surface);
        font-size: 15px;
        font-weight: 600;
      }

      .tb-font-btn:hover {
        background-color: var(--accent-soft);
        color: var(--accent-text);
      }

      .tb-font-btn:focus-visible,
      .tb-action-btn:focus-visible,
      .tb-menu-item:focus-visible,
      .icon-btn:focus-visible,
      .exit-focus-btn:focus-visible,
      .scripture-link:focus-visible,
      .retry-btn:focus-visible,
      .footer-share-btn:focus-visible {
        outline: 2px solid var(--accent);
        outline-offset: 2px;
      }

      .tb-font-val {
        min-width: 22px;
        text-align: center;
        font-size: 12px;
        font-weight: 600;
        color: var(--on-surface-muted);
      }

      .tb-menu-wrap {
        position: relative;
      }

      .tb-overflow-menu {
        position: absolute;
        top: calc(100% + 6px);
        right: 0;
        min-width: 170px;
        padding: 6px;
        border-radius: var(--radius-md);
        background-color: var(--surface);
        border: 1px solid var(--surface-border);
        box-shadow: 0 10px 28px color-mix(in srgb, var(--scrim) 24%, transparent);
        display: flex;
        flex-direction: column;
        gap: 2px;
        z-index: var(--z-drawer-backdrop);
      }

      .tb-menu-item {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 8px 10px;
        border-radius: var(--radius-sm);
        color: var(--on-surface);
        font-size: 13px;
        font-weight: 500;
        text-align: left;
      }

      .tb-menu-item:hover {
        background-color: var(--surface-variant);
      }

      .tb-menu-item .material-symbols-rounded {
        font-size: 18px;
        color: var(--on-surface-muted);
      }

      .tb-actions-pill {
        display: inline-flex;
        align-items: center;
        gap: 2px;
        height: 32px;
        padding: 0 4px;
        border-radius: var(--radius-pill);
        background-color: var(--surface-variant);
        border: 1px solid var(--surface-border);
      }

      .tb-action-btn {
        width: 28px;
        height: 26px;
        border-radius: var(--radius-pill);
        display: grid;
        place-items: center;
        color: var(--on-surface);
      }

      .tb-action-btn:hover:not(:disabled) {
        background-color: color-mix(in srgb, var(--on-surface) 8%, transparent);
      }

      .tb-action-btn:disabled {
        opacity: 0.35;
        cursor: default;
      }

      .tb-action-btn .material-symbols-rounded {
        font-size: 18px;
      }

      .bar-title {
        display: inline-flex;
        align-items: center;
        gap: 8px;
        min-width: 0;
        font-weight: 700;
        font-size: 15px;
      }

      .title-text {
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .bar-actions {
        display: flex;
        align-items: center;
        gap: 4px;
        flex-shrink: 0;
      }

      .aa-btn {
        font-family: Georgia, serif;
        font-weight: 700;
        font-size: 16px;
      }

      .exit-focus-btn {
        position: fixed;
        top: calc(var(--shell-top-offset) + 12px);
        right: 16px;
        z-index: var(--z-dropdown);
        width: 40px;
        height: 40px;
        border-radius: var(--radius-pill);
        background-color: var(--surface);
        color: var(--on-surface);
        border: 1px solid var(--surface-border);
        display: grid;
        place-items: center;
        opacity: 0.75;
      }

      .reader-content {
        width: 100%;
        padding: 28px clamp(16px, 3vw, 40px) 64px;
      }

      .reader-content[data-margin='narrow'] {
        padding-inline: clamp(16px, 5vw, 72px);
      }

      .reader-content[data-margin='wide'] {
        padding-inline: clamp(12px, 1.5vw, 24px);
      }

      .article-page.spread-mode {
        height: calc(100dvh - var(--shell-top-offset) - var(--shell-bottom-offset, 0px));
        min-height: 0;
        display: flex;
        flex-direction: column;
        overflow: hidden;
      }

      .article-page.spread-mode.immersive {
        height: 100dvh;
      }

      .article-page.spread-mode .reader-bar {
        position: static;
        top: auto;
        flex-shrink: 0;
      }

      .article-page.spread-mode .reader-content {
        flex: 1;
        min-height: 0;
        display: flex;
        flex-direction: column;
        padding-top: 20px;
        padding-bottom: 12px;
        overflow: hidden;
      }

      .article-page.spread-mode .spread-viewport {
        flex: 1;
        min-height: 0;
        overflow: hidden;
      }

      .spread-mode .spread-track[data-cols='1'],
      .spread-track[data-cols='2'],
      .spread-track[data-cols='3'] {
        height: 100%;
        column-fill: auto;
        column-gap: 44px;
        column-rule: 1px solid var(--reader-border, var(--surface-border));
      }

      .spread-mode .spread-track[data-cols='1'] {
        column-count: 1;
      }

      .spread-track[data-cols='2'] {
        column-count: 2;
      }

      .spread-track[data-cols='3'] {
        column-count: 3;
      }

      .spread-mode .spread-track[data-cols='1'] .article-heading,
      .spread-track[data-cols='2'] .article-heading,
      .spread-track[data-cols='3'] .article-heading {
        break-inside: avoid;
        break-after: avoid;
        margin-bottom: 12px;
      }

      .spread-mode .spread-track[data-cols='1'] .article-para,
      .spread-track[data-cols='2'] .article-para,
      .spread-track[data-cols='3'] .article-para {
        orphans: 2;
        widows: 2;
        margin-bottom: 12px;
      }

      .spread-mode .spread-track[data-cols='1'] .article-hero,
      .spread-track[data-cols='2'] .article-hero,
      .spread-track[data-cols='3'] .article-hero {
        break-inside: avoid;
      }

      .article-hero {
        margin-bottom: 24px;
        padding-bottom: 18px;
        border-bottom: 1px solid var(--reader-border, var(--surface-border));
      }

      .hero-eyebrow {
        display: block;
        font-size: 12px;
        font-weight: 700;
        letter-spacing: 0.06em;
        text-transform: uppercase;
        color: var(--accent-text);
        margin-bottom: 6px;
      }

      .hero-title {
        margin: 0 0 8px;
        font-size: clamp(22px, 3vw, 30px);
        line-height: 1.25;
        font-weight: 700;
      }

      .hero-meta {
        display: flex;
        align-items: center;
        gap: 6px;
        flex-wrap: wrap;
        font-size: 13px;
        color: var(--reader-muted, var(--on-surface-muted));
      }

      .article-body {
        display: flex;
        flex-direction: column;
        gap: 12px;
      }

      .article-page.spread-mode .article-body {
        display: block;
      }

      .article-page.spread-mode .article-para-wrap {
        margin-bottom: 12px;
      }

      .article-heading {
        margin: 16px 0 4px;
        font-size: 1.15em;
        font-weight: 700;
      }

      .article-para {
        margin: 0;
      }

      .article-quote {
        margin: 0.4em 0 1.35em;
        padding: 14px 16px;
        border-radius: var(--radius-lg);
        background: color-mix(in srgb, var(--accent) 8%, transparent);
        border: 1px solid color-mix(in srgb, var(--accent) 22%, transparent);
        border-left: 4px solid var(--accent);
        display: flex;
        align-items: flex-start;
        gap: 10px;
      }

      .quote-glyph {
        font-size: 2rem;
        line-height: 0.9;
        font-weight: 700;
        color: color-mix(in srgb, var(--accent) 55%, transparent);
        user-select: none;
        flex-shrink: 0;
      }

      .quote-body {
        min-width: 0;
        flex: 1;
      }

      .quote-text {
        margin: 0;
        font-style: italic;
        font-weight: 500;
      }

      .article-para-wrap {
        display: flex;
        flex-direction: column;
      }

      .para-note {
        margin: 6px 0 2px;
        padding: 6px 10px;
        border-radius: var(--radius-sm);
        background-color: var(--accent-soft);
        border-left: 2px solid var(--accent);
        font-size: 0.85em;
        color: var(--reader-muted, var(--on-surface-muted));
      }

      .reader-skeleton {
        padding: 20px 0;
        display: flex;
        flex-direction: column;
        gap: 12px;
      }

      .sk-eyebrow {
        width: 140px;
        height: 20px;
        border-radius: var(--radius-pill);
        background: var(--surface-variant);
      }

      .sk-title {
        width: 78%;
        height: 28px;
        border-radius: var(--radius-sm);
        background: var(--surface-variant);
      }

      .sk-meta {
        width: 180px;
        height: 14px;
        margin-bottom: 12px;
        border-radius: var(--radius-sm);
        background: var(--surface-variant);
      }

      .sk-para {
        width: 100%;
        height: 15px;
        border-radius: var(--radius-sm);
        background: var(--surface-variant);
      }

      .sk-para.short {
        width: 72%;
      }

      .inline-hl {
        color: var(--scrim);
        border-radius: 3px;
        padding: 1px 0;
        cursor: pointer;
      }

      .sentence-span {
        cursor: pointer;
        border-radius: 3px;
        transition: background-color 120ms ease;
      }

      @media (hover: hover) {
        .sentence-span:hover {
          background-color: color-mix(in srgb, var(--accent) 8%, transparent);
        }
      }

      .sentence-span.sentence-selected {
        text-decoration: underline;
        text-decoration-color: var(--accent);
        text-decoration-thickness: 2px;
        text-underline-offset: 4px;
        background-color: color-mix(in srgb, var(--accent) 12%, transparent);
      }

      .sentence-note-badge {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        vertical-align: middle;
        margin-inline-start: 4px;
        padding: 2px 5px;
        border-radius: var(--radius-pill);
        border: 1px solid color-mix(in srgb, var(--accent) 30%, transparent);
        background-color: var(--accent-soft);
        color: var(--accent-text);
        cursor: pointer;
        line-height: 1;
      }

      .sentence-note-badge .material-symbols-rounded {
        font-size: 13px;
      }

      .sentence-note-card {
        display: flex;
        align-items: flex-start;
        gap: 6px;
        margin: 6px 0 8px;
        padding: 6px 10px;
        border-radius: var(--radius-sm);
        background-color: var(--accent-soft);
        border-left: 2px solid var(--accent);
        font-size: 0.85em;
        line-height: 1.45;
        font-style: normal;
        color: var(--reader-muted, var(--on-surface-muted));
        cursor: pointer;
      }

      .sentence-note-card-ic {
        font-size: 15px;
        color: var(--accent-text);
        margin-top: 2px;
        flex-shrink: 0;
      }

      .sentence-note-card-text {
        min-width: 0;
        overflow-wrap: anywhere;
      }

      .scripture-link {
        color: var(--accent-text);
        text-decoration: underline;
        text-decoration-style: dotted;
        text-underline-offset: 3px;
        font-weight: 600;
        border-radius: var(--radius-xs);
      }

      .reading-progress-track {
        position: sticky;
        top: var(--shell-top-offset);
        z-index: calc(var(--z-topbar) - 1);
        width: 100%;
        height: 3px;
        background-color: var(--surface-variant);
        overflow: hidden;
        pointer-events: none;
        flex-shrink: 0;
      }

      .reading-progress-track.below-bar {
        top: calc(var(--shell-top-offset) + var(--topbar-height));
      }

      .article-page.immersive .reading-progress-track {
        top: 0;
      }

      .article-page.spread-mode .reading-progress-track {
        position: static;
        top: auto;
      }

      .reading-progress-fill {
        height: 100%;
        width: 0;
        border-radius: 0 var(--radius-pill) var(--radius-pill) 0;
        background-color: var(--accent);
        transition: width var(--dur-fast) var(--ease-standard);
      }

      .error-state {
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 12px;
        padding: 48px 16px;
        text-align: center;
      }

      .error-icon {
        font-size: 48px;
        color: var(--reader-muted, var(--on-surface-muted));
      }

      .status-msg {
        text-align: center;
        margin: 0;
        color: var(--reader-fg, var(--on-surface));
        font-size: 16px;
        font-weight: 500;
      }

      .retry-btn {
        display: inline-flex;
        align-items: center;
        gap: 8px;
        padding: 10px 20px;
        margin-top: 8px;
        border-radius: var(--radius-pill);
        background-color: var(--accent-text);
        color: var(--on-accent);
        font-size: 14px;
        font-weight: 600;
        cursor: pointer;
        border: none;
      }

      .retry-btn:hover {
        opacity: 0.92;
      }

      .retry-btn .material-symbols-rounded {
        font-size: 18px;
      }

      .article-footer {
        margin-top: 32px;
        padding: 18px 0 8px;
        border-top: 1px solid var(--reader-border, var(--surface-border));
        display: flex;
        align-items: center;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: 12px;
        break-inside: avoid;
      }

      .footer-label {
        font-size: 13px;
        font-weight: 500;
        color: var(--reader-muted, var(--on-surface-muted));
      }

      .footer-share-btn {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 8px 14px;
        border-radius: var(--radius-pill);
        background: transparent;
        color: var(--accent-text, var(--accent));
        font-size: 13px;
        font-weight: 600;
        cursor: pointer;
        border: none;
        transition: background-color var(--dur-fast) var(--ease-standard);
      }

      .footer-share-btn:hover {
        background-color: var(--accent-soft);
      }

      .footer-share-btn .material-symbols-rounded {
        font-size: 16px;
      }
    `,
  ],
})
export class ArticleReaderComponent implements OnInit, AfterViewInit {
  readonly collections = inject(ArticleCollectionsService);
  private progressTimer?: ReturnType<typeof setTimeout>;
  private spreadMetricsTimer?: ReturnType<typeof setTimeout>;
  private restoreTimer?: ReturnType<typeof setTimeout>;
  private pendingProgress?: () => void;
  private restoring = false;
  private get collectionKey(): string {
    return this.collections.key(this.lang(), this.article()?.id ?? '');
  }
  readonly readingProgress = signal<number>(0);
  readonly roundedReadingProgress = computed(() => Math.round(this.readingProgress()));

  private computeReadingPercent(): number {
    const doc = document.scrollingElement;
    const max = doc ? doc.scrollHeight - window.innerHeight : 0;
    return this.isPaginated()
      ? (this.spreadTotalPages() <= 1
          ? 100
          : Math.min(100, Math.max(0, (this.spreadPage() - 1) / (this.spreadTotalPages() - 1) * 100)))
      : max > 0
        ? (window.scrollY >= max - 1 ? 100 : Math.min(100, Math.max(0, window.scrollY / max * 100)))
        : 0;
  }

  private updateReadingProgress(): void {
    if (!this.article()) {
      this.readingProgress.set(0);
      return;
    }
    this.readingProgress.set(this.computeReadingPercent());
  }

  @HostListener('window:scroll')
  trackReading(): void {
    if (this.restoring || !this.article()) return;
    const vp = this.spreadViewportRef?.nativeElement;
    const percent = this.computeReadingPercent();
    this.readingProgress.set(percent);
    if (percent <= 0) return;
    const key = this.collectionKey;
    clearTimeout(this.progressTimer);
    const anchor = Math.round(vp?.scrollLeft ?? window.scrollY);
    this.pendingProgress = () => this.collections.position(key, percent, anchor);
    this.progressTimer = setTimeout(() => this.flushProgress(), 300);
  }
  private flushProgress(): void {
    clearTimeout(this.progressTimer);
    const pending = this.pendingProgress;
    this.pendingProgress = undefined;
    pending?.();
  }
  private readonly route = inject(ActivatedRoute);
  readonly articlesService = inject(ArticlesService);
  private readonly scriptureParser = inject(ScriptureRefParserService);
  private readonly highlightsService = inject(BookHighlightsService);
  readonly appearance = inject(ReaderAppearanceService);
  readonly screen = inject(ScreenClassService);
  readonly readerFullscreen = inject(ReaderFullscreenService);
  private readonly headerSlot = inject(HeaderSlotService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly toast = inject(CaToastService);

  @ViewChild('topbarCenter') topbarCenterRef?: TemplateRef<unknown>;
  @ViewChild('topbarRight') topbarRightRef?: TemplateRef<unknown>;
  @ViewChild('spreadViewport') spreadViewportRef?: ElementRef<HTMLDivElement>;
  private readonly viewInitialized = signal<boolean>(false);

  readonly spreadPage = signal<number>(1);
  readonly spreadTotalPages = signal<number>(1);

  readonly effectiveCols = computed(() =>
    this.appearance.effectiveColumns(this.screen.screenClass()),
  );

  readonly isPaginated = computed(
    () => this.effectiveCols() >= 2 || this.appearance.singleColPaginated(),
  );

  constructor() {
    this.destroyRef.onDestroy(this.readerFullscreen.registerReader('article', () => this.immersive.set(true)));
    effect(() => this.readerFullscreen.setFullscreen('article', this.immersive()));
    this.destroyRef.onDestroy(() => this.headerSlot.clear());
    this.destroyRef.onDestroy(() => {
      this.loadSeq++;
      clearTimeout(this.spreadMetricsTimer);
      clearTimeout(this.restoreTimer);
      this.flushProgress();
    });
    effect(() => {
      if (!this.viewInitialized()) return;
      if (this.screen.isMediumOrExpanded() && !this.immersive()) {
        this.headerSlot.setTemplates(
          this.topbarCenterRef ?? null,
          this.topbarRightRef ?? null,
        );
      } else {
        this.headerSlot.clear();
      }
    });

    effect(() => {
      const paginated = this.isPaginated();
      this.effectiveCols();
      this.appearance.fontSize();
      this.appearance.lineHeight();
      this.appearance.letterSpacing();
      this.appearance.fontId();
      this.appearance.bookMargin();
      this.article();
      clearTimeout(this.spreadMetricsTimer);
      if (paginated) {
        window.scrollTo({ top: 0, behavior: 'auto' });
        this.spreadMetricsTimer = setTimeout(() => this.refreshSpreadMetrics(), 60);
      }
    });
  }

  ngAfterViewInit(): void {
    this.viewInitialized.set(true);
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(() => {
        if (this.isPaginated()) {
          this.refreshSpreadMetrics();
        }
      });
      if (this.spreadViewportRef?.nativeElement) {
        ro.observe(this.spreadViewportRef.nativeElement);
      }
      this.destroyRef.onDestroy(() => ro.disconnect());
    }
  }

  goToSpreadPage(next: number): void {
    const vp = this.spreadViewportRef?.nativeElement;
    if (!vp) return;
    const total = this.spreadTotalPages();
    const clamped = Math.min(total, Math.max(1, next));
    this.spreadPage.set(clamped);
    scrollToSpreadPage(vp, clamped, 44, false);
    this.updateReadingProgress();
    this.trackReading();
  }

  private refreshSpreadMetrics(): void {
    const vp = this.spreadViewportRef?.nativeElement;
    if (!vp) return;
    const { totalPages } = computeSpreadMetrics(vp, 44);
    this.spreadTotalPages.set(totalPages);
    if (this.spreadPage() > totalPages) {
      this.spreadPage.set(totalPages);
      scrollToSpreadPage(vp, totalPages, 44, false);
    }
    this.updateReadingProgress();
  }

  readonly article = signal<ArticleData | null>(null);
  readonly lang = signal<string>('en');
  readonly loading = signal<boolean>(true);
  readonly error = signal<string | null>(null);
  readonly showAppearance = signal<boolean>(false);
  readonly showNoteModal = signal<boolean>(false);
  readonly noteDraft = signal<string>('');
  private readonly directNoteTarget = signal<{
    line: number;
    start?: number;
    end?: number;
    previewText: string;
    lineText: string;
  } | null>(null);
  readonly menuOpen = signal<boolean>(false);
  readonly immersive = signal<boolean>(false);
  readonly activeScriptureRef = signal<ParsedScriptureRef | null>(null);
  readonly lookupWord = signal<string | null>(null);
  readonly selectionAnchor = signal<TextSelectionAnchor | null>(null);
  readonly selectedSentences = signal<Record<string, SelectedReaderSentence>>({});
  readonly sentenceToolbarAnchor = signal<InlineToolbarAnchor | null>(null);
  readonly defaultToolbarAnchor: InlineToolbarAnchor = defaultReaderToolbarAnchor();

  readonly articleScopeKey = computed(() => {
    const art = this.article();
    return art ? `article:${art.id}:${this.lang()}` : '';
  });

  readonly orderedSelectedSentences = computed<SelectedReaderSentence[]>(() =>
    Object.values(this.selectedSentences()).sort(
      (a, b) => a.line - b.line || a.start - b.start,
    ),
  );

  readonly hasActiveSelection = computed<boolean>(
    () =>
      this.orderedSelectedSentences().length > 0 ||
      this.selectionAnchor() !== null,
  );

  readonly activeSelectionCount = computed<number>(() => {
    const sentences = this.orderedSelectedSentences();
    return sentences.length > 0 ? sentences.length : 1;
  });

  readonly activeToolbarAnchor = computed<InlineToolbarAnchor | null>(
    () => this.sentenceToolbarAnchor() ?? this.selectionAnchor(),
  );

  readonly activeTargetLineIndex = computed<number | null>(() => {
    const sentences = this.orderedSelectedSentences();
    if (sentences.length > 0) return sentences[0].line;
    return this.selectionAnchor()?.line ?? null;
  });

  readonly parsedLines = computed(() => {
    const art = this.article();
    const scope = this.articleScopeKey();
    const rangeMap = this.highlightsService.textRanges();
    const lineRanges = scope ? (rangeMap[scope] ?? []) : [];
    const titleNorm = (art?.title ?? '').trim().toLowerCase();
    return (art?.lines ?? [])
      .filter(
        (line, index) =>
          !(
            index === 0 &&
            line.isHeading &&
            titleNorm &&
            line.text.trim().toLowerCase() === titleNorm
          ),
      )
      .map((line, idx) => {
        const baseTokens = line.isHeading
          ? []
          : this.scriptureParser.parse(line.text);
        const rangesForThis = lineRanges.filter((r) => r.line === idx);
        return {
          line,
          parts: line.isHeading
            ? ([] as ReaderParagraphPart[])
            : buildReaderParagraphParts(line.text, baseTokens, rangesForThis),
        };
      });
  });

  private sentenceSelectionKey(lineIdx: number, sentenceIndex: number): string {
    return `${this.articleScopeKey()}:${lineIdx}:${sentenceIndex}`;
  }

  isSentenceSelected(lineIdx: number, sentenceIndex: number): boolean {
    return Boolean(
      this.selectedSentences()[this.sentenceSelectionKey(lineIdx, sentenceIndex)],
    );
  }

  noteForLine(lineIdx: number): string {
    const scope = this.articleScopeKey();
    if (!scope) return '';
    return this.highlightsService.noteForScope?.(scope, lineIdx) ?? '';
  }

  private sentenceNotesForLine(lineIdx: number): ReaderNote[] {
    const scope = this.articleScopeKey();
    if (!scope) return [];
    return (
      this.highlightsService.scopeNotesForLine?.(scope, lineIdx).filter(
        (n) => n.start !== undefined && n.end !== undefined,
      ) ?? []
    );
  }

  sentenceOverlappingNote(
    lineIdx: number,
    part: Extract<ReaderParagraphPart, { kind: 'sentence' }>,
  ): ReaderNote | null {
    return (
      this.sentenceNotesForLine(lineIdx).find(
        (n) => n.start! < part.end && n.end! > part.start,
      ) ?? null
    );
  }

  sentenceEndingNote(
    lineIdx: number,
    part: Extract<ReaderParagraphPart, { kind: 'sentence' }>,
  ): ReaderNote | null {
    return (
      this.sentenceNotesForLine(lineIdx).find(
        (n) => n.end! > part.start && n.end! <= part.end,
      ) ?? null
    );
  }

  openSavedNote(event: Event, note: ReaderNote): void {
    event.stopPropagation();
    this.directNoteTarget.set({
      line: note.line,
      start: note.start,
      end: note.end,
      previewText: note.text,
      lineText: this.parsedLines()[note.line]?.line.text ?? note.text,
    });
    this.noteDraft.set(note.note);
    this.showNoteModal.set(true);
  }

  onSentenceClick(
    event: MouseEvent,
    lineIdx: number,
    part: Extract<ReaderParagraphPart, { kind: 'sentence' }>,
  ): void {
    const sel = typeof window !== 'undefined' ? window.getSelection() : null;
    if (sel && !sel.isCollapsed && sel.toString().trim().length > 0) {
      return;
    }
    event.stopPropagation();
    this.selectionAnchor.set(null);

    const scope = this.articleScopeKey();
    if (!scope) return;
    const key = this.sentenceSelectionKey(lineIdx, part.sentenceIndex);
    const next = { ...this.selectedSentences() };
    if (next[key]) {
      delete next[key];
    } else {
      next[key] = {
        key,
        scopeKey: scope,
        line: lineIdx,
        sentenceIndex: part.sentenceIndex,
        start: part.start,
        end: part.end,
        text: part.text,
      };
    }
    this.selectedSentences.set(next);
    if (Object.keys(next).length === 0) {
      this.sentenceToolbarAnchor.set(null);
      return;
    }
    const anchor = computeElementToolbarAnchor(event.currentTarget as HTMLElement);
    this.sentenceToolbarAnchor.set(anchor ?? this.defaultToolbarAnchor);
  }

  private readonly sentenceHighlightState = computed(() => {
    const sentences = this.orderedSelectedSentences();
    if (sentences.length === 0) return { hasHighlight: false, color: null as string | null };
    return selectionMatchesColor(sentences, (scope, line) =>
      this.highlightsService.rangesForLine(scope, line),
    );
  });

  readonly activeSelectionColor = computed<string | null>(() => {
    if (this.orderedSelectedSentences().length > 0) {
      return this.sentenceHighlightState().color;
    }
    const selAnchor = this.selectionAnchor();
    if (!selAnchor) return null;
    const ranges = this.highlightsService.rangesForLine(
      selAnchor.scopeKey,
      selAnchor.line,
    );
    const match = ranges.find(
      (r) => r.end > selAnchor.start && r.start < selAnchor.end,
    );
    return match?.color ?? null;
  });

  readonly activeSelectionHasHighlight = computed<boolean>(() => {
    if (this.orderedSelectedSentences().length > 0) {
      return this.sentenceHighlightState().hasHighlight;
    }
    return Boolean(this.activeSelectionColor());
  });

  readonly activeTargetHasNote = computed<boolean>(() => {
    const scope = this.articleScopeKey();
    if (!scope) return false;
    const sentences = this.orderedSelectedSentences();
    if (sentences.length > 0) {
      return sentences.some((s) =>
        Boolean(this.highlightsService.noteForScope?.(scope, s.line, s.start, s.end)),
      );
    }
    const idx = this.activeTargetLineIndex();
    return idx !== null ? Boolean(this.noteForLine(idx)) : false;
  });

  readonly noteTarget = computed<{
    line: number;
    start?: number;
    end?: number;
    previewText: string;
    lineText: string;
  } | null>(() => {
    const direct = this.directNoteTarget();
    if (direct) return direct;
    const sentences = this.orderedSelectedSentences();
    if (sentences.length > 0) {
      const first = sentences[0];
      const sameLine = sentences.filter((s) => s.line === first.line);
      const lastOnFirstLine = sameLine[sameLine.length - 1];
      const previewText = sentences.map((s) => s.text).join(' ');
      const lineText = this.parsedLines()[first.line]?.line.text ?? previewText;
      return {
        line: first.line,
        start: first.start,
        end: lastOnFirstLine.end,
        previewText,
        lineText,
      };
    }
    const selAnchor = this.selectionAnchor();
    if (!selAnchor) return null;
    const lineText = this.parsedLines()[selAnchor.line]?.line.text ?? selAnchor.text;
    return {
      line: selAnchor.line,
      start: selAnchor.start,
      end: selAnchor.end,
      previewText: selAnchor.text,
      lineText,
    };
  });

  readonly hasExistingNote = computed(() => {
    const scope = this.articleScopeKey();
    const target = this.noteTarget();
    if (!scope || !target) return false;
    return (
      this.highlightsService
        .noteForScope?.(scope, target.line, target.start, target.end)
        .trim().length ?? 0
    ) > 0;
  });

  openNoteEditor(): void {
    this.directNoteTarget.set(null);
    const scope = this.articleScopeKey();
    const target = this.noteTarget();
    if (!scope || !target) return;
    this.noteDraft.set(
      this.highlightsService.noteForScope?.(
        scope,
        target.line,
        target.start,
        target.end,
      ) ?? '',
    );
    this.showNoteModal.set(true);
  }

  closeNoteModal(): void {
    this.showNoteModal.set(false);
    this.directNoteTarget.set(null);
  }

  saveNote(draftText: string): void {
    const scope = this.articleScopeKey();
    const target = this.noteTarget();
    if (!scope || !target) return;
    if (draftText.trim().length === 0 && !this.hasExistingNote()) return;
    this.highlightsService.saveNoteForScope?.(
      scope,
      target.line,
      target.previewText,
      draftText,
      target.start,
      target.end,
    );
    this.closeNoteModal();
    this.clearSelectionPopover();
  }

  deleteNote(): void {
    const scope = this.articleScopeKey();
    const target = this.noteTarget();
    if (!scope || !target) return;
    this.highlightsService.saveNoteForScope?.(
      scope,
      target.line,
      target.previewText,
      '',
      target.start,
      target.end,
    );
    this.noteDraft.set('');
    this.closeNoteModal();
    this.clearSelectionPopover();
  }

  highlightSelection(color: string): void {
    const sentences = this.orderedSelectedSentences();
    if (sentences.length > 0) {
      for (const s of sentences) {
        this.highlightsService.addRange(
          s.scopeKey,
          s.line,
          s.start,
          s.end,
          s.text,
          color,
        );
      }
      this.clearSelectionPopover();
      return;
    }
    const anchor = this.selectionAnchor();
    if (!anchor) return;
    this.highlightsService.addRange(
      anchor.scopeKey,
      anchor.line,
      anchor.start,
      anchor.end,
      anchor.text,
      color,
    );
    this.clearSelectionPopover();
  }

  clearSelectionHighlight(): void {
    const sentences = this.orderedSelectedSentences();
    if (sentences.length > 0) {
      for (const s of sentences) {
        this.highlightsService.clearRange(s.scopeKey, s.line, s.start, s.end);
      }
      this.clearSelectionPopover();
      return;
    }
    const anchor = this.selectionAnchor();
    if (!anchor) return;
    this.highlightsService.clearRange(
      anchor.scopeKey,
      anchor.line,
      anchor.start,
      anchor.end,
    );
    this.clearSelectionPopover();
  }

  defineSelection(): void {
    const anchor = this.selectionAnchor();
    const raw =
      this.orderedSelectedSentences().map((s) => s.text).join(' ') ||
      anchor?.text ||
      window.getSelection()?.toString().trim() ||
      '';
    const firstWord = DictionaryService.cleanWord(raw.split(/\s+/)[0] ?? '');
    if (firstWord && firstWord.length >= 2) {
      this.lookupWord.set(firstWord);
    }
    this.clearSelectionPopover();
  }

  copySelection(): void {
    const sentences = this.orderedSelectedSentences();
    const text =
      sentences.length > 0
        ? sentences.map((s) => s.text).join(' ')
        : this.selectionAnchor()?.text;
    if (!text) return;
    void navigator.clipboard?.writeText(text);
    this.clearSelectionPopover();
  }

  clearSelectionPopover(): void {
    if (this.showNoteModal()) return;
    window.getSelection()?.removeAllRanges();
    this.selectedSentences.set({});
    this.sentenceToolbarAnchor.set(null);
    this.selectionAnchor.set(null);
  }

  readonly readingMinutes = computed(() => {
    const words = (this.article()?.lines ?? []).reduce(
      (acc, l) => acc + (l.text ? l.text.split(/\s+/).length : 0),
      0,
    );
    return Math.max(1, Math.round(words / 220));
  });

  @HostListener('window:keydown', ['$event'])
  onKeyDown(event: KeyboardEvent): void {
    this.readerFullscreen.noteActivity('article');
    const target = event.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')
    ) {
      return;
    }
    if (event.key === 'Escape') {
      this.closeNoteModal();
      this.clearSelectionPopover();
      this.showAppearance.set(false);
      this.activeScriptureRef.set(null);
      this.lookupWord.set(null);
      this.immersive.set(false);
    } else if (event.key === 'f' || event.key === 'F') {
      this.immersive.set(!this.immersive());
    } else if (
      this.isPaginated() &&
      !this.showNoteModal() &&
      !this.showAppearance() &&
      !this.activeScriptureRef() &&
      !this.lookupWord()
    ) {
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        this.goToSpreadPage(this.spreadPage() - 1);
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        this.goToSpreadPage(this.spreadPage() + 1);
      }
    }
  }

  ngOnInit(): void {
    combineLatest([this.route.paramMap, this.route.queryParamMap]).subscribe(
      ([params, query]) => {
        const id = params.get('id');
        if (!id) return;
        const lang = query.get('lang') ?? 'en';
        void this.load(id, lang);
      },
    );
  }

  private loadSeq = 0;
  private currentId: string | null = null;
  readonly skeletons = Array.from({ length: 6 });
  readonly formatDate = formatArticleDate;
  readonly isQuoteLine = isArticleQuote;

  retryLoad(): void {
    if (!this.currentId) return;
    void this.load(this.currentId, this.lang());
  }

  private async load(id: string, lang: string): Promise<void> {
    this.flushProgress();
    clearTimeout(this.restoreTimer);
    this.closeNoteModal();
    this.clearSelectionPopover();
    const seq = ++this.loadSeq;
    this.currentId = id;
    this.lang.set(lang);
    this.loading.set(true);
    this.error.set(null);
    this.readingProgress.set(0);
    try {
      const data = await this.articlesService.fetchArticle(id, lang);
      if (seq !== this.loadSeq) return;
      this.article.set(data);
      const key = this.collections.key(lang, id);
      this.collections.start(key);
      const percent = this.collections.get(key).progress?.percent ?? 0;
      this.restoring = true;
      this.restoreTimer = setTimeout(() => {
        if (seq !== this.loadSeq) return;
        if (this.isPaginated()) {
          this.refreshSpreadMetrics();
          const targetPage = Math.max(
            1,
            Math.round((percent / 100) * (this.spreadTotalPages() - 1)) + 1,
          );
          this.goToSpreadPage(targetPage);
          this.restoring = false;
          if (this.spreadTotalPages() === 1) this.trackReading();
        } else {
          const doc = document.scrollingElement;
          window.scrollTo(
            0,
            Math.max(0, (doc?.scrollHeight ?? 0) - window.innerHeight) * percent / 100,
          );
          this.restoring = false;
          if (doc && doc.scrollHeight <= window.innerHeight + 1) {
            this.collections.position(key, 100, 0);
          }
        }
        this.updateReadingProgress();
      }, 100);
    } catch (err) {
      if (seq !== this.loadSeq) return;
      this.error.set(
        err instanceof Error ? err.message : 'Unable to load article',
      );
    } finally {
      if (seq === this.loadSeq) {
        this.loading.set(false);
      }
    }
  }

  lookupFromSelection(): void {
    const raw = window.getSelection()?.toString().trim() ?? '';
    const firstWord = DictionaryService.cleanWord(raw.split(/\s+/)[0] ?? '');
    if (firstWord && firstWord.length >= 2) {
      this.lookupWord.set(firstWord);
    }
  }

  contrastColor(hex: string): string {
    return contrastColorFor(hex);
  }

  shareSelection(): void {
    const sentences = this.orderedSelectedSentences();
    const text =
      sentences.length > 0
        ? sentences.map((s) => s.text).join(' ')
        : this.selectionAnchor()?.text;
    if (text) void this.shareArticle(text);
    this.clearSelectionPopover();
  }

  async shareArticle(selectedText?: string): Promise<void> {
    const art = this.article();
    if (!art) return;
    const url = articleShareUrl(window.location.origin, art.id, this.lang());
    const text = formatArticleShareText(art, url, selectedText);
    const result = await shareArticleText(art.title, text);
    if (result === 'copied') this.toast.show('Article copied to clipboard', 'success');
    if (result === 'failed') this.toast.show('Unable to share article', 'error');
  }
}
