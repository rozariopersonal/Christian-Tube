import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CaListTileComponent } from './ca-list-tile.component';

describe('CaListTileComponent', () => {
  let fixture: ComponentFixture<CaListTileComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CaListTileComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(CaListTileComponent);
    fixture.componentRef.setInput('title', 'Bookmarks');
    fixture.detectChanges();
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('activates interactive tile on click, Enter, and Space', () => {
    const tile = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('.ca-list-tile')!;
    expect(tile.getAttribute('role')).toBe('button');
    expect(tile.getAttribute('tabindex')).toBe('0');

    let clicks = 0;
    fixture.componentInstance.clicked.subscribe(() => clicks++);

    tile.click();
    tile.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    tile.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true }));
    expect(clicks).toBe(3);
  });

  it('removes interactive semantics and ignores activation when disabled', () => {
    fixture.componentRef.setInput('disabled', true);
    fixture.detectChanges();

    const tile = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('.ca-list-tile')!;
    expect(tile.getAttribute('tabindex')).toBeNull();
    expect(tile.getAttribute('aria-disabled')).toBe('true');

    let clicks = 0;
    fixture.componentInstance.clicked.subscribe(() => clicks++);
    tile.click();
    tile.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true }));
    expect(clicks).toBe(0);
  });

  it('exposes aria-pressed when interactive and selected', () => {
    fixture.componentRef.setInput('selected', true);
    fixture.detectChanges();

    const tile = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('.ca-list-tile')!;
    expect(tile.getAttribute('aria-pressed')).toBe('true');
  });
});
