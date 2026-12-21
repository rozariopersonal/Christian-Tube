import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { BibleReaderNavComponent } from './bible-reader-nav.component';

describe('BibleReaderNavComponent', () => {
  it('emits previous, next, and openPicker events when enabled', () => {
    const fixture = TestBed.createComponent(BibleReaderNavComponent);
    fixture.componentRef.setInput('bookName', 'John');
    fixture.componentRef.setInput('chapter', 3);
    fixture.componentRef.setInput('versionLabel', 'KJV');
    fixture.componentRef.setInput('verseCount', 36);
    fixture.detectChanges();

    const prevSpy = vi.fn();
    const nextSpy = vi.fn();
    const pickerSpy = vi.fn();
    fixture.componentInstance.previous.subscribe(prevSpy);
    fixture.componentInstance.next.subscribe(nextSpy);
    fixture.componentInstance.openPicker.subscribe(pickerSpy);

    const host = fixture.nativeElement as HTMLElement;
    host.querySelector<HTMLButtonElement>('button[aria-label="Previous chapter"]')?.click();
    host.querySelector<HTMLButtonElement>('button[aria-label="Next chapter"]')?.click();
    host.querySelector<HTMLButtonElement>('.center-meta')?.click();

    expect(prevSpy).toHaveBeenCalledTimes(1);
    expect(nextSpy).toHaveBeenCalledTimes(1);
    expect(pickerSpy).toHaveBeenCalledTimes(1);
    expect(host.querySelector('.ch-sub')?.textContent).toContain('KJV · 36 verses');
  });

  it('disables navigation buttons when boundaries are reached or while loading', () => {
    const fixture = TestBed.createComponent(BibleReaderNavComponent);
    fixture.componentRef.setInput('bookName', 'Genesis');
    fixture.componentRef.setInput('chapter', 1);
    fixture.componentRef.setInput('versionLabel', 'KJV');
    fixture.componentRef.setInput('verseCount', 31);
    fixture.componentRef.setInput('canPrev', false);
    fixture.componentRef.setInput('canNext', true);
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    const prevBtn = host.querySelector<HTMLButtonElement>('button[aria-label="Previous chapter"]');
    const nextBtn = host.querySelector<HTMLButtonElement>('button[aria-label="Next chapter"]');
    expect(prevBtn?.disabled).toBe(true);
    expect(nextBtn?.disabled).toBe(false);

    fixture.componentRef.setInput('loading', true);
    fixture.detectChanges();
    expect(nextBtn?.disabled).toBe(true);
    expect(host.querySelector('.ch-sub')?.textContent).toContain('Loading chapter...');
  });
});
