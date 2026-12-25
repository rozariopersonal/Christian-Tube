import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ReleaseDataService } from '../../../core/api/release-data.service';
import { AuthService } from '../../../core/auth/auth.service';
import { GoogleSignInButtonComponent } from '../../../core/auth/google-sign-in-button.component';
import { AiSearchLauncherService } from '../../../core/services/ai-search-launcher.service';
import {
  READER_FONTS,
  ReaderAppearanceService,
} from '../../../core/services/reader-appearance.service';
import { ContentPreferencesService } from '../../../core/services/content-preferences.service';
import {
  APP_COLOR_THEMES,
  APP_FONT_FAMILIES,
  ThemeService,
} from '../../../core/theme/theme.service';
import { CaModalSheetComponent } from '../../../shared/ui/feedback/ca-modal-sheet.component';
import { FeedbackModalService } from '../../../shared/ui/feedback/feedback-modal.service';
import { SUPPORTED_LANGUAGES } from '../../../shared/ui/language-meta';
import { BIBLE_VERSIONS } from '../../bible/models/bible.model';
import { ChannelService } from '../../channels/services/channel.service';
import { VideoLibraryService } from '../../videos/services/video-library.service';
import { EnvironmentSwitcherComponent } from './environment-switcher.component';

const KEY_PREFERRED_LANGUAGES = 'preferred_languages';

@Component({
  selector: 'app-settings-page',
  standalone: true,
  imports: [
    FormsModule,
    RouterLink,
    GoogleSignInButtonComponent,
    EnvironmentSwitcherComponent,
    CaModalSheetComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="settings-page max-width-box max-width-box--standard">
      <header class="page-head">
        <h1 class="font-display">Settings</h1>
      </header>

      <section class="settings-card">
        <h2>Account</h2>
        @if (auth.currentUser(); as user) {
          <div class="account-row">
            <div class="account-left">
              @if (user.photoUrl) {
                <img class="avatar" [src]="user.photoUrl" [alt]="user.displayName" />
              } @else {
                <span class="avatar fallback">{{ user.displayName.slice(0, 1).toUpperCase() }}</span>
              }
              <div>
                <strong>{{ user.displayName }}</strong>
                <p class="muted">{{ user.email }}</p>
              </div>
            </div>
            <div class="chip-wrap account-btns">
              <button
                type="button"
                class="pill-chip"
                [disabled]="auth.isSwitchingAccount() || auth.isLoading()"
                [attr.aria-busy]="auth.isSwitchingAccount() || auth.isLoading()"
                (click)="switchAccount()"
              >
                <span class="material-symbols-rounded btn-icon" aria-hidden="true">switch_account</span>
                {{ auth.isSwitchingAccount() ? 'Opening account chooser…' : 'Switch Account' }}
              </button>
              <button
                type="button"
                class="pill-chip danger-chip"
                (click)="signOutModalOpen.set(true)"
              >
                <span class="material-symbols-rounded btn-icon" aria-hidden="true">logout</span>
                Sign Out
              </button>
            </div>
          </div>
          @if (auth.isSwitchingAccount()) {
            <p class="status-text info" role="status" aria-live="polite">
              Opening Google account chooser…
            </p>
          }
          @if (auth.lastError(); as err) {
            <p class="status-text error" role="alert">{{ err }}</p>
          }
          @if (auth.sessionNeedsSignIn()) {
            <div class="account-actions">
              <p class="muted">Your session has expired. Sign in again to resume syncing.</p>
              <app-google-sign-in-button />
            </div>
          }
        } @else {
          <div class="account-actions">
            <p class="muted">Sign in with Google to sync followed channels &amp; preferences.</p>
            <div class="chip-wrap">
              <button type="button" class="pill-chip active" (click)="auth.promptGoogleSignIn()">
                Sign in with Google
              </button>
            </div>
          </div>
        }
        <app-environment-switcher />
      </section>

      <section class="settings-card">
        <h2>Appearance</h2>
        <div class="field-group">
          <span class="label" id="theme-mode-label">Theme Mode</span>
          <div class="chip-wrap" role="group" aria-labelledby="theme-mode-label">
            @for (mode of ['system', 'light', 'dark']; track mode) {
              <button
                type="button"
                class="pill-chip"
                [class.active]="theme.themeMode() === mode"
                [attr.aria-pressed]="theme.themeMode() === mode"
                (click)="theme.setThemeMode($any(mode))"
              >
                {{ mode[0].toUpperCase() + mode.slice(1) }}
              </button>
            }
            <button
              type="button"
              class="pill-chip"
              [class.active]="theme.isAmoled()"
              [attr.aria-pressed]="theme.isAmoled()"
              (click)="theme.setAmoled(!theme.isAmoled())"
            >
              AMOLED Black
            </button>
          </div>
        </div>

        <div class="field-group">
          <span class="label" id="accent-color-label">Accent Color</span>
          <div class="swatch-row" role="group" aria-labelledby="accent-color-label">
            @for (c of colorThemes; track c.id) {
              <button
                type="button"
                class="swatch"
                [style.background-color]="c.color"
                [class.selected]="theme.colorTheme().id === c.id"
                [attr.aria-pressed]="theme.colorTheme().id === c.id"
                [attr.aria-label]="c.name"
                [title]="c.name"
                (click)="theme.setColorTheme(c.id)"
              ></button>
            }
          </div>
        </div>

        <div class="field-group">
          <span class="label" id="app-font-label">App Font Family</span>
          <div class="chip-wrap" role="group" aria-labelledby="app-font-label">
            @for (f of appFonts; track f) {
              <button
                type="button"
                class="pill-chip"
                [class.active]="theme.appFont() === f"
                [attr.aria-pressed]="theme.appFont() === f"
                (click)="theme.setAppFont(f)"
              >
                {{ f }}
              </button>
            }
          </div>
        </div>
      </section>

      <section class="settings-card">
        <div class="account-row">
          <div>
            <h2>Followed Channels</h2>
            <p class="muted">{{ followedChannelsSummary() }}</p>
          </div>
          <div class="chip-wrap">
            <a class="pill-chip" routerLink="/subscriptions">
              <span class="material-symbols-rounded btn-icon" aria-hidden="true">subscriptions</span>
              Subscriptions
            </a>
            <a class="pill-chip" routerLink="/channels">
              <span class="material-symbols-rounded btn-icon" aria-hidden="true">video_library</span>
              Browse Channels
            </a>
          </div>
        </div>
      </section>

      <section class="settings-card">
        <h2>Default Page on Open</h2>
        <div class="field-group">
          <span class="label" id="default-page-label">Choose which page opens first when you launch the app</span>
          <div class="chip-wrap" role="group" aria-labelledby="default-page-label">
            @for (opt of defaultPageOptions; track opt.id) {
              <button
                type="button"
                class="pill-chip"
                [class.active]="prefs.defaultPage() === opt.id"
                [attr.aria-pressed]="prefs.defaultPage() === opt.id"
                (click)="prefs.setDefaultPage(opt.id)"
              >
                <span class="material-symbols-rounded btn-icon" aria-hidden="true">{{ opt.icon }}</span>
                {{ opt.label }}
              </button>
            }
          </div>
        </div>
      </section>

      <section class="settings-card">
        <h2>Content &amp; Languages</h2>
        <div class="field-group">
          <span class="label" id="preferred-languages-label">Preferred Content Languages</span>
          <div class="chip-wrap" role="group" aria-labelledby="preferred-languages-label">
            @for (lang of languages; track lang.code) {
              <button
                type="button"
                class="pill-chip"
                [class.active]="prefs.preferredLanguages().includes(lang.code)"
                [attr.aria-pressed]="prefs.preferredLanguages().includes(lang.code)"
                (click)="prefs.toggleLanguage(lang.code)"
              >
                {{ lang.englishName }}
              </button>
            }
          </div>
        </div>

        <div class="field-group">
          <label class="label" for="primary-bible">Primary Bible Version</label>
          <select
            id="primary-bible"
            class="app-native-select select-input"
            [ngModel]="appearance.primaryBibleVersion().toLowerCase()"
            (ngModelChange)="appearance.setPrimaryBibleVersion($event)"
          >
            <optgroup label="Preferred Languages">
              @for (v of preferredBibleVersions(); track v.id) {
                <option [value]="v.id">{{ v.label }} ({{ v.language }})</option>
              }
            </optgroup>
            @if (otherBibleVersions().length > 0) {
              <optgroup label="Other Languages">
                @for (v of otherBibleVersions(); track v.id) {
                  <option [value]="v.id">{{ v.label }} ({{ v.language }})</option>
                }
              </optgroup>
            }
          </select>
        </div>
      </section>

      <section class="settings-card">
        <div class="account-row">
          <div>
            <h2>Ask AI</h2>
            <p class="muted">{{ askAiSummary() }}</p>
          </div>
          <a class="pill-chip" routerLink="/profile/ask-ai">
            <span class="material-symbols-rounded btn-icon" aria-hidden="true">auto_awesome</span>
            Configure Ask AI
          </a>
        </div>
      </section>

      <section class="settings-card">
        <h2>Playback</h2>
        <label class="toggle-row">
          <div>
            <strong>Autoplay Next Video</strong>
            <p class="muted">Automatically play the next queued or related video when playback ends</p>
          </div>
          <input
            type="checkbox"
            role="switch"
            class="app-selection-control"
            [ngModel]="library.autoplay()"
            (ngModelChange)="library.setAutoplay($event)"
          />
        </label>
      </section>

      <section class="settings-card">
        <div class="account-row">
          <h2>Reader Typography</h2>
          <button type="button" class="pill-chip" (click)="resetReaderTypography()">
            Reset Defaults
          </button>
        </div>
        @if (typographyStatus()) {
          <p class="status-text" role="status" aria-live="polite">{{ typographyStatus() }}</p>
        }
        <div class="field-group">
          <div class="account-row">
            <span class="label">Reader Fonts (Grouped by Language)</span>
            @if (appearance.canQueryLocalFonts()) {
              <button
                type="button"
                class="pill-chip"
                [disabled]="appearance.scanningSystemFonts()"
                [attr.aria-busy]="appearance.scanningSystemFonts()"
                (click)="appearance.scanLocalSystemFonts()"
              >
                <span class="material-symbols-rounded btn-icon" aria-hidden="true">computer</span>
                {{ appearance.scanningSystemFonts() ? 'Scanning...' : 'Load System Fonts' }}
              </button>
            }
          </div>
          @for (grp of appearance.fontsByLanguage(); track grp.code) {
            <div class="font-lang-group">
              <div class="account-row">
                <span class="label">
                  {{ grp.label }}
                  @if (grp.nativeLabel !== grp.label) {
                    · {{ grp.nativeLabel }}
                  }
                </span>
                @if (grp.downloadedCount < grp.onDemandCount) {
                  <button
                    type="button"
                    class="pill-chip"
                    [disabled]="appearance.isLanguageDownloading(grp.code)"
                    [attr.aria-busy]="appearance.isLanguageDownloading(grp.code)"
                    (click)="appearance.downloadLanguageFonts(grp.code)"
                  >
                    <span class="material-symbols-rounded btn-icon" aria-hidden="true">download</span>
                    {{
                      appearance.isLanguageDownloading(grp.code)
                        ? 'Downloading...'
                        : 'Download All (' + (grp.onDemandCount - grp.downloadedCount) + ')'
                    }}
                  </button>
                }
              </div>
              <div class="chip-wrap" role="group" [attr.aria-label]="grp.label + ' fonts'">
                @for (f of grp.fonts; track f.id) {
                  <button
                    type="button"
                    class="pill-chip"
                    [class.active]="appearance.fontId() === f.id"
                    [attr.aria-pressed]="appearance.fontId() === f.id"
                    [style.font-family]="f.cssFamily"
                    (click)="appearance.setFont(f.id)"
                  >
                    {{ f.label }}
                  </button>
                }
              </div>
            </div>
          }
        </div>

        <div class="field-group">
          <label class="label" for="font-size-slider">Font Size: {{ appearance.fontSize() }}px</label>
          <input
            id="font-size-slider"
            type="range"
            min="13"
            max="28"
            [ngModel]="appearance.fontSize()"
            (ngModelChange)="appearance.setFontSize($event)"
          />
        </div>

        <div class="field-group">
          <label class="label" for="line-height-slider">Line Spacing: {{ appearance.lineHeight() }}</label>
          <input
            id="line-height-slider"
            type="range"
            min="1.3"
            max="2.2"
            step="0.05"
            [ngModel]="appearance.lineHeight()"
            (ngModelChange)="appearance.setLineHeight($event)"
          />
        </div>

        <div class="field-group">
          <label class="label" for="letter-spacing-slider">
            Letter Spacing: {{ appearance.formatLetterSpacing() }}
          </label>
          <input
            id="letter-spacing-slider"
            type="range"
            min="-0.04"
            max="0.12"
            step="0.01"
            [ngModel]="appearance.letterSpacing()"
            (ngModelChange)="appearance.setLetterSpacing($event)"
          />
        </div>

        <div
          class="preview-box"
          [style.font-family]="appearance.activeFont().cssFamily"
          [style.font-size.px]="appearance.fontSize()"
          [style.line-height]="appearance.lineHeight()"
          [style.letter-spacing.em]="appearance.letterSpacing()"
        >
          In the beginning God created the heavens and the earth.
        </div>
      </section>

      <section class="settings-card">
        <h2>Share, Feedback &amp; Setup</h2>
        <div class="chip-wrap">
          <button type="button" class="pill-chip" (click)="shareApp()">
            <span class="material-symbols-rounded btn-icon" aria-hidden="true">share</span>
            {{ shareCopied() ? 'Link Copied' : 'Share App' }}
          </button>
          <button type="button" class="pill-chip" (click)="openFeedback()">
            <span class="material-symbols-rounded btn-icon" aria-hidden="true">feedback</span>
            Send Feedback
          </button>
          <a class="pill-chip" routerLink="/onboarding">Re-run Onboarding</a>
          <button type="button" class="pill-chip" (click)="clearCache()">
            Clear Cached Data
          </button>
        </div>
        @if (actionStatus()) {
          <p class="status-text" [class.error]="actionStatusIsError()" role="status" aria-live="polite">
            {{ actionStatus() }}
          </p>
        }
        @if (releases.revision()) {
          <p class="muted">Dataset Revision: {{ releases.revision() }}</p>
        }
      </section>

      <ca-modal-sheet
        [open]="signOutModalOpen()"
        title="Sign out?"
        accessibleLabel="Confirm sign out"
        [maxWidth]="440"
        (closed)="signOutModalOpen.set(false)"
      >
        <p class="modal-body-text">
          Signing out removes cached data and offline downloads from this browser.
        </p>
        <div sheetFooter class="modal-footer-actions">
          <button
            type="button"
            class="pill-chip"
            (click)="signOutModalOpen.set(false)"
          >
            Cancel
          </button>
          <button
            type="button"
            class="danger-btn"
            (click)="confirmSignOut()"
          >
            Sign out
          </button>
        </div>
      </ca-modal-sheet>
    </div>
  `,
  styleUrls: ['../../../shared/ui/native-select.css'],
  styles: [
    `
      .select-input {
        inline-size: 100%;
        max-inline-size: 280px;
      }

      .settings-page {
        min-width: 0;
        padding-top: var(--space-4);
        padding-bottom: 90px;
        display: flex;
        flex-direction: column;
        gap: var(--space-4);
      }

      .page-head h1 {
        margin: 0;
        font-size: var(--text-headline-lg);
        line-height: 1.2;
        font-weight: 700;
        color: var(--on-surface);
      }

      .settings-card {
        min-width: 0;
        background-color: var(--surface);
        border: 1px solid var(--surface-border);
        border-radius: var(--radius-lg);
        padding: var(--space-4) 18px;
        display: flex;
        flex-direction: column;
        gap: 14px;
        transition:
          border-color var(--dur-fast) var(--ease-standard),
          box-shadow var(--dur-fast) var(--ease-standard);
      }

      .settings-card h2 {
        margin: 0;
        font-size: var(--text-title-sm);
        font-weight: 700;
        letter-spacing: 0.01em;
        color: var(--accent-text);
      }

      .account-row,
      .toggle-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: var(--space-3);
        flex-wrap: wrap;
        min-width: 0;
      }

      .account-row > div,
      .toggle-row > div {
        min-width: 0;
        flex: 1 1 180px;
      }

      .toggle-row {
        cursor: pointer;
        padding-block: var(--space-1);
      }

      .toggle-row input[type='checkbox'] {
        flex-shrink: 0;
      }

      .account-left {
        display: flex;
        align-items: center;
        gap: var(--space-3);
        min-width: 0;
        flex: 1 1 180px;
      }

      .account-left > div {
        min-width: 0;
      }

      .account-left strong,
      .account-left .muted {
        overflow-wrap: anywhere;
      }

      .account-actions {
        display: flex;
        flex-direction: column;
        gap: var(--space-2);
        padding-top: var(--space-3);
        border-top: 1px solid var(--surface-border);
      }

      .avatar {
        width: 44px;
        height: 44px;
        border-radius: var(--radius-pill);
        border: 1px solid var(--surface-border);
        object-fit: cover;
        flex-shrink: 0;
      }

      .avatar.fallback {
        display: grid;
        place-items: center;
        font-weight: 700;
        background-color: var(--accent-soft);
        color: var(--accent-text);
        border-color: color-mix(in srgb, var(--accent) 28%, transparent);
      }

      .muted {
        margin: 2px 0 0;
        font-size: var(--text-body-sm);
        line-height: 1.45;
        color: var(--on-surface-muted);
        overflow-wrap: anywhere;
      }

      .field-group {
        display: flex;
        flex-direction: column;
        gap: var(--space-2);
        min-width: 0;
      }

      .field-group + .field-group {
        padding-top: var(--space-3);
        border-top: 1px solid var(--surface-border);
      }

      .field-group input[type='range'] {
        width: 100%;
        accent-color: var(--accent);
        cursor: pointer;
      }

      .font-lang-group {
        display: flex;
        flex-direction: column;
        gap: 6px;
        padding: 10px var(--space-3);
        border-radius: var(--radius-md);
        background-color: var(--surface-variant);
        border: 1px solid var(--surface-border);
        min-width: 0;
      }

      .label {
        font-size: var(--text-body-sm);
        font-weight: 600;
        color: var(--on-surface-muted);
      }

      .chip-wrap {
        display: flex;
        flex-wrap: wrap;
        gap: var(--space-2);
      }

      .pill-chip {
        transition:
          background-color var(--dur-fast) var(--ease-standard),
          border-color var(--dur-fast) var(--ease-standard),
          color var(--dur-fast) var(--ease-standard);
      }

      .pill-chip:active:not(:disabled) {
        transform: scale(0.98);
      }

      .pill-chip:disabled {
        opacity: 0.55;
        cursor: not-allowed;
      }

      @media (hover: hover) {
        .pill-chip:hover:not(:disabled):not(.active) {
          background-color: var(--surface-hover);
        }
      }

      .pill-chip.active {
        color: var(--accent-text);
      }

      .btn-icon {
        font-size: 18px;
      }

      .swatch-row {
        display: flex;
        flex-wrap: wrap;
        gap: var(--space-3);
      }

      .swatch {
        width: 34px;
        height: 34px;
        border-radius: var(--radius-pill);
        border: 2px solid transparent;
        box-shadow: inset 0 0 0 1px var(--surface-border), var(--shadow-1);
        transition:
          transform var(--dur-fast) var(--ease-standard),
          border-color var(--dur-fast) var(--ease-standard);
      }

      .swatch:active {
        transform: scale(0.94);
      }

      @media (hover: hover) {
        .swatch:hover {
          transform: scale(1.06);
        }
      }

      .swatch.selected {
        border-color: var(--on-surface);
        transform: scale(1.1);
      }

      .preview-box {
        padding: 14px;
        border-radius: var(--radius-md);
        background-color: var(--surface-variant);
        border: 1px solid var(--surface-border);
        color: var(--on-surface);
        overflow-wrap: anywhere;
      }

      .status-text {
        margin: 0;
        padding: var(--space-2) var(--space-3);
        border-radius: var(--radius-sm);
        background-color: var(--success-soft);
        font-size: var(--text-body-sm);
        font-weight: 500;
        color: var(--success);
      }

      .status-text.error {
        background-color: var(--error-soft);
        color: var(--error);
      }

      .status-text.info {
        background-color: var(--surface-variant);
        border: 1px solid var(--info);
        color: var(--on-surface);
      }

      .danger-chip {
        color: var(--error);
      }

      .modal-body-text {
        margin: 0;
        font-size: var(--text-body-md);
        line-height: 1.5;
        color: var(--on-surface-muted);
      }

      .modal-footer-actions {
        display: flex;
        flex-wrap: wrap;
        justify-content: flex-end;
        gap: var(--space-2);
      }

      .danger-btn {
        padding: var(--space-2) var(--space-4);
        border-radius: var(--radius-pill);
        background-color: var(--error);
        color: var(--on-error);
        font-size: var(--text-body-sm);
        font-weight: 600;
        cursor: pointer;
        transition: background-color var(--dur-fast) var(--ease-standard);
      }

      @media (hover: hover) {
        .danger-btn:hover {
          background-color: var(--error-hover);
        }
      }

      .danger-btn:active {
        opacity: 0.9;
      }

      button:focus-visible,
      a:focus-visible,
      input:focus-visible,
      select:focus-visible,
      textarea:focus-visible {
        outline: 2px solid var(--accent);
        outline-offset: 2px;
      }

      @media (max-width: 420px) {
        .settings-card {
          padding: 14px;
        }
      }

      @media (pointer: coarse) {
        .pill-chip,
        .select-input,
        .toggle-row {
          min-height: 44px;
        }

        .swatch {
          width: 44px;
          height: 44px;
        }
      }
    `,
  ],
})
export class SettingsComponent {
  readonly auth = inject(AuthService);
  readonly theme = inject(ThemeService);
  readonly appearance = inject(ReaderAppearanceService);
  readonly releases = inject(ReleaseDataService);
  readonly library = inject(VideoLibraryService);
  readonly prefs = inject(ContentPreferencesService);
  readonly channels = inject(ChannelService);
  private readonly aiLauncher = inject(AiSearchLauncherService);
  private readonly feedbackModal = inject(FeedbackModalService);

  readonly signOutModalOpen = signal<boolean>(false);

  readonly followedChannelsCount = computed(() => this.channels.subscribedIds().length);
  readonly followedChannelsSummary = computed(() => {
    const count = this.followedChannelsCount();
    if (count === 0) return 'No channels followed yet';
    return count === 1 ? '1 channel followed' : `${count} channels followed`;
  });

  readonly askAiSummary = computed(() => {
    const selected = this.aiLauncher.askLanguageSelection();
    const lang = selected === 'source' ? 'Match the source' : selected || 'Not set';
    const modes = this.aiLauncher.preferences().modes;
    const verse = modes.verse === 'quick' ? 'Quick' : 'Detailed';
    const moments = modes.moments === 'quick' ? 'Quick' : 'Detailed';
    return `Language: ${lang} · Verse: ${verse} · Moments: ${moments}`;
  });

  readonly colorThemes = APP_COLOR_THEMES;
  readonly appFonts = APP_FONT_FAMILIES;
  readonly defaultPageOptions = [
    { id: 'feed', label: 'Videos', icon: 'home' },
    { id: 'shorts', label: 'Shorts', icon: 'smart_display' },
    { id: 'words', label: 'Words', icon: 'auto_awesome' },
    { id: 'bible', label: 'Bible', icon: 'menu_book' },
    { id: 'library', label: 'Library', icon: 'local_library' },
    { id: 'articles', label: 'Articles', icon: 'article' },
    { id: 'audio', label: 'Audio', icon: 'headphones' },
  ];
  readonly fonts = READER_FONTS;
  readonly bibleVersions = BIBLE_VERSIONS;
  readonly preferredBibleVersions = computed(() => {
    const matched = BIBLE_VERSIONS.filter((v) =>
      this.prefs.matchesLanguageName(v.language),
    );
    return matched.length > 0 ? matched : BIBLE_VERSIONS;
  });
  readonly otherBibleVersions = computed(() => {
    const prefIds = new Set(this.preferredBibleVersions().map((v) => v.id));
    return BIBLE_VERSIONS.filter((v) => !prefIds.has(v.id));
  });
  readonly languages = Object.values(SUPPORTED_LANGUAGES).filter(
    (l) => l.code.toLowerCase() !== 'all',
  );

  readonly shareCopied = signal<boolean>(false);
  readonly typographyStatus = signal<string | null>(null);
  readonly actionStatus = signal<string | null>(null);
  readonly actionStatusIsError = signal<boolean>(false);

  switchAccount(): void {
    this.auth.switchAccount();
  }

  confirmSignOut(): void {
    this.signOutModalOpen.set(false);
    this.auth.signOut();
  }

  resetReaderTypography(): void {
    this.appearance.setFont('system');
    this.appearance.setFontSize(17);
    this.appearance.setLineHeight(1.65);
    this.appearance.setLetterSpacing(0);
    this.typographyStatus.set('Reader typography reset to defaults.');
  }

  openFeedback(): void {
    this.feedbackModal.open({
      route: '/settings',
      screenContext: 'Settings & Customization',
    });
  }

  async shareApp(): Promise<void> {
    const url = window.location.origin;
    if (navigator.share) {
      try {
        await navigator.share({ title: 'ChristianApp', url });
      } catch {
        // User cancelled or share failed; stay quiet.
      }
    } else if (navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(url);
        this.shareCopied.set(true);
        this.setActionStatus('App link copied to clipboard.');
        setTimeout(() => this.shareCopied.set(false), 2000);
      } catch {
        this.setActionStatus('Unable to copy link.', true);
      }
    } else {
      this.setActionStatus('Sharing is not supported in this browser.', true);
    }
  }

  clearCache(): void {
    this.releases.clearCache();
    void this.releases.refreshRevision();
    this.setActionStatus('Cached data cleared.');
  }

  private setActionStatus(message: string, isError = false): void {
    this.actionStatus.set(message);
    this.actionStatusIsError.set(isError);
  }
}
