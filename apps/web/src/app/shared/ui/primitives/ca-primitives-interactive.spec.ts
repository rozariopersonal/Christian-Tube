import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CaButtonComponent } from './ca-button.component';
import { CaCardComponent } from './ca-card.component';
import { CaChipComponent } from './ca-chip.component';
import { CaFabComponent } from './ca-fab.component';
import { CaIconButtonComponent } from './ca-icon-button.component';

describe('CaButtonComponent', () => {
  let fixture: ComponentFixture<CaButtonComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [CaButtonComponent] }).compileComponents();
    fixture = TestBed.createComponent(CaButtonComponent);
    fixture.componentRef.setInput('label', 'Save');
    fixture.detectChanges();
  });

  afterEach(() => TestBed.resetTestingModule());

  it('emits clicked when enabled and blocks when loading or disabled', () => {
    const btn = (fixture.nativeElement as HTMLElement).querySelector('button')!;
    let clicks = 0;
    fixture.componentInstance.clicked.subscribe(() => clicks++);

    btn.click();
    expect(clicks).toBe(1);

    fixture.componentRef.setInput('loading', true);
    fixture.detectChanges();
    expect(btn.disabled).toBe(true);
    expect(btn.getAttribute('aria-busy')).toBe('true');
    btn.click();
    expect(clicks).toBe(1);
  });
});

describe('CaCardComponent', () => {
  let fixture: ComponentFixture<CaCardComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [CaCardComponent] }).compileComponents();
    fixture = TestBed.createComponent(CaCardComponent);
    fixture.componentRef.setInput('interactive', true);
    fixture.detectChanges();
  });

  afterEach(() => TestBed.resetTestingModule());

  it('exposes button semantics, aria-pressed when selected, and aria-disabled when disabled', () => {
    const card = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('.ca-card')!;
    expect(card.getAttribute('role')).toBe('button');
    expect(card.getAttribute('tabindex')).toBe('0');

    fixture.componentRef.setInput('selected', true);
    fixture.detectChanges();
    expect(card.getAttribute('aria-pressed')).toBe('true');

    fixture.componentRef.setInput('disabled', true);
    fixture.detectChanges();
    expect(card.getAttribute('tabindex')).toBeNull();
    expect(card.getAttribute('aria-disabled')).toBe('true');

    let clicks = 0;
    fixture.componentInstance.clicked.subscribe(() => clicks++);
    card.click();
    expect(clicks).toBe(0);
  });
});

describe('CaChipComponent', () => {
  let fixture: ComponentFixture<CaChipComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [CaChipComponent] }).compileComponents();
    fixture = TestBed.createComponent(CaChipComponent);
    fixture.componentRef.setInput('label', 'Sermons');
    fixture.detectChanges();
  });

  afterEach(() => TestBed.resetTestingModule());

  it('handles selected state and remove action separately', () => {
    fixture.componentRef.setInput('selected', true);
    fixture.componentRef.setInput('removable', true);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const main = el.querySelector<HTMLButtonElement>('.chip-main')!;
    const remove = el.querySelector<HTMLButtonElement>('.chip-remove')!;
    expect(main.getAttribute('aria-pressed')).toBe('true');
    expect(remove.getAttribute('aria-label')).toBe('Remove Sermons');

    let clicks = 0;
    let removes = 0;
    fixture.componentInstance.clicked.subscribe(() => clicks++);
    fixture.componentInstance.removed.subscribe(() => removes++);

    remove.click();
    expect(removes).toBe(1);
    expect(clicks).toBe(0);
  });
});

describe('CaFabComponent', () => {
  let fixture: ComponentFixture<CaFabComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [CaFabComponent] }).compileComponents();
    fixture = TestBed.createComponent(CaFabComponent);
    fixture.componentRef.setInput('icon', 'add');
    fixture.componentRef.setInput('tooltip', 'Create');
    fixture.detectChanges();
  });

  afterEach(() => TestBed.resetTestingModule());

  it('respects disabled state and emits clicked when enabled', () => {
    const btn = (fixture.nativeElement as HTMLElement).querySelector('button')!;
    let clicks = 0;
    fixture.componentInstance.clicked.subscribe(() => clicks++);

    btn.click();
    expect(clicks).toBe(1);

    fixture.componentRef.setInput('disabled', true);
    fixture.detectChanges();
    expect(btn.disabled).toBe(true);
    expect(btn.getAttribute('aria-disabled')).toBe('true');
    btn.click();
    expect(clicks).toBe(1);
  });
});

describe('CaIconButtonComponent', () => {
  let fixture: ComponentFixture<CaIconButtonComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [CaIconButtonComponent] }).compileComponents();
    fixture = TestBed.createComponent(CaIconButtonComponent);
    fixture.componentRef.setInput('icon', 'favorite');
    fixture.componentRef.setInput('label', 'Like');
    fixture.detectChanges();
  });

  afterEach(() => TestBed.resetTestingModule());

  it('caps badge count at 99+ and exposes aria-pressed when selected', () => {
    fixture.componentRef.setInput('selected', true);
    fixture.componentRef.setInput('badgeCount', 120);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const btn = el.querySelector('button')!;
    expect(btn.getAttribute('aria-pressed')).toBe('true');
    expect(el.querySelector('.badge-count')?.textContent?.trim()).toBe('99+');
  });
});
