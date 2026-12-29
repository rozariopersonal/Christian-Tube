import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ReleaseDataService } from '../../../core/api/release-data.service';
import { BibleVersionSelectionService } from '../../../core/services/bible-version-selection.service';
import { OnlineBibleService } from '../../bible/services/online-bible.service';
import { ScriptureVerseSheetComponent } from './scripture-verse-sheet.component';

describe('ScriptureVerseSheetComponent', () => {
  let fixture: ComponentFixture<ScriptureVerseSheetComponent>;
  let getJson: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    if (!HTMLDialogElement.prototype.showModal) {
      HTMLDialogElement.prototype.showModal = function () {
        this.setAttribute('open', '');
      };
    }
    if (!HTMLDialogElement.prototype.close) {
      HTMLDialogElement.prototype.close = function () {
        this.removeAttribute('open');
      };
    }
    getJson = vi.fn().mockRejectedValue(new Error('Network error'));

    await TestBed.configureTestingModule({
      imports: [ScriptureVerseSheetComponent],
      providers: [
        provideRouter([]),
        { provide: ReleaseDataService, useValue: { getJson } },
        {
          provide: BibleVersionSelectionService,
          useValue: {
            getPrimaryVersion: () => 'nasb',
            selectedVersionsSignal: () => signal(['nasb']),
          },
        },
        { provide: OnlineBibleService, useValue: { isOnlineVersion: () => false, fetchChapter: vi.fn() } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(ScriptureVerseSheetComponent);
    fixture.componentRef.setInput('ref', {
      bookNumber: 43,
      bookName: 'John',
      chapter: 3,
      startVerse: 16,
      raw: 'John 3:16',
    });
    fixture.detectChanges();
    await vi.waitFor(() => expect(fixture.componentInstance.error()).toBeTruthy());
    fixture.detectChanges();
  });

  it('renders menu_book icon in the header next to the reference title', () => {
    const el = fixture.nativeElement as HTMLElement;
    const icon = el.querySelector('.sheet-header h2 .sheet-title-icon');
    expect(icon?.textContent?.trim()).toBe('menu_book');
    expect(el.querySelector('.sheet-header h2')?.textContent).toContain('John 3:16');
  });

  it('renders a Retry button in the error state and reloads verses when clicked', async () => {
    const el = fixture.nativeElement as HTMLElement;
    const retryBtn = el.querySelector<HTMLButtonElement>('.status-box button');
    expect(retryBtn).toBeTruthy();
    expect(retryBtn?.textContent).toContain('Retry');

    getJson.mockResolvedValueOnce([{ verse: 16, text: 'For God so loved the world...' }]);
    retryBtn?.click();
    await vi.waitFor(() => expect(fixture.componentInstance.matchedVerses().length).toBe(1));
    fixture.detectChanges();

    expect(el.querySelector('.verses-box')?.textContent).toContain('For God so loved the world...');
  });
});
