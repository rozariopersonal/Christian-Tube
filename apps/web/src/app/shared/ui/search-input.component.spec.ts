import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { CaSearchBarComponent } from './inputs/ca-search-bar.component';

@Component({
  imports: [FormsModule, CaSearchBarComponent],
  template: `
    <form (ngSubmit)="submissions.push(query())">
      <ca-search-bar
        label="Search Bible"
        placeholder="e.g. John 3:16"
        [value]="query()"
        (valueChange)="query.set($event)"
      />
      <button type="submit">Go</button>
    </form>
  `,
})
class SearchHost {
  readonly query = signal('');
  readonly submissions: string[] = [];
}

describe('CaSearchBarComponent inline & focus parity', () => {
  it('keeps query edits separate from form submission and restores focus after clear', async () => {
    const fixture = TestBed.createComponent(SearchHost);
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    const field = root.querySelector('input')!;
    expect(field.type).toBe('search');
    expect(field.getAttribute('aria-label')).toBe('Search Bible');

    field.value = 'John 3:16';
    field.dispatchEvent(new Event('input', { bubbles: true }));
    await fixture.whenStable();
    expect(fixture.componentInstance.query()).toBe('John 3:16');
    expect(fixture.componentInstance.submissions).toEqual([]);

    root.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    expect(fixture.componentInstance.submissions).toEqual(['John 3:16']);

    root.querySelector<HTMLButtonElement>('button[aria-label="Clear search"]')!.click();
    await fixture.whenStable();
    expect(field.value).toBe('');
    expect(document.activeElement).toBe(field);
    expect(fixture.componentInstance.submissions).toEqual(['John 3:16']);

    field.value = 'Romans 8';
    field.dispatchEvent(new Event('input', { bubbles: true }));
    await fixture.whenStable();
    expect(fixture.componentInstance.query()).toBe('Romans 8');
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await fixture.whenStable();
    expect(fixture.componentInstance.query()).toBe('');
    expect(document.activeElement).toBe(field);
  });

  it('supports icon-only inline submit mode without a leading icon and exposes focus()', async () => {
    const fixture = TestBed.createComponent(CaSearchBarComponent);
    fixture.componentRef.setInput('label', 'Search moments');
    fixture.componentRef.setInput('inlineSubmitIcon', true);
    fixture.componentRef.setInput('value', '');
    fixture.detectChanges();
    await fixture.whenStable();

    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('.search-icon')).toBeNull();
    expect(root.querySelector('.clear-btn')).toBeNull();
    const submit = root.querySelector<HTMLButtonElement>('button[type="submit"]');
    expect(submit?.classList.contains('inline-submit-icon')).toBe(true);
    expect(submit?.getAttribute('aria-label')).toBe('Search');
    expect(submit?.textContent?.trim()).toBe('search');

    fixture.componentRef.setInput('value', 'faith');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(root.querySelector('.clear-btn')).not.toBeNull();

    const input = root.querySelector('input')!;
    input.blur();
    fixture.componentInstance.focus();
    expect(document.activeElement).toBe(input);
  });
});
