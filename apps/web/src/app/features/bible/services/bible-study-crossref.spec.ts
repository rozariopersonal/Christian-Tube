import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { ApiService } from '../../../core/api/api.service';
import { ReleaseDataService } from '../../../core/api/release-data.service';
import { AuthService } from '../../../core/auth/auth.service';
import { ReaderAppearanceService } from '../../../core/services/reader-appearance.service';
import { UserItemsSyncService } from '../../../core/services/user-items-sync.service';
import { BibleService } from './bible.service';
import { OnlineBibleService } from './online-bible.service';

describe('BibleService study & cross-ref loading states', () => {
  const setup = (getJson: ReturnType<typeof vi.fn>) => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        { provide: ApiService, useValue: {} },
        { provide: ReleaseDataService, useValue: { getJson } },
        { provide: OnlineBibleService, useValue: { isOnlineVersion: () => false } },
        {
          provide: AuthService,
          useValue: { currentUser: signal(null), isAuthenticated: () => false },
        },
        { provide: ReaderAppearanceService, useValue: { primaryBibleVersion: () => 'kjv' } },
        {
          provide: UserItemsSyncService,
          useValue: {
            remoteItems: signal([]),
            pendingItems: signal({}),
            enqueueItem: vi.fn(),
            userCacheKey: (base: string) => base,
          },
        },
      ],
    });
    return TestBed.inject(BibleService);
  };

  it('treats 404 study/cross-ref files as empty without setting error', async () => {
    const getJson = vi.fn().mockRejectedValue({ status: 404 });
    const bible = setup(getJson);

    await bible.loadCrossRefsForChapter(1, 1);
    expect(bible.crossRefs()).toEqual([]);
    expect(bible.crossRefsError()).toBeNull();
    expect(bible.crossRefsLoading()).toBe(false);

    await bible.loadStudyForChapter('kjv', 1, 1);
    expect(bible.study()).toBeNull();
    expect(bible.studyError()).toBeNull();
    expect(bible.studyLoading()).toBe(false);
  });

  it('sets error on non-404 failures and clears it on retry', async () => {
    let fail = true;
    const getJson = vi.fn().mockImplementation(async (path: string) => {
      if (fail) throw { status: 503 };
      if (path.startsWith('cross_references/')) return [{ v: 1, refs: [{ bt: 'JHN', c: 1, v: 1 }] }];
      return { terms: [{ concept_name: 'Light' }] };
    });
    const bible = setup(getJson);
    bible.bookNumber.set(1);
    bible.chapter.set(1);
    bible.version.set('kjv');

    await bible.loadCrossRefsForChapter(1, 1);
    expect(bible.crossRefsError()).toBe('Unable to load cross-references.');

    await bible.loadStudyForChapter('kjv', 1, 1);
    expect(bible.studyError()).toBe('Unable to load study notes.');

    fail = false;
    await bible.retryCrossRefs();
    await bible.retryStudy();

    expect(bible.crossRefsError()).toBeNull();
    expect(bible.crossRefs().length).toBe(1);
    expect(bible.studyError()).toBeNull();
    expect(bible.study()?.terms?.length).toBe(1);
  });

  it('ignores stale responses when chapter switches mid-flight', async () => {
    let resolveFirst!: (val: unknown) => void;
    const getJson = vi.fn().mockImplementation((path: string) => {
      if (path === 'cross_references/GEN/1.json') {
        return new Promise((r) => {
          resolveFirst = r;
        });
      }
      return Promise.resolve([{ v: 16, refs: [{ bt: 'ROM', c: 5, v: 8 }] }]);
    });
    const bible = setup(getJson);

    const first = bible.loadCrossRefsForChapter(1, 1);
    const second = bible.loadCrossRefsForChapter(43, 3);
    await second;
    resolveFirst([{ v: 1, refs: [{ bt: 'ISA', c: 40, v: 28 }] }]);
    await first;

    expect(bible.crossRefs()).toEqual([{ v: 16, refs: [{ bt: 'ROM', c: 5, v: 8 }] }]);
  });

  it('resolves book names with localized override and English fallback', () => {
    const bible = setup(vi.fn());
    expect(bible.bookNameForAbbrev('JHN')).toBe('John');
    expect(bible.bookNameForAbbrev('', 45)).toBe('Romans');

    bible.books.set([{ bookNumber: 43, name: 'யோவான்', chapters: 21 }]);
    expect(bible.bookNameForAbbrev('JHN')).toBe('யோவான்');
  });
});
