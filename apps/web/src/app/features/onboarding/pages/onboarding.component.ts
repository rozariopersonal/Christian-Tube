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

const POPULAR_CHANNEL_LIMIT = 4;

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
              <p class="muted">No languages match "{{ languageSearch() }}".</p>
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
                  <span class="group-label">Starter Channels</span>
                  <div class="chip-grid" role="group" aria-label="Starter channels">
                    @for (ch of suggestedChannels(); track ch.id) {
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
                    }
                  </div>
                </div>
              }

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
        min-height: 100dvh;
        padding-top: 24px;
        padding-bottom: 32px;
        display: flex;
        flex-direction: column;
        justify-content: center;
        max-width: 640px;
      }

      .quickstart-card {
        background-color: var(--surface);
        border: 1px solid var(--surface-border);
        border-radius: var(--radius-lg);
        padding: 24px;
        display: flex;
        flex-direction: column;
        gap: 24px;
      }

      .welcome-head {
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        gap: 12px;
      }

      .brand-logo {
        border-radius: 12px;
      }

      .welcome-head h1 {
        margin: 0 0 6px;
        font-size: 24px;
        line-height: 1.25;
      }

      .section-block {
        display: flex;
        flex-direction: column;
        gap: 12px;
      }

      .section-head h2 {
        margin: 0 0 4px;
        font-size: 16px;
        font-weight: 700;
      }

      .muted {
        margin: 0;
        font-size: 14px;
        color: var(--on-surface-muted);
        line-height: 1.45;
      }

      .auth-actions {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 10px;
      }

      .gsi-host {
        min-height: 0;
      }

      .signed-in-pill {
        display: inline-flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 8px;
        align-self: flex-start;
        padding: 8px 12px;
        border-radius: var(--radius-md);
        background-color: var(--accent-soft);
        color: var(--accent);
        font-weight: 600;
        font-size: 14px;
      }

      .signed-in-label {
        margin-right: 4px;
      }

      .sign-out-btn {
        background: transparent;
        border: 1px solid currentColor;
        border-radius: var(--radius-pill);
        color: inherit;
        font-size: 12px;
        font-weight: 600;
        padding: 3px 10px;
        cursor: pointer;
      }

      .search-row {
        position: relative;
        display: flex;
        align-items: center;
      }

      .search-icon {
        position: absolute;
        left: 12px;
        font-size: 18px;
        color: var(--on-surface-muted);
        pointer-events: none;
      }

      .lang-search-input {
        width: 100%;
        padding: 8px 36px 8px 36px;
        border-radius: var(--radius-md);
        border: 1px solid var(--surface-border);
        background-color: var(--surface-variant, var(--bg));
        color: var(--on-surface);
        font-size: 14px;
      }

      .clear-search-btn {
        position: absolute;
        right: 8px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        border: none;
        background: transparent;
        color: var(--on-surface-muted);
        cursor: pointer;
        padding: 2px;
      }

      .chip-grid {
        display: flex;
        flex-wrap: wrap;
        gap: 10px;
      }

      .customize-section {
        border-top: 1px solid var(--surface-border);
        padding-top: 12px;
      }

      .customize-toggle {
        display: flex;
        align-items: center;
        justify-content: space-between;
        width: 100%;
        background: transparent;
        border: none;
        color: var(--on-surface);
        font-size: 14px;
        font-weight: 600;
        padding: 6px 0;
        cursor: pointer;
        text-align: left;
      }

      .customize-panel {
        display: flex;
        flex-direction: column;
        gap: 16px;
        padding-top: 8px;
      }

      .customize-group {
        display: flex;
        flex-direction: column;
        gap: 8px;
      }

      .group-label {
        font-size: 13px;
        font-weight: 600;
        color: var(--on-surface-muted);
      }

      .bible-select {
        width: 100%;
        padding: 9px 12px;
        border-radius: var(--radius-md);
        border: 1px solid var(--surface-border);
        background-color: var(--surface-variant, var(--bg));
        color: var(--on-surface);
        font-size: 14px;
      }

      .channel-chip {
        display: inline-flex;
        align-items: center;
        gap: 6px;
      }

      .chip-icon {
        font-size: 16px;
      }

      .theme-mode-row {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
      }

      .swatch-row {
        display: flex;
        flex-wrap: wrap;
        gap: 10px;
        padding-top: 4px;
      }

      .color-swatch {
        width: 30px;
        height: 30px;
        border-radius: 50%;
        border: 2px solid transparent;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        padding: 0;
      }

      .color-swatch.active {
        border-color: var(--on-surface);
        box-shadow: 0 0 0 2px var(--surface);
      }

      .swatch-check {
        font-size: 16px;
        color: var(--on-scrim);
      }

      .cta-footer {
        display: flex;
        justify-content: stretch;
        padding-top: 4px;
      }

      .start-btn {
        width: 100%;
        min-height: 46px;
        padding: 12px 20px;
        border-radius: var(--radius-pill);
        background-color: var(--accent);
        color: var(--bg);
        font-size: 15px;
        font-weight: 700;
        text-align: center;
        cursor: pointer;
        transition: opacity 150ms ease;
      }

      .start-btn:disabled {
        opacity: 0.65;
        cursor: wait;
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
  readonly showCustomize = signal<boolean>(false);
  readonly selectedLanguages = signal(
    new Set(this.preferences.preferredLanguages()),
  );
  readonly selectedThemeMode = signal<ThemeMode>(this.theme.themeMode());
  readonly selectedAccentId = signal<AppColorTheme['id']>(this.theme.colorTheme().id);

  readonly languages = LANGUAGES;
  readonly themeModes = THEME_MODES;
  readonly colorThemes = APP_COLOR_THEMES;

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
    return this.pickTopChannels(pool, POPULAR_CHANNEL_LIMIT);
  });

  private readonly channelSelectionOverride = signal<Set<string> | null>(null);
  readonly effectiveSelectedChannelIds = computed(() => {
    const override = this.channelSelectionOverride();
    if (override) return override;
    return new Set(this.suggestedChannels().map((c) => c.id));
  });

  private languageSelectionEdited = false;
  private themeEdited = false;
  private accentEdited = false;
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

  selectThemeMode(mode: ThemeMode): void {
    this.themeEdited = true;
    this.selectedThemeMode.set(mode);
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
      if (this.accentEdited) {
        this.theme.setColorTheme(this.selectedAccentId());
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

  private pickTopChannels(
    channels: readonly Channel[],
    limit: number,
  ): Channel[] {
    return [...channels]
      .sort(
        (a, b) =>
          b.subscriberCount - a.subscriberCount ||
          b.videoCount - a.videoCount,
      )
      .slice(0, limit);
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
