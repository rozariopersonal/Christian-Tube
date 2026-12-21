import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { CaSelectComponent } from './ca-select.component';

describe('CaSelectComponent keyboard navigation', () => {
  function createSelect() {
    TestBed.configureTestingModule({ imports: [CaSelectComponent] });
    const fixture = TestBed.createComponent(CaSelectComponent);
    fixture.componentRef.setInput('label', 'Translation');
    fixture.componentRef.setInput('value', 'kjv');
    fixture.componentRef.setInput('options', [
      { value: 'kjv', label: 'King James', icon: 'book', subtitle: 'English' },
      { value: 'niv', label: 'New International', disabled: true },
      { value: 'asv', label: 'American Standard' },
    ]);
    fixture.detectChanges();
    return fixture;
  }

  afterEach(() => TestBed.resetTestingModule());

  it('focuses the selected option, skips disabled options, and restores focus on Escape', async () => {
    const fixture = createSelect();
    const root = fixture.nativeElement as HTMLElement;
    const trigger = root.querySelector('button[role="combobox"]') as HTMLButtonElement;
    const key = (element: HTMLElement, value: string) => element.dispatchEvent(
      new KeyboardEvent('keydown', { key: value, bubbles: true, cancelable: true }),
    );
    trigger.focus();
    key(trigger, 'ArrowDown');
    fixture.detectChanges();
    await Promise.resolve();
    expect(document.activeElement?.textContent).toContain('King James');
    key(document.activeElement as HTMLElement, 'ArrowDown');
    expect(document.activeElement?.textContent).toContain('American Standard');
    key(document.activeElement as HTMLElement, 'Home');
    expect(document.activeElement?.textContent).toContain('King James');
    key(document.activeElement as HTMLElement, 'End');
    expect(document.activeElement?.textContent).toContain('American Standard');
    key(document.activeElement as HTMLElement, 'Escape');
    fixture.detectChanges();
    expect(document.activeElement).toBe(trigger);
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
  });

  it('emits the chosen value and closes the list', () => {
    const fixture = createSelect();
    const selected = vi.fn();
    fixture.componentInstance.valueChange.subscribe(selected);
    const root = fixture.nativeElement as HTMLElement;
    (root.querySelector('button[role="combobox"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    const options = root.querySelectorAll<HTMLButtonElement>('[role="option"]');
    options[1].click();
    expect(selected).not.toHaveBeenCalled();
    options[2].click();
    fixture.detectChanges();
    expect(selected).toHaveBeenCalledWith('asv');
    expect(root.querySelector('[role="listbox"]')).toBeNull();
  });
});
