import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  HostListener,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../../core/auth/auth.service';
import { ScreenClassService } from '../../../core/layout/screen-class.service';
import { HeaderSearchService } from '../../../core/services/header-search.service';
import { ToastService } from '../../../shared/ui/toast.service';
import { AdminUser, AdminUsersService } from '../services/admin-users.service';

export type UserStatusFilter = 'all' | 'active' | 'blocked';
export type UserRoleFilter = 'all' | 'ADMIN' | 'USER';

const PAGE_SIZE = 20;

const DATE_FORMATTER = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
});

@Component({
  selector: 'app-admin-users-page',
  standalone: true,
  imports: [FormsModule, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="admin-users max-width-box">
      @if (!auth.isAdmin()) {
        <div class="state-card" role="alert">
          <span class="material-symbols-rounded state-icon" aria-hidden="true">lock</span>
          <h2>Admin access required</h2>
          <p class="muted">Sign in with an administrator account to manage users.</p>
          <a class="pill-chip active" routerLink="/feed">Back to Home</a>
        </div>
      } @else {
        <header class="page-head">
          <div class="title-block">
            <div class="eyebrow">
              <span class="material-symbols-rounded" aria-hidden="true">admin_panel_settings</span>
              <span>Admin Console</span>
            </div>
            <h1 class="font-display">User Management</h1>
            <p class="sub">Search, filter, block, unblock, or remove platform users</p>
          </div>
          <div class="head-actions">
            <nav class="console-links" aria-label="Admin navigation">
              <a class="pill-chip" routerLink="/admin/analytics">
                <span class="material-symbols-rounded btn-icon" aria-hidden="true">analytics</span>
                Analytics
              </a>
              <a class="pill-chip" routerLink="/settings">
                <span class="material-symbols-rounded btn-icon" aria-hidden="true">settings</span>
                Settings
              </a>
            </nav>
            <button
              type="button"
              class="pill-chip"
              [disabled]="usersService.isLoading()"
              aria-label="Refresh users list"
              (click)="refresh()"
            >
              <span class="material-symbols-rounded btn-icon" aria-hidden="true">refresh</span>
              Refresh
            </button>
          </div>
        </header>

        <section class="stats-row" aria-label="User summary counts">
          <div class="stat-card">
            <span class="stat-val accent">{{ usersService.users().length }}</span>
            <span class="stat-lbl">Total Users</span>
          </div>
          <div class="stat-card">
            <span class="stat-val success">{{ activeCount() }}</span>
            <span class="stat-lbl">Active</span>
          </div>
          <div class="stat-card">
            <span class="stat-val danger">{{ blockedCount() }}</span>
            <span class="stat-lbl">Blocked</span>
          </div>
          <div class="stat-card">
            <span class="stat-val">{{ adminCount() }}</span>
            <span class="stat-lbl">Admins</span>
          </div>
        </section>

        @if (screen.isCompact()) {
          <div class="search-box">
            <span class="material-symbols-rounded" aria-hidden="true">search</span>
            <input
              type="search"
              aria-label="Search users by name or email"
              placeholder="Search by name or email..."
              [ngModel]="search()"
              (ngModelChange)="onSearchChange($event)"
            />
            @if (search()) {
              <button
                type="button"
                class="search-clear"
                aria-label="Clear search"
                (click)="onSearchChange('')"
              >
                <span class="material-symbols-rounded" aria-hidden="true">close</span>
              </button>
            }
          </div>
        }

        <section class="filter-bar" aria-label="User filters">
          <div class="filter-group" role="group" aria-label="Filter by status">
            <span class="filter-label">Status</span>
            @for (opt of statusOptions; track opt.value) {
              <button
                type="button"
                class="pill-chip"
                [class.active]="statusFilter() === opt.value"
                [attr.aria-pressed]="statusFilter() === opt.value"
                (click)="setStatusFilter(opt.value)"
              >
                {{ opt.label }}
              </button>
            }
          </div>
          <div class="filter-group" role="group" aria-label="Filter by role">
            <span class="filter-label">Role</span>
            @for (opt of roleOptions; track opt.value) {
              <button
                type="button"
                class="pill-chip"
                [class.active]="roleFilter() === opt.value"
                [attr.aria-pressed]="roleFilter() === opt.value"
                (click)="setRoleFilter(opt.value)"
              >
                {{ opt.label }}
              </button>
            }
          </div>
        </section>

        @if (usersService.error()) {
          <div class="state-card error-card" role="alert">
            <span class="material-symbols-rounded state-icon error-icon" aria-hidden="true">error</span>
            <h2>Unable to load users</h2>
            <p class="muted">{{ usersService.error() }}</p>
            <button type="button" class="pill-chip active" (click)="refresh()">
              Retry
            </button>
          </div>
        } @else if (usersService.isLoading() && usersService.users().length === 0) {
          <div class="state-card" role="status" aria-busy="true" aria-live="polite">
            <span class="material-symbols-rounded state-icon" aria-hidden="true">hourglass_top</span>
            <h2>Loading users...</h2>
            <p class="muted">Fetching registered platform accounts.</p>
          </div>
        } @else if (usersService.users().length === 0) {
          <div class="state-card" role="status" aria-live="polite">
            <span class="material-symbols-rounded state-icon" aria-hidden="true">group_off</span>
            <h2>No users found</h2>
            <p class="muted">
              @if (search().trim()) {
                No accounts matched "{{ search().trim() }}".
              } @else {
                There are no registered users to display.
              }
            </p>
            @if (search().trim()) {
              <button type="button" class="pill-chip active" (click)="clearAllFilters()">
                Clear search
              </button>
            }
          </div>
        } @else if (filteredUsers().length === 0) {
          <div class="state-card" role="status" aria-live="polite">
            <span class="material-symbols-rounded state-icon" aria-hidden="true">filter_alt_off</span>
            <h2>No matching users</h2>
            <p class="muted">Try adjusting the status or role filters.</p>
            <button type="button" class="pill-chip active" (click)="clearAllFilters()">
              Clear filters
            </button>
          </div>
        } @else {
          <div class="results-meta" aria-live="polite">
            <span>
              Showing {{ pageRangeStart() }}–{{ pageRangeEnd() }} of {{ filteredUsers().length }}
              {{ filteredUsers().length === 1 ? 'user' : 'users' }}
            </span>
            @if (usersService.isLoading()) {
              <span class="refreshing-note">Updating...</span>
            }
          </div>

          <div class="user-list" role="list" aria-label="Registered users">
            @for (u of pagedUsers(); track u.id) {
              <article
                class="user-row"
                role="listitem"
                [class.blocked]="u.isBlocked"
              >
                <div class="user-main">
                  @if (u.photoUrl) {
                    <img
                      class="avatar"
                      [src]="u.photoUrl"
                      [alt]="u.displayName || u.email"
                    />
                  } @else {
                    <span class="avatar fallback" [class.blocked]="u.isBlocked" aria-hidden="true">
                      {{ (u.displayName || u.email).slice(0, 1).toUpperCase() }}
                    </span>
                  }
                  <div class="user-meta">
                    <div class="name-line">
                      <span class="user-name">{{ u.displayName || 'User' }}</span>
                      @if (u.role === 'ADMIN') {
                        <span class="role-badge">ADMIN</span>
                      } @else {
                        <span class="role-badge subtle">USER</span>
                      }
                      @if (u.isBlocked) {
                        <span class="blocked-badge">Blocked</span>
                      }
                      @if (isSelf(u)) {
                        <span class="self-badge">You</span>
                      }
                    </div>
                    <span class="user-email">{{ u.email }}</span>
                    <div class="user-dates">
                      <span>Active: {{ formatDate(u.lastLoginAt, 'Recently') }}</span>
                      @if (u.createdAt) {
                        <span aria-hidden="true">·</span>
                        <span>Joined: {{ formatDate(u.createdAt, '—') }}</span>
                      }
                    </div>
                  </div>
                </div>

                <div class="user-actions">
                  <button
                    type="button"
                    class="pill-chip"
                    [class.unblock-chip]="u.isBlocked"
                    [class.block-chip]="!u.isBlocked"
                    [disabled]="isProtectedAccount(u) || usersService.isPending(u.id)"
                    [attr.aria-label]="(u.isBlocked ? 'Unblock ' : 'Block ') + (u.displayName || u.email)"
                    [attr.title]="protectedReason(u)"
                    (click)="requestToggleBlock(u)"
                  >
                    {{ u.isBlocked ? 'Unblock' : 'Block' }}
                  </button>
                  <button
                    type="button"
                    class="pill-chip danger-chip"
                    [disabled]="isProtectedAccount(u) || usersService.isPending(u.id)"
                    [attr.aria-label]="'Remove ' + (u.displayName || u.email)"
                    [attr.title]="protectedReason(u)"
                    (click)="requestRemove(u)"
                  >
                    Remove
                  </button>
                </div>
              </article>
            }
          </div>

          @if (totalPages() > 1) {
            <nav class="pagination" aria-label="Users pagination">
              <button
                type="button"
                class="pill-chip"
                [disabled]="currentPage() <= 1"
                aria-label="Previous page"
                (click)="goToPage(currentPage() - 1)"
              >
                <span class="material-symbols-rounded btn-icon" aria-hidden="true">chevron_left</span>
                Previous
              </button>
              <span class="page-indicator" aria-live="polite">
                Page {{ currentPage() }} of {{ totalPages() }}
              </span>
              <button
                type="button"
                class="pill-chip"
                [disabled]="currentPage() >= totalPages()"
                aria-label="Next page"
                (click)="goToPage(currentPage() + 1)"
              >
                Next
                <span class="material-symbols-rounded btn-icon" aria-hidden="true">chevron_right</span>
              </button>
            </nav>
          }
        }
      }

      @if (userToToggleBlock(); as target) {
        <div
          class="confirm-backdrop"
          (click)="closeBlockDialog()"
        >
          <div
            class="confirm-modal"
            role="dialog"
            tabindex="-1"
            aria-modal="true"
            aria-labelledby="block-dialog-title"
            aria-describedby="block-dialog-desc"
            (click)="$event.stopPropagation()"
          >
            <h3 id="block-dialog-title">
              {{ target.isBlocked ? 'Unblock User?' : 'Block User?' }}
            </h3>
            <p id="block-dialog-desc">
              @if (target.isBlocked) {
                Are you sure you want to unblock
                <strong>{{ target.displayName || target.email }}</strong>?
                They will regain access to the platform.
              } @else {
                Are you sure you want to block
                <strong>{{ target.displayName || target.email }}</strong>?
                They will be immediately suspended from the platform.
              }
            </p>
            <div class="confirm-actions">
              <button
                type="button"
                class="pill-chip"
                [disabled]="usersService.isPending(target.id)"
                (click)="closeBlockDialog()"
              >
                Cancel
              </button>
              <button
                type="button"
                class="pill-chip"
                [class.success-btn]="target.isBlocked"
                [class.danger-btn]="!target.isBlocked"
                [disabled]="usersService.isPending(target.id)"
                (click)="confirmToggleBlock()"
              >
                {{ target.isBlocked ? 'Unblock' : 'Block' }}
              </button>
            </div>
          </div>
        </div>
      }

      @if (userToRemove(); as target) {
        <div
          class="confirm-backdrop"
          (click)="closeRemoveDialog()"
        >
          <div
            class="confirm-modal"
            role="dialog"
            tabindex="-1"
            aria-modal="true"
            aria-labelledby="remove-dialog-title"
            aria-describedby="remove-dialog-desc"
            (click)="$event.stopPropagation()"
          >
            <h3 id="remove-dialog-title">Remove User?</h3>
            <p id="remove-dialog-desc">
              Are you sure you want to permanently remove
              <strong>{{ target.displayName || target.email }}</strong>?
              This cannot be undone.
            </p>
            <div class="confirm-actions">
              <button
                type="button"
                class="pill-chip"
                [disabled]="usersService.isPending(target.id)"
                (click)="closeRemoveDialog()"
              >
                Cancel
              </button>
              <button
                type="button"
                class="pill-chip danger-btn"
                [disabled]="usersService.isPending(target.id)"
                (click)="confirmRemove()"
              >
                Remove
              </button>
            </div>
          </div>
        </div>
      }
    </div>
  `,
  styles: [
    `
      .admin-users {
        min-width: 0;
        padding-top: var(--space-4);
        padding-bottom: var(--space-10);
      }

      .page-head {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: var(--space-3);
        margin-bottom: var(--space-4);
      }

      .title-block {
        min-width: 0;
      }

      .eyebrow {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        font-size: var(--text-label-md);
        font-weight: 600;
        color: var(--accent-text);
        margin-bottom: var(--space-1);
      }

      .eyebrow .material-symbols-rounded {
        font-size: var(--icon-sm);
      }

      .page-head h1 {
        margin: 0;
        font-size: var(--text-headline-lg);
        font-weight: 700;
        letter-spacing: -0.02em;
        color: var(--on-surface);
      }

      .sub,
      .muted {
        margin: var(--space-0-5) 0 0;
        font-size: var(--text-body-sm);
        color: var(--on-surface-muted);
      }

      .head-actions {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: var(--space-2);
        max-width: 100%;
      }

      .console-links {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: var(--space-2);
      }

      .btn-icon {
        font-size: 18px;
      }

      @media (hover: hover) {
        .admin-users .pill-chip:hover:not(:disabled):not(.active) {
          background-color: var(--surface-hover);
        }
      }

      .admin-users .pill-chip:active:not(:disabled) {
        background-color: var(--surface-hover);
        transform: scale(0.98);
      }

      .admin-users .pill-chip.active,
      .admin-users .pill-chip[aria-pressed='true'] {
        color: var(--accent-text);
      }

      .admin-users .pill-chip:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      .admin-users .pill-chip:disabled {
        opacity: var(--opacity-disabled-fg);
        cursor: not-allowed;
      }

      .stats-row {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(min(100%, 120px), 1fr));
        gap: var(--space-2);
        margin-bottom: var(--space-4);
      }

      @media (min-width: 600px) {
        .stats-row {
          gap: var(--space-3);
        }
      }

      .stat-card {
        min-width: 0;
        background-color: var(--surface);
        border: var(--border-hairline) solid var(--surface-border);
        border-radius: var(--radius-md);
        box-shadow: var(--shadow-1);
        padding: var(--space-3) var(--space-4);
        display: flex;
        flex-direction: column;
        gap: var(--space-0-5);
      }

      .stat-val {
        font-size: var(--text-headline-md);
        font-weight: 700;
        font-variant-numeric: tabular-nums;
        color: var(--on-surface);
      }

      .stat-val.accent {
        color: var(--accent-text);
      }

      .stat-val.success {
        color: var(--success);
      }

      .stat-val.danger {
        color: var(--error);
      }

      .stat-lbl {
        font-size: var(--text-label-md);
        color: var(--on-surface-muted);
      }

      .search-box {
        display: flex;
        align-items: center;
        gap: var(--space-2);
        height: 42px;
        padding: 0 var(--space-3);
        background-color: var(--surface);
        border: var(--border-hairline) solid var(--surface-border);
        border-radius: var(--radius-pill);
        margin-bottom: var(--space-3);
        transition: border-color var(--dur-fast) var(--ease-standard);
      }

      .search-box:focus-within {
        border-color: var(--accent);
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      .search-box input {
        flex: 1;
        min-width: 0;
        border: none;
        outline: none;
        background: transparent;
        color: var(--on-surface);
        font-size: var(--text-body-md);
      }

      .search-clear {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        border: none;
        background: transparent;
        color: var(--on-surface-muted);
        cursor: pointer;
        padding: var(--space-1);
        border-radius: var(--radius-pill);
        transition:
          background-color var(--dur-fast) var(--ease-standard),
          color var(--dur-fast) var(--ease-standard);
      }

      @media (hover: hover) {
        .search-clear:hover {
          background-color: var(--surface-hover);
          color: var(--on-surface);
        }
      }

      .search-clear:active {
        background-color: var(--surface-hover);
        color: var(--on-surface);
      }

      .search-clear:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      .filter-bar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: var(--space-3);
        padding: var(--space-3) var(--space-4);
        background-color: var(--surface);
        border: var(--border-hairline) solid var(--surface-border);
        border-radius: var(--radius-md);
        margin-bottom: var(--space-4);
      }

      .filter-group {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: var(--space-1);
      }

      .filter-label {
        font-size: var(--text-label-md);
        font-weight: 600;
        color: var(--on-surface-muted);
        margin-right: var(--space-1);
      }

      .results-meta {
        display: flex;
        align-items: center;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: var(--space-2);
        font-size: var(--text-label-md);
        color: var(--on-surface-muted);
        margin-bottom: var(--space-2);
      }

      .refreshing-note {
        color: var(--accent-text);
        font-weight: 600;
      }

      .user-list {
        display: flex;
        flex-direction: column;
        gap: var(--space-2);
      }

      .user-row {
        min-width: 0;
        background-color: var(--surface);
        border: var(--border-hairline) solid var(--surface-border);
        border-radius: var(--radius-md);
        padding: var(--space-3) var(--space-4);
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: var(--space-3);
        flex-wrap: wrap;
        transition: border-color var(--dur-fast) var(--ease-standard);
      }

      @media (hover: hover) {
        .user-row:hover {
          border-color: var(--surface-border-strong);
        }
      }

      .user-row.blocked {
        border-color: color-mix(in srgb, var(--error) 40%, transparent);
      }

      .user-main {
        display: flex;
        align-items: center;
        gap: var(--space-3);
        min-width: 0;
        flex: 1 1 200px;
      }

      .avatar {
        width: 42px;
        height: 42px;
        border-radius: var(--radius-pill);
        object-fit: cover;
        flex-shrink: 0;
      }

      .avatar.fallback {
        display: grid;
        place-items: center;
        font-weight: 700;
        background-color: var(--accent-soft);
        color: var(--accent-text);
      }

      .avatar.fallback.blocked {
        background-color: var(--error-soft);
        color: var(--error);
      }

      .user-meta {
        display: flex;
        flex-direction: column;
        gap: var(--space-0-5);
        min-width: 0;
      }

      .name-line {
        display: flex;
        align-items: center;
        gap: 6px;
        flex-wrap: wrap;
      }

      .user-name {
        font-weight: 600;
        font-size: var(--text-title-sm);
        color: var(--on-surface);
      }

      .user-email {
        font-size: var(--text-label-md);
        color: var(--on-surface-muted);
        overflow-wrap: anywhere;
      }

      .user-dates {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 6px;
        font-size: var(--text-label-md);
        color: var(--on-surface-muted);
      }

      .role-badge,
      .blocked-badge,
      .self-badge {
        padding: var(--space-0-5) var(--space-2);
        border-radius: var(--radius-pill);
        font-size: var(--text-label-sm);
        font-weight: 700;
      }

      .role-badge {
        background-color: var(--accent-soft);
        color: var(--accent-text);
      }

      .role-badge.subtle {
        background-color: var(--surface-variant);
        color: var(--on-surface-muted);
      }

      .blocked-badge {
        background-color: var(--error);
        color: var(--on-error);
      }

      .self-badge {
        background-color: var(--success-soft);
        color: var(--success);
      }

      .user-actions {
        display: flex;
        align-items: center;
        gap: var(--space-2);
        flex-wrap: wrap;
      }

      .block-chip {
        color: var(--warning);
        border-color: color-mix(in srgb, var(--warning) 45%, transparent);
      }

      @media (hover: hover) {
        .block-chip:hover:not(:disabled) {
          background-color: var(--warning-soft);
        }
      }

      .unblock-chip {
        color: var(--success);
        border-color: color-mix(in srgb, var(--success) 45%, transparent);
      }

      @media (hover: hover) {
        .unblock-chip:hover:not(:disabled) {
          background-color: var(--success-soft);
        }
      }

      .danger-chip {
        color: var(--error);
        border-color: color-mix(in srgb, var(--error) 45%, transparent);
      }

      @media (hover: hover) {
        .danger-chip:hover:not(:disabled) {
          background-color: var(--error-soft);
        }
      }

      .user-actions button:disabled {
        opacity: var(--opacity-disabled-fg);
        cursor: not-allowed;
      }

      .pagination {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: var(--space-3);
        margin-top: var(--space-5);
        flex-wrap: wrap;
      }

      .page-indicator {
        font-size: var(--text-body-sm);
        color: var(--on-surface-muted);
        font-weight: 500;
        font-variant-numeric: tabular-nums;
      }

      .state-card {
        min-width: 0;
        background-color: var(--surface);
        border: var(--border-hairline) solid var(--surface-border);
        border-radius: var(--radius-lg);
        padding: var(--space-8) var(--space-6);
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: var(--space-2);
        text-align: center;
      }

      .state-card h2 {
        margin: 0;
        font-size: var(--text-title-md);
        color: var(--on-surface);
      }

      .state-card.error-card {
        background-color: var(--error-soft);
        border-color: color-mix(in srgb, var(--error) 45%, transparent);
      }

      .state-icon {
        font-size: var(--icon-xxl);
        color: var(--on-surface-muted);
      }

      .state-icon.error-icon {
        color: var(--error);
      }

      .confirm-backdrop {
        position: fixed;
        inset: 0;
        background: var(--barrier);
        display: grid;
        place-items: center;
        padding: var(--space-4);
        z-index: var(--z-modal-backdrop);
      }

      .confirm-modal {
        width: 100%;
        max-width: 420px;
        background: var(--surface-elevated);
        border: var(--border-hairline) solid var(--surface-border);
        border-radius: var(--radius-lg);
        padding: var(--space-5);
        display: flex;
        flex-direction: column;
        gap: var(--space-3);
        box-shadow: var(--shadow-3);
        z-index: var(--z-modal);
      }

      .confirm-modal h3 {
        margin: 0;
        font-size: var(--text-title-lg);
        color: var(--on-surface);
      }

      .confirm-modal p {
        margin: 0;
        font-size: var(--text-body-sm);
        color: var(--on-surface-muted);
        line-height: 1.45;
      }

      .confirm-actions {
        display: flex;
        justify-content: flex-end;
        flex-wrap: wrap;
        gap: var(--space-2);
      }

      .danger-btn {
        background-color: var(--error);
        border-color: var(--error);
        color: var(--on-error);
      }

      @media (hover: hover) {
        .danger-btn:hover:not(:disabled) {
          background-color: var(--error-hover);
        }
      }

      .danger-btn:active:not(:disabled) {
        opacity: 0.9;
      }

      .success-btn {
        background-color: var(--success);
        border-color: var(--success);
        color: var(--on-success);
      }

      @media (hover: hover) {
        .success-btn:hover:not(:disabled) {
          background-color: color-mix(in srgb, var(--success) 88%, var(--on-surface));
        }
      }

      .success-btn:active:not(:disabled) {
        opacity: 0.9;
      }

      @media (pointer: coarse) {
        .admin-users .pill-chip {
          min-height: 44px;
        }

        .search-box {
          min-height: 44px;
        }

        .search-clear {
          min-width: 44px;
          min-height: 44px;
        }
      }
    `,
  ],
})
export class AdminUsersComponent implements OnInit {
  readonly usersService = inject(AdminUsersService);
  readonly auth = inject(AuthService);
  readonly screen = inject(ScreenClassService);
  private readonly toast = inject(ToastService);
  private readonly headerSearch = inject(HeaderSearchService);
  private readonly destroyRef = inject(DestroyRef);

  readonly statusOptions: readonly { value: UserStatusFilter; label: string }[] = [
    { value: 'all', label: 'All' },
    { value: 'active', label: 'Active' },
    { value: 'blocked', label: 'Blocked' },
  ];

  readonly roleOptions: readonly { value: UserRoleFilter; label: string }[] = [
    { value: 'all', label: 'All roles' },
    { value: 'ADMIN', label: 'Admins' },
    { value: 'USER', label: 'Users' },
  ];

  readonly search = signal<string>('');
  readonly statusFilter = signal<UserStatusFilter>('all');
  readonly roleFilter = signal<UserRoleFilter>('all');
  readonly currentPage = signal<number>(1);
  readonly pageSize = PAGE_SIZE;

  readonly userToToggleBlock = signal<AdminUser | null>(null);
  readonly userToRemove = signal<AdminUser | null>(null);

  readonly blockedCount = computed(
    () => this.usersService.users().filter((u) => u.isBlocked).length,
  );
  readonly activeCount = computed(
    () => this.usersService.users().length - this.blockedCount(),
  );
  readonly adminCount = computed(
    () => this.usersService.users().filter((u) => u.role === 'ADMIN').length,
  );

  readonly filteredUsers = computed(() => {
    const status = this.statusFilter();
    const role = this.roleFilter();
    return this.usersService.users().filter((u) => {
      if (status === 'active' && u.isBlocked) return false;
      if (status === 'blocked' && !u.isBlocked) return false;
      if (role !== 'all' && u.role !== role) return false;
      return true;
    });
  });

  readonly totalPages = computed(() =>
    Math.max(1, Math.ceil(this.filteredUsers().length / this.pageSize)),
  );

  readonly pagedUsers = computed(() => {
    const page = Math.min(this.currentPage(), this.totalPages());
    const start = (page - 1) * this.pageSize;
    return this.filteredUsers().slice(start, start + this.pageSize);
  });

  readonly pageRangeStart = computed(() => {
    if (this.filteredUsers().length === 0) return 0;
    const page = Math.min(this.currentPage(), this.totalPages());
    return (page - 1) * this.pageSize + 1;
  });

  readonly pageRangeEnd = computed(() => {
    const total = this.filteredUsers().length;
    if (total === 0) return 0;
    const page = Math.min(this.currentPage(), this.totalPages());
    return Math.min(page * this.pageSize, total);
  });

  private searchTimer: ReturnType<typeof setTimeout> | null = null;

  ngOnInit(): void {
    this.destroyRef.onDestroy(() => {
      if (this.searchTimer) {
        clearTimeout(this.searchTimer);
        this.searchTimer = null;
      }
    });

    if (this.auth.isAdmin()) {
      void this.usersService.fetchUsers();
      const unregister = this.headerSearch.register({
        placeholder: 'Search by name or email...',
        onChange: (q) => this.onSearchChange(q),
      });
      this.destroyRef.onDestroy(unregister);
    }
  }

  @HostListener('document:keydown.escape')
  onEscapeKey(): void {
    if (this.userToRemove()) {
      this.closeRemoveDialog();
    } else if (this.userToToggleBlock()) {
      this.closeBlockDialog();
    }
  }

  refresh(): void {
    void this.usersService.fetchUsers(this.search());
  }

  onSearchChange(value: string): void {
    this.search.set(value);
    this.currentPage.set(1);
    if (this.searchTimer) clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => {
      void this.usersService.fetchUsers(value);
    }, 280);
  }

  setStatusFilter(status: UserStatusFilter): void {
    this.statusFilter.set(status);
    this.currentPage.set(1);
  }

  setRoleFilter(role: UserRoleFilter): void {
    this.roleFilter.set(role);
    this.currentPage.set(1);
  }

  clearAllFilters(): void {
    const hadSearch = this.search().trim().length > 0;
    this.search.set('');
    this.statusFilter.set('all');
    this.roleFilter.set('all');
    this.currentPage.set(1);
    if (this.searchTimer) {
      clearTimeout(this.searchTimer);
      this.searchTimer = null;
    }
    if (hadSearch) {
      void this.usersService.fetchUsers('');
    }
  }

  goToPage(page: number): void {
    const clamped = Math.max(1, Math.min(page, this.totalPages()));
    this.currentPage.set(clamped);
  }

  isSelf(user: AdminUser): boolean {
    return user.id === this.auth.currentUser()?.id;
  }

  isProtectedAccount(user: AdminUser): boolean {
    return this.isSelf(user) || user.role === 'ADMIN';
  }

  protectedReason(user: AdminUser): string | null {
    if (this.isSelf(user)) return 'You cannot modify your own account';
    if (user.role === 'ADMIN') return 'Administrator accounts are protected';
    return null;
  }

  formatDate(value: string | undefined, fallback: string): string {
    if (!value) return fallback;
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) return fallback;
    return DATE_FORMATTER.format(parsed);
  }

  requestToggleBlock(user: AdminUser): void {
    if (this.isProtectedAccount(user)) return;
    this.userToToggleBlock.set(user);
  }

  closeBlockDialog(): void {
    const target = this.userToToggleBlock();
    if (target && this.usersService.isPending(target.id)) return;
    this.userToToggleBlock.set(null);
  }

  async confirmToggleBlock(): Promise<void> {
    const target = this.userToToggleBlock();
    if (!target) return;
    const wasBlocked = target.isBlocked;
    const ok = await this.usersService.toggleBlock(target);
    this.userToToggleBlock.set(null);
    if (ok) {
      this.toast.show(
        wasBlocked ? 'User unblocked' : 'User blocked',
        'success',
      );
    } else {
      this.toast.show(
        this.usersService.actionError() || 'Action failed',
        'error',
      );
    }
  }

  requestRemove(user: AdminUser): void {
    if (this.isProtectedAccount(user)) return;
    this.userToRemove.set(user);
  }

  closeRemoveDialog(): void {
    const target = this.userToRemove();
    if (target && this.usersService.isPending(target.id)) return;
    this.userToRemove.set(null);
  }

  async confirmRemove(): Promise<void> {
    const target = this.userToRemove();
    if (!target) return;
    const ok = await this.usersService.removeUser(target.id);
    this.userToRemove.set(null);
    if (ok) {
      this.toast.show('User removed', 'success');
      if (this.currentPage() > this.totalPages()) {
        this.currentPage.set(this.totalPages());
      }
    } else {
      this.toast.show(
        this.usersService.actionError() || 'Failed to remove user',
        'error',
      );
    }
  }
}
