import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CaAvatarComponent } from './ca-avatar.component';
import { CaBadgeComponent } from './ca-badge.component';
import { CaDividerComponent } from './ca-divider.component';
import { CaImageComponent } from './ca-image.component';

describe('CaAvatarComponent', () => {
  let fixture: ComponentFixture<CaAvatarComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CaAvatarComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(CaAvatarComponent);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('renders fallback initial when no imageUrl is provided and icon when name is empty', () => {
    fixture.componentRef.setInput('name', '  grace Church');
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.avatar-initial')?.textContent?.trim()).toBe('G');
    expect(el.querySelector('.ca-avatar')?.getAttribute('aria-label')).toBe('grace Church');

    fixture.componentRef.setInput('name', '   ');
    fixture.detectChanges();
    expect(el.querySelector('.avatar-fallback-icon')?.textContent?.trim()).toBe('person');
    expect(el.querySelector('.ca-avatar')?.getAttribute('aria-label')).toBeNull();
  });

  it('falls back on image error and resets when imageUrl changes', () => {
    fixture.componentRef.setInput('name', 'Grace');
    fixture.componentRef.setInput('imageUrl', 'broken.png');
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    el.querySelector('img')!.dispatchEvent(new Event('error'));
    fixture.detectChanges();
    expect(el.querySelector('.avatar-initial')?.textContent?.trim()).toBe('G');

    fixture.componentRef.setInput('imageUrl', 'recovered.png');
    fixture.detectChanges();
    const img = el.querySelector('img')!;
    expect(img.getAttribute('src')).toBe('recovered.png');
    expect(img.classList.contains('is-loaded')).toBe(false);
    expect(el.querySelector('.avatar-initial')?.textContent?.trim()).toBe('G');
    img.dispatchEvent(new Event('load'));
    fixture.detectChanges();
    expect(img.classList.contains('is-loaded')).toBe(true);
    expect(el.querySelector('.avatar-initial')).toBeNull();
  });

  it('supports click, Enter, and Space activation when clickable', () => {
    fixture.componentRef.setInput('name', 'Grace');
    fixture.componentRef.setInput('clickable', true);
    fixture.detectChanges();

    const avatar = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('.ca-avatar')!;
    expect(avatar.getAttribute('role')).toBe('button');
    expect(avatar.getAttribute('tabindex')).toBe('0');

    let clicks = 0;
    fixture.componentInstance.clicked.subscribe(() => clicks++);

    avatar.click();
    avatar.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    avatar.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true }));
    expect(clicks).toBe(3);
  });
});

describe('CaBadgeComponent', () => {
  let fixture: ComponentFixture<CaBadgeComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CaBadgeComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(CaBadgeComponent);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('renders live pulse dot and duration/accent variants', () => {
    fixture.componentRef.setInput('label', 'Live');
    fixture.componentRef.setInput('variant', 'live');
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.ca-badge')?.classList.contains('variant-live')).toBe(true);
    expect(el.querySelector('.badge-icon.pulse')?.textContent?.trim()).toBe('sensors');
    fixture.componentRef.setInput('leadingDot', true);
    fixture.detectChanges();
    expect(el.querySelector('.badge-dot.pulse')).not.toBeNull();
    fixture.componentRef.setInput('leadingDot', false);

    fixture.componentRef.setInput('variant', 'accent');
    fixture.componentRef.setInput('label', 'New');
    fixture.detectChanges();
    expect(el.querySelector('.ca-badge')?.classList.contains('variant-accent')).toBe(true);
    expect(el.querySelector('.badge-dot')).toBeNull();
  });
});

describe('CaDividerComponent', () => {
  let fixture: ComponentFixture<CaDividerComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CaDividerComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(CaDividerComponent);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('renders horizontal, vertical, and labeled separators with proper semantics', () => {
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('hr.ca-divider-horizontal')).not.toBeNull();

    fixture.componentRef.setInput('label', 'OR');
    fixture.detectChanges();
    const labeled = el.querySelector('.ca-divider-labeled');
    expect(labeled?.getAttribute('role')).toBe('separator');
    expect(labeled?.textContent?.trim()).toBe('OR');

    fixture.componentRef.setInput('orientation', 'vertical');
    fixture.detectChanges();
    const vertical = el.querySelector('.ca-divider-vertical');
    expect(vertical?.getAttribute('role')).toBe('separator');
    expect(vertical?.getAttribute('aria-orientation')).toBe('vertical');
  });
});

describe('CaImageComponent', () => {
  let fixture: ComponentFixture<CaImageComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CaImageComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(CaImageComponent);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('applies light-on-dark fallback class when fallbackSeed is set and resets on src change', () => {
    fixture.componentRef.setInput('fallbackSeed', 'book-42');
    fixture.componentRef.setInput('alt', 'Gospel Book');
    fixture.componentRef.setInput('src', 'missing.jpg');
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    el.querySelector('img')!.dispatchEvent(new Event('error'));
    fixture.detectChanges();
    const fallback = el.querySelector('.ca-image-fallback.has-seed-bg');
    expect(fallback).not.toBeNull();
    expect(fallback?.getAttribute('role')).toBe('img');
    expect(fallback?.getAttribute('aria-label')).toBe('Gospel Book');

    fixture.componentRef.setInput('src', 'valid.jpg');
    fixture.detectChanges();
    const img = el.querySelector('img')!;
    expect(img.getAttribute('src')).toBe('valid.jpg');
    expect(img.classList.contains('is-loaded')).toBe(false);
    img.dispatchEvent(new Event('load'));
    fixture.detectChanges();
    expect(img.classList.contains('is-loaded')).toBe(true);
  });
});
