import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { AuthService } from '../../../core/auth/auth.service';
import { CaToastService } from '../../../shared/ui/feedback/ca-toast.service';
import { AdminUser, AdminUsersService } from '../services/admin-users.service';
import { AdminUsersComponent } from './admin-users.component';

function buildUsers(): AdminUser[] {
  return [
    {
      id: 'admin-1',
      email: 'admin@example.com',
      displayName: 'Grace Admin',
      role: 'ADMIN',
      isBlocked: false,
      lastLoginAt: '2026-12-20T09:00:00.000Z',
      createdAt: '2025-05-01T09:00:00.000Z',
    },
    {
      id: 'user-1',
      email: 'active@example.com',
      displayName: 'Alice Active',
      role: 'USER',
      isBlocked: false,
      lastLoginAt: '2026-12-19T09:00:00.000Z',
      createdAt: '2026-02-10T09:00:00.000Z',
    },
    {
      id: 'user-2',
      email: 'blocked@example.com',
      displayName: 'Bob Blocked',
      role: 'USER',
      isBlocked: true,
      lastLoginAt: '2026-12-15T09:00:00.000Z',
    },
  ];
}

describe('AdminUsersComponent', () => {
  let fixture: ComponentFixture<AdminUsersComponent>;
  let httpMock: HttpTestingController;
  let auth: AuthService;
  let usersService: AdminUsersService;
  let toast: CaToastService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AdminUsersComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
      ],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    auth = TestBed.inject(AuthService);
    usersService = TestBed.inject(AdminUsersService);
    toast = TestBed.inject(CaToastService);
    toast.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
  });

  function setupAdmin(): void {
    auth.currentUser.set({
      id: 'admin-1',
      email: 'admin@example.com',
      displayName: 'Grace Admin',
    });
    auth.isAdmin.set(true);
    fixture = TestBed.createComponent(AdminUsersComponent);
  }

  function flushInitialUsers(users: AdminUser[] = buildUsers()): void {
    fixture.detectChanges();
    const req = httpMock.expectOne((r) => r.url.endsWith('/api/users'));
    req.flush(users);
  }

  it('shows access required card for non-admin users', () => {
    auth.currentUser.set(null);
    fixture = TestBed.createComponent(AdminUsersComponent);
    fixture.detectChanges();

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Admin access required');
    expect(fixture.nativeElement.querySelector('a[href="/feed"]')).not.toBeNull();
  });

  it('renders summary counts, console links, and user activity metadata', async () => {
    setupAdmin();
    flushInitialUsers();
    await fixture.whenStable();
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('a[href="/admin/analytics"]')).not.toBeNull();
    expect(root.querySelector('a[href="/settings"]')).not.toBeNull();

    const statValues = [...root.querySelectorAll('.stat-val')].map((el) =>
      el.textContent?.trim(),
    );
    expect(statValues).toEqual(['3', '2', '1', '1']);
    expect(root.textContent).toContain('Active: Dec 19, 2026');
    expect(root.textContent).toContain('Joined: Feb 10, 2026');
  });

  it('filters users by status and role and supports clearing filters', async () => {
    setupAdmin();
    flushInitialUsers();
    await fixture.whenStable();
    fixture.detectChanges();

    const component = fixture.componentInstance;
    component.setStatusFilter('blocked');
    fixture.detectChanges();
    expect(component.filteredUsers().map((u) => u.id)).toEqual(['user-2']);

    component.setRoleFilter('ADMIN');
    fixture.detectChanges();
    expect(component.filteredUsers()).toEqual([]);
    expect((fixture.nativeElement as HTMLElement).querySelector('.state-card[role="status"]')?.textContent).toContain(
      'No matching users',
    );

    const clearBtn = [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll('button'),
    ].find((b) => b.textContent?.trim() === 'Clear filters');
    expect(clearBtn).toBeTruthy();
    clearBtn!.click();
    fixture.detectChanges();
    expect(component.filteredUsers().length).toBe(3);
  });

  it('requires confirmation before blocking a user and shows success toast', async () => {
    setupAdmin();
    flushInitialUsers();
    await fixture.whenStable();
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    const blockBtn = root.querySelector<HTMLButtonElement>(
      'button[aria-label="Block Alice Active"]',
    );
    expect(blockBtn).not.toBeNull();
    blockBtn!.click();
    fixture.detectChanges();

    const dialog = root.querySelector('[role="alertdialog"], [role="dialog"]');
    expect(dialog).not.toBeNull();
    expect(dialog!.getAttribute('aria-label')).toBe('Block User?');
    expect(dialog!.textContent).toContain('Block User?');

    const confirmBtn = [...dialog!.querySelectorAll<HTMLButtonElement>('button')].find(
      (b) => b.textContent?.trim() === 'Block',
    )!;
    confirmBtn.click();

    const req = httpMock.expectOne((r) =>
      r.url.endsWith('/api/users/user-1/toggle-block'),
    );
    req.flush({ ...buildUsers()[1], isBlocked: true });
    await fixture.whenStable();
    fixture.detectChanges();

    expect(usersService.users().find((u) => u.id === 'user-1')?.isBlocked).toBe(true);
    expect(toast.toasts().some((t) => t.message === 'User blocked')).toBe(true);
    expect(root.querySelector('[role="alertdialog"], [role="dialog"]')).toBeNull();
  });

  it('disables block and remove actions for admin and self accounts', async () => {
    setupAdmin();
    flushInitialUsers();
    await fixture.whenStable();
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    const selfBlock = root.querySelector<HTMLButtonElement>(
      'button[aria-label="Block Grace Admin"]',
    );
    const selfRemove = root.querySelector<HTMLButtonElement>(
      'button[aria-label="Remove Grace Admin"]',
    );
    expect(selfBlock?.disabled).toBe(true);
    expect(selfRemove?.disabled).toBe(true);
  });

  it('renders error state with retry button on load failure', async () => {
    setupAdmin();
    fixture.detectChanges();
    const req = httpMock.expectOne((r) => r.url.endsWith('/api/users'));
    req.flush({ message: 'Boom' }, { status: 500, statusText: 'Server Error' });
    await fixture.whenStable();
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    const alert = root.querySelector('[role="alert"]');
    expect(alert?.textContent).toContain('Error 500: Boom');

    const retryBtn = [...alert!.querySelectorAll<HTMLButtonElement>('button')].find(
      (b) => b.textContent?.trim() === 'Retry',
    )!;
    retryBtn.click();
    const retryReq = httpMock.expectOne((r) => r.url.endsWith('/api/users'));
    retryReq.flush(buildUsers());
    await fixture.whenStable();
    fixture.detectChanges();

    expect(root.querySelectorAll('[role="listitem"]').length).toBe(3);
  });

  it('paginates users when list exceeds page size', async () => {
    setupAdmin();
    const manyUsers: AdminUser[] = Array.from({ length: 25 }, (_, i) => ({
      id: `user-${i + 1}`,
      email: `user${i + 1}@example.com`,
      displayName: `User ${i + 1}`,
      role: 'USER',
      isBlocked: false,
    }));
    flushInitialUsers(manyUsers);
    await fixture.whenStable();
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelectorAll('[role="listitem"]').length).toBe(20);
    expect(root.textContent).toContain('Showing 1–20 of 25 users');
    expect(root.textContent).toContain('Page 1 of 2');

    const nextBtn = root.querySelector<HTMLButtonElement>(
      'button[aria-label="Next page"]',
    )!;
    nextBtn.click();
    fixture.detectChanges();

    expect(root.querySelectorAll('[role="listitem"]').length).toBe(5);
    expect(root.textContent).toContain('Showing 21–25 of 25 users');
    expect(root.textContent).toContain('Page 2 of 2');
  });

  it('closes confirmation dialog when pressing Escape', async () => {
    setupAdmin();
    flushInitialUsers();
    await fixture.whenStable();
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    root
      .querySelector<HTMLButtonElement>('button[aria-label="Remove Bob Blocked"]')!
      .click();
    fixture.detectChanges();
    expect(root.querySelector('[role="alertdialog"], [role="dialog"]')).not.toBeNull();

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();
    expect(root.querySelector('[role="alertdialog"], [role="dialog"]')).toBeNull();
  });
});
