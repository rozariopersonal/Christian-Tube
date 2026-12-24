import { Injectable, signal } from '@angular/core';
import type { BibleSearchHit } from '../components/bible-search-sheet.component';

export type BibleSearchScope = 'all' | 'ot' | 'nt' | 'book';

/**
 * Session-wide Bible search state. The search popup is destroyed whenever it
 * is closed, so its query, results, scope and version override live here and
 * are restored when the popup is reopened. In-memory only; reset on reload.
 */
@Injectable({ providedIn: 'root' })
export class BibleSearchSession {
  readonly query = signal<string>('');
  readonly lastQuery = signal<string>('');
  readonly hintMessage = signal<string>('');
  readonly searching = signal<boolean>(false);
  readonly translating = signal<boolean>(false);
  readonly searched = signal<boolean>(false);
  readonly offlineFallback = signal<boolean>(false);
  readonly searchError = signal<string>('');
  readonly results = signal<BibleSearchHit[]>([]);
  readonly activeVersion = signal<string>('');
  readonly scope = signal<BibleSearchScope>('all');

  rawResults: BibleSearchHit[] = [];
  searchRunId = 0;
}
