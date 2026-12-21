import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { EnvironmentSwitchService } from '../../../core/config/environment-switch.service';
import { EnvironmentSwitcherComponent } from './environment-switcher.component';

describe('EnvironmentSwitcherComponent', () => {
  let fixture: ComponentFixture<EnvironmentSwitcherComponent>;
  const switcher = { current: 'alpha', canSwitch: signal(true), switchTo: vi.fn() };

  beforeEach(() => {
    switcher.switchTo.mockReset();
    switcher.canSwitch.set(true);
    TestBed.configureTestingModule({
      imports: [EnvironmentSwitcherComponent],
      providers: [{ provide: EnvironmentSwitchService, useValue: switcher }],
    });
    fixture = TestBed.createComponent(EnvironmentSwitcherComponent);
    fixture.detectChanges();
  });

  it('marks the current environment and asks before switching', () => {
    expect(fixture.nativeElement.querySelectorAll('ca-chip')).toHaveLength(3);
    const buttons = fixture.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>;
    expect(buttons[0].getAttribute('aria-pressed')).toBe('true');
    buttons[0].click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="alertdialog"]')).toBeNull();
    buttons[1].click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="alertdialog"]').textContent).toContain('beta');
    expect(switcher.switchTo).not.toHaveBeenCalled();
    const cancel = fixture.nativeElement.querySelector('[role="alertdialog"] button') as HTMLButtonElement;
    cancel.click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="alertdialog"]')).toBeNull();
    buttons[2].click();
    fixture.detectChanges();
    const confirm = fixture.nativeElement.querySelector('[role="alertdialog"] button:last-child') as HTMLButtonElement;
    confirm.click();
    expect(switcher.switchTo).toHaveBeenCalledWith('prod');
  });

  it('dismisses confirmation dialog on Escape and links aria-describedby', () => {
    const buttons = fixture.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>;
    buttons[1].click();
    fixture.detectChanges();
    const dialog = fixture.nativeElement.querySelector('[role="alertdialog"]') as HTMLElement;
    expect(dialog.getAttribute('aria-describedby')).toBe('env-switch-desc');
    expect(dialog.querySelector('#env-switch-desc')?.textContent).toContain('beta');
    dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="alertdialog"]')).toBeNull();
  });

  it('hides controls when switching is unavailable', () => {
    switcher.canSwitch.set(false);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('button')).toBeNull();
  });
});
