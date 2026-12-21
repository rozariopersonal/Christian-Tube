import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { CaAccordionComponent } from './ca-accordion.component';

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
});
