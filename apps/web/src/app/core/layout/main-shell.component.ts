import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  HostListener,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { AuthService } from '../auth/auth.service';
import { AccountAvatarMenuComponent } from '../auth/account-avatar-menu.component';
import { GoogleSignInButtonComponent } from '../auth/google-sign-in-button.component';
import { AppConfig } from '../config/app-config';
import { HeaderSearchService } from '../services/header-search.service';
import { HeaderSlotService } from '../services/header-slot.service';
import { ThemeService } from '../theme/theme.service';
import { MiniPlayerComponent } from '../../features/audio/components/mini-player.component';
import { ChannelService } from '../../features/channels/services/channel.service';
import { NotificationsService } from '../../features/notifications/services/notifications.service';
import { VideoMiniPlayerComponent } from '../../features/videos/components/video-mini-player.component';
import { VideoLibraryService } from '../../features/videos/services/video-library.service';
import { ScreenClassService } from './screen-class.service';
import { WebAnalyticsService } from '../analytics/web-analytics.service';
import { ReaderFullscreenService } from '../services/reader-fullscreen.service';
import { ShellVisibilityService } from '../services/shell-visibility.service';
import { AiSearchLauncherService } from '../services/ai-search-launcher.service';
import { AskAiLanguageDialogComponent } from '../../features/settings/pages/ask-ai-settings.component';
import { FeedbackModalComponent } from '../../shared/ui/feedback/feedback-modal.component';
import { CaModalSheetComponent } from '../../shared/ui/feedback/ca-modal-sheet.component';
import { SaveToPlaylistModalComponent } from '../../shared/ui/save-to-playlist-modal.component';
import { CaToastHostComponent } from '../../shared/ui/feedback/ca-toast-host.component';

interface NavDestination {
  label: string;
  route: string;
  icon: string;
}

const PRIMARY_NAV: readonly NavDestination[] = [
  { label: 'Home', route: '/feed', icon: 'home' },
  { label: 'Shorts', route: '/shorts', icon: 'smart_display' },
];

const YOU_NAV: readonly NavDestination[] = [
  { label: 'Subscriptions', route: '/subscriptions', icon: 'subscriptions' },
  { label: 'Saved Items', route: '/saved', icon: 'bookmark' },
  { label: "What's New", route: '/whats-new', icon: 'new_releases' },
  { label: 'History', route: '/history', icon: 'history' },
  { label: 'Watch Later', route: '/watch-later', icon: 'watch_later' },
  { label: 'Playlists', route: '/playlists', icon: 'playlist_play' },
];

const STUDY_NAV: readonly NavDestination[] = [
  { label: 'Words', route: '/words', icon: 'auto_awesome' },
  { label: 'Bible', route: '/bible', icon: 'menu_book' },
  { label: 'Library', route: '/library', icon: 'local_library' },
  { label: 'Books', route: '/books', icon: 'auto_stories' },
  { label: 'Articles', route: '/articles', icon: 'article' },
  { label: 'Songs', route: '/songs', icon: 'music_note' },
  { label: 'Audio', route: '/audio', icon: 'headphones' },
  { label: 'Channels', route: '/channels', icon: 'video_library' },
  { label: 'Settings', route: '/settings', icon: 'tune' },
];

const COMPACT_BOTTOM_NAV: readonly NavDestination[] = [
  { label: 'Videos', route: '/feed', icon: 'home' },
  { label: 'Shorts', route: '/shorts', icon: 'bolt' },
  { label: 'Bible', route: '/bible', icon: 'menu_book' },
  { label: 'Library', route: '/library', icon: 'local_library' },
  { label: 'Words', route: '/words', icon: 'auto_awesome' },
  { label: 'Audio', route: '/audio', icon: 'headphones' },
];

/** Top-level root tab routes matching mobile `kRootTabs`. */
const ROOT_TAB_PATHS = new Set<string>([
  '/feed',
  '/shorts',
  '/bible',
  '/library',
  '/words',
  '/audio',
  '/profile',
]);

@Component({
  selector: 'app-main-shell',
  standalone: true,
  imports: [
    NgTemplateOutlet,
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    FormsModule,
    MiniPlayerComponent,
    VideoMiniPlayerComponent,
    AccountAvatarMenuComponent,
    GoogleSignInButtonComponent,
    CaModalSheetComponent,
    SaveToPlaylistModalComponent,
    AskAiLanguageDialogComponent,
    FeedbackModalComponent,
    CaToastHostComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="shell"
      [attr.data-screen-class]="screen.screenClass()"
      [class.compact-shell]="screen.isCompact() && !screen.isLandscapeCompact()"
      [class.medium-shell]="screen.screenClass() === 'medium' || screen.isLandscapeCompact()"
      [class.expanded-shell]="screen.screenClass() === 'expanded'"
      [class.reader-fullscreen]="readerFullscreen.activeReader() !== null"
      [class.chrome-hidden]="shellVisibility.hideChrome()"
      [style.--sidebar-width]="sidebarWidthCss()"
      [style.--shell-top-offset]="showTopChrome() ? 'var(--topbar-height)' : '0px'"
      [style.--shell-bottom-offset]="showBottomBar() ? 'var(--shell-bottom-height)' : '0px'"
    >
      @if (showTopChrome()) {
        <header class="yt-topbar">
          <div class="topbar-left">
            <button
              type="button"
              class="icon-btn"
              aria-label="Toggle navigation sidebar"
              aria-controls="shell-sidebar"
              [attr.aria-expanded]="isDrawerMode() ? drawerOpen() : sidebarExpanded()"
              (click)="toggleSidebar()"
            >
              <span class="material-symbols-rounded" aria-hidden="true">menu</span>
            </button>
            <a class="top-brand" routerLink="/feed" aria-label="Home">
              <img src="logo.png" alt="ChristianApp" width="28" height="28" />
              @if (screen.screenClass() === 'expanded') {
                <span class="font-display brand-name">{{ appName }}</span>
              }
            </a>
          </div>

          @if (headerSlot.centerTemplate(); as cTpl) {
            <div class="topbar-slot-center">
              <ng-container *ngTemplateOutlet="cTpl" />
            </div>
          } @else if (showHeaderSearch()) {
            <div class="topbar-center">
            <form class="search-form" role="search" (ngSubmit)="submitSearch()">
              <div class="search-input-wrap">
                <span class="material-symbols-rounded search-leading" aria-hidden="true">search</span>
                <input
                  type="search"
                  class="search-input"
                  [placeholder]="headerSearch.pageConfig()?.placeholder || 'Search sermons, channels, scripture...'"
                  aria-label="Search"
                  [attr.aria-expanded]="!headerSearch.pageConfig() && searchFocused() && (matchedChannels().length > 0 || filteredRecent().length > 0)"
                  aria-controls="shell-search-dropdown"
                  [ngModel]="headerSearch.pageConfig() ? headerSearch.pageQuery() : searchText()"
                  name="q"
                  (ngModelChange)="onHeaderSearchInput($event)"
                  (focus)="searchFocused.set(true)"
                  (blur)="onSearchBlur()"
                />
                @if (headerSearch.pageConfig() ? headerSearch.pageQuery() : searchText()) {
                  <button
                    type="button"
                    class="clear-btn"
                    aria-label="Clear search"
                    (mousedown)="$event.preventDefault(); clearHeaderSearch()"
                  >
                    <span class="material-symbols-rounded" aria-hidden="true">close</span>
                  </button>
                }
              </div>
              <button
                type="submit"
                class="search-submit-btn"
                aria-label="Search"
                title="Search"
              >
                <span class="material-symbols-rounded" aria-hidden="true">search</span>
              </button>
            </form>

            @if (!headerSearch.pageConfig() && searchFocused() && (matchedChannels().length > 0 || filteredRecent().length > 0)) {
              <div id="shell-search-dropdown" class="search-dropdown" role="region" aria-label="Search suggestions">
                @for (term of filteredRecent(); track term) {
                  <div class="dropdown-row">
                    <button
                      type="button"
                      class="dropdown-main"
                      (mousedown)="$event.preventDefault(); runSearch(term)"
                    >
                      <span class="material-symbols-rounded" aria-hidden="true">history</span>
                      <span>{{ term }}</span>
                    </button>
                    <button
                      type="button"
                      class="dropdown-remove"
                      aria-label="Remove search"
                      (mousedown)="$event.preventDefault(); library.removeRecentSearch(term)"
                    >
                      <span class="material-symbols-rounded" aria-hidden="true">close</span>
                    </button>
                  </div>
                }

                @for (ch of matchedChannels(); track ch.id) {
                  <a
                    class="dropdown-main"
                    [routerLink]="['/channels', ch.id]"
                    (mousedown)="$event.preventDefault(); goToChannel(ch.id)"
                  >
                    @if (ch.avatarUrl) {
                      <img class="dropdown-avatar" [src]="ch.avatarUrl" [alt]="ch.title" />
                    } @else {
                      <span class="material-symbols-rounded" aria-hidden="true">tv</span>
                    }
                    <span>{{ ch.title }}</span>
                    <span class="dropdown-tag">Channel</span>
                  </a>
                }
              </div>
            }
          </div>
          }

          <div class="topbar-right">
            @if (headerSlot.rightTemplate(); as rTpl) {
              <ng-container *ngTemplateOutlet="rTpl" />
              <span class="topbar-divider" aria-hidden="true"></span>
            }
            <a
              class="icon-btn notif-btn"
              routerLink="/notifications"
              title="Notifications"
              [attr.aria-label]="
                notifications.unreadCount() > 0 && notifications.preferences().inAppBadges
                  ? 'Notifications (' + notifications.unreadCount() + ' unread)'
                  : 'Notifications'
              "
            >
              <span class="material-symbols-rounded" aria-hidden="true">notifications</span>
              @if (notifications.unreadCount() > 0 && notifications.preferences().inAppBadges) {
                <span class="notif-badge" aria-hidden="true">
                  {{ notifications.unreadCount() > 99 ? '99+' : notifications.unreadCount() }}
                </span>
              }
            </a>
            <button
              type="button"
              class="icon-btn"
              [title]="theme.isDark() ? 'Switch to light mode' : 'Switch to dark mode'"
              [attr.aria-label]="theme.isDark() ? 'Switch to light mode' : 'Switch to dark mode'"
              (click)="theme.setThemeMode(theme.isDark() ? 'light' : 'dark')"
            >
              <span class="material-symbols-rounded" aria-hidden="true">
                {{ theme.isDark() ? 'light_mode' : 'dark_mode' }}
              </span>
            </button>
            <app-account-avatar-menu />
          </div>
        </header>
      }

      <div class="shell-body" [class.has-sidebar]="showTopChrome()">
        @if (showTopChrome()) {
          @if (isDrawerMode() && drawerOpen()) {
            <div class="drawer-backdrop" aria-hidden="true" (click)="drawerOpen.set(false)"></div>
          }

          <aside
            id="shell-sidebar"
            class="yt-sidebar"
            [class.expanded]="sidebarExpanded()"
            [class.mini]="!sidebarExpanded() && !(isDrawerMode() && drawerOpen())"
            [class.drawer-open]="isDrawerMode() && drawerOpen()"
            aria-label="Sidebar navigation"
          >
            @if (sidebarExpanded() || (isDrawerMode() && drawerOpen())) {
              <div class="sidebar-scroll">
                <div class="nav-group">
                  @for (dest of primaryNav; track dest.route) {
                    <a
                      class="side-link"
                      [routerLink]="dest.route"
                      routerLinkActive="active"
                      ariaCurrentWhenActive="page"
                      (click)="closeDrawerIfNeeded()"
                    >
                      <span class="material-symbols-rounded" aria-hidden="true">{{ dest.icon }}</span>
                      <span>{{ dest.label }}</span>
                    </a>
                  }
                </div>

                <div class="nav-divider"></div>
                <div class="nav-group">
                  <span class="nav-heading">You</span>
                  @for (dest of youNav; track dest.route) {
                    <a
                      class="side-link"
                      [routerLink]="dest.route"
                      routerLinkActive="active"
                      ariaCurrentWhenActive="page"
                      [routerLinkActiveOptions]="{ exact: dest.route === '/channels' }"
                      (click)="closeDrawerIfNeeded()"
                    >
                      <span class="material-symbols-rounded" aria-hidden="true">{{ dest.icon }}</span>
                      <span>{{ dest.label }}</span>
                    </a>
                  }
                </div>

                @if (auth.isAdmin()) {
                  <div class="nav-divider"></div>
                  <div class="nav-group">
                    <span class="nav-heading">Admin</span>
                    <a
                      class="side-link"
                      routerLink="/admin/analytics"
                      routerLinkActive="active"
                      ariaCurrentWhenActive="page"
                      (click)="closeDrawerIfNeeded()"
                    >
                      <span class="material-symbols-rounded" aria-hidden="true">analytics</span>
                      <span>Analytics Heatmap</span>
                    </a>
                    <a
                      class="side-link"
                      routerLink="/admin/users"
                      routerLinkActive="active"
                      ariaCurrentWhenActive="page"
                      (click)="closeDrawerIfNeeded()"
                    >
                      <span class="material-symbols-rounded" aria-hidden="true">admin_panel_settings</span>
                      <span>Manage Users</span>
                    </a>
                    <a
                      class="side-link"
                      routerLink="/channels"
                      routerLinkActive="active"
                      ariaCurrentWhenActive="page"
                      [routerLinkActiveOptions]="{ exact: true }"
                      (click)="closeDrawerIfNeeded()"
                    >
                      <span class="material-symbols-rounded" aria-hidden="true">tune</span>
                      <span>Manage Channels</span>
                      @if (channels.pendingRequestsSummary().total > 0) {
                        <span class="nav-badge">
                          {{ channels.pendingRequestsSummary().total }}
                        </span>
                      }
                    </a>
                  </div>
                }

                <div class="nav-divider"></div>
                <div class="nav-group">
                  <span class="nav-heading">Study &amp; Read</span>
                  @for (dest of studyNav; track dest.route) {
                    <a
                      class="side-link"
                      [routerLink]="dest.route"
                      routerLinkActive="active"
                      ariaCurrentWhenActive="page"
                      (click)="closeDrawerIfNeeded()"
                    >
                      <span class="material-symbols-rounded" aria-hidden="true">{{ dest.icon }}</span>
                      <span>{{ dest.label }}</span>
                    </a>
                  }
                </div>
              </div>
            } @else {
              <div class="mini-rail">
                @for (dest of miniRailNav; track dest.route) {
                  <a
                    class="rail-link"
                    [routerLink]="dest.route"
                    routerLinkActive="active"
                    ariaCurrentWhenActive="page"
                  >
                    <span class="pill-indicator">
                      <span class="material-symbols-rounded" aria-hidden="true">{{ dest.icon }}</span>
                    </span>
                    <span class="rail-label">{{ dest.label }}</span>
                  </a>
                }
              </div>
            }
          </aside>
        }

        <main class="shell-content" [class.with-bottom-bar]="showBottomBar()">
          <router-outlet />
        </main>
      </div>

      <app-video-mini-player />
      @defer (when isAudioPage()) {
        @if (isAudioPage()) {
          <app-mini-player />
        }
      }
      <app-save-to-playlist-modal />
      @defer (when aiSearch.pendingContext() !== null) {
        <app-ask-ai-language-dialog />
      }
      <app-feedback-modal />
      <ca-toast-host />

      @if (showBottomBar()) {
        <nav class="bottom-nav" aria-label="Primary navigation">
          @for (dest of compactNav; track dest.route) {
            <a
              class="bottom-item"
              [routerLink]="dest.route"
              routerLinkActive="active"
              ariaCurrentWhenActive="page"
            >
              <span class="pill-indicator">
                <span class="material-symbols-rounded" aria-hidden="true">{{ dest.icon }}</span>
              </span>
              <span class="bottom-label">{{ dest.label }}</span>
            </a>
          }
        </nav>
      }

      @if (auth.signInPromptOpen()) {
        <ca-modal-sheet
          [open]="true"
          [accessibleLabel]="auth.sessionExpired() ? 'Session expired' : 'Sign in required'"
          (closed)="auth.dismissSignInPrompt()"
        >
          <h2 class="signin-prompt-title">{{ auth.sessionExpired() ? 'Session expired' : 'Sign in required' }}</h2>
          <p class="signin-prompt-text">
            Sign in with Google to continue and keep your searches, history, and library synced across devices.
          </p>
          <div class="signin-prompt-actions">
            <app-google-sign-in-button />
          </div>
        </ca-modal-sheet>
      }
    </div>
  `,
  styles: [
    `
      .signin-prompt-text {
        margin: 0 0 16px;
        font-size: 14px;
        line-height: 1.5;
        color: var(--on-surface-muted);
      }

      .signin-prompt-actions {
        display: flex;
        justify-content: center;
      }

      .shell {
        min-height: 100dvh;
        display: flex;
        flex-direction: column;
        background-color: var(--bg);
        color: var(--on-surface);
        transition:
          background-color var(--dur-normal) var(--ease-standard),
          color var(--dur-normal) var(--ease-standard);
      }

      .yt-topbar {
        position: sticky;
        top: 0;
        z-index: var(--z-topbar);
        height: var(--topbar-height);
        padding: 0 var(--space-4);
        background-color: var(--surface);
        border-bottom: var(--border-hairline) solid var(--surface-border);
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: var(--space-4);
        transition:
          background-color var(--dur-normal) var(--ease-standard),
          border-color var(--dur-normal) var(--ease-standard);
      }

      .topbar-left {
        display: flex;
        align-items: center;
        gap: var(--space-2);
        flex-shrink: 0;
      }

      .top-brand {
        display: inline-flex;
        align-items: center;
        gap: var(--space-2);
        border-radius: var(--radius-sm);
        padding: var(--space-0-5) var(--space-1);
        transition: background-color var(--dur-fast) var(--ease-standard);
      }

      @media (hover: hover) {
        .top-brand:hover {
          background-color: var(--surface-hover);
        }
      }

      .top-brand:active {
        background-color: var(--surface-variant);
      }

      .brand-name {
        font-size: var(--text-title-lg);
        font-weight: 700;
        letter-spacing: -0.02em;
        line-height: 1.2;
      }

      @media (max-width: 839px) {
        .brand-name {
          display: none;
        }
      }

      @media (max-width: 599px) {
        .yt-topbar {
          padding: 0 var(--space-2);
          gap: var(--space-2);
        }
      }

      .topbar-center {
        position: relative;
        flex: 1;
        min-width: 0;
        max-width: 580px;
        margin: 0 auto;
      }

      .topbar-slot-center {
        flex: 1;
        min-width: 0;
        overflow: hidden;
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 10px;
      }

      .search-form {
        display: flex;
        align-items: center;
        height: var(--control-md);
      }

      .search-input-wrap {
        flex: 1;
        height: 100%;
        display: flex;
        align-items: center;
        gap: var(--space-2);
        padding: 0 var(--space-3);
        background-color: var(--bg);
        border: var(--border-hairline) solid var(--surface-border);
        border-right: none;
        border-radius: var(--radius-pill) 0 0 var(--radius-pill);
        transition:
          background-color var(--dur-normal) var(--ease-standard),
          border-color var(--dur-fast) var(--ease-standard);
      }

      .search-input-wrap:focus-within {
        border-color: var(--accent);
        box-shadow: 0 0 0 1px var(--accent);
      }

      .search-leading {
        font-size: 18px;
        color: var(--on-surface-muted);
      }

      .search-input {
        flex: 1;
        min-width: 0;
        border: none;
        outline: none;
        background: transparent;
        color: var(--on-surface);
        font-size: var(--text-body-md);
      }

      .search-input::placeholder {
        color: var(--on-surface-muted);
      }

      .clear-btn {
        width: 24px;
        height: 24px;
        border-radius: var(--radius-pill);
        display: grid;
        place-items: center;
        color: var(--on-surface-muted);
        transition:
          background-color var(--dur-fast) var(--ease-standard),
          color var(--dur-fast) var(--ease-standard);
      }

      @media (hover: hover) {
        .clear-btn:hover {
          background-color: var(--surface-hover);
          color: var(--on-surface);
        }
      }

      .clear-btn:active {
        background-color: var(--surface-variant);
      }

      .clear-btn .material-symbols-rounded {
        font-size: var(--icon-sm);
      }

      .search-submit-btn {
        height: 100%;
        width: 56px;
        display: grid;
        place-items: center;
        background-color: var(--surface-variant);
        border: var(--border-hairline) solid var(--surface-border);
        border-radius: 0 var(--radius-pill) var(--radius-pill) 0;
        color: var(--on-surface);
        transition:
          background-color var(--dur-fast) var(--ease-standard),
          border-color var(--dur-fast) var(--ease-standard);
      }

      @media (hover: hover) {
        .search-submit-btn:hover {
          background-color: var(--surface-hover);
        }
      }

      .search-submit-btn:active {
        background-color: var(--surface-border);
      }

      .search-dropdown {
        position: absolute;
        top: calc(100% + 6px);
        left: 0;
        right: 0;
        background-color: var(--surface-elevated);
        border: var(--border-hairline) solid var(--surface-border);
        border-radius: var(--radius-md);
        padding: 6px;
        box-shadow: var(--shadow-2);
        z-index: var(--z-dropdown);
        display: flex;
        flex-direction: column;
        gap: var(--space-0-5);
      }

      .dropdown-row {
        display: flex;
        align-items: center;
      }

      .dropdown-main {
        flex: 1;
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 8px 10px;
        border-radius: var(--radius-sm);
        font-size: 13px;
        text-align: left;
      }

      @media (hover: hover) {
        .dropdown-main:hover {
          background-color: var(--surface-variant);
        }
      }

      .dropdown-main:active {
        background-color: var(--surface-hover);
      }

      .dropdown-main .material-symbols-rounded {
        font-size: 18px;
        color: var(--on-surface-muted);
      }

      .dropdown-remove {
        width: 28px;
        height: 28px;
        border-radius: var(--radius-pill);
        display: grid;
        place-items: center;
        color: var(--on-surface-muted);
        transition:
          background-color var(--dur-fast) var(--ease-standard),
          color var(--dur-fast) var(--ease-standard);
      }

      @media (hover: hover) {
        .dropdown-remove:hover {
          background-color: var(--surface-variant);
          color: var(--on-surface);
        }
      }

      .dropdown-remove:active {
        background-color: var(--surface-hover);
      }

      .dropdown-remove .material-symbols-rounded {
        font-size: 16px;
      }

      .dropdown-avatar {
        width: 22px;
        height: 22px;
        border-radius: var(--radius-pill);
        object-fit: cover;
      }

      .dropdown-tag {
        margin-left: auto;
        font-size: 11px;
        color: var(--on-surface-muted);
      }

      .topbar-right {
        display: flex;
        align-items: center;
        gap: var(--space-2);
        flex-shrink: 0;
      }

      .notif-btn {
        position: relative;
      }

      .notif-badge {
        position: absolute;
        top: 2px;
        right: 2px;
        min-width: 16px;
        height: 16px;
        padding: 0 4px;
        border-radius: var(--radius-pill);
        background-color: var(--accent-text);
        color: var(--on-accent);
        border: 2px solid var(--surface);
        font-size: 10px;
        font-weight: 700;
        line-height: 1;
        display: grid;
        place-items: center;
      }

      .topbar-divider {
        width: var(--border-hairline);
        height: 20px;
        background-color: var(--surface-border);
        margin-inline: var(--space-0-5);
      }

      .user-avatar {
        width: 28px;
        height: 28px;
        border-radius: var(--radius-pill);
        object-fit: cover;
      }

      .shell-body {
        flex: 1;
        display: flex;
        min-width: 0;
      }

      .yt-sidebar {
        flex-shrink: 0;
        z-index: var(--z-sidebar);
        background-color: var(--surface);
        border-right: var(--border-hairline) solid var(--surface-border);
        position: sticky;
        top: var(--topbar-height);
        height: calc(100dvh - var(--topbar-height));
        overflow-y: auto;
        scrollbar-width: thin;
        transition:
          width var(--dur-normal) var(--ease-standard),
          background-color var(--dur-normal) var(--ease-standard),
          border-color var(--dur-normal) var(--ease-standard);
      }

      .yt-sidebar.expanded {
        width: var(--ca-sidebar-width);
      }

      .yt-sidebar.mini {
        width: var(--rail-width);
      }

      @media (max-width: 839px) {
        .yt-sidebar.drawer-open {
          position: fixed;
          top: var(--topbar-height);
          left: 0;
          bottom: 0;
          width: var(--ca-sidebar-width);
          height: auto;
          z-index: var(--z-drawer);
          box-shadow: var(--shadow-3);
        }
      }

      .drawer-backdrop {
        position: fixed;
        inset: var(--topbar-height) 0 0 0;
        background-color: var(--barrier);
        backdrop-filter: blur(var(--blur-sm));
        z-index: var(--z-drawer-backdrop);
      }

      .sidebar-scroll {
        padding: var(--space-3) var(--space-2) var(--space-6);
        display: flex;
        flex-direction: column;
        gap: var(--space-1);
      }

      .nav-group {
        display: flex;
        flex-direction: column;
        gap: var(--space-0-5);
      }

      .nav-heading {
        padding: 6px var(--space-3) var(--space-1);
        font-size: var(--text-label-md);
        font-weight: 700;
        letter-spacing: 0.02em;
        color: var(--on-surface-muted);
      }

      .nav-divider {
        height: var(--border-hairline);
        background-color: var(--surface-border);
        margin: 6px var(--space-2);
      }

      .side-link {
        display: flex;
        align-items: center;
        gap: var(--space-3);
        min-height: var(--control-md);
        padding: 0 var(--space-3);
        border-radius: var(--radius-md);
        font-size: var(--text-body-sm);
        font-weight: 500;
        color: var(--on-surface);
        transition:
          background-color var(--dur-fast) var(--ease-standard),
          color var(--dur-fast) var(--ease-standard);
      }

      @media (hover: hover) {
        .side-link:hover {
          background-color: var(--surface-hover);
        }
      }

      .side-link:active {
        background-color: var(--surface-variant);
      }

      .side-link.active {
        background-color: var(--accent-soft);
        color: var(--accent-text);
        font-weight: 600;
      }

      .side-link .material-symbols-rounded {
        font-size: var(--icon-md);
        flex-shrink: 0;
      }

      .side-link.active .material-symbols-rounded {
        font-variation-settings: 'FILL' 1, 'wght' 500, 'GRAD' 0, 'opsz' 24;
      }

      .nav-badge {
        margin-left: auto;
        min-width: 20px;
        height: 20px;
        padding: 0 6px;
        border-radius: var(--radius-pill);
        background-color: var(--accent-text);
        color: var(--on-accent);
        font-size: var(--text-label-sm);
        font-weight: 700;
        display: inline-flex;
        align-items: center;
        justify-content: center;
      }

      .side-avatar {
        width: 22px;
        height: 22px;
        border-radius: var(--radius-pill);
        object-fit: cover;
        flex-shrink: 0;
      }

      .side-avatar.fallback {
        display: grid;
        place-items: center;
        font-size: 11px;
        font-weight: 700;
        background-color: var(--accent-soft);
        color: var(--accent-text);
      }

      .side-label-trunc {
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .mini-rail {
        padding: var(--space-2) var(--space-1);
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: var(--space-1);
      }

      .rail-link {
        width: 100%;
        padding: var(--space-1) var(--space-0-5);
        border-radius: var(--radius-md);
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: var(--space-1);
        color: var(--on-surface-muted);
        transition: color var(--dur-fast) var(--ease-standard);
      }

      @media (hover: hover) {
        .rail-link:hover {
          color: var(--on-surface);
        }

        .rail-link:hover .pill-indicator {
          background-color: var(--surface-hover);
        }
      }

      .rail-link:active .pill-indicator {
        background-color: var(--surface-variant);
      }

      .rail-link.active {
        color: var(--accent-text);
        font-weight: 700;
      }

      .rail-link.active .pill-indicator {
        background-color: var(--accent-soft);
        color: var(--accent-text);
      }

      .rail-link .material-symbols-rounded {
        font-size: 22px;
      }

      .rail-link.active .material-symbols-rounded {
        font-variation-settings: 'FILL' 1, 'wght' 500, 'GRAD' 0, 'opsz' 24;
      }

      .rail-label {
        max-width: 100%;
        font-size: var(--text-label-sm);
        text-align: center;
        line-height: 1.15;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .shell-content {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
      }

      .shell-content.with-bottom-bar {
        padding-bottom: calc(var(--shell-bottom-height) + env(safe-area-inset-bottom, 0px));
      }

      .bottom-item {
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: var(--space-0-5);
        min-width: 0;
        color: var(--on-surface-muted);
        font-size: var(--text-label-sm);
        font-weight: 500;
        padding: var(--space-1) var(--space-0-5);
        border-radius: var(--radius-sm);
        transition: color var(--dur-fast) var(--ease-standard);
      }

      @media (hover: hover) {
        .bottom-item:hover {
          color: var(--on-surface);
        }

        .bottom-item:hover .pill-indicator {
          background-color: var(--surface-hover);
        }
      }

      .bottom-item:active .pill-indicator {
        background-color: var(--surface-variant);
      }

      .pill-indicator {
        width: 48px;
        height: 28px;
        border-radius: var(--radius-pill);
        display: grid;
        place-items: center;
        transition:
          background-color var(--dur-fast) var(--ease-standard),
          color var(--dur-fast) var(--ease-standard);
      }

      .bottom-label {
        max-width: 100%;
        line-height: 1.15;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .bottom-item.active {
        color: var(--accent-text);
        font-weight: 700;
      }

      .bottom-item.active .pill-indicator {
        background-color: var(--accent-soft);
        color: var(--accent-text);
      }

      .bottom-item.active .material-symbols-rounded {
        font-variation-settings: 'FILL' 1, 'wght' 500, 'GRAD' 0, 'opsz' 24;
      }

      .bottom-nav {
        position: fixed;
        left: 0;
        right: 0;
        bottom: 0;
        height: calc(var(--shell-bottom-height) + env(safe-area-inset-bottom, 0px));
        padding-bottom: env(safe-area-inset-bottom, 0px);
        background-color: var(--surface);
        border-top: var(--border-hairline) solid var(--surface-border);
        display: grid;
        grid-template-columns: repeat(6, minmax(0, 1fr));
        align-items: center;
        z-index: var(--z-bottom-nav);
        transition:
          background-color var(--dur-normal) var(--ease-standard),
          border-color var(--dur-normal) var(--ease-standard);
      }

      .top-brand:focus-visible,
      .side-link:focus-visible,
      .clear-btn:focus-visible,
      .search-submit-btn:focus-visible,
      .dropdown-main:focus-visible,
      .dropdown-remove:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      .rail-link:focus-visible,
      .bottom-item:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: -2px;
      }

      .shell.reader-fullscreen {
        position: fixed;
        inset: 0;
        z-index: var(--z-modal);
        height: 100dvh;
        min-height: 100dvh;
        overflow: hidden;
        --shell-top-offset: 0px;
      }

      .shell.reader-fullscreen .yt-topbar,
      .shell.reader-fullscreen .yt-sidebar,
      .shell.reader-fullscreen .drawer-backdrop,
      .shell.reader-fullscreen .bottom-nav,
      .shell.reader-fullscreen app-video-mini-player,
      .shell.reader-fullscreen app-mini-player,
      .shell.chrome-hidden .yt-topbar,
      .shell.chrome-hidden .yt-sidebar,
      .shell.chrome-hidden .drawer-backdrop,
      .shell.chrome-hidden .bottom-nav,
      .shell.chrome-hidden app-video-mini-player,
      .shell.chrome-hidden app-mini-player {
        display: none !important;
      }

      .shell.reader-fullscreen .shell-body {
        flex: 1;
        min-height: 0;
        height: auto;
        overflow: hidden;
      }

      .shell.reader-fullscreen .shell-content {
        min-height: 0;
        height: 100%;
      }

      .shell.reader-fullscreen .shell-content.with-bottom-bar,
      .shell.chrome-hidden .shell-content.with-bottom-bar {
        padding-bottom: 0;
      }
    `,
  ],
})
export class MainShellComponent implements OnInit {
  readonly screen = inject(ScreenClassService);
  readonly auth = inject(AuthService);
  readonly channels = inject(ChannelService);
  readonly notifications = inject(NotificationsService);
  readonly library = inject(VideoLibraryService);
  readonly headerSearch = inject(HeaderSearchService);
  readonly headerSlot = inject(HeaderSlotService);
  readonly theme = inject(ThemeService);
  readonly readerFullscreen = inject(ReaderFullscreenService);
  readonly shellVisibility = inject(ShellVisibilityService);
  readonly aiSearch = inject(AiSearchLauncherService);
  private readonly router = inject(Router);
  private readonly analytics = inject(WebAnalyticsService);

  readonly appName = AppConfig.appName;
  readonly primaryNav = PRIMARY_NAV;
  readonly youNav = YOU_NAV;
  readonly studyNav = STUDY_NAV;
  readonly compactNav = COMPACT_BOTTOM_NAV;
  readonly miniRailNav: readonly NavDestination[] = [
    ...PRIMARY_NAV,
    { label: 'Words', route: '/words', icon: 'auto_awesome' },
    { label: 'Bible', route: '/bible', icon: 'menu_book' },
    { label: 'Library', route: '/library', icon: 'local_library' },
    { label: 'Books', route: '/books', icon: 'auto_stories' },
    { label: 'Articles', route: '/articles', icon: 'article' },
    { label: 'Songs', route: '/songs', icon: 'music_note' },
    { label: 'Audio', route: '/audio', icon: 'headphones' },
    { label: 'Channels', route: '/channels', icon: 'video_library' },
    { label: 'Settings', route: '/settings', icon: 'tune' },
  ];

  readonly sidebarExpanded = signal<boolean>(false);
  readonly drawerOpen = signal<boolean>(false);
  readonly isDrawerMode = computed(() => this.screen.screenClass() !== 'expanded');
  readonly currentUrl = signal<string>(this.router.url);

  readonly showTopChrome = computed(
    () => this.screen.showNavigationRail() && !this.shellVisibility.hideChrome(),
  );

  readonly showBottomBar = computed(() => {
    if (this.shellVisibility.hideChrome()) return false;
    if (!this.screen.isCompact() || this.screen.isLandscapeCompact()) return false;
    const rawPath = this.currentUrl().split(/[?#]/)[0];
    const path =
      rawPath.length > 1 && rawPath.endsWith('/') ? rawPath.slice(0, -1) : rawPath;
    return ROOT_TAB_PATHS.has(path);
  });

  readonly sidebarWidthCss = computed(() => {
    if (!this.showTopChrome()) return '0px';
    if (this.sidebarExpanded() && !this.isDrawerMode()) return 'var(--ca-sidebar-width)';
    return 'var(--rail-width)';
  });

  readonly isAudioPage = computed(() =>
    this.currentUrl().split('?')[0].startsWith('/audio'),
  );

  readonly showHeaderSearch = computed(() => {
    const url = this.currentUrl().split(/[?#]/)[0];
    if (url === '/search' || url === '/bible/search') return false;
    if (this.headerSearch.pageConfig()) return true;
    return (
      url === '/' ||
      url.startsWith('/feed') ||
      url.startsWith('/watch/') ||
      url.startsWith('/shorts') ||
      url.startsWith('/channels/')
    );
  });

  readonly searchText = signal<string>('');
  readonly searchFocused = signal<boolean>(false);

  readonly filteredRecent = computed(() => {
    const q = this.searchText().trim().toLowerCase();
    const list = this.library.recentSearches();
    return (q ? list.filter((t) => t.toLowerCase().includes(q)) : list).slice(0, 5);
  });

  readonly matchedChannels = computed(() => {
    const q = this.searchText().trim().toLowerCase();
    if (!q) return [];
    return this.channels
      .rankedChannels()
      .filter((c) => c.title.toLowerCase().includes(q))
      .slice(0, 4);
  });

  ngOnInit(): void {
    this.analytics.init();
    void this.channels.loadSubscriptions();
    void this.channels.fetchChannels();
    void this.notifications.refresh();
    this.router.events
      .pipe(filter((ev): ev is NavigationEnd => ev instanceof NavigationEnd))
      .subscribe((ev) => {
        this.currentUrl.set(ev.urlAfterRedirects);
        this.sidebarExpanded.set(false);
        this.drawerOpen.set(false);
      });
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.searchFocused()) {
      this.searchFocused.set(false);
      return;
    }
    if (this.drawerOpen()) {
      this.drawerOpen.set(false);
    }
  }

  toggleSidebar(): void {
    if (this.isDrawerMode()) {
      this.drawerOpen.update((v) => !v);
    } else {
      this.sidebarExpanded.update((v) => !v);
    }
  }

  closeDrawerIfNeeded(): void {
    this.sidebarExpanded.set(false);
    this.drawerOpen.set(false);
  }

  onHeaderSearchInput(value: string): void {
    if (this.headerSearch.pageConfig()) {
      this.headerSearch.updatePageQuery(value);
    } else {
      this.searchText.set(value);
    }
  }

  clearHeaderSearch(): void {
    if (this.headerSearch.pageConfig()) {
      this.headerSearch.updatePageQuery('');
    } else {
      this.searchText.set('');
    }
  }

  submitSearch(): void {
    if (this.headerSearch.pageConfig()) {
      this.headerSearch.submitPageQuery();
      return;
    }
    this.runSearch(this.searchText());
  }

  runSearch(query: string): void {
    const q = query.trim();
    this.searchFocused.set(false);
    if (!q) {
      void this.router.navigate(['/search']);
      return;
    }
    this.searchText.set(q);
    this.library.addRecentSearch(q);
    void this.router.navigate(['/search'], { queryParams: { q } });
  }

  goToChannel(channelId: string): void {
    this.searchFocused.set(false);
    void this.router.navigate(['/channels', channelId]);
  }

  onSearchBlur(): void {
    setTimeout(() => this.searchFocused.set(false), 120);
  }
}
