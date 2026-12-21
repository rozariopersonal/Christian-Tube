import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { ReleaseDataService } from '../../../core/api/release-data.service';
import { BibleCompareSheetComponent } from './bible-compare-sheet.component';

const flush = () => new Promise((r) => setTimeout(r, 0));

describe('BibleCompareSheetComponent', () => {
  beforeAll(() => {
    HTMLDialogElement.prototype.showModal ??= function () {
      this.setAttribute('open', '');
    };
    HTMLDialogElement.prototype.close ??= function () {
      this.removeAttribute('open');
    };
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  const setup = async (getJson: ReturnType<typeof vi.fn>) => {
    await TestBed.configureTestingModule({
      imports: [BibleCompareSheetComponent],
      providers: [{ provide: ReleaseDataService, useValue: { getJson } }],
    }).compileComponents();

    const fixture: ComponentFixture<BibleCompareSheetComponent> = TestBed.createComponent(
      BibleCompareSheetComponent,
    );
    fixture.componentRef.setInput('bookNumber', 43);
    fixture.componentRef.setInput('chapter', 3);
    fixture.componentRef.setInput('verse', 16);
    fixture.componentRef.setInput('referenceLabel', 'John 3:16');
    fixture.detectChanges();
    await flush();
    fixture.detectChanges();
    return fixture;
  };

  it('shows error state when all translations fail and recovers on retry', async () => {
    let shouldFail = true;
    const getJson = vi.fn().mockImplementation(async (path: string) => {
      if (shouldFail) throw new Error('network down');
      if (path.startsWith('bibles/kjv/')) {
        return [{ verse: 16, text: 'For God so loved the world' }];
      }
      throw new Error('missing');
    });

    const fixture = await setup(getJson);
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Unable to load translations right now.');

    shouldFail = false;
    (el.querySelector('.retry-btn') as HTMLButtonElement).click();
    await flush();
    fixture.detectChanges();

    expect(el.textContent).toContain('KJV');
    expect(el.textContent).toContain('For God so loved the world');
    expect(el.textContent).toContain('Showing 1 of 7 translations.');
  });

  it('copies a compared translation verse to clipboard', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    const getJson = vi.fn().mockImplementation(async (path: string) => {
      if (path.startsWith('bibles/kjv/')) {
        return [{ verse: 16, text: 'For God so loved the world' }];
      }
      return [];
    });

    const fixture = await setup(getJson);
    const copyBtn = (fixture.nativeElement as HTMLElement).querySelector(
      '.copy-btn',
    ) as HTMLButtonElement;
    copyBtn.click();
    expect(writeText).toHaveBeenCalledWith('John 3:16 (KJV): For God so loved the world');
  });
});
