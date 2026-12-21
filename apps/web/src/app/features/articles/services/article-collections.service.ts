import { Injectable, effect, inject, signal, untracked } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ApiService } from '../../../core/api/api.service';
import { AuthService } from '../../../core/auth/auth.service';

type Event = { key: string; kind: 'favourite' | 'later' | 'progress' | 'complete'; at: number;
  value: boolean | { session: string; started: number; percent: number; anchor?: number } };
export type ArticleState = { favourite?: boolean; later?: boolean; completed?: boolean;
  progress?: { session: string; started: number; percent: number; anchor?: number } };

@Injectable({ providedIn: 'root' })
export class ArticleCollectionsService {
  private readonly api = inject(ApiService);
  private readonly auth = inject(AuthService);
  readonly states = signal<Record<string, ArticleState>>({});
  readonly guestAvailable = signal(false);
  private guest: Record<string, ArticleState> = {};
  private pending: Event[] = [];
  private user: string | null = null;
  private generation = 0;
  private syncing = false;
  private lastEventAt = 0;
  private retry?: ReturnType<typeof setTimeout>;
  constructor() {
    effect(() => {
      const user = this.auth.currentUser()?.id ?? null;
      untracked(() => this.switchUser(user));
    });
    effect(() => {
      if (this.auth.canSync()) {
        untracked(() => void this.sync());
      }
    });
    if (typeof window !== 'undefined') window.addEventListener('online', () => void this.sync());
  }
  key(lang: string, id: string): string { return lang.toLowerCase() + ':' + id; }
  get(key: string): ArticleState { return this.states()[key] ?? {}; }
  private storage(): string { return 'ct_article_collections_v1_' + (this.user ?? 'guest'); }
  private switchUser(user: string | null): void {
    this.generation++; this.user = user; clearTimeout(this.retry);
    this.guestAvailable.set(false);
    this.guest = {};
    try {
      const data = JSON.parse(localStorage.getItem(this.storage()) ?? '{}');
      this.states.set(data.states ?? {}); this.pending = data.pending ?? [];
      if (user) this.guest = JSON.parse(localStorage.getItem('ct_article_collections_v1_guest') ?? '{}').states ?? {};
    } catch { this.states.set({}); this.pending = []; }
    void this.sync();
  }
  dismissGuestMerge(): void { this.guest = {}; this.guestAvailable.set(false); }
  mergeGuestCollections(): void {
    if (!this.guestAvailable()) return;
    for (const [key, guest] of Object.entries(this.guest)) {
      const current = this.get(key);
      if (guest.favourite && !current.favourite) this.event(key, 'favourite', true);
      if (guest.progress && (!current.progress || guest.progress.started > current.progress.started)) {
        this.event(key, 'progress', guest.progress);
      }
      const keepLater = guest.later || current.later;
      if (guest.completed && !current.completed) this.event(key, 'complete', true);
      if (keepLater && !this.get(key).later) this.event(key, 'later', true);
    }
    if (!this.persist()) return;
    try { localStorage.removeItem('ct_article_collections_v1_guest'); } catch { return; }
    this.dismissGuestMerge();
  }
  private persist(): boolean {
    try {
      localStorage.setItem(this.storage(), JSON.stringify({ states: this.states(), pending: this.pending }));
      return true;
    } catch { return false; }
  }
  private apply(e: Event): void {
    this.states.update(all => {
      const s = { ...all[e.key] };
      if (e.kind === 'favourite' || e.kind === 'later') s[e.kind] = e.value as boolean;
      if (e.kind === 'progress') s.progress = e.value as ArticleState['progress'];
      if (e.kind === 'complete') { s.completed = true; s.later = false; }
      return { ...all, [e.key]: s };
    });
  }
  private event(key: string, kind: Event['kind'], value: Event['value']): void {
    this.lastEventAt = Math.max(Date.now(), this.lastEventAt + 1);
    const e = { key, kind, value, at: this.lastEventAt };
    this.apply(e); if (this.user) this.pending.push(e);
    this.persist(); void this.sync();
  }
  favourite(key: string): void { this.event(key, 'favourite', !this.get(key).favourite); }
  later(key: string): void { this.event(key, 'later', !this.get(key).later); }
  start(key: string): void {
    const p = this.get(key).progress;
    if (p && p.percent < 100) return;
    const now = Date.now();
    this.event(key, 'progress', { session: now + '_' + Math.random().toString(36).slice(2), started: now, percent: 0, anchor: 0 });
  }
  position(key: string, percent: number, anchor: number): void {
    const p = this.get(key).progress;
    if (!p || percent <= p.percent) return;
    this.event(key, 'progress', { ...p, percent: Math.min(100, percent), anchor });
    if (percent >= 100) this.event(key, 'complete', true);
  }
  async sync(): Promise<void> {
    if (!this.user || this.syncing || !this.auth.canSync()) return;
    this.syncing = true;
    const generation = this.generation;
    let succeeded = false;
    try {
      while (this.pending.length && generation === this.generation) {
        await firstValueFrom(this.api.post('/api/user/article-collections', this.pending[0]));
        if (generation !== this.generation) return;
        this.pending.shift(); this.persist();
      }
      const rows = await firstValueFrom(this.api.get<Array<{key: string; state: ArticleState}>>('/api/user/article-collections'));
      if (generation !== this.generation) return;
      this.states.set(Object.fromEntries(rows.map(r => [r.key, r.state])));
      for (const e of this.pending) this.apply(e);
      this.persist();
      this.guestAvailable.set(Object.keys(this.guest).length > 0);
      succeeded = true;
    } catch {
      clearTimeout(this.retry); this.retry = setTimeout(() => void this.sync(), 15000);
    } finally {
      this.syncing = false;
      if (generation !== this.generation || (succeeded && this.pending.length)) void this.sync();
    }
  }
}
