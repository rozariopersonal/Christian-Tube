import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { CaSearchBarComponent } from './ca-search-bar.component';

describe('CaSearchBarComponent interactions', () => {
  afterEach(() => TestBed.resetTestingModule());

  function createSearch() {
    TestBed.configureTestingModule({ imports: [CaSearchBarComponent] });
    const fixture = TestBed.createComponent(CaSearchBarComponent);
    fixture.componentRef.setInput('value', 'grace');
    fixture.componentRef.setInput('suggestions', [
      { id: '1', label: 'Grace', subtitle: 'Topic', icon: 'book' },
      { id: '2', label: 'Faith' },
    ]);
    fixture.detectChanges();
    return fixture;
  }

  it('selects a keyboard suggestion and submits the query when none is active', () => {
    const fixture = createSearch();
    const selected = vi.fn();
    const submitted = vi.fn();
    fixture.componentInstance.suggestionSelected.subscribe(selected);
    fixture.componentInstance.submitted.subscribe(submitted);
    const input = (fixture.nativeElement as HTMLElement).querySelector('input')!;
    const key = (value: string) => input.dispatchEvent(new KeyboardEvent('keydown', {
      key: value, bubbles: true, cancelable: true,
    }));
    input.dispatchEvent(new FocusEvent('focus'));
    key('ArrowDown');
    key('ArrowDown');
    key('ArrowUp');
    key('Enter');
    expect(selected).toHaveBeenCalledWith({ id: '1', label: 'Grace', subtitle: 'Topic', icon: 'book' });
    key('Enter');
    expect(submitted).toHaveBeenCalledWith('grace');
    fixture.detectChanges();
    expect(input.getAttribute('aria-expanded')).toBe('false');
  });

  it('selects by pointer and clears with Escape after closing suggestions', () => {
    const fixture = createSearch();
    const selected = vi.fn();
    const cleared = vi.fn();
    const changed = vi.fn();
    fixture.componentInstance.suggestionSelected.subscribe(selected);
    fixture.componentInstance.cleared.subscribe(cleared);
    fixture.componentInstance.valueChange.subscribe(changed);
    const root = fixture.nativeElement as HTMLElement;
    const input = root.querySelector('input')!;
    input.dispatchEvent(new FocusEvent('focus'));
    fixture.detectChanges();
    root.querySelector('[role="option"]')!.dispatchEvent(new MouseEvent('mousedown', { cancelable: true }));
    expect(selected).toHaveBeenCalled();
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(cleared).toHaveBeenCalled();
    expect(changed).toHaveBeenCalledWith('');
  });
});
