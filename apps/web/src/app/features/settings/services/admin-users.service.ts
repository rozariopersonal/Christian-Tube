import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ApiService } from '../../../core/api/api.service';

export interface AdminUser {
  id: string;
  email: string;
  displayName?: string;
  photoUrl?: string;
  role: string;
  isBlocked: boolean;
  lastLoginAt?: string;
  createdAt?: string;
}

@Injectable({ providedIn: 'root' })
export class AdminUsersService {
  private readonly api = inject(ApiService);

  readonly users = signal<AdminUser[]>([]);
  readonly isLoading = signal<boolean>(false);
  readonly error = signal<string | null>(null);
  readonly actionError = signal<string | null>(null);
  readonly pendingUserIds = signal<Set<string>>(new Set());

  isPending(userId: string): boolean {
    return this.pendingUserIds().has(userId);
  }

  clearActionError(): void {
    this.actionError.set(null);
  }

  async fetchUsers(search?: string): Promise<void> {
    this.isLoading.set(true);
    this.error.set(null);
    try {
      const res = await firstValueFrom(
        this.api.get<AdminUser[]>('/api/users', {
          search: search?.trim() || undefined,
        }),
      );
      this.users.set(Array.isArray(res) ? res : []);
    } catch (err) {
      this.error.set(this.formatError(err, 'Unable to load users'));
    } finally {
      this.isLoading.set(false);
    }
  }

  async toggleBlock(user: AdminUser): Promise<boolean> {
    this.setPending(user.id, true);
    this.actionError.set(null);
    try {
      const updated = await firstValueFrom(
        this.api.post<AdminUser>(`/api/users/${user.id}/toggle-block`, {}),
      );
      this.users.update((list) =>
        list.map((u) =>
          u.id === user.id
            ? { ...u, isBlocked: updated?.isBlocked ?? !user.isBlocked }
            : u,
        ),
      );
      return true;
    } catch (err) {
      this.actionError.set(
        this.formatError(
          err,
          user.isBlocked ? 'Unable to unblock user' : 'Unable to block user',
        ),
      );
      return false;
    } finally {
      this.setPending(user.id, false);
    }
  }

  async removeUser(userId: string): Promise<boolean> {
    this.setPending(userId, true);
    this.actionError.set(null);
    try {
      await firstValueFrom(this.api.delete(`/api/users/${userId}`));
      this.users.update((list) => list.filter((u) => u.id !== userId));
      return true;
    } catch (err) {
      this.actionError.set(this.formatError(err, 'Unable to remove user'));
      return false;
    } finally {
      this.setPending(userId, false);
    }
  }

  private setPending(userId: string, pending: boolean): void {
    this.pendingUserIds.update((current) => {
      const next = new Set(current);
      if (pending) {
        next.add(userId);
      } else {
        next.delete(userId);
      }
      return next;
    });
  }

  private formatError(err: unknown, fallback: string): string {
    if (err instanceof HttpErrorResponse) {
      const serverMsg =
        typeof err.error === 'object' && err.error?.message
          ? String(err.error.message)
          : err.statusText;
      return `Error ${err.status}: ${serverMsg || fallback}`;
    }
    return err instanceof Error ? err.message : fallback;
  }
}
