import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { CaSwitchComponent } from './inputs/ca-switch.component';
import { CaTabsComponent } from './navigation/ca-tabs.component';
import { CaChipComponent } from './primitives/ca-chip.component';

@Component({
  imports: [CaChipComponent, CaSwitchComponent, CaTabsComponent],
  template: `
    <ca-chip label="Tamil" [selected]="filter()" (clicked)="filter.set(!filter())" />
    <ca-chip label="Hindi" variant="input" [removable]="true"
      (clicked)="mainClicks.set(mainClicks() + 1)" (removed)="removed.set(true)" />
    <ca-chip label="Disabled" [disabled]="true" />
    <ca-switch label="Autoplay" [checked]="autoplay()" (changed)="autoplay.set($event)" />
    <ca-tabs label="Views" [tabs]="tabs" [activeId]="active()" (tabChange)="active.set($event)" />
  `,
})
class SelectionHost {
  readonly filter = signal(false);
  readonly mainClicks = signal(0);
  readonly removed = signal(false);
  readonly autoplay = signal(false);
  readonly active = signal('first');
  readonly tabs = [{ id: 'first', label: 'First' }, { id: 'last', label: 'Last' }];
}

describe('shared selection controls', () => {
  function render() {
    const fixture = TestBed.createComponent(SelectionHost);
    fixture.detectChanges();
    return { fixture, root: fixture.nativeElement as HTMLElement };
  }

  it('uses native buttons, exposes pressed state, and separates removal', () => {
    const { fixture, root } = render();
    const chips = root.querySelectorAll<HTMLButtonElement>('button.chip-main');
    const remove = root.querySelector<HTMLButtonElement>('button.chip-remove')!;
    expect(chips[0].getAttribute('aria-pressed')).toBe('false');
    chips[0].click();
    fixture.detectChanges();
    expect(chips[0].getAttribute('aria-pressed')).toBe('true');
    expect(chips[1].hasAttribute('aria-pressed')).toBe(false);
    expect(chips[2].disabled).toBe(true);
    expect(chips[1].contains(remove)).toBe(false);

    remove.click();
    expect(fixture.componentInstance.removed()).toBe(true);
    expect(fixture.componentInstance.mainClicks()).toBe(0);
  });

  it('updates the switch state through its named control', () => {
    const { fixture, root } = render();
    const toggle = root.querySelector<HTMLButtonElement>('[role="switch"]')!;
    expect(toggle.getAttribute('aria-label')).toBe('Autoplay');
    expect(toggle.getAttribute('aria-checked')).toBe('false');
    toggle.click();
    fixture.detectChanges();
    expect(toggle.getAttribute('aria-checked')).toBe('true');
  });

  it('activates real tabs with arrows and Home/End and keeps one tab stop', () => {
    const { fixture, root } = render();
    const [first, last] = Array.from(root.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
    expect(first.tabIndex).toBe(0);
    expect(last.tabIndex).toBe(-1);
    first.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    fixture.detectChanges();
    expect(last.getAttribute('aria-selected')).toBe('true');
    expect(last.tabIndex).toBe(0);
    expect(first.tabIndex).toBe(-1);

    last.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
    fixture.detectChanges();
    expect(first.getAttribute('aria-selected')).toBe('true');

    first.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
    fixture.detectChanges();
    expect(last.getAttribute('aria-selected')).toBe('true');
  });
});
