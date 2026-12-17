import {
  AfterViewInit, ChangeDetectionStrategy, Component, ElementRef,
  computed, inject, input, output, signal, viewChild,
} from '@angular/core';
import {
  ASK_AI_LANGUAGES, AiSearchLauncherService, AskAiContext,
} from '../../../core/services/ai-search-launcher.service';
import { READING_LANGUAGES, normalizeReadingLanguage } from '../../../core/services/reading-languages';

@Component({
  selector: 'app-ask-ai-language-select',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <label>
      Response language
      <select [value]="selected()" (change)="selectedChange.emit($any($event.target).value)">
        <option value="" disabled [selected]="!selected()">Choose a language</option>
        @for (option of languages; track option.id) {
          <option [value]="option.id" [selected]="option.id === selected()">{{ option.label }}</option>
        }
      </select>
    </label>
  `,
  styles: [`
    label { display: grid; gap: .45rem; font-weight: 600; }
    select { width: 100%; min-height: 44px; padding: .65rem; font: inherit;
      color: inherit; background: var(--surface-elevated); border: 1px solid var(--surface-border); border-radius: .6rem; }
  `],
})
export class AskAiLanguageSelectComponent {
  readonly selected = input('');
  readonly selectedChange = output<string>();
  readonly languages = ASK_AI_LANGUAGES;
}

@Component({
  selector: 'app-reading-language-picker',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <label class="search">Search or type a language
      <input type="search" maxlength="60" (input)="query.set($any($event.target).value)"
        (keydown.enter)="$event.preventDefault()" />
    </label>
    <div class="results" aria-label="Reading languages">
      @if (!query().trim() && launcher.recentReadingLanguages().length) {
        <p>Recent languages</p>
      }
      @for (language of matches(); track language[0]) {
        <button type="button" [attr.aria-pressed]="selected() === language[0]"
          (click)="selectedChange.emit(language[0])">
          {{ language[0] }}
          @if (language[1]) { <span>{{ language[1] }}</span> }
        </button>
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
    .results { max-height: min(14rem, 35dvh); overflow-y: auto; margin-top: .5rem; }
    .results p { margin: .3rem .55rem; color: var(--on-surface-muted); }
    button { display: block; width: 100%; min-height: 44px; padding: .45rem .55rem; text-align: start;
      color: inherit; font: inherit; background: transparent; border: 0; border-radius: .55rem; cursor: pointer; }
    button[aria-pressed="true"] { background: var(--primary); color: var(--on-primary); }
    span { margin-inline-start: .45rem; }
  `],
})
export class ReadingLanguagePickerComponent {
  readonly launcher = inject(AiSearchLauncherService);
  readonly selected = input('');
  readonly selectedChange = output<string>();
  readonly query = signal('');
  private readonly ordered = computed(() => {
    const recent = this.launcher.recentReadingLanguages();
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
  imports: [AskAiLanguageSelectComponent, ReadingLanguagePickerComponent],
  template: `
    <dialog #dialog aria-labelledby="ask-ai-dialog-title" (cancel)="launcher.cancelFirstLanguage()">

      <h2 id="ask-ai-dialog-title">{{ launcher.pendingRead() ? 'Read video' : 'Ask AI' }}</h2>
      <p>{{ launcher.pendingRead() ? 'Choose the language you want to read in.' : 'Choose the language you’d like the answer in. You can change this later in Ask AI settings.' }}</p>
      <form (submit)="confirm($event)">
        @if (launcher.pendingRead()) {
          <app-reading-language-picker [selected]="chosen()" (selectedChange)="chosen.set($event)" />
        } @else {
          <app-ask-ai-language-select [selected]="chosen()" (selectedChange)="chosen.set($event)" />
        }
        <footer>
          <button type="button" (click)="launcher.cancelFirstLanguage()">Cancel</button>
          <button class="primary" type="submit" [disabled]="!chosen()">{{ launcher.pendingRead() ? (chosen() ? 'Read in ' + chosen() : 'Read') : 'Continue' }}</button>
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
  readonly chosen = signal(this.launcher.pendingRead() ? this.launcher.recentReadingLanguages()[0] ?? '' : '');

  ngAfterViewInit(): void {
    this.dialog().nativeElement.showModal();
  }

  confirm(event: Event): void {
    event.preventDefault();
    if (this.launcher.pendingRead()) {
      this.launcher.confirmReadingLanguage(this.chosen());
    } else {
      this.launcher.confirmFirstLanguage(this.chosen());
    }
  }
}

@Component({
  selector: 'app-ask-ai-language-dialog',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AskAiFirstLanguageComponent],
  template: `@if (launcher.pendingContext()) { <app-ask-ai-first-language /> }`,
})
export class AskAiLanguageDialogComponent {
  readonly launcher = inject(AiSearchLauncherService);
}

@Component({
  selector: 'app-ask-ai-settings',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AskAiLanguageSelectComponent],
  template: `
    <main>
      <header>
        <h1>Ask AI settings</h1>
        <p>Choose a response language and level of detail. Changes save automatically on this browser.</p>
      </header>
      <app-ask-ai-language-select [selected]="launcher.preferences().language ?? ''"
        (selectedChange)="launcher.setLanguage($event)" />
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
