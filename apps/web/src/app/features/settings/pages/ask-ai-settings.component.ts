import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  AfterViewInit, ChangeDetectionStrategy, Component, ElementRef,
  computed, inject, input, output, signal, viewChild,
} from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import {
  AiSearchLauncherService, AskAiContext, VideoAskAiApproach,
} from '../../../core/services/ai-search-launcher.service';
import { ContentPreferencesService } from '../../../core/services/content-preferences.service';
import { canonicalLanguageCode, SUPPORTED_LANGUAGES } from '../../../shared/ui/language-meta';
import { READING_LANGUAGES, normalizeReadingLanguage } from '../../../core/services/reading-languages';

@Component({
  selector: 'app-reading-language-picker',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <label class="search">Search or type a language
      <input type="search" maxlength="60" (input)="search($any($event.target).value)"
        (keydown.enter)="$event.preventDefault()" />
    </label>
    <div #results class="results" role="group" aria-label="Reading languages">
      @if (allowSource() && !sourceLast() && !query().trim()) {
        <button type="button" [attr.aria-pressed]="selected() === 'source'"
          (click)="selectedChange.emit('source')">Match the source</button>
      }
      @if (!sourceLast() && !query().trim() && history().length) {
        <p>Recent languages</p>
      }
      @for (language of matches(); track language[0]) {
        <button type="button" [attr.aria-pressed]="selected() === language[0]"
          (click)="selectedChange.emit(language[0])">
          {{ language[0] }}
          @if (language[1]) { <span>{{ language[1] }}</span> }
        </button>
      }
      @if (allowSource() && sourceLast() && !query().trim()) {
        <button type="button" [attr.aria-pressed]="selected() === 'source'"
          (click)="selectedChange.emit('source')">Match the source</button>
      }
      @if (custom(); as value) {
        <button type="button" [attr.aria-pressed]="selected() === value" (click)="selectedChange.emit(value)">Use “{{ value }}”</button>
      } @else if (!matches().length) {
        <p>No matching languages</p>
      }
    </div>
  `,
  styles: [`
    .search { display: grid; gap: .4rem; font-size: var(--text-body-sm); font-weight: 600; color: var(--on-surface); }
    input { min-height: 44px; width: 100%; min-width: 0; padding: .55rem .7rem; color: var(--on-surface); font: inherit;
      background: var(--surface-variant); border: 1px solid var(--surface-border); border-radius: var(--radius-md);
      transition: border-color var(--dur-fast) var(--ease-standard); }
    .results { max-height: min(14rem, 35dvh); overflow-y: auto; overscroll-behavior: contain; margin-top: var(--space-2); }
    :host(.picker-content) .results { flex: 1 1 auto; min-height: 0; max-height: none;
      touch-action: pan-y; scrollbar-gutter: stable; }
    :host(.picker-content) .search { flex-shrink: 0; }
    .results p { margin: .3rem .55rem; font-size: var(--text-body-sm); color: var(--on-surface-muted); }
    button { display: block; width: 100%; min-height: 44px; padding: .45rem .55rem; text-align: start;
      color: var(--on-surface); font: inherit; background: transparent; border: 0; border-radius: var(--radius-sm); cursor: pointer;
      transition: background-color var(--dur-fast) var(--ease-standard); }
    button:active:not([aria-pressed="true"]) { background: var(--surface-border); }
    @media (hover: hover) {
      button:hover:not([aria-pressed="true"]) { background: var(--surface-hover); }
    }
    button[aria-pressed="true"] { background: var(--accent-text); color: var(--on-accent); }
    button:focus-visible, input:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
    span { margin-inline-start: .45rem; color: var(--on-surface-muted); }
    button[aria-pressed="true"] span { color: inherit; opacity: 0.85; }
  `],
})
export class ReadingLanguagePickerComponent {
  readonly selected = input('');
  readonly history = input<string[]>([]);
  readonly allowSource = input(false);
  readonly sourceLast = input(false);
  readonly selectedChange = output<string>();
  readonly query = signal('');
  private readonly results = viewChild<ElementRef<HTMLElement>>('results');

  search(value: string): void {
    this.query.set(value);
    const list = this.results()?.nativeElement;
    if (list) list.scrollTop = 0;
  }
  private readonly ordered = computed(() => {
    const recent = this.history();
    const byName = new Map(READING_LANGUAGES.map((row) => [row[0].toLowerCase(), row]));
    const keys = new Set(recent.map((name) => name.toLowerCase()));
    return [
      ...recent.map((name) => byName.get(name.toLowerCase()) ?? [name, ''] as const),
      ...READING_LANGUAGES.filter(([name]) => !keys.has(name.toLowerCase())),
    ];
  });
  readonly matches = computed(() => {
    const needle = this.query().trim().toLowerCase();
    return this.ordered().filter(([name, native]) =>
      name.toLowerCase().includes(needle) || native.toLowerCase().includes(needle));
  });
  readonly custom = computed(() => {
    const value = normalizeReadingLanguage(this.query());
    return value && !this.ordered().some((row) =>
      row.some((name) => name.toLowerCase() === value.toLowerCase())) ? value : null;
  });
}

@Component({
  selector: 'app-ask-ai-first-language',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReadingLanguagePickerComponent],
  template: `
    <dialog #dialog aria-labelledby="ask-ai-dialog-title" (cancel)="launcher.cancelFirstLanguage()">
      <h2 id="ask-ai-dialog-title">Ask AI</h2>
      <p class="response-language" aria-live="polite">
        Response language: <strong>{{ chosenLabel() }}</strong>
      </p>
      <form (submit)="confirm($event)">
        <app-reading-language-picker [selected]="chosen()" [allowSource]="true"
          [history]="launcher.recentAskLanguages()" (selectedChange)="chosen.set($event)" />
        <footer>
          <button type="button" (click)="launcher.cancelFirstLanguage()">Cancel</button>
          <button class="primary" type="submit" [disabled]="!chosen()">Continue</button>
        </footer>
      </form>
    </dialog>
  `,
  styles: [`
    dialog { box-sizing: border-box; width: min(27rem, calc(100vw - 2rem)); max-height: calc(100dvh - 2rem); padding: var(--space-5);
      border: 1px solid var(--surface-border); border-radius: var(--radius-xl); color: var(--on-surface); background: var(--surface); }
    dialog::backdrop { background: var(--barrier); backdrop-filter: blur(var(--blur-sm)); }
    h2 { margin: 0; } p { margin: .5rem 0 1rem; color: var(--on-surface-muted); }
    footer { display: flex; justify-content: flex-end; flex-wrap: wrap; gap: .5rem; margin-top: 1.25rem; }
    button { min-height: 44px; padding: .5rem .85rem; border-radius: .65rem; border: 1px solid var(--surface-border);
      color: inherit; background: var(--surface-variant); font: inherit; cursor: pointer;
      transition: background-color var(--dur-fast) var(--ease-standard), transform var(--dur-instant) var(--ease-standard); }
    @media (hover: hover) {
      button:hover:not(:disabled):not(.primary) { background: var(--surface-hover); }
      .primary:hover:not(:disabled) { background: var(--accent-hover); }
    }
    button:active:not(:disabled) { transform: scale(0.98); }
    .primary { background: var(--accent-text); color: var(--on-accent); border-color: transparent; }
    .primary:active:not(:disabled) { background: var(--accent-pressed); }
    button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
    button:disabled { opacity: .55; cursor: not-allowed; }
  `],
})
export class AskAiFirstLanguageComponent implements AfterViewInit {
  readonly launcher = inject(AiSearchLauncherService);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  readonly chosen = signal(this.launcher.askLanguageSelection());
  readonly chosenLabel = computed(() =>
    this.chosen() === 'source' ? 'Match the source' : this.chosen() || 'Choose a language');

  ngAfterViewInit(): void { this.dialog().nativeElement.showModal(); }

  confirm(event: Event): void {
    event.preventDefault();
    this.launcher.confirmFirstLanguage(this.chosen());
  }
}

@Component({
  selector: 'app-video-ask-ai-dialog',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReadingLanguagePickerComponent],
  template: `
    <dialog #dialog aria-labelledby="video-ai-title" (cancel)="launcher.cancelFirstLanguage()">
      <header>
        <span class="material-symbols-rounded badge" aria-hidden="true">auto_awesome</span>
        <h2 id="video-ai-title">Ask AI</h2>
        <button type="button" class="icon-button" aria-label="Close Ask AI" (click)="launcher.cancelFirstLanguage()"><span class="material-symbols-rounded" aria-hidden="true">close</span></button>
      </header>
      <p id="video-ai-language">Response language</p>
      <button type="button" class="language-chip" aria-haspopup="dialog"
        aria-labelledby="video-ai-language video-ai-selected" (click)="openPicker()">
        <span class="material-symbols-rounded" aria-hidden="true">language</span>
        <span id="video-ai-selected">{{ chosen() === 'source' ? 'Match the source' : chosen() || 'Choose a language' }}</span>
        <span class="material-symbols-rounded" aria-hidden="true">expand_more</span>
      </button>
      <div class="actions">
        <button type="button" [disabled]="!chosen()" (click)="launch('article')">Read full message</button>
        <button type="button" [disabled]="!chosen()" (click)="launch('breakdown')">Give me detailed analysis</button>
      </div>
    </dialog>
    <dialog #picker class="picker" aria-labelledby="video-ai-picker-title" (cancel)="dismissPicker($event)">
      <header>
        <h2 id="video-ai-picker-title">Response language</h2>
        <button type="button" class="icon-button" aria-label="Close language picker" (click)="closePicker()"><span class="material-symbols-rounded" aria-hidden="true">close</span></button>
      </header>
      @if (picking()) {
        <app-reading-language-picker class="picker-content" [selected]="chosen()" [allowSource]="true" [sourceLast]="true"
          [history]="languages()" (selectedChange)="pickLanguage($event)" />
      }
    </dialog>
  `,
  styles: [`
    dialog { box-sizing: border-box; width: min(27rem, calc(100vw - 2rem)); max-height: calc(100dvh - 2rem);
      padding: var(--space-5); border: 1px solid var(--surface-border); border-radius: var(--radius-xl);
      color: var(--on-surface); background: var(--surface); }
    dialog::backdrop { background: var(--barrier); backdrop-filter: blur(var(--blur-sm)); }
    header { display: flex; align-items: center; gap: .65rem; }
    h2 { flex: 1; margin: 0; font-size: 1.2rem; }
    p { margin: 1rem 0 .45rem; color: var(--on-surface-muted); }
    button { min-height: 44px; border: 0; border-radius: 2rem; font: inherit; cursor: pointer;
      transition: background-color var(--dur-fast) var(--ease-standard), transform var(--dur-instant) var(--ease-standard); }
    button:active:not(:disabled) { transform: scale(0.98); }
    .badge { padding: .55rem; border-radius: var(--radius-md); color: var(--accent-text); background: var(--accent-soft); }
    .icon-button { min-width: 44px; display: inline-flex; align-items: center; justify-content: center; padding: 0; color: inherit; background: transparent; }
    .language-chip { display: flex; align-items: center; width: 100%; gap: .6rem; padding: .55rem .85rem;
      color: var(--on-surface); background: var(--surface-variant); border: 1px solid var(--surface-border); text-align: start; }
    .language-chip span:nth-child(2) { flex: 1; overflow-wrap: anywhere; }
    .actions { display: grid; gap: .55rem; margin-top: 1rem; }
    .actions button { min-height: 48px; padding: .55rem .85rem; background: var(--accent-text); color: var(--on-accent); }
    .actions button:active:not(:disabled) { background: var(--accent-pressed); }
    @media (hover: hover) {
      .icon-button:hover:not(:disabled) { background: var(--surface-hover); }
      .language-chip:hover:not(:disabled) { background: var(--surface-hover); }
      .actions button:hover:not(:disabled) { background: var(--accent-hover); }
    }
    button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
    button:disabled { opacity: .55; cursor: not-allowed; }
    .picker { height: min(33rem, calc(100dvh - 2rem)); overflow: hidden; }
    .picker[open] { display: flex; flex-direction: column; }
    .picker header { margin-bottom: .5rem; }
    .picker app-reading-language-picker { flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; }
  `],
})
export class VideoAskAiDialogComponent implements AfterViewInit {
  readonly launcher = inject(AiSearchLauncherService);
  private readonly preferences = inject(ContentPreferencesService, { optional: true });
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly picker = viewChild.required<ElementRef<HTMLDialogElement>>('picker');
  readonly picking = signal(false);
  private readonly preferred = computed(() => (this.preferences?.preferredLanguages() ?? [])
    .map(canonicalLanguageCode)
    .filter((code) => code.toLowerCase() !== 'all')
    .map((code) => SUPPORTED_LANGUAGES[code]?.englishName ?? code));
  readonly chosen = signal(this.launcher.videoLanguageSelection() ||
    this.launcher.recentReadingLanguages()[0] || this.preferred()[0] || '');
  readonly languages = computed(() => {
    const names = new Map<string, string>();
    for (const name of ['English', ...this.preferred(), this.chosen(),
      ...this.launcher.recentAskLanguages(), ...this.launcher.recentReadingLanguages()]) {
      if (name && name !== 'source' && !names.has(name.toLowerCase())) names.set(name.toLowerCase(), name);
    }
    return [...names.values()];
  });

  ngAfterViewInit(): void { this.dialog().nativeElement.showModal(); }

  openPicker(): void {
    if (this.picking()) return;
    this.picking.set(true);
    this.picker().nativeElement.showModal();
  }

  closePicker(): void {
    this.picker().nativeElement.close();
    this.picking.set(false);
  }

  dismissPicker(event: Event): void {
    event.preventDefault();
    this.closePicker();
  }

  pickLanguage(value: string): void {
    this.chosen.set(value);
    this.closePicker();
  }

  launch(approach: VideoAskAiApproach): void {
    if (!this.picking() && this.chosen()) this.launcher.confirmVideoChoice(approach, this.chosen());
  }
}

@Component({
  selector: 'app-ask-ai-language-dialog',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AskAiFirstLanguageComponent, VideoAskAiDialogComponent],
  template: `
    @if (launcher.pendingContext() === 'video') { <app-video-ask-ai-dialog /> }
    @else if (launcher.pendingContext()) { <app-ask-ai-first-language /> }
  `,
})
export class AskAiLanguageDialogComponent {
  readonly launcher = inject(AiSearchLauncherService);
}

@Component({
  selector: 'app-ask-ai-settings',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReadingLanguagePickerComponent],
  template: `
    <main>
      <header>
        <h1>Ask AI settings</h1>
        <p>Choose a response language and level of detail. Changes save automatically on this browser.</p>
      </header>
      <div class="toolbar">
        <button type="button" [attr.aria-expanded]="showLanguagePicker()"
          aria-controls="ask-ai-language-picker-panel"
          (click)="toggleLanguagePicker()">Response language:
          {{ launcher.askLanguageSelection() === 'source' ? 'Match the source' : launcher.askLanguageSelection() || 'Choose a language' }}
        </button>
        <button type="button" class="reset-btn" (click)="resetDefaults()">Reset to defaults</button>
      </div>
      @if (statusMessage()) {
        <p class="status-msg" [class.error]="statusIsError()" role="status" aria-live="polite">
          {{ statusMessage() }}
        </p>
      }
      @if (showLanguagePicker()) {
        <div id="ask-ai-language-picker-panel" class="picker-panel">
          <app-reading-language-picker [selected]="launcher.askLanguageSelection()" [allowSource]="true"
            [history]="launcher.recentAskLanguages()" (selectedChange)="setLanguage($event)" />
        </div>
      }
      <div class="cards">
        @for (item of contexts; track item.id) {
          <section
            class="card"
            [class.active-tab]="activeTab() === item.id"
            [attr.aria-labelledby]="'ask-ai-card-' + item.id"
            [attr.data-tab]="item.id"
          >
            <div class="card-head">
              <span class="material-symbols-rounded card-badge" aria-hidden="true">{{ item.icon }}</span>
              <div>
                <h2 [id]="'ask-ai-card-' + item.id">{{ item.label }}</h2>
                <p class="subtitle">{{ item.subtitle }}</p>
              </div>
            </div>
            <div class="section">
              <p class="section-label">Response type</p>
              <p class="section-value">{{ item.responseType }}</p>
            </div>
            <fieldset [attr.aria-describedby]="'ask-ai-depth-desc-' + item.id">
              <legend>Response detail</legend>
              <label><input type="radio" [name]="'ask-ai-depth-' + item.id" [checked]="mode(item.id) === 'quick'"
                (change)="setMode(item.id, 'quick')" /> Quick summary</label>
              <label><input type="radio" [name]="'ask-ai-depth-' + item.id" [checked]="mode(item.id) === 'detailed'"
                (change)="setMode(item.id, 'detailed')" /> Detailed</label>
            </fieldset>
            <p class="depth-description" [id]="'ask-ai-depth-desc-' + item.id">
              {{ mode(item.id) === 'quick'
                ? 'A brief answer in a few points.'
                : 'A fuller explanation with context and references.' }}
            </p>
            <div class="card-actions">
              <button type="button" class="secondary-btn"
                [attr.aria-expanded]="previewContext() === item.id"
                (click)="togglePreview(item.id)">
                {{ previewContext() === item.id ? 'Hide prompt preview' : 'Preview prompt' }}
              </button>
              <button type="button" class="secondary-btn" (click)="copySamplePrompt(item.id)">
                {{ copiedContext() === item.id ? 'Prompt copied' : 'Copy sample prompt' }}
              </button>
            </div>
            @if (previewContext() === item.id) {
              <pre class="prompt-preview" [attr.aria-label]="item.label + ' sample prompt'">{{ samplePrompt(item.id) }}</pre>
            }
          </section>
        }
      </div>
      <p class="note">Video Ask AI language and approach can be chosen directly when opening Ask AI on a video.</p>
    </main>
  `,
  styles: [`
    main { box-sizing: border-box; width: 100%; min-width: 0; max-width: 44rem; margin-inline: auto; padding: var(--space-5) var(--space-4) var(--space-10); color: var(--on-surface); }
    header { margin-bottom: var(--space-5); }
    h1 { margin: 0 0 var(--space-2); font-family: var(--font-display); font-size: var(--text-headline-lg); line-height: 1.2; color: var(--on-surface); }
    h2 { margin: 0 0 2px; font-size: var(--text-title-md); font-weight: 700; color: var(--on-surface); }
    p { color: var(--on-surface-muted); margin: 0; font-size: var(--text-body-md); line-height: 1.45; }
    .toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2); }
    button { min-height: 44px; padding: var(--space-2) var(--space-4); border: 1px solid var(--surface-border);
      border-radius: var(--radius-pill); color: var(--on-surface); background: var(--surface-variant); font: inherit;
      font-size: var(--text-label-lg); font-weight: 600; cursor: pointer; max-width: 100%; overflow-wrap: anywhere;
      transition: background-color var(--dur-fast) var(--ease-standard), border-color var(--dur-fast) var(--ease-standard), color var(--dur-fast) var(--ease-standard); }
    button:active:not(:disabled) { transform: scale(0.98); }
    button:focus-visible, input:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
    .reset-btn { background: transparent; color: var(--on-surface-muted); }
    .status-msg { margin-top: var(--space-3); padding: var(--space-2) var(--space-3); border-radius: var(--radius-sm);
      background: var(--success-soft); font-size: var(--text-body-sm); font-weight: 500; color: var(--success); }
    .status-msg.error { background: var(--error-soft); color: var(--error); }
    .picker-panel { margin-top: var(--space-3); padding: var(--space-4); border: 1px solid var(--surface-border);
      border-radius: var(--radius-lg); background: var(--surface); box-shadow: var(--shadow-1); }
    .cards { display: grid; gap: var(--space-4); margin-top: var(--space-5); }
    .card { min-width: 0; padding: var(--space-4) var(--space-5); border: 1px solid var(--surface-border);
      border-radius: var(--radius-lg); background: var(--surface);
      transition: border-color var(--dur-fast) var(--ease-standard), box-shadow var(--dur-fast) var(--ease-standard); }
    .card.active-tab { border-color: var(--accent); box-shadow: 0 0 0 1px var(--accent-soft); }
    .card-head { display: flex; align-items: flex-start; gap: var(--space-3); margin-bottom: var(--space-4); }
    .card-head > div { min-width: 0; }
    .card-badge { padding: var(--space-2); border-radius: var(--radius-md); color: var(--accent-text); background: var(--accent-soft); flex-shrink: 0; }
    .subtitle { margin: 0; font-size: var(--text-body-sm); overflow-wrap: anywhere; }
    .section { margin-bottom: var(--space-3); padding-bottom: var(--space-3); border-bottom: 1px solid var(--surface-border); }
    .section-label { font-size: var(--text-label-md); font-weight: 600; color: var(--accent-text); margin-bottom: 2px; }
    .section-value { font-size: var(--text-body-md); color: var(--on-surface); }
    fieldset { padding: var(--space-2) var(--space-3); border: 1px solid var(--surface-border); border-radius: var(--radius-md);
      background: var(--surface-variant); margin: 0 0 var(--space-2); }
    legend { font-size: var(--text-label-md); font-weight: 600; color: var(--on-surface); padding-inline: var(--space-1); }
    fieldset label { display: flex; align-items: center; min-height: 44px; padding-inline: var(--space-2); border-radius: var(--radius-sm);
      gap: 10px; cursor: pointer; font-size: var(--text-body-md); transition: background-color var(--dur-fast) var(--ease-standard); }
    fieldset input[type="radio"] { accent-color: var(--accent); flex-shrink: 0; }
    .depth-description { font-size: var(--text-body-sm); }
    .card-actions { display: flex; flex-wrap: wrap; gap: var(--space-2); margin-top: var(--space-3); }
    .secondary-btn { min-height: 40px; padding: 6px 14px; font-size: var(--text-label-lg); background: transparent; }
    @media (hover: hover) {
      button:hover:not(:disabled) { background: var(--surface-hover); border-color: color-mix(in srgb, var(--accent) 40%, var(--surface-border)); }
      .reset-btn:hover { background: var(--surface-hover); color: var(--on-surface); }
      .card:hover { border-color: color-mix(in srgb, var(--accent) 32%, var(--surface-border)); }
      fieldset label:hover { background: var(--surface-hover); }
      .secondary-btn:hover { background: var(--surface-hover); }
    }
    .prompt-preview { margin: var(--space-3) 0 0; padding: var(--space-3); border-radius: var(--radius-md); border: 1px solid var(--surface-border);
      background: var(--surface-variant); color: var(--on-surface); font-family: var(--font-mono);
      font-size: var(--text-label-md); line-height: 1.5; white-space: pre-wrap; overflow-wrap: anywhere; }
    .note { margin-top: var(--space-4); font-size: var(--text-body-sm); }
    @media (max-width: 420px) {
      .card { padding: 14px; }
    }
    @media (pointer: coarse) {
      .secondary-btn { min-height: 44px; }
    }
  `],
})
export class AskAiSettingsComponent {
  readonly launcher = inject(AiSearchLauncherService);
  private readonly route = inject(ActivatedRoute, { optional: true });
  readonly contexts: ReadonlyArray<{
    id: AskAiContext;
    label: string;
    subtitle: string;
    responseType: string;
    icon: string;
  }> = [
    {
      id: 'verse',
      label: 'Verse',
      subtitle: 'Study a Bible passage',
      responseType: 'Bible study guide',
      icon: 'menu_book',
    },
    {
      id: 'moments',
      label: 'Moments',
      subtitle: 'Explore matched sermon moments',
      responseType: 'Answer from matched moments',
      icon: 'auto_awesome',
    },
  ];
  readonly activeTab = signal<AskAiContext | null>(null);
  readonly showLanguagePicker = signal(false);
  readonly previewContext = signal<AskAiContext | null>(null);
  readonly copiedContext = signal<AskAiContext | null>(null);
  readonly statusMessage = signal<string | null>(null);
  readonly statusIsError = signal(false);

  constructor() {
    this.route?.queryParamMap.pipe(takeUntilDestroyed()).subscribe((params) => {
      const tab = params.get('tab')?.trim().toLowerCase();
      if (tab === 'verse' || tab === 'moments') {
        this.activeTab.set(tab);
      } else {
        this.activeTab.set(null);
      }
    });
  }

  toggleLanguagePicker(): void {
    this.showLanguagePicker.update((open) => !open);
  }

  setLanguage(language: string): void {
    if (this.launcher.setLanguage(language)) {
      this.showLanguagePicker.set(false);
      const label = language === 'source' ? 'Match the source' : language;
      this.setStatus(`Saved response language: ${label}.`);
    } else {
      this.setStatus('Please enter a valid language name.', true);
    }
  }

  setMode(context: AskAiContext, mode: 'quick' | 'detailed'): void {
    this.launcher.setMode(context, mode);
    const label = context === 'verse' ? 'Verse' : 'Moments';
    const detail = mode === 'quick' ? 'Quick summary' : 'Detailed';
    this.setStatus(`Saved ${label} detail: ${detail}.`);
  }

  resetDefaults(): void {
    this.launcher.setLanguage('source');
    this.launcher.setMode('verse', 'detailed');
    this.launcher.setMode('moments', 'detailed');
    this.launcher.setMode('video', 'detailed');
    this.showLanguagePicker.set(false);
    this.setStatus('Reset Ask AI settings to defaults.');
  }

  togglePreview(context: AskAiContext): void {
    this.previewContext.update((current) => (current === context ? null : context));
  }

  samplePrompt(context: AskAiContext): string {
    const selected = this.launcher.askLanguageSelection();
    const responseLanguage = selected && selected !== 'source' ? selected : null;
    const mode = this.mode(context);
    const url = context === 'verse'
      ? this.launcher.buildBibleStudyUrl({ reference: 'John 3:16', responseLanguage, mode })
      : this.launcher.buildMomentsSummaryUrl({
          userQuery: 'What does it mean to walk by faith?',
          moments: [{ videoId: 'dQw4w9WgXcQ', startSeconds: 120 }],
          responseLanguage,
          mode,
        });
    try {
      return new URL(url).searchParams.get('q') ?? '';
    } catch {
      return '';
    }
  }

  async copySamplePrompt(context: AskAiContext): Promise<void> {
    const prompt = this.samplePrompt(context);
    if (!prompt) {
      this.setStatus('Unable to build sample prompt.', true);
      return;
    }
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error('Clipboard unavailable');
      }
      await navigator.clipboard.writeText(prompt);
      this.copiedContext.set(context);
      this.setStatus('Sample prompt copied to clipboard.');
      setTimeout(() => {
        if (this.copiedContext() === context) this.copiedContext.set(null);
      }, 2000);
    } catch {
      this.setStatus('Unable to copy prompt. Use Preview prompt to copy manually.', true);
    }
  }

  mode(context: AskAiContext) {
    return this.launcher.preferences().modes[context];
  }

  private setStatus(message: string, isError = false): void {
    this.statusMessage.set(message);
    this.statusIsError.set(isError);
  }
}
