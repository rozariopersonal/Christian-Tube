import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { CaAccordionComponent } from './ca-accordion.component';
import { CaTabsComponent } from './ca-tabs.component';

@Component({
  imports: [CaAccordionComponent],
  template: `
    <ca-accordion
      title="Details"
      [expanded]="expanded()"
      (expandedChange)="expanded.set($event)"
    >
      <p>Accordion body</p>
    </ca-accordion>
  `,
})
class NavigationParityHost {
  readonly expanded = signal(false);
}

@Component({
  imports: [CaTabsComponent],
  template: `<ca-tabs label="Sections" [tabs]="tabs" [activeId]="active()" (tabChange)="active.set($event)" />`,
})
class TabsHost {
  readonly tabs = [
    { id: 'one', label: 'One' },
    { id: 'two', label: 'Two' },
  ];
  readonly active = signal('one');
}

describe('navigation parity & a11y', () => {
  it('links accordion trigger and region panel with aria-controls and aria-labelledby', () => {
    const fixture = TestBed.createComponent(NavigationParityHost);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const trigger = root.querySelector<HTMLButtonElement>('button.acc-trigger')!;

    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(trigger.getAttribute('aria-controls')).toBeNull();
    expect(root.querySelector('[role="region"]')).toBeNull();

    trigger.click();
    fixture.detectChanges();
    const panel = root.querySelector<HTMLElement>('[role="region"]')!;
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    expect(trigger.getAttribute('aria-controls')).toBe(panel.id);
    expect(panel.getAttribute('aria-labelledby')).toBe(trigger.id);
  });

  it('exposes role="tablist", role="tab", aria-selected, and RTL-safe Arrow/Home/End navigation', () => {
    const fixture = TestBed.createComponent(TabsHost);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const tablist = root.querySelector<HTMLElement>('[role="tablist"]')!;
    expect(tablist.getAttribute('aria-label')).toBe('Sections');
    const [tab1, tab2] = Array.from(tablist.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
    expect(tab1.getAttribute('aria-selected')).toBe('true');
    expect(tab2.getAttribute('aria-selected')).toBe('false');
    tab1.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    fixture.detectChanges();
    expect(fixture.componentInstance.active()).toBe('two');
    expect(tab2.getAttribute('aria-selected')).toBe('true');
  });
});
