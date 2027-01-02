import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { CaSearchBarComponent, CaSearchSuggestion } from './ca-search-bar.component';
import { CaSegmentedControlComponent } from './ca-segmented-control.component';
import { CaSelectComponent } from './ca-select.component';
import { CaSliderComponent } from './ca-slider.component';
import { CaTextFieldComponent } from './ca-text-field.component';

@Component({
  imports: [
    CaSearchBarComponent,
    CaSegmentedControlComponent,
    CaSelectComponent,
    CaSliderComponent,
    CaTextFieldComponent,
  ],
  template: `
    <ca-search-bar
      placeholder="Search sermons"
      [value]="query()"
      [suggestions]="suggestions"
      (valueChange)="query.set($event)"
    />
    <ca-segmented-control
      ariaLabel="Layout mode"
      [segments]="segments"
      [value]="segment()"
      (valueChange)="segment.set($event)"
    />
    <ca-select
      label="Language"
      [options]="options"
      [value]="lang()"
      [errorText]="selectError()"
      (valueChange)="lang.set($event)"
    />
    <ca-slider
      label="Font size"
      unit="px"
      [min]="12"
      [max]="24"
      [value]="fontSize()"
      (valueChange)="fontSize.set($event)"
    />
    <ca-text-field
      label="Email"
      [value]="email()"
      [helperText]="helper()"
      [errorText]="emailError()"
      (valueChange)="email.set($event)"
    />
    <ca-text-field
      label="Name"
      labelStyle="floating"
      [required]="true"
      [value]="name()"
      (valueChange)="name.set($event)"
    />
  `,
})
class InputsParityHost {
  readonly query = signal('');
  readonly suggestions: CaSearchSuggestion[] = [
    { id: '1', label: 'Grace' },
    { id: '2', label: 'Faith' },
  ];
  readonly segments = [
    { value: 'grid', label: 'Grid' },
    { value: 'list', label: 'List' },
    { value: 'compact', label: 'Compact' },
  ];
  readonly segment = signal('grid');
  readonly options = [
    { value: 'en', label: 'English' },
    { value: 'ta', label: 'Tamil' },
  ];
  readonly lang = signal<string | undefined>('en');
  readonly selectError = signal<string | undefined>(undefined);
  readonly fontSize = signal(16);
  readonly email = signal('');
  readonly name = signal('');
  readonly helper = signal<string | undefined>('Used for sync');
  readonly emailError = signal<string | undefined>(undefined);
}

describe('inputs parity & a11y', () => {
  function render() {
    const fixture = TestBed.createComponent(InputsParityHost);
    fixture.detectChanges();
    return { fixture, root: fixture.nativeElement as HTMLElement };
  }

  it('links search combobox to its accessible name, listbox, and active option', () => {
    const { fixture, root } = render();
    const input = root.querySelector<HTMLInputElement>('ca-search-bar input[role="combobox"]')!;
    expect(input.getAttribute('aria-label')).toBe('Search sermons');
    expect(input.getAttribute('aria-autocomplete')).toBe('list');
    expect(input.getAttribute('aria-controls')).toBeNull();

    input.dispatchEvent(new FocusEvent('focus'));
    fixture.detectChanges();
    const listbox = root.querySelector<HTMLElement>('ca-search-bar [role="listbox"]')!;
    expect(input.getAttribute('aria-controls')).toBe(listbox.id);

    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    fixture.detectChanges();
    const firstOpt = listbox.querySelector<HTMLElement>('[role="option"]')!;
    expect(input.getAttribute('aria-activedescendant')).toBe(firstOpt.id);
  });

  it('supports roving tabindex and Arrow/Home/End keys on segmented control', () => {
    const { fixture, root } = render();
    const group = root.querySelector<HTMLElement>('ca-segmented-control [role="radiogroup"]')!;
    expect(group.getAttribute('aria-label')).toBe('Layout mode');

    const [grid, list, compact] = Array.from(group.querySelectorAll<HTMLButtonElement>('[role="radio"]'));
    expect(grid.tabIndex).toBe(0);
    expect(list.tabIndex).toBe(-1);

    grid.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    fixture.detectChanges();
    expect(fixture.componentInstance.segment()).toBe('list');
    expect(list.tabIndex).toBe(0);
    expect(grid.tabIndex).toBe(-1);

    list.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
    fixture.detectChanges();
    expect(fixture.componentInstance.segment()).toBe('compact');

    compact.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
    fixture.detectChanges();
    expect(fixture.componentInstance.segment()).toBe('grid');
  });

  it('wires select label, listbox controls, and error description', () => {
    const { fixture, root } = render();
    const trigger = root.querySelector<HTMLButtonElement>('ca-select [role="combobox"]')!;
    const label = root.querySelector<HTMLElement>('ca-select .select-label')!;
    expect(trigger.getAttribute('aria-haspopup')).toBe('listbox');
    expect(trigger.getAttribute('aria-labelledby')).toBe(label.id);

    trigger.click();
    fixture.detectChanges();
    const menu = root.querySelector<HTMLElement>('ca-select [role="listbox"]')!;
    expect(trigger.getAttribute('aria-controls')).toBe(menu.id);

    fixture.componentInstance.selectError.set('Required');
    fixture.detectChanges();
    const err = root.querySelector<HTMLElement>('ca-select [role="alert"]')!;
    expect(trigger.getAttribute('aria-invalid')).toBe('true');
    expect(trigger.getAttribute('aria-describedby')).toBe(err.id);
  });

  it('exposes label and formatted valuetext on slider', () => {
    const { root } = render();
    const slider = root.querySelector<HTMLInputElement>('ca-slider input[type="range"]')!;
    expect(slider.getAttribute('aria-label')).toBe('Font size');
    expect(slider.getAttribute('aria-valuetext')).toBe('16px');
  });

  it('associates text field helper and error messages via aria-describedby', () => {
    const { fixture, root } = render();
    const input = root.querySelector<HTMLInputElement>('ca-text-field input')!;
    const helper = root.querySelector<HTMLElement>('ca-text-field .meta-helper')!;
    expect(input.getAttribute('aria-describedby')).toBe(helper.id);

    fixture.componentInstance.emailError.set('Invalid email');
    fixture.detectChanges();
    const err = root.querySelector<HTMLElement>('ca-text-field [role="alert"]')!;
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(input.getAttribute('aria-describedby')).toBe(err.id);
  });

  it('supports keyboard ArrowDown/Escape navigation and focus return on ca-select', async () => {
    const { fixture, root } = render();
    const trigger = root.querySelector<HTMLButtonElement>('ca-select [role="combobox"]')!;
    trigger.focus();

    trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    fixture.detectChanges();
    await Promise.resolve();
    const menu = root.querySelector<HTMLElement>('ca-select [role="listbox"]')!;
    expect(menu).toBeTruthy();

    const options = Array.from(menu.querySelectorAll<HTMLButtonElement>('[role="option"]'));
    expect(document.activeElement).toBe(options[0]);

    options[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    expect(document.activeElement).toBe(options[1]);

    options[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    expect(root.querySelector('ca-select [role="listbox"]')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it('restores focus to search input when cleared via clear button', () => {
    const { fixture, root } = render();
    fixture.componentInstance.query.set('grace');
    fixture.detectChanges();
    const input = root.querySelector<HTMLInputElement>('ca-search-bar input[role="combobox"]')!;
    const clearBtn = root.querySelector<HTMLButtonElement>('ca-search-bar button[aria-label="Clear search"]')!;
    clearBtn.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.query()).toBe('');
    expect(document.activeElement).toBe(input);
  });
});
