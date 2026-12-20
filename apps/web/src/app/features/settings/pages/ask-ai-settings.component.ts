import {
  AfterViewInit, ChangeDetectionStrategy, Component, ElementRef,
  computed, inject, input, output, signal, viewChild,
} from '@angular/core';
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
    <div #results class="results" aria-label="Reading languages">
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
    .search { display: grid; gap: .4rem; font-weight: 600; }
    input { min-height: 44px; padding: .55rem .7rem; color: inherit; font: inherit;
      background: var(--surface-variant); border: 1px solid var(--surface-border); border-radius: .65rem; }
    .results { max-height: min(14rem, 35dvh); overflow-y: auto; overscroll-behavior: contain; margin-top: .5rem; }
    :host(.picker-content) .results { flex: 1 1 auto; min-height: 0; max-height: none;
      touch-action: pan-y; scrollbar-gutter: stable; }
    :host(.picker-content) .search { flex-shrink: 0; }
    .results p { margin: .3rem .55rem; color: var(--on-surface-muted); }
    button { display: block; width: 100%; min-height: 44px; padding: .45rem .55rem; text-align: start;
      color: inherit; font: inherit; background: transparent; border: 0; border-radius: .55rem; cursor: pointer; }
    button[aria-pressed="true"] { background: var(--primary); color: var(--on-primary); }
    span { margin-inline-start: .45rem; }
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
    dialog { box-sizing: border-box; width: min(27rem, calc(100vw - 2rem)); max-height: calc(100dvh - 2rem); padding: 1.35rem;
      border: 1px solid var(--surface-border); border-radius: 1rem; color: var(--on-surface); background: var(--surface-elevated); }
    dialog::backdrop { background: rgb(0 0 0 / 55%); backdrop-filter: blur(4px); }
    h2 { margin: 0; } p { margin: .5rem 0 1rem; color: var(--on-surface-muted); }
    footer { display: flex; justify-content: flex-end; flex-wrap: wrap; gap: .5rem; margin-top: 1.25rem; }
    button { min-height: 44px; padding: .5rem .85rem; border-radius: .65rem; border: 1px solid var(--surface-border);
      color: inherit; background: var(--surface-variant); font: inherit; cursor: pointer; }
    .primary { background: var(--primary); color: var(--on-primary); }
    button:disabled { opacity: .55; cursor: default; }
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
        <button type="button" class="icon-button" aria-label="Close Ask AI" (click)="launcher.cancelFirstLanguage()">×</button>
      </header>
      <p id="video-ai-language">Response language</p>
      <button type="button" class="language-chip" aria-haspopup="dialog"
        aria-labelledby="video-ai-language video-ai-selected" (click)="openPicker()">
        <span class="material-symbols-rounded" aria-hidden="true">language</span>
        <span id="video-ai-selected">{{ chosen() === 'source' ? 'Match the source' : chosen() || 'Choose a language' }}</span>
        <span class="material-symbols-rounded" aria-hidden="true">expand_more</span>
      </button>
      <div class="actions">
        <button type="button" [disabled]="!chosen()" (click)="launch('article')">Read as article</button>
        <button type="button" [disabled]="!chosen()" (click)="launch('breakdown')">Give me detailed analysis</button>
      </div>
    </dialog>
    <dialog #picker class="picker" aria-labelledby="video-ai-picker-title" (cancel)="dismissPicker($event)">
      <header>
        <button type="button" class="icon-button" aria-label="Back to Ask AI" (click)="closePicker()">‹</button>
        <h2 id="video-ai-picker-title">Response language</h2>
      </header>
      @if (picking()) {
        <app-reading-language-picker class="picker-content" [selected]="chosen()" [allowSource]="true" [sourceLast]="true"
          [history]="languages()" (selectedChange)="pickLanguage($event)" />
      }
    </dialog>
  `,
  styles: [`
    dialog { box-sizing: border-box; width: min(27rem, calc(100vw - 2rem)); max-height: calc(100dvh - 2rem);
      padding: 1.25rem; border: 1px solid var(--surface-border); border-radius: 1rem;
      color: var(--on-surface); background: var(--surface-elevated); }
    dialog::backdrop { background: rgb(0 0 0 / 55%); backdrop-filter: blur(4px); }
    header { display: flex; align-items: center; gap: .65rem; }
    h2 { flex: 1; margin: 0; font-size: 1.2rem; }
    p { margin: 1rem 0 .45rem; color: var(--on-surface-muted); }
    button { min-height: 44px; border: 0; border-radius: 2rem; font: inherit; cursor: pointer; }
    .badge { padding: .55rem; border-radius: .8rem; color: var(--primary); background: var(--surface-variant); }
    .icon-button { min-width: 44px; padding: 0; color: inherit; background: transparent; font-size: 1.6rem; }
    .language-chip { display: flex; align-items: center; width: 100%; gap: .6rem; padding: .55rem .85rem;
      color: var(--on-surface); background: var(--surface-variant); border: 1px solid var(--surface-border); text-align: start; }
    .language-chip span:nth-child(2) { flex: 1; overflow-wrap: anywhere; }
    .actions { display: grid; gap: .55rem; margin-top: 1rem; }
    .actions button { min-height: 48px; padding: .55rem .85rem; background: var(--primary); color: var(--on-primary); }
    button:disabled { opacity: .55; cursor: default; }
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
  readonly chosen = signal(this.launcher.askLanguageSelection() ||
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
      <button type="button" [attr.aria-expanded]="showLanguagePicker()"
        (click)="toggleLanguagePicker()">Response language:
        {{ launcher.askLanguageSelection() === 'source' ? 'Match the source' : launcher.askLanguageSelection() || 'Choose a language' }}
      </button>
      @if (showLanguagePicker()) {
        <app-reading-language-picker [selected]="launcher.askLanguageSelection()" [allowSource]="true"
          [history]="launcher.recentAskLanguages()" (selectedChange)="setLanguage($event)" />
      }
      <div role="tablist" aria-label="Ask AI contexts" class="contexts" (keydown)="onTabsKeydown($event)">
        @for (item of contexts; track item.id) {
          <button type="button" role="tab" [id]="'ask-ai-tab-' + item.id" aria-controls="ask-ai-depth-panel"
            [attr.aria-selected]="activeContext() === item.id" [attr.tabindex]="activeContext() === item.id ? 0 : -1"
            (click)="activeContext.set(item.id)">{{ item.label }}</button>
        }
      </div>
      <section id="ask-ai-depth-panel" role="tabpanel" [attr.aria-labelledby]="'ask-ai-tab-' + activeContext()">
        <fieldset>
          <legend>Response depth</legend>
          <label><input type="radio" name="ask-ai-depth" [checked]="mode() === 'quick'"
            (change)="launcher.setMode(activeContext(), 'quick')" /> Quick summary</label>
          <label><input type="radio" name="ask-ai-depth" [checked]="mode() === 'detailed'"
            (change)="launcher.setMode(activeContext(), 'detailed')" /> Detailed</label>
        </fieldset>
      </section>
    </main>
  `,
  styles: [`
    main { box-sizing: border-box; max-width: 44rem; margin-inline: auto; padding: 1.25rem; color: var(--on-surface); }
    header { margin-bottom: 1.4rem; } h1 { margin: 0 0 .5rem; }
    p { color: var(--on-surface-muted); margin: 0; }
    .contexts { display: flex; flex-wrap: wrap; gap: .5rem; margin-block: 1.5rem 1rem; }
    button { min-height: 44px; padding: .5rem 1rem; border: 1px solid var(--surface-border);
      border-radius: 999px; color: inherit; background: var(--surface-variant); font: inherit; cursor: pointer; }
    button[aria-selected="true"] { background: var(--primary); color: var(--on-primary); }
    fieldset { padding: .75rem 1rem; border: 1px solid var(--surface-border); border-radius: .75rem; }
    fieldset label { display: flex; align-items: center; min-height: 44px; gap: .65rem; cursor: pointer; }
  `],
})
export class AskAiSettingsComponent {
  readonly launcher = inject(AiSearchLauncherService);
  readonly contexts: ReadonlyArray<{ id: AskAiContext; label: string }> = [
    { id: 'verse', label: 'Verse' }, { id: 'video', label: 'Videos' }, { id: 'moments', label: 'Moments' },
  ];
  readonly activeContext = signal<AskAiContext>('verse');
  readonly showLanguagePicker = signal(false);

  toggleLanguagePicker(): void {
    this.showLanguagePicker.update((open) => !open);
  }

  setLanguage(language: string): void {
    if (this.launcher.setLanguage(language)) this.showLanguagePicker.set(false);
  }

  onTabsKeydown(event: KeyboardEvent): void {
    const contexts = this.contexts;
    const active = contexts.findIndex((item) => item.id === this.activeContext());
    let next: number;
    switch (event.key) {
      case 'ArrowRight':
        next = (active + 1) % contexts.length;
        break;
      case 'ArrowLeft':
        next = (active + contexts.length - 1) % contexts.length;
        break;
      case 'Home':
        next = 0;
        break;
      case 'End':
        next = contexts.length - 1;
        break;
      default:
        return;
    }
    event.preventDefault();
    const { id } = contexts[next];
    this.activeContext.set(id);
    (event.currentTarget as HTMLElement).querySelector<HTMLButtonElement>(`#ask-ai-tab-${id}`)?.focus();
  }

  mode() {
    return this.launcher.preferences().modes[this.activeContext()];
  }
}
