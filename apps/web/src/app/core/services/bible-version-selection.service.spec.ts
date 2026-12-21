import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { BibleVersionSelectionService } from './bible-version-selection.service';
import { ReaderAppearanceService } from './reader-appearance.service';

describe('BibleVersionSelectionService', () => {
  const primaryBibleVersion = signal('kjv');

  beforeEach(() => {
    localStorage.clear();
    primaryBibleVersion.set('kjv');
    TestBed.configureTestingModule({
      providers: [
        { provide: ReaderAppearanceService, useValue: { primaryBibleVersion } },
      ],
    });
  });

  afterEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
  });

  it('propagates live primaryBibleVersion updates to bible and words contexts while preserving other comparisons', () => {
    const service = TestBed.inject(BibleVersionSelectionService);
    service.setSelection('bible', 'kjv', ['niv', 'asv']);
    service.setSelection('words', 'kjv', []);
    TestBed.tick();

    primaryBibleVersion.set('NIV');
    TestBed.tick();

    expect(service.getPrimaryVersion('bible')).toBe('niv');
    expect(service.getComparisonVersions('bible')).toEqual(['asv']);
    expect(service.getPrimaryVersion('words')).toBe('niv');
    expect(localStorage.getItem('bible_ctx_synced_primary')).toBe('niv');
  });

  it('syncs stale stored contexts on startup when primaryBibleVersion changed since last sync', () => {
    localStorage.setItem('bible_ctx_synced_primary', 'kjv');
    localStorage.setItem(
      'bible_ctx_versions_bible',
      JSON.stringify({ primary: 'kjv', comparisons: ['ylt'] }),
    );
    localStorage.setItem(
      'bible_ctx_versions_words',
      JSON.stringify({ primary: 'kjv', comparisons: [] }),
    );
    primaryBibleVersion.set('niv');

    const service = TestBed.inject(BibleVersionSelectionService);
    TestBed.tick();

    expect(service.getPrimaryVersion('bible')).toBe('niv');
    expect(service.getComparisonVersions('bible')).toEqual(['ylt']);
    expect(service.getPrimaryVersion('words')).toBe('niv');
  });

  it('preserves explicit in-reader override when primaryBibleVersion did not change', () => {
    localStorage.setItem('bible_ctx_synced_primary', 'kjv');
    localStorage.setItem(
      'bible_ctx_versions_bible',
      JSON.stringify({ primary: 'ylt', comparisons: [] }),
    );
    primaryBibleVersion.set('kjv');

    const service = TestBed.inject(BibleVersionSelectionService);
    TestBed.tick();

    expect(service.getPrimaryVersion('bible')).toBe('ylt');
  });
});
