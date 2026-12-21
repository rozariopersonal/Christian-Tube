import { TestBed } from '@angular/core/testing';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  BibleVersionInfo,
  getVersionAttributionNotice,
} from '../models/bible.model';
import { BibleCopyrightFooterComponent } from './bible-copyright-footer.component';

const kjv: BibleVersionInfo = {
  id: 'kjv',
  label: 'KJV',
  fullName: 'King James Version',
  language: 'English',
  description: 'The historic and revered 1611 English Bible.',
  license: 'Public Domain',
  copyrightHolder: 'Public Domain (Crown rights in UK only)',
  attributionText: 'King James Version 1611 Authorized Version. In the Public Domain.',
  sourceUrl: 'https://ebible.org/kjv/',
};

describe('BibleCopyrightFooterComponent', () => {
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

  it('computes attribution notice fallback order cleanly', () => {
    expect(getVersionAttributionNotice(kjv)).toBe(kjv.attributionText);
    expect(
      getVersionAttributionNotice({
        id: 'tam_tcv',
        label: 'TCV',
        fullName: 'Tamil Contemporary Version',
        language: 'Tamil',
        license: 'Biblica License',
      }),
    ).toBe('Tamil Contemporary Version (Biblica License)');
    expect(
      getVersionAttributionNotice({
        id: 'custom',
        label: 'CUST',
        fullName: 'Custom Translation',
        language: 'English',
      }),
    ).toBe('Custom Translation');
  });

  it('renders the attribution pill and opens/closes the detail sheet', () => {
    const fixture = TestBed.createComponent(BibleCopyrightFooterComponent);
    fixture.componentRef.setInput('version', kjv);
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    const pill = host.querySelector<HTMLButtonElement>('.copyright-pill');
    expect(pill).toBeTruthy();
    expect(pill?.getAttribute('aria-haspopup')).toBe('dialog');
    expect(pill?.getAttribute('aria-expanded')).toBe('false');
    expect(pill?.textContent).toContain(kjv.attributionText);
    expect(host.querySelector('app-modal-sheet')).toBeNull();

    pill?.click();
    fixture.detectChanges();

    expect(pill?.getAttribute('aria-expanded')).toBe('true');

    const sheet = host.querySelector('app-modal-sheet');
    expect(sheet).toBeTruthy();
    expect(sheet?.textContent).toContain('Public Domain');
    expect(sheet?.textContent).toContain(kjv.description);
    expect(sheet?.textContent).toContain(kjv.copyrightHolder);

    const sourceLink = sheet?.querySelector<HTMLAnchorElement>('a.meta-link');
    expect(sourceLink?.getAttribute('href')).toBe(kjv.sourceUrl);
    expect(sourceLink?.getAttribute('rel')).toBe('noopener noreferrer');

    sheet?.querySelector<HTMLButtonElement>('.close-btn')?.click();
    fixture.detectChanges();
    expect(host.querySelector('app-modal-sheet')).toBeNull();
  });
});
