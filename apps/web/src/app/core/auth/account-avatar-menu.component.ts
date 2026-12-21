import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostListener,
  ViewChild,
  effect,
  inject,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { ChannelService } from '../../features/channels/services/channel.service';
import { FeedbackModalService } from '../../shared/ui/feedback/feedback-modal.service';
import { AuthService } from './auth.service';

@Component({
  selector: 'app-account-avatar-menu',
  standalone: true,
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="avatar-menu-root">
      <button
        #triggerBtn
        type="button"
        class="avatar-trigger"
        [class.session-expired]="auth.sessionExpired()"
        [attr.aria-label]="
          auth.sessionExpired()
            ? 'Account. Sync paused, tap to resume.'
            : 'Account & Settings'
        "
        [attr.aria-expanded]="open()"
        [attr.aria-busy]="auth.isSwitchingAccount() || auth.isLoading()"
        aria-haspopup="dialog"
        (click)="toggle()"
      >
        @if (auth.currentUser()?.photoUrl) {
          <img
            class="avatar-img"
            [src]="auth.currentUser()!.photoUrl"
            [alt]="auth.currentUser()!.displayName"
          />
        } @else if (auth.currentUser()) {
          <span class="avatar-initials" aria-hidden="true">
            {{ initials(auth.currentUser()!.displayName) }}
          </span>
        } @else {
          <span class="material-symbols-rounded avatar-fallback" aria-hidden="true">
            account_circle
          </span>
        }

        @if (auth.sessionExpired()) {
          <span class="sync-badge" aria-hidden="true">
            <span class="material-symbols-rounded sync-badge-glyph">sync_problem</span>
          </span>
        } @else if (auth.isAdmin() && channels.pendingRequestsSummary().total > 0) {
          <span
            class="admin-pending-badge"
            [attr.aria-label]="channels.pendingRequestsSummary().total + ' pending admin requests'"
          >
            {{ channels.pendingRequestsSummary().total > 99 ? '99+' : channels.pendingRequestsSummary().total }}
          </span>
        }
      </button>

      @if (open()) {
        <div class="popover-backdrop" (click)="close()"></div>
        <div
          #popoverEl
          class="account-popover"
          role="dialog"
          aria-label="Account and sync status"
          tabindex="-1"
        >
          @if (auth.currentUser(); as user) {
            <div class="popover-header">
              @if (user.photoUrl) {
                <img class="popover-avatar" [src]="user.photoUrl" [alt]="user.displayName" />
              } @else {
                <span class="popover-avatar initials">{{ initials(user.displayName) }}</span>
              }
              <div class="popover-identity">
                <div class="popover-name-row">
                  <span class="popover-name">{{ user.displayName }}</span>
                  @if (auth.isAdmin()) {
                    <span class="admin-pill">ADMIN</span>
                  }
                </div>
                <div class="popover-email">
                  {{ user.email }}
                </div>
              </div>
              <button
                type="button"
                class="close-btn"
                aria-label="Close account menu"
                (click)="close()"
              >
                <span class="material-symbols-rounded" aria-hidden="true">close</span>
              </button>
            </div>

            @if (auth.isSwitchingAccount()) {
              <div class="status-pill info" role="status" aria-live="polite">
                <span class="material-symbols-rounded" aria-hidden="true">switch_account</span>
                <span>Opening Google account chooser…</span>
              </div>
            } @else if (auth.sessionExpired()) {
              <div class="status-pill warn">
                <span class="material-symbols-rounded" aria-hidden="true">sync_problem</span>
                <span>Sync paused · Local changes are saved on this device</span>
              </div>
              <div class="gsi-section">
                <div #gsiHost class="gsi-host"></div>
                @if (!gsiRendered()) {
                  <button
                    type="button"
                    class="primary-btn"
                    [disabled]="auth.isLoading()"
                    [attr.aria-busy]="auth.isLoading() || null"
                    (click)="auth.promptGoogleSignIn()"
                  >
                    Resume sync
                  </button>
                }
              </div>
            } @else {
              <div class="status-pill ok">
                <span class="material-symbols-rounded" aria-hidden="true">cloud_done</span>
                <span>Synced across your devices</span>
              </div>
            }

            @if (auth.lastError(); as err) {
              <div class="auth-error" role="alert">
                <span class="material-symbols-rounded" aria-hidden="true">error</span>
                <span>{{ err }}</span>
              </div>
            }

            <div class="popover-actions">
              <a class="menu-link" routerLink="/saved" (click)="close()">
                <span class="material-symbols-rounded" aria-hidden="true">bookmark</span>
                <span>Saved Items</span>
              </a>
              <a class="menu-link" routerLink="/subscriptions" (click)="close()">
                <span class="material-symbols-rounded" aria-hidden="true">subscriptions</span>
                <span>Subscriptions</span>
              </a>
              <a class="menu-link" routerLink="/notifications" (click)="close()">
                <span class="material-symbols-rounded" aria-hidden="true">notifications</span>
                <span>Notifications</span>
              </a>
              <a class="menu-link" routerLink="/watch-later" (click)="close()">
                <span class="material-symbols-rounded" aria-hidden="true">watch_later</span>
                <span>Watch Later</span>
              </a>
              <a class="menu-link" routerLink="/playlists" (click)="close()">
                <span class="material-symbols-rounded" aria-hidden="true">playlist_play</span>
                <span>Playlists</span>
              </a>
              <a class="menu-link" routerLink="/history" (click)="close()">
                <span class="material-symbols-rounded" aria-hidden="true">history</span>
                <span>History</span>
              </a>
              <div class="menu-divider" role="separator"></div>
              <a class="menu-link" routerLink="/whats-new" (click)="close()">
                <span class="material-symbols-rounded" aria-hidden="true">new_releases</span>
                <span>What&rsquo;s New</span>
              </a>
              <button type="button" class="menu-link" (click)="openFeedback()">
                <span class="material-symbols-rounded" aria-hidden="true">feedback</span>
                <span>Send Feedback</span>
              </button>
              <a class="menu-link" routerLink="/profile/ask-ai" (click)="close()">
                <span class="material-symbols-rounded" aria-hidden="true">auto_awesome</span>
                <span>Ask AI settings</span>
              </a>
              <a class="menu-link" routerLink="/settings" (click)="close()">
                <span class="material-symbols-rounded" aria-hidden="true">tune</span>
                <span>Settings</span>
              </a>

              <div class="menu-divider" role="separator"></div>

              <button
                type="button"
                class="menu-link"
                [disabled]="auth.isSwitchingAccount() || auth.isLoading()"
                [attr.aria-busy]="auth.isSwitchingAccount() || auth.isLoading()"
                (click)="switchAccount()"
              >
                <span class="material-symbols-rounded" aria-hidden="true">switch_account</span>
                <span>
                  {{
                    auth.isSwitchingAccount()
                      ? 'Opening account chooser…'
                      : 'Switch account'
                  }}
                </span>
              </button>

              @if (!confirmingSignOut()) {
                <button
                  type="button"
                  class="menu-link danger"
                  (click)="confirmingSignOut.set(true)"
                >
                  <span class="material-symbols-rounded" aria-hidden="true">logout</span>
                  <span>Sign out</span>
                </button>
              } @else {
                <div class="signout-confirm" role="group" aria-label="Confirm sign out">
                  <p class="signout-warn">
                    Signing out removes cached data and offline downloads from this browser.
                  </p>
                  <div class="confirm-row">
                    <button
                      type="button"
                      class="ghost-btn"
                      (click)="confirmingSignOut.set(false)"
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
                </div>
              }
            </div>
          } @else {
            <div class="popover-header">
              <div class="popover-identity">
                <div class="popover-name">Not signed in</div>
                <div class="popover-email">Sign in to sync across devices</div>
              </div>
              <button
                type="button"
                class="close-btn"
                aria-label="Close account menu"
                (click)="close()"
              >
                <span class="material-symbols-rounded" aria-hidden="true">close</span>
              </button>
            </div>

            <div class="gsi-section">
              <div #gsiHost class="gsi-host"></div>
              @if (!gsiRendered()) {
                <button
                  type="button"
                  class="primary-btn"
                  [disabled]="auth.isLoading()"
                  [attr.aria-busy]="auth.isLoading() || null"
                  (click)="auth.promptGoogleSignIn()"
                >
                  Sign in with Google
                </button>
              }
            </div>

            @if (auth.lastError(); as err) {
              <div class="auth-error" role="alert">
                <span class="material-symbols-rounded" aria-hidden="true">error</span>
                <span>{{ err }}</span>
              </div>
            }

            <div class="popover-actions">
              <a class="menu-link" routerLink="/saved" (click)="close()">
                <span class="material-symbols-rounded" aria-hidden="true">bookmark</span>
                <span>Saved Items</span>
              </a>
              <a class="menu-link" routerLink="/subscriptions" (click)="close()">
                <span class="material-symbols-rounded" aria-hidden="true">subscriptions</span>
                <span>Subscriptions</span>
              </a>
              <a class="menu-link" routerLink="/notifications" (click)="close()">
                <span class="material-symbols-rounded" aria-hidden="true">notifications</span>
                <span>Notifications</span>
              </a>
              <a class="menu-link" routerLink="/watch-later" (click)="close()">
                <span class="material-symbols-rounded" aria-hidden="true">watch_later</span>
                <span>Watch Later</span>
              </a>
              <a class="menu-link" routerLink="/playlists" (click)="close()">
                <span class="material-symbols-rounded" aria-hidden="true">playlist_play</span>
                <span>Playlists</span>
              </a>
              <a class="menu-link" routerLink="/history" (click)="close()">
                <span class="material-symbols-rounded" aria-hidden="true">history</span>
                <span>History</span>
              </a>
              <div class="menu-divider" role="separator"></div>
              <a class="menu-link" routerLink="/whats-new" (click)="close()">
                <span class="material-symbols-rounded" aria-hidden="true">new_releases</span>
                <span>What&rsquo;s New</span>
              </a>
              <button type="button" class="menu-link" (click)="openFeedback()">
                <span class="material-symbols-rounded" aria-hidden="true">feedback</span>
                <span>Send Feedback</span>
              </button>
              <a class="menu-link" routerLink="/profile/ask-ai" (click)="close()">
                <span class="material-symbols-rounded" aria-hidden="true">auto_awesome</span>
                <span>Ask AI settings</span>
              </a>
              <a class="menu-link" routerLink="/settings" (click)="close()">
                <span class="material-symbols-rounded" aria-hidden="true">tune</span>
                <span>Settings</span>
              </a>
            </div>
          }
        </div>
      }

      @if (auth.pendingAccountSwitch(); as sw) {
        <div
          class="switch-modal-backdrop"
          role="presentation"
          (click)="auth.resolveAccountSwitch(false)"
        >
          <div
            class="switch-modal"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="switch-title"
            aria-describedby="switch-desc"
            (click)="$event.stopPropagation()"
          >
            <h2 id="switch-title" class="switch-title">Switch Google account?</h2>
            <p id="switch-desc" class="switch-desc">
              Continue as <strong>{{ sw.nextUser.email || sw.nextUser.displayName }}</strong>?
              This removes local data saved for
              <strong>{{ sw.currentUser.email || sw.currentUser.displayName }}</strong>
              on this device.
            </p>
            <div class="confirm-row">
              <button
                #switchCancelBtn
                type="button"
                class="ghost-btn"
                (click)="auth.resolveAccountSwitch(false)"
              >
                Cancel
              </button>
              <button
                type="button"
                class="primary-btn inline"
                (click)="auth.resolveAccountSwitch(true)"
              >
                Switch account
              </button>
            </div>
          </div>
        </div>
      }
    </div>
  `,
  styles: [
    `
      .avatar-menu-root {
        position: relative;
        display: inline-flex;
        align-items: center;
      }

      .avatar-trigger {
        position: relative;
        width: 36px;
        height: 36px;
        border-radius: var(--radius-pill);
        display: grid;
        place-items: center;
        color: var(--on-surface);
        transition:
          background-color var(--dur-fast) var(--ease-standard),
          box-shadow var(--dur-fast) var(--ease-standard);
      }

      @media (hover: hover) {
        .avatar-trigger:hover {
          background-color: var(--surface-variant);
        }
      }

      .avatar-trigger:active {
        background-color: var(--surface-hover);
      }

      .avatar-trigger.session-expired {
        box-shadow: 0 0 0 2px var(--accent);
      }

      .avatar-img {
        width: 28px;
        height: 28px;
        border-radius: var(--radius-pill);
        object-fit: cover;
      }

      .avatar-initials {
        width: 28px;
        height: 28px;
        border-radius: var(--radius-pill);
        background-color: var(--surface-variant);
        color: var(--on-surface);
        font-size: 12px;
        font-weight: 700;
        display: grid;
        place-items: center;
      }

      .avatar-fallback {
        font-size: 26px;
      }

      .sync-badge {
        position: absolute;
        right: -1px;
        bottom: -1px;
        width: 15px;
        height: 15px;
        border-radius: var(--radius-pill);
        background-color: var(--accent);
        color: var(--on-accent);
        border: 2px solid var(--surface);
        display: grid;
        place-items: center;
      }

      .sync-badge-glyph {
        font-size: 10px;
        font-weight: 700;
        line-height: 1;
      }

      .admin-pending-badge {
        position: absolute;
        top: -2px;
        right: -2px;
        min-width: 17px;
        height: 17px;
        padding: 0 4px;
        border-radius: var(--radius-pill);
        background-color: var(--accent);
        color: var(--on-accent);
        border: 2px solid var(--surface);
        font-size: 10px;
        font-weight: 700;
        line-height: 1;
        display: grid;
        place-items: center;
      }

      .popover-backdrop {
        position: fixed;
        inset: 0;
        z-index: var(--z-popover);
      }

      .account-popover {
        position: absolute;
        top: calc(100% + var(--space-2));
        right: 0;
        width: min(328px, calc(100vw - 24px));
        background-color: var(--surface-elevated);
        border: var(--border-hairline) solid var(--surface-border);
        border-radius: var(--radius-lg);
        box-shadow: var(--shadow-3);
        padding: var(--space-3);
        z-index: calc(var(--z-popover) + 1);
        display: flex;
        flex-direction: column;
        gap: var(--space-3);
        outline: none;
      }

      .popover-header {
        display: flex;
        align-items: center;
        gap: 10px;
      }

      .popover-avatar {
        width: 40px;
        height: 40px;
        border-radius: var(--radius-pill);
        object-fit: cover;
        flex-shrink: 0;
      }

      .popover-avatar.initials {
        background-color: var(--surface-variant);
        color: var(--on-surface);
        display: grid;
        place-items: center;
        font-weight: 700;
        font-size: 14px;
      }

      .popover-identity {
        min-width: 0;
        flex: 1;
      }

      .popover-name-row {
        display: flex;
        align-items: center;
        gap: var(--space-2);
        min-width: 0;
      }

      .popover-name {
        font-size: 14px;
        font-weight: 600;
        color: var(--on-surface);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .admin-pill {
        flex-shrink: 0;
        padding: 2px 6px;
        border-radius: var(--radius-pill);
        background-color: var(--accent-soft);
        color: var(--accent-text);
        font-size: 10px;
        font-weight: 700;
        letter-spacing: 0.04em;
        line-height: 1.2;
      }

      .popover-email {
        font-size: 12px;
        color: var(--on-surface-muted);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .close-btn {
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
        .close-btn:hover {
          background-color: var(--surface-variant);
          color: var(--on-surface);
        }
      }

      .close-btn:active {
        background-color: var(--surface-hover);
      }

      .status-pill {
        display: flex;
        align-items: center;
        gap: var(--space-2);
        padding: var(--space-2) var(--space-3);
        border-radius: var(--radius-sm);
        background-color: var(--surface-variant);
        color: var(--on-surface);
        font-size: var(--text-label-md);
        line-height: 1.35;
      }

      .status-pill .material-symbols-rounded {
        font-size: 18px;
        flex-shrink: 0;
      }

      .status-pill.ok .material-symbols-rounded {
        color: var(--success);
      }

      .status-pill.warn {
        border: var(--border-hairline) solid var(--accent);
      }

      .status-pill.warn .material-symbols-rounded {
        color: var(--accent-text);
      }

      .status-pill.info {
        border: var(--border-hairline) solid var(--info);
      }

      .status-pill.info .material-symbols-rounded {
        color: var(--info);
      }

      .auth-error {
        display: flex;
        align-items: flex-start;
        gap: var(--space-2);
        padding: var(--space-2) var(--space-3);
        border-radius: var(--radius-sm);
        background-color: var(--error-soft);
        color: var(--error);
        font-size: var(--text-label-md);
        line-height: 1.35;
      }

      .auth-error .material-symbols-rounded {
        font-size: var(--icon-sm);
        flex-shrink: 0;
        margin-top: 1px;
      }

      .gsi-section {
        display: flex;
        flex-direction: column;
        gap: 8px;
        align-items: stretch;
      }

      .gsi-host {
        display: flex;
        justify-content: center;
        min-height: 0;
      }

      .primary-btn {
        width: 100%;
        padding: var(--space-2) var(--space-4);
        border-radius: var(--radius-pill);
        background-color: var(--accent);
        color: var(--on-accent);
        font-size: var(--text-body-sm);
        font-weight: 600;
        text-align: center;
        transition:
          background-color var(--dur-fast) var(--ease-standard),
          opacity var(--dur-fast) var(--ease-standard);
      }

      @media (hover: hover) {
        .primary-btn:hover:not(:disabled) {
          background-color: var(--accent-hover);
        }
      }

      .primary-btn:active:not(:disabled) {
        background-color: var(--accent-pressed);
      }

      .primary-btn:disabled {
        opacity: var(--opacity-disabled-fg);
        cursor: not-allowed;
      }

      .primary-btn.inline {
        width: auto;
      }

      .ghost-btn {
        padding: var(--space-2) var(--space-3);
        border-radius: var(--radius-pill);
        border: var(--border-hairline) solid var(--surface-border);
        color: var(--on-surface);
        font-size: var(--text-body-sm);
        font-weight: 500;
        transition: background-color var(--dur-fast) var(--ease-standard);
      }

      @media (hover: hover) {
        .ghost-btn:hover {
          background-color: var(--surface-hover);
        }
      }

      .ghost-btn:active {
        background-color: var(--surface-variant);
      }

      .danger-btn {
        padding: var(--space-2) var(--space-4);
        border-radius: var(--radius-pill);
        background-color: var(--error);
        color: var(--on-error);
        font-size: var(--text-body-sm);
        font-weight: 600;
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

      .popover-actions {
        display: flex;
        flex-direction: column;
        gap: var(--space-1);
      }

      .menu-link {
        display: flex;
        align-items: center;
        gap: 10px;
        padding: var(--space-2) var(--space-3);
        border-radius: var(--radius-sm);
        color: var(--on-surface);
        font-size: var(--text-body-sm);
        font-weight: 500;
        text-align: left;
        transition: background-color var(--dur-fast) var(--ease-standard);
      }

      @media (hover: hover) {
        .menu-link:hover:not(:disabled) {
          background-color: var(--surface-variant);
        }
      }

      .menu-link:active:not(:disabled) {
        background-color: var(--surface-hover);
      }

      .menu-link:disabled {
        opacity: var(--opacity-disabled-fg);
        cursor: not-allowed;
      }

      .menu-link:focus-visible,
      .avatar-trigger:focus-visible,
      .close-btn:focus-visible,
      .primary-btn:focus-visible,
      .ghost-btn:focus-visible,
      .danger-btn:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      .menu-link .material-symbols-rounded {
        font-size: 18px;
      }

      .menu-link.danger {
        color: var(--error);
      }

      .menu-divider {
        height: 1px;
        background-color: var(--surface-border);
        margin: 4px 0;
      }

      .signout-confirm {
        padding: var(--space-2);
        border-radius: var(--radius-sm);
        background-color: var(--surface-variant);
        display: flex;
        flex-direction: column;
        gap: var(--space-2);
      }

      .signout-warn {
        margin: 0;
        font-size: var(--text-label-md);
        color: var(--on-surface-muted);
        line-height: 1.4;
      }

      .confirm-row {
        display: flex;
        justify-content: flex-end;
        gap: var(--space-2);
      }

      .switch-modal-backdrop {
        position: fixed;
        inset: 0;
        background-color: var(--barrier);
        z-index: var(--z-modal-backdrop);
        display: grid;
        place-items: center;
        padding: var(--space-4);
      }

      .switch-modal {
        width: min(380px, 100%);
        background-color: var(--surface-elevated);
        border: var(--border-hairline) solid var(--surface-border);
        border-radius: var(--radius-lg);
        box-shadow: var(--shadow-4);
        padding: var(--space-5);
        z-index: var(--z-modal);
        display: flex;
        flex-direction: column;
        gap: var(--space-3);
      }

      .switch-title {
        margin: 0;
        font-size: var(--text-title-md);
        font-weight: 700;
        color: var(--on-surface);
      }

      .switch-desc {
        margin: 0;
        font-size: var(--text-body-sm);
        color: var(--on-surface-muted);
        line-height: 1.45;
      }

      @media (pointer: coarse) {
        .avatar-trigger,
        .close-btn {
          width: var(--touch-min);
          height: var(--touch-min);
        }

        .menu-link,
        .primary-btn,
        .ghost-btn,
        .danger-btn {
          min-height: var(--touch-min);
        }
      }
    `,
  ],
})
export class AccountAvatarMenuComponent {
  readonly auth = inject(AuthService);
  readonly channels = inject(ChannelService);
  private readonly feedback = inject(FeedbackModalService);

  readonly open = signal<boolean>(false);
  readonly confirmingSignOut = signal<boolean>(false);
  readonly gsiRendered = signal<boolean>(false);

  @ViewChild('popoverEl') popoverEl?: ElementRef<HTMLElement>;
  @ViewChild('triggerBtn') triggerBtn?: ElementRef<HTMLButtonElement>;
  @ViewChild('switchCancelBtn')
  set switchCancelBtn(ref: ElementRef<HTMLButtonElement> | undefined) {
    if (ref) {
      queueMicrotask(() => ref.nativeElement.focus());
    }
  }

  private gsiHostRef: ElementRef<HTMLElement> | undefined;

  @ViewChild('gsiHost')
  set gsiHost(ref: ElementRef<HTMLElement> | undefined) {
    this.gsiHostRef = ref;
    if (ref && this.open()) {
      this.tryRenderGsiButton(ref.nativeElement);
    }
  }

  constructor() {
    effect(() => {
      // Automatically close popover when auth transitions back to active
      if (!this.auth.sessionExpired() && this.auth.isAuthenticated()) {
        this.confirmingSignOut.set(false);
      }
    });
  }

  toggle(): void {
    if (this.open()) {
      this.close();
    } else {
      this.open.set(true);
      this.confirmingSignOut.set(false);
      this.gsiRendered.set(false);
      queueMicrotask(() => {
        this.popoverEl?.nativeElement.focus();
        if (this.gsiHostRef) {
          this.tryRenderGsiButton(this.gsiHostRef.nativeElement);
        }
      });
    }
  }

  close(): void {
    this.open.set(false);
    this.confirmingSignOut.set(false);
    this.triggerBtn?.nativeElement.focus();
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.auth.pendingAccountSwitch()) {
      this.auth.resolveAccountSwitch(false);
      return;
    }
    if (this.open()) {
      this.close();
    }
  }

  initials(name: string): string {
    const clean = (name || 'U').trim();
    const parts = clean.split(/\s+/);
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    }
    return clean.slice(0, 2).toUpperCase();
  }

  switchAccount(): void {
    this.open.set(false);
    this.confirmingSignOut.set(false);
    this.auth.switchAccount();
  }

  confirmSignOut(): void {
    this.open.set(false);
    this.confirmingSignOut.set(false);
    this.auth.signOut();
  }

  openFeedback(): void {
    this.close();
    this.feedback.open();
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
