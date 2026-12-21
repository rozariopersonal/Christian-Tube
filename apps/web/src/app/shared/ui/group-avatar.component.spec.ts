import { ComponentFixture, TestBed } from '@angular/core/testing';
import { GroupAvatarComponent } from './group-avatar.component';

describe('GroupAvatarComponent', () => {
  let fixture: ComponentFixture<GroupAvatarComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [GroupAvatarComponent] }).compileComponents();
    fixture = TestBed.createComponent(GroupAvatarComponent);
    fixture.detectChanges();
  });

  afterEach(() => TestBed.resetTestingModule());

  it('resolves known icons, fallback media kinds, color key, and proportional sizing', () => {
    const el = fixture.nativeElement as HTMLElement;
    const root = el.querySelector<HTMLElement>('.group-avatar')!;
    expect(root.getAttribute('role')).toBe('img');
    expect(root.getAttribute('aria-label')).toBe('Group');
    expect(root.getAttribute('data-color')).toBe('accent');
    expect(el.querySelector('.group-avatar-icon')?.textContent?.trim()).toBe('folder');

    fixture.componentRef.setInput('fallbackMediaKind', 'SONG');
    fixture.detectChanges();
    expect(el.querySelector('.group-avatar-icon')?.textContent?.trim()).toBe('music_note');

    fixture.componentRef.setInput('iconName', 'church');
    fixture.componentRef.setInput('iconColor', 'favourite');
    fixture.componentRef.setInput('label', 'Sunday Sermons');
    fixture.componentRef.setInput('size', 40);
    fixture.detectChanges();
    expect(el.querySelector('.group-avatar-icon')?.textContent?.trim()).toBe('church');
    expect(root.getAttribute('data-color')).toBe('favourite');
    expect(root.getAttribute('aria-label')).toBe('Sunday Sermons');
    expect(root.style.width).toBe('40px');
    expect(root.style.borderRadius).toBe('12px');
    expect(el.querySelector<HTMLElement>('.group-avatar-icon')?.style.fontSize).toBe('22px');
  });
});
