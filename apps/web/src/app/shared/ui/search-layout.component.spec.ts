import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { SearchLayoutComponent } from './search-layout.component';

@Component({
  imports: [SearchLayoutComponent],
  template: `
    <app-search-layout
      label="Search test" [docked]="docked()" [value]="draft()"
      [inlineSubmitIcon]="inlineSubmitIcon()" [autofocus]="autofocus()"
      (valueChange)="draft.set($event)" (submitted)="docked.set(!!draft().trim())"
      (cleared)="docked.set(false)"
    >
      <button search-controls type="button">Filter</button>
      <article>Results or tips</article>
    </app-search-layout>
  `,
})
class SearchLayoutHost {
  readonly docked = signal(false);
  readonly draft = signal('');
  readonly inlineSubmitIcon = signal(false);
  readonly autofocus = signal<boolean | undefined>(undefined);
}

describe('SearchLayoutComponent', () => {
  it('docks on accepted submission without replacing input, focus, or projected content', async () => {
    const fixture = TestBed.createComponent(SearchLayoutHost);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const layout = root.querySelector('app-search-layout')!;
    const input = root.querySelector('input')!;
    const filter = root.querySelector('[search-controls]')!;
    const body = root.querySelector('article')!;
    input.focus();
    expect(document.activeElement).toBe(input);
    expect(layout.classList.contains('is-docked')).toBe(false);

    input.value = 'grace';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
    expect(layout.classList.contains('is-docked')).toBe(false);
    root.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    fixture.detectChanges();
    expect(layout.classList.contains('is-docked')).toBe(true);
    expect(root.querySelector('input')).toBe(input);
    expect(root.querySelector('[search-controls]')).toBe(filter);
    expect(root.querySelector('article')).toBe(body);
    expect(document.activeElement).toBe(input);

    root.querySelector<HTMLButtonElement>('[aria-label="Clear search"]')!.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(layout.classList.contains('is-docked')).toBe(false);
    expect(root.querySelector('input')).toBe(input);
    expect(document.activeElement).toBe(input);
  });

  it('focuses the idle field on compact screens without adding a separate Search button', async () => {
    vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({ matches: true }));
    const fixture = TestBed.createComponent(SearchLayoutHost);
    try {
      fixture.detectChanges();
      await fixture.whenStable();
      const root = fixture.nativeElement as HTMLElement;
      const input = root.querySelector('input');
      expect(document.activeElement).toBe(input);
      expect(root.querySelector('form app-search-input button[type="submit"]')).not.toBeNull();
      expect(root.querySelector('form .search-ico')).toBeNull();
    } finally {
      fixture.destroy();
      vi.unstubAllGlobals();
    }
  });

  it('docks temporarily when the touch keyboard shrinks the visual viewport', async () => {
    const previous = Object.getOwnPropertyDescriptor(window, 'visualViewport');
    const viewport = new EventTarget() as EventTarget & { height: number; scale: number };
    viewport.height = window.innerHeight;
    viewport.scale = 1;
    Object.defineProperty(window, 'visualViewport', { value: viewport, configurable: true });
    const fixture = TestBed.createComponent(SearchLayoutHost);
    try {
      fixture.detectChanges();
      await fixture.whenStable();
      const layout = fixture.nativeElement.querySelector('app-search-layout') as HTMLElement;
      viewport.height -= 240;
      viewport.dispatchEvent(new Event('resize'));
      fixture.detectChanges();
      expect(layout.classList.contains('keyboard-open')).toBe(true);
      expect(layout.classList.contains('is-docked')).toBe(false);

      viewport.scale = 2;
      viewport.dispatchEvent(new Event('resize'));
      fixture.detectChanges();
      expect(layout.classList.contains('keyboard-open')).toBe(false);
    } finally {
      fixture.destroy();
      if (previous) Object.defineProperty(window, 'visualViewport', previous);
      else Reflect.deleteProperty(window, 'visualViewport');
    }
  });

  it('passes inlineSubmitIcon through to app-search-input and honors explicit autofocus when docked', async () => {
    const fixture = TestBed.createComponent(SearchLayoutHost);
    fixture.componentInstance.docked.set(true);
    fixture.componentInstance.inlineSubmitIcon.set(true);
    fixture.componentInstance.autofocus.set(true);
    fixture.detectChanges();
    await fixture.whenStable();

    const root = fixture.nativeElement as HTMLElement;
    const submitBtn = root.querySelector<HTMLButtonElement>('form app-search-input button[type="submit"]');
    expect(submitBtn?.classList.contains('inline-submit-icon')).toBe(true);
    expect(submitBtn?.getAttribute('aria-label')).toBe('Search');
    expect(root.querySelector('form .search-ico')).toBeNull();
    expect(document.activeElement).toBe(root.querySelector('input'));
  });
});
