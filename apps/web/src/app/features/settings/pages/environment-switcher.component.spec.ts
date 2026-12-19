import { ComponentFixture, TestBed } from '@angular/core/testing';
import { EnvironmentSwitchService } from '../../../core/config/environment-switch.service';
import { EnvironmentSwitcherComponent } from './environment-switcher.component';

describe('EnvironmentSwitcherComponent', () => {
  let fixture: ComponentFixture<EnvironmentSwitcherComponent>;
  const switcher = { current: 'alpha', switchTo: vi.fn() };

  beforeEach(() => {
    switcher.switchTo.mockReset();
    TestBed.configureTestingModule({
      imports: [EnvironmentSwitcherComponent],
      providers: [{ provide: EnvironmentSwitchService, useValue: switcher }],
    });
    fixture = TestBed.createComponent(EnvironmentSwitcherComponent);
    Object.defineProperty(fixture.componentInstance, 'enabled', { value: true });
    fixture.detectChanges();
  });

  it('marks the current environment and asks before switching', () => {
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
});
