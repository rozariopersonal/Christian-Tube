import { TestBed } from '@angular/core/testing';
import { beforeAll, describe, expect, it } from 'vitest';
import { ContentPreferencesService } from '../../../core/services/content-preferences.service';
import { BibleVersionSheetComponent } from './bible-version-sheet.component';

describe('BibleVersionSheetComponent', () => {
  beforeAll(() => {
    if (typeof HTMLDialogElement !== 'undefined') {
      HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
        this.open = true;
      };
      HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
        this.open = false;
      };
    }
  });

  it('displays license metadata and marks the active version as pressed', () => {
    TestBed.configureTestingModule({
      providers: [
        {
          provide: ContentPreferencesService,
          useValue: { matchesLanguageName: (lang: string) => lang === 'English' },
        },
      ],
    });
    const fixture = TestBed.createComponent(BibleVersionSheetComponent);
    fixture.componentRef.setInput('activeVersionId', 'kjv');
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    const activeRow = host.querySelector<HTMLButtonElement>('button.version-row.active');
    expect(activeRow?.getAttribute('aria-pressed')).toBe('true');
    expect(activeRow?.textContent).toContain('English');
    expect(activeRow?.textContent).toContain('Public Domain');
  });

  it('filters versions by license and copyright holder', () => {
    TestBed.configureTestingModule({
      providers: [
        {
          provide: ContentPreferencesService,
          useValue: { matchesLanguageName: (lang: string) => lang === 'English' },
        },
      ],
    });
    const fixture = TestBed.createComponent(BibleVersionSheetComponent);
    fixture.componentRef.setInput('activeVersionId', 'kjv');
    fixture.componentInstance.search.set('CC BY-SA 4.0');
    fixture.detectChanges();

    const rows = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll('button.version-row'),
    );
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((r) => r.textContent?.includes('CC BY-SA 4.0'))).toBe(true);
  });

  it('shows accessible empty state and clear button when search has no matches', () => {
    TestBed.configureTestingModule({
      providers: [
        {
          provide: ContentPreferencesService,
          useValue: { matchesLanguageName: (lang: string) => lang === 'English' },
        },
      ],
    });
    const fixture = TestBed.createComponent(BibleVersionSheetComponent);
    fixture.componentRef.setInput('activeVersionId', 'kjv');
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    const input = host.querySelector<HTMLInputElement>('input[type="search"]');
    expect(input?.getAttribute('aria-label')).toBe('Search Bible translations');

    fixture.componentInstance.search.set('zzz-no-such-translation');
    fixture.detectChanges();

    const empty = host.querySelector<HTMLElement>('.empty-msg');
    expect(empty?.getAttribute('role')).toBe('status');
    expect(empty?.textContent).toContain('zzz-no-such-translation');

    const clearBtn = host.querySelector<HTMLButtonElement>('button.clear-search-btn');
    expect(clearBtn?.getAttribute('aria-label')).toBe('Clear search');
    clearBtn?.click();
    fixture.detectChanges();

    expect(fixture.componentInstance.search()).toBe('');
    expect(host.querySelector('.empty-msg')).toBeNull();
  });
});
