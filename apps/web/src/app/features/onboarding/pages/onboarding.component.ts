import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnInit,
  ViewChild,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../../../core/auth/auth.service';
import {
  ContentPreferencesService,
  resolveDefaultWebRoute,
} from '../../../core/services/content-preferences.service';
import { ReaderAppearanceService } from '../../../core/services/reader-appearance.service';
import { UserSyncService } from '../../../core/services/user-sync.service';
import {
  APP_COLOR_THEMES,
  AppColorTheme,
  ThemeMode,
  ThemeService,
} from '../../../core/theme/theme.service';
import {
  SUPPORTED_LANGUAGES,
  canonicalLanguageCode,
} from '../../../shared/ui/language-meta';
import { getVersionsForLanguages } from '../../bible/models/bible.model';
import { Channel } from '../../channels/models/channel.model';
import { ChannelService } from '../../channels/services/channel.service';

const LANGUAGES = Object.values(SUPPORTED_LANGUAGES)
  .filter((l) => l.code !== 'All')
  .map((l) => ({
    code: l.code,
    name:
      l.nativeName && l.nativeName !== l.englishName
        ? `${l.englishName} (${l.nativeName})`
        : l.englishName,
  }));

const THEME_MODES: readonly { id: ThemeMode; label: string }[] = [
  { id: 'system', label: 'System' },
  { id: 'light', label: 'Light' },
  { id: 'dark', label: 'Dark' },
];

const DEFAULT_SELECTED_CHANNEL_LIMIT = 4;

const DEFAULT_START_PAGE_OPTIONS = [
  { id: 'feed', label: 'Videos', icon: 'home' },
  { id: 'shorts', label: 'Shorts', icon: 'smart_display' },
  { id: 'words', label: 'Words', icon: 'auto_awesome' },
  { id: 'bible', label: 'Bible', icon: 'menu_book' },
  { id: 'library', label: 'Library', icon: 'local_library' },
  { id: 'articles', label: 'Articles', icon: 'article' },
  { id: 'audio', label: 'Audio', icon: 'headphones' },
] as const;

@Component({
  selector: 'app-onboarding',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="onboarding-wrap max-width-box">
      <main class="quickstart-card">
        <header class="welcome-head">
          <img src="logo.png" alt="ChristianApp" width="56" height="56" class="brand-logo" />
          <div>
            <h1 class="font-display">Welcome to ChristianApp</h1>
            <p class="muted">
              Choose your preferred languages to personalize videos, Bible reading, books, and audio sermons.
            </p>
          </div>
        </header>

        <section class="section-block" aria-labelledby="account-heading">
          <div class="section-head">
            <h2 id="account-heading">Sync Across Devices (Optional)</h2>
            <p class="muted">
              Sign in with Google to restore your saved setup or keep your library synced across devices.
            </p>
          </div>

          @if (auth.isAuthenticated()) {
            <div class="signed-in-pill">
              <span class="material-symbols-rounded" aria-hidden="true">verified_user</span>
              <span class="signed-in-label">Signed in as {{ auth.currentUser()!.displayName }}</span>
              <button
                type="button"
                class="sign-out-btn"
                (click)="signOut()"
              >
                Sign out
              </button>
            </div>
          } @else {
            <div class="auth-actions">
              <div #gsiHost class="gsi-host"></div>
              @if (!gsiRendered()) {
                <button
                  type="button"
                  class="pill-chip"
                  (click)="auth.promptGoogleSignIn()"
                >
                  Sign in with Google
                </button>
              }
            </div>
          }
        </section>

        <section class="section-block" aria-labelledby="languages-heading">
          <div class="section-head">
            <h2 id="languages-heading">Choose Your Languages</h2>
            <p class="muted">
              We’ll automatically select a matching Bible version and popular channels for you.
            </p>
          </div>

          <div class="search-row">
            <span class="material-symbols-rounded search-icon" aria-hidden="true">search</span>
            <input
              type="search"
              class="lang-search-input"
              placeholder="Search languages..."
              aria-label="Search languages"
              [value]="languageSearch()"
              (input)="onLanguageSearchInput($event)"
            />
            @if (languageSearch()) {
              <button
                type="button"
                class="clear-search-btn"
                aria-label="Clear language search"
                (click)="languageSearch.set('')"
              >
                <span class="material-symbols-rounded" aria-hidden="true">close</span>
              </button>
            }
          </div>

          <div class="chip-grid" role="group" aria-label="Preferred languages">
            @for (lang of filteredLanguages(); track lang.code) {
              <button
                type="button"
                class="pill-chip"
                [class.active]="selectedLanguages().has(lang.code)"
                [attr.aria-pressed]="selectedLanguages().has(lang.code)"
                (click)="toggleLanguage(lang.code)"
              >
                {{ lang.name }}
              </button>
            } @empty {
              <p class="muted" role="status" aria-live="polite">No languages match "{{ languageSearch() }}".</p>
            }
          </div>
        </section>

        <section class="section-block customize-section">
          <button
            type="button"
            class="customize-toggle"
            [attr.aria-expanded]="showCustomize()"
            aria-controls="customize-panel"
            (click)="showCustomize.set(!showCustomize())"
          >
            <span>Customize channels, Bible &amp; theme</span>
            <span class="material-symbols-rounded" aria-hidden="true">
              {{ showCustomize() ? 'expand_less' : 'expand_more' }}
            </span>
          </button>

          @if (showCustomize()) {
            <div id="customize-panel" class="customize-panel">
              <div class="customize-group">
                <label for="bible-version-select" class="group-label">Primary Bible Version</label>
                <select
                  id="bible-version-select"
                  class="bible-select"
                  [value]="effectiveBibleVersionId()"
                  (change)="onBibleVersionChange($event)"
                >
                  @for (ver of availableBibleVersions().preferred; track ver.id) {
                    <option [value]="ver.id.toUpperCase()">
                      {{ ver.label }} — {{ ver.fullName }}
                    </option>
                  }
                  @if (availableBibleVersions().others.length > 0) {
                    <optgroup label="Other versions">
                      @for (ver of availableBibleVersions().others; track ver.id) {
                        <option [value]="ver.id.toUpperCase()">
                          {{ ver.label }} — {{ ver.fullName }}
                        </option>
                      }
                    </optgroup>
                  }
                </select>
              </div>

              @if (suggestedChannels().length > 0) {
                <div class="customize-group">
                  <div class="group-header-row">
                    <span class="group-label">Starter Channels</span>
                    <div class="bulk-actions">
                      <button
                        type="button"
                        class="bulk-btn"
                        (click)="selectAllChannels()"
                      >
                        Select All
                      </button>
                      <button
                        type="button"
                        class="bulk-btn"
                        (click)="clearAllChannels()"
                      >
                        Clear
                      </button>
                    </div>
                  </div>
                  <div class="search-row">
                    <span class="material-symbols-rounded search-icon" aria-hidden="true">search</span>
                    <input
                      type="search"
                      class="lang-search-input channel-search-input"
                      placeholder="Search channels..."
                      aria-label="Search starter channels"
                      [value]="channelSearch()"
                      (input)="onChannelSearchInput($event)"
                    />
                    @if (channelSearch()) {
                      <button
                        type="button"
                        class="clear-search-btn"
                        aria-label="Clear channel search"
                        (click)="channelSearch.set('')"
                      >
                        <span class="material-symbols-rounded" aria-hidden="true">close</span>
                      </button>
                    }
                  </div>
                  <div class="chip-grid" role="group" aria-label="Starter channels">
                    @for (ch of filteredSuggestedChannels(); track ch.id) {
                      <button
                        type="button"
                        class="pill-chip channel-chip"
                        [class.active]="effectiveSelectedChannelIds().has(ch.id)"
                        [attr.aria-pressed]="effectiveSelectedChannelIds().has(ch.id)"
                        (click)="toggleChannel(ch.id)"
                      >
                        <span class="material-symbols-rounded chip-icon" aria-hidden="true">
                          {{ effectiveSelectedChannelIds().has(ch.id) ? 'check_circle' : 'add_circle' }}
                        </span>
                        <span>{{ ch.title }}</span>
                      </button>
                    } @empty {
                      <p class="muted" role="status" aria-live="polite">
                        No channels match "{{ channelSearch() }}".
                      </p>
                    }
                  </div>
                </div>
              }

              <div class="customize-group">
                <span class="group-label" id="default-start-page-label">Default Start Page</span>
                <div class="chip-grid" role="group" aria-labelledby="default-start-page-label">
                  @for (opt of defaultStartPageOptions; track opt.id) {
                    <button
                      type="button"
                      class="pill-chip channel-chip"
                      [class.active]="selectedDefaultPage() === opt.id"
                      [attr.aria-pressed]="selectedDefaultPage() === opt.id"
                      (click)="selectDefaultPage(opt.id)"
                    >
                      <span class="material-symbols-rounded chip-icon" aria-hidden="true">{{ opt.icon }}</span>
                      <span>{{ opt.label }}</span>
                    </button>
                  }
                </div>
              </div>

              <div class="customize-group">
                <span class="group-label">Appearance</span>
                <div class="theme-mode-row" role="group" aria-label="Theme mode">
                  @for (mode of themeModes; track mode.id) {
                    <button
                      type="button"
                      class="pill-chip"
                      [class.active]="selectedThemeMode() === mode.id"
                      [attr.aria-pressed]="selectedThemeMode() === mode.id"
                      (click)="selectThemeMode(mode.id)"
                    >
                      {{ mode.label }}
                    </button>
                  }
                  <button
                    type="button"
                    class="pill-chip"
                    [class.active]="selectedAmoled()"
                    [attr.aria-pressed]="selectedAmoled()"
                    (click)="toggleAmoled()"
                  >
                    AMOLED Black
                  </button>
                </div>
                <div class="swatch-row" role="group" aria-label="Accent color">
                  @for (swatch of colorThemes; track swatch.id) {
                    <button
                      type="button"
                      class="color-swatch"
                      [class.active]="selectedAccentId() === swatch.id"
                      [style.backgroundColor]="swatch.color"
                      [attr.aria-label]="swatch.name"
                      [attr.aria-pressed]="selectedAccentId() === swatch.id"
                      [title]="swatch.name"
                      (click)="selectAccentColor(swatch.id)"
                    >
                      @if (selectedAccentId() === swatch.id) {
                        <span class="material-symbols-rounded swatch-check" aria-hidden="true">check</span>
                      }
                    </button>
                  }
                </div>
              </div>
            </div>
          }
        </section>

        <footer class="cta-footer">
          <button
            type="button"
            class="start-btn"
            [disabled]="saving()"
            [attr.aria-busy]="saving()"
            (click)="startExploring()"
          >
            {{ saving() ? 'Setting up...' : 'Start Exploring' }}
          </button>
        </footer>
      </main>
    </div>
  `,
  styles: [
    `
      .onboarding-wrap {
        width: 100%;
        min-width: 0;
        min-height: 100dvh;
        padding-top: var(--space-6);
        padding-bottom: var(--space-8);
        display: flex;
        flex-direction: column;
        justify-content: center;
        max-width: 640px;
      }

      .quickstart-card {
        min-width: 0;
        background-color: var(--surface);
        border: var(--border-hairline) solid var(--surface-border);
        border-radius: var(--radius-lg);
        box-shadow: var(--shadow-1);
        padding: var(--space-4);
        display: flex;
        flex-direction: column;
        gap: var(--space-5);
        overflow-wrap: break-word;
      }

      @media (min-width: 600px) {
        .quickstart-card {
          padding: var(--space-6);
          gap: var(--space-6);
        }
      }

      .welcome-head {
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        gap: var(--space-3);
      }

      .brand-logo {
        border-radius: var(--radius-md);
      }

      .welcome-head h1 {
        margin: 0 0 var(--space-1);
        font-size: var(--text-headline-lg);
        line-height: 1.25;
        color: var(--on-surface);
      }

      .section-block {
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: var(--space-3);
      }

      .section-head h2 {
        margin: 0 0 var(--space-1);
        font-size: var(--text-title-md);
        font-weight: 700;
        color: var(--on-surface);
      }

      .muted {
        margin: 0;
        font-size: var(--text-body-md);
        color: var(--on-surface-muted);
        line-height: 1.45;
      }

      .auth-actions {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: var(--space-2);
      }

      .gsi-host {
        min-height: 0;
        max-width: 100%;
      }

      .signed-in-pill {
        display: inline-flex;
        flex-wrap: wrap;
        align-items: center;
        gap: var(--space-2);
        align-self: flex-start;
        max-width: 100%;
        padding: var(--space-2) var(--space-3);
        border-radius: var(--radius-md);
        background-color: var(--accent-soft);
        border: var(--border-hairline) solid color-mix(in srgb, var(--accent) 28%, transparent);
        color: var(--accent-text);
        font-weight: 600;
        font-size: var(--text-body-md);
      }

      .signed-in-label {
        margin-right: var(--space-1);
        overflow-wrap: anywhere;
      }

      .sign-out-btn {
        background: transparent;
        border: var(--border-hairline) solid currentColor;
        border-radius: var(--radius-pill);
        color: inherit;
        font-size: var(--text-label-md);
        font-weight: 600;
        padding: 3px var(--space-2);
        cursor: pointer;
        transition: background-color var(--dur-fast) var(--ease-standard);
      }

      .sign-out-btn:active {
        background-color: color-mix(in srgb, var(--accent) 22%, transparent);
      }

      @media (hover: hover) {
        .sign-out-btn:hover {
          background-color: var(--accent-soft);
        }
      }

      .sign-out-btn:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      .search-row {
        position: relative;
        display: flex;
        align-items: center;
      }

      .search-icon {
        position: absolute;
        left: var(--space-3);
        font-size: var(--icon-md);
        color: var(--on-surface-muted);
        pointer-events: none;
      }

      .lang-search-input {
        width: 100%;
        min-width: 0;
        padding: var(--space-2) var(--space-10) var(--space-2) var(--space-10);
        border-radius: var(--radius-md);
        border: var(--border-hairline) solid var(--surface-border);
        background-color: var(--surface-variant);
        color: var(--on-surface);
        font-size: var(--text-body-md);
        transition: border-color var(--dur-fast) var(--ease-standard);
      }

      .lang-search-input:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
        border-color: var(--accent);
      }

      .clear-search-btn {
        position: absolute;
        right: var(--space-2);
        display: inline-flex;
        align-items: center;
        justify-content: center;
        border: none;
        border-radius: var(--radius-pill);
        background: transparent;
        color: var(--on-surface-muted);
        cursor: pointer;
        padding: var(--space-1);
        transition:
          background-color var(--dur-fast) var(--ease-standard),
          color var(--dur-fast) var(--ease-standard);
      }

      .clear-search-btn:active {
        background-color: var(--surface-border);
        color: var(--on-surface);
      }

      @media (hover: hover) {
        .clear-search-btn:hover {
          background-color: var(--surface-hover);
          color: var(--on-surface);
        }
      }

      .clear-search-btn:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      .chip-grid {
        display: flex;
        flex-wrap: wrap;
        gap: var(--space-2);
      }

      .onboarding-wrap .pill-chip {
        max-width: 100%;
        height: auto;
        min-height: var(--control-sm);
        padding-block: var(--space-1);
        white-space: normal;
        text-align: left;
      }

      .onboarding-wrap .pill-chip:active:not(:disabled) {
        transform: scale(0.98);
      }

      @media (hover: hover) {
        .onboarding-wrap .pill-chip:hover:not(:disabled):not(.active) {
          background-color: var(--surface-hover);
        }
      }

      .onboarding-wrap .pill-chip.active,
      .onboarding-wrap .pill-chip[aria-pressed='true'] {
        color: var(--accent-text);
      }

      .onboarding-wrap .pill-chip:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      .customize-section {
        border-top: var(--border-hairline) solid var(--surface-border);
        padding-top: var(--space-3);
      }

      .customize-toggle {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: var(--space-2);
        width: 100%;
        background: transparent;
        border: none;
        border-radius: var(--radius-sm);
        color: var(--on-surface);
        font-size: var(--text-body-md);
        font-weight: 600;
        padding: var(--space-2) var(--space-1);
        cursor: pointer;
        text-align: left;
        transition: background-color var(--dur-fast) var(--ease-standard);
      }

      .customize-toggle:active {
        background-color: var(--surface-border);
      }

      @media (hover: hover) {
        .customize-toggle:hover {
          background-color: var(--surface-hover);
        }
      }

      .customize-toggle:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      .customize-panel {
        display: flex;
        flex-direction: column;
        gap: var(--space-4);
        padding-top: var(--space-2);
      }

      .customize-group {
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: var(--space-2);
      }

      .group-label {
        font-size: var(--text-body-sm);
        font-weight: 600;
        color: var(--on-surface-muted);
      }

      .group-header-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: var(--space-2);
        flex-wrap: wrap;
      }

      .bulk-actions {
        display: inline-flex;
        align-items: center;
        gap: var(--space-2);
      }

      .bulk-btn {
        background: transparent;
        border: none;
        padding: 2px var(--space-1);
        border-radius: var(--radius-sm);
        color: var(--accent-text);
        font-size: var(--text-label-md);
        font-weight: 600;
        cursor: pointer;
        transition: background-color var(--dur-fast) var(--ease-standard);
      }

      @media (hover: hover) {
        .bulk-btn:hover {
          background-color: var(--accent-soft);
        }
      }

      .bulk-btn:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      .bible-select {
        width: 100%;
        min-width: 0;
        padding: var(--space-2) var(--space-3);
        border-radius: var(--radius-md);
        border: var(--border-hairline) solid var(--surface-border);
        background-color: var(--surface-variant);
        color: var(--on-surface);
        font-size: var(--text-body-md);
        transition: border-color var(--dur-fast) var(--ease-standard);
      }

      .bible-select:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
        border-color: var(--accent);
      }

      .channel-chip {
        display: inline-flex;
        align-items: center;
        gap: 6px;
      }

      .chip-icon {
        font-size: var(--icon-sm);
        flex-shrink: 0;
      }

      .theme-mode-row {
        display: flex;
        flex-wrap: wrap;
        gap: var(--space-2);
      }

      .swatch-row {
        display: flex;
        flex-wrap: wrap;
        gap: var(--space-2);
        padding-top: var(--space-1);
      }

      .color-swatch {
        width: 30px;
        height: 30px;
        border-radius: var(--radius-pill);
        border: var(--border-focus) solid transparent;
        box-shadow: inset 0 0 0 1px var(--surface-border);
        display: inline-flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        padding: 0;
        transition:
          transform var(--dur-instant) var(--ease-standard),
          box-shadow var(--dur-instant) var(--ease-standard);
      }

      .color-swatch:active {
        transform: scale(0.94);
      }

      @media (hover: hover) {
        .color-swatch:hover:not(.active) {
          transform: scale(1.08);
        }
      }

      .color-swatch.active {
        border-color: var(--on-surface);
        box-shadow: 0 0 0 2px var(--surface), var(--shadow-1);
      }

      .color-swatch:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      .swatch-check {
        font-size: var(--icon-sm);
        color: var(--on-scrim);
      }

      .cta-footer {
        display: flex;
        justify-content: stretch;
        padding-top: var(--space-1);
      }

      .start-btn {
        width: 100%;
        min-height: var(--control-lg);
        padding: var(--space-3) var(--space-5);
        border-radius: var(--radius-pill);
        background-color: var(--accent);
        color: var(--on-accent);
        font-size: var(--text-title-md);
        font-weight: 700;
        text-align: center;
        cursor: pointer;
        transition:
          background-color var(--dur-fast) var(--ease-standard),
          opacity var(--dur-fast) var(--ease-standard);
      }

      @media (hover: hover) {
        .start-btn:hover:not(:disabled) {
          background-color: var(--accent-hover);
        }
      }

      .start-btn:active:not(:disabled) {
        background-color: var(--accent-pressed);
      }

      .start-btn:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      .start-btn:disabled {
        opacity: 0.65;
        cursor: wait;
      }

      @media (pointer: coarse) {
        .onboarding-wrap .pill-chip,
        .sign-out-btn,
        .customize-toggle,
        .lang-search-input,
        .bible-select,
        .bulk-btn {
          min-height: 44px;
        }

        .clear-search-btn,
        .color-swatch {
          min-width: 44px;
          min-height: 44px;
        }
      }
    `,
  ],
})
export class OnboardingComponent implements OnInit {
  private readonly router = inject(Router);
  private readonly preferences = inject(ContentPreferencesService);
  private readonly userSync = inject(UserSyncService);
  private readonly channels = inject(ChannelService);
  private readonly appearance = inject(ReaderAppearanceService);
  private readonly theme = inject(ThemeService);
  readonly auth = inject(AuthService);

  readonly saving = signal<boolean>(false);
  readonly gsiRendered = signal<boolean>(false);
  readonly languageSearch = signal<string>('');
  readonly channelSearch = signal<string>('');
  readonly showCustomize = signal<boolean>(false);
  readonly selectedLanguages = signal(
    new Set(this.preferences.preferredLanguages()),
  );
  readonly selectedThemeMode = signal<ThemeMode>(this.theme.themeMode());
  readonly selectedAmoled = signal<boolean>(this.theme.isAmoled());
  readonly selectedAccentId = signal<AppColorTheme['id']>(this.theme.colorTheme().id);
  readonly selectedDefaultPage = signal<string>(this.preferences.defaultPage());

  readonly languages = LANGUAGES;
  readonly themeModes = THEME_MODES;
  readonly colorThemes = APP_COLOR_THEMES;
  readonly defaultStartPageOptions = DEFAULT_START_PAGE_OPTIONS;

  readonly filteredLanguages = computed(() => {
    const q = this.languageSearch().trim().toLowerCase();
    if (!q) return this.languages;
    return this.languages.filter(
      (l) => l.name.toLowerCase().includes(q) || l.code.toLowerCase().includes(q),
    );
  });

  readonly availableBibleVersions = computed(() =>
    getVersionsForLanguages([...this.selectedLanguages()]),
  );

  private readonly bibleVersionOverride = signal<string | null>(null);
  readonly effectiveBibleVersionId = computed(() => {
    const override = this.bibleVersionOverride();
    if (override) return override;
    const preferred = this.availableBibleVersions().preferred;
    return preferred.length > 0 ? preferred[0].id.toUpperCase() : '';
  });

  readonly suggestedChannels = computed(() => {
    const activeChannels = this.channels
      .channels()
      .filter((c) => c.isActive);
    if (activeChannels.length === 0) return [];
    const selectedLangs = [...this.selectedLanguages()];
    const langSet = new Set(
      selectedLangs.map((code) => canonicalLanguageCode(code).toLowerCase()),
    );
    const matching = activeChannels.filter(
      (c) =>
        c.language &&
        langSet.has(canonicalLanguageCode(c.language).toLowerCase()),
    );
    const pool = matching.length > 0 ? matching : activeChannels;
    return this.sortChannels(pool);
  });

  readonly filteredSuggestedChannels = computed(() => {
    const q = this.channelSearch().trim().toLowerCase();
    const list = this.suggestedChannels();
    if (!q) return list;
    return list.filter((c) => c.title.toLowerCase().includes(q));
  });

  private readonly channelSelectionOverride = signal<Set<string> | null>(null);
  readonly effectiveSelectedChannelIds = computed(() => {
    const override = this.channelSelectionOverride();
    if (override) return override;
    return new Set(
      this.suggestedChannels()
        .slice(0, DEFAULT_SELECTED_CHANNEL_LIMIT)
        .map((c) => c.id),
    );
  });

  private languageSelectionEdited = false;
  private themeEdited = false;
  private amoledEdited = false;
  private accentEdited = false;
  private defaultPageEdited = false;
  private wasSignedOutOnEntry = !this.auth.isAuthenticated();
  private autoNavigated = false;

  @ViewChild('gsiHost')
  set gsiHost(ref: ElementRef<HTMLElement> | undefined) {
    if (ref && !this.auth.isAuthenticated()) {
      this.tryRenderGsiButton(ref.nativeElement);
    }
  }

  constructor() {
    effect(() => {
      const authed = this.auth.isAuthenticated();
      const remote = this.userSync.remoteState();
      if (!authed) {
        this.wasSignedOutOnEntry = true;
        return;
      }

      untracked(() => {
        if (
          !this.languageSelectionEdited &&
          remote?.preferences?.languages &&
          remote.preferences.languages.length > 0
        ) {
          this.selectedLanguages.set(new Set(remote.preferences.languages));
        }

        if (
          this.wasSignedOutOnEntry &&
          !this.autoNavigated &&
          remote?.preferences?.hasCompletedOnboarding
        ) {
          this.autoNavigated = true;
          this.preferences.setOnboardingCompleted(true, false);
          const targetRoute = resolveDefaultWebRoute(
            remote.preferences.defaultPage ?? this.preferences.defaultPage(),
          );
          void this.router.navigateByUrl(`/${targetRoute}`);
        }
      });
    });
  }

  ngOnInit(): void {
    void this.channels.fetchChannels();
    if (this.auth.isAuthenticated() && this.auth.canSync()) {
      void this.channels.loadSubscriptions();
    }
  }

  signOut(): void {
    this.autoNavigated = false;
    this.wasSignedOutOnEntry = true;
    this.auth.signOut();
  }

  onLanguageSearchInput(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.languageSearch.set(value);
  }

  onChannelSearchInput(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.channelSearch.set(value);
  }

  toggleLanguage(code: string): void {
    this.languageSelectionEdited = true;
    const next = new Set(this.selectedLanguages());
    if (next.has(code) && next.size > 1) {
      next.delete(code);
    } else {
      next.add(code);
    }
    this.selectedLanguages.set(next);
  }

  onBibleVersionChange(event: Event): void {
    const value = (event.target as HTMLSelectElement).value;
    this.bibleVersionOverride.set(value);
  }

  toggleChannel(id: string): void {
    const next = new Set(this.effectiveSelectedChannelIds());
    if (next.has(id)) {
      next.delete(id);
    } else {
      next.add(id);
    }
    this.channelSelectionOverride.set(next);
  }

  selectAllChannels(): void {
    const next = new Set(this.effectiveSelectedChannelIds());
    for (const ch of this.filteredSuggestedChannels()) {
      next.add(ch.id);
    }
    this.channelSelectionOverride.set(next);
  }

  clearAllChannels(): void {
    this.channelSelectionOverride.set(new Set());
  }

  selectDefaultPage(pageId: string): void {
    this.defaultPageEdited = true;
    this.selectedDefaultPage.set(pageId);
  }

  selectThemeMode(mode: ThemeMode): void {
    this.themeEdited = true;
    this.selectedThemeMode.set(mode);
  }

  toggleAmoled(): void {
    this.amoledEdited = true;
    this.selectedAmoled.update((v) => !v);
  }

  selectAccentColor(id: AppColorTheme['id']): void {
    this.accentEdited = true;
    this.selectedAccentId.set(id);
  }

  async startExploring(): Promise<void> {
    if (this.saving()) return;
    this.saving.set(true);
    try {
      const selectedLangs = [...this.selectedLanguages()];
      this.preferences.setLanguages(selectedLangs);

      const bibleVersion = this.effectiveBibleVersionId();
      if (bibleVersion) {
        this.appearance.setPrimaryBibleVersion(bibleVersion);
      }

      if (this.themeEdited) {
        this.theme.setThemeMode(this.selectedThemeMode());
      }
      if (this.amoledEdited) {
        this.theme.setAmoled(this.selectedAmoled());
      }
      if (this.accentEdited) {
        this.theme.setColorTheme(this.selectedAccentId());
      }
      if (this.defaultPageEdited) {
        this.preferences.setDefaultPage(this.selectedDefaultPage());
      }

      await this.followStarterChannels();

      this.preferences.setOnboardingCompleted(true);
      await this.router.navigateByUrl(`/${this.preferences.defaultRoute()}`);
    } finally {
      this.saving.set(false);
    }
  }

  private async followStarterChannels(): Promise<void> {
    if (this.channels.subscribedIds().length > 0 && !this.channelSelectionOverride()) {
      return;
    }
    if (this.channels.channels().length === 0) {
      await this.channels.fetchChannels();
    }
    const idsToFollow = [...this.effectiveSelectedChannelIds()];
    if (idsToFollow.length > 0) {
      await this.channels.subscribeMany(idsToFollow);
    }
  }

  private sortChannels(channels: readonly Channel[]): Channel[] {
    return [...channels].sort(
      (a, b) =>
        b.subscriberCount - a.subscriberCount ||
        b.videoCount - a.videoCount,
    );
  }

  private tryRenderGsiButton(host: HTMLElement): void {
    const ok = this.auth.initGoogleSignIn();
    if (!ok) {
      this.gsiRendered.set(false);
      return;
    }
    this.auth.renderGoogleButton(host);
    this.gsiRendered.set(host.childElementCount > 0);
  }
}
