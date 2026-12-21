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
});
