import { Injectable, InjectionToken, computed, inject } from '@angular/core';
import { AuthService } from '../auth/auth.service';
import { activeEnvironment, AppConfig, AppEnvironment, ENVIRONMENT_STORAGE_KEY } from './app-config';
import { IndexedDbCacheService } from '../storage/indexed-db-cache.service';

export const RELOAD_APP = new InjectionToken<() => void>('Reload app', {
  providedIn: 'root',
  factory: () => () => window.location.replace('/'),
});

@Injectable({ providedIn: 'root' })
export class EnvironmentSwitchService {
  private readonly auth = inject(AuthService);
  private readonly cache = inject(IndexedDbCacheService);
  private readonly reload = inject(RELOAD_APP);
  readonly current = activeEnvironment;
  readonly canSwitch = computed(() =>
    AppConfig.environmentSwitching && this.auth.canSync() && this.auth.isAdmin()
  );

  async switchTo(environment: AppEnvironment): Promise<void> {
    if (!this.canSwitch() || environment === this.current) return;
    this.auth.signOut();
    // Allow the sign-out cleanup to finish before saving the selected environment.
    await Promise.resolve();
    await this.cache.close();
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      const registrations = await navigator.serviceWorker.getRegistrations().catch(() => []);
      await Promise.all(registrations.map(registration => registration.unregister().catch(() => false)));
    }
    if (typeof caches !== 'undefined') {
      const keys = await caches.keys().catch(() => []);
      await Promise.all(keys.map(key => caches.delete(key).catch(() => false)));
    }
    if (typeof indexedDB !== 'undefined' && typeof indexedDB.databases === 'function') {
      const databases = await indexedDB.databases().catch(() => []);
      await Promise.all(databases.filter(db => !!db.name).map(db => new Promise<void>(resolve => {
        const request = indexedDB.deleteDatabase(db.name!);
        request.onsuccess = () => resolve();
        request.onerror = () => resolve();
        request.onblocked = () => resolve();
      })));
    }
    localStorage.clear();
    sessionStorage.clear();
    if (typeof document !== 'undefined') {
      for (const cookie of document.cookie.split(';')) {
        const name = cookie.split('=')[0].trim();
        if (name) document.cookie = `${name}=; Max-Age=0; path=/`;
      }
    }
    localStorage.setItem(ENVIRONMENT_STORAGE_KEY, environment);
    this.reload();
  }
}
