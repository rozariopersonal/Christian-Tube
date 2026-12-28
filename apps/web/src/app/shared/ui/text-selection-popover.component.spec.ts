import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HighlightUsageService } from '../services/highlight-usage.service';
import { HIGHLIGHT_PALETTE, contrastColorFor, migrateLegacyWebHex } from './highlight-palette';
import { TextSelectionPopoverComponent } from './text-selection-popover.component';
import {
  applyHighlightRangesToTokens,
  computeInlineToolbarAnchor,
  selectHighlightElement,
} from './text-highlight.util';

describe('TextSelectionPopoverComponent (Consolidated Inline Reader Toolbar)', () => {
  let fixture: ComponentFixture<TextSelectionPopoverComponent>;
  let component: TextSelectionPopoverComponent;
  let usage: HighlightUsageService;

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [TextSelectionPopoverComponent],
    }).compileComponents();

    usage = TestBed.inject(HighlightUsageService);
    usage.resetForTest();
    fixture = TestBed.createComponent(TextSelectionPopoverComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('anchor', {
      top: 200,
      left: 300,
      placement: 'above',
    });
  });

  afterEach(() => {
    localStorage.clear();
    usage.resetForTest();
  });

  it('renders 3 default accent swatches and emits highlight/clear/copy/share/closed', () => {
    const highlighted: string[] = [];
    let cleared = 0;
    let copied = 0;
    let shared = 0;
    let closed = 0;

    component.highlight.subscribe((c) => highlighted.push(c));
    component.clear.subscribe(() => cleared++);
    component.copy.subscribe(() => copied++);
    component.share.subscribe(() => shared++);
    component.closed.subscribe(() => closed++);

    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const swatches = el.querySelectorAll<HTMLButtonElement>('.action-row .swatch-btn');
    expect(swatches.length).toBe(3);
    swatches[0].click();
    // Default top[0] is index 4 (Warm Amber Light)
    expect(highlighted).toEqual([HIGHLIGHT_PALETTE[4].hex]);

    el.querySelector<HTMLButtonElement>('button[aria-label="Clear highlight"]')?.click();
    expect(cleared).toBe(1);

    expect(el.querySelector('button[aria-label="Define"]')).toBeNull();

    el.querySelector<HTMLButtonElement>('button[aria-label="Copy"]')?.click();
    expect(copied).toBe(1);

    el.querySelector<HTMLButtonElement>('button[aria-label="Share"]')?.click();
    expect(shared).toBe(1);

    el.querySelector<HTMLButtonElement>('button[aria-label="Close"]')?.click();
    expect(closed).toBe(1);
  });

  it('renders the docked Bible action sheet with selection context and labeled actions', () => {
    fixture.componentRef.setInput('stacked', true);
    fixture.componentRef.setInput('docked', true);
    fixture.componentRef.setInput('selectedCount', 2);
    fixture.componentRef.setInput('referenceLabel', 'Job 2:7–8');
    fixture.componentRef.setInput('showAskAi', true);
    fixture.componentRef.setInput('showBookmark', true);
    fixture.componentRef.setInput('showNote', true);
    fixture.componentRef.setInput('showStudy', true);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.sel-popover.docked')).toBeTruthy();
    expect(el.querySelector('.dock-heading-copy strong')?.textContent?.trim()).toBe('Selected verses');
    expect(el.querySelector('.dock-heading-copy small')?.textContent?.trim()).toBe('Job 2:7–8');
    expect(el.querySelectorAll('.dock-swatch').length).toBe(HIGHLIGHT_PALETTE.length);
    expect(el.querySelectorAll('.dock-action').length).toBe(6);
    expect(el.querySelector('.dock-action[aria-label="Ask AI"] small')?.textContent?.trim()).toBe('Ask AI');
    expect(el.querySelector('.action-row')).toBeNull();
  });

  it('renders the compact inline floating mobile-style verse bar when floatingSheet is enabled', () => {
    fixture.componentRef.setInput('floatingSheet', true);
    fixture.componentRef.setInput('selectedCount', 1);
    fixture.componentRef.setInput('referenceLabel', 'Micah 7:7');
    fixture.componentRef.setInput('showAskAi', true);
    fixture.componentRef.setInput('showBookmark', true);
    fixture.componentRef.setInput('showNote', true);
    fixture.componentRef.setInput('showStudy', true);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.sel-popover.floating-sheet')).toBeTruthy();
    expect(el.querySelector('.sel-popover.docked')).toBeNull();
    expect(el.querySelector('.dock-handle')).toBeNull();
    expect(el.querySelector('.dock-heading-copy strong')?.textContent?.trim()).toBe('Selected verse');
    expect(el.querySelector('.dock-heading-copy small')?.textContent?.trim()).toBe('Micah 7:7');
    expect(el.querySelector('.dock-close')).toBeTruthy();
    expect(el.querySelectorAll('.dock-action').length).toBe(6);
  });

  it('expands 28 accent-derived swatches (4x7) and collapses on pick', () => {
    const highlighted: string[] = [];
    component.highlight.subscribe((c) => highlighted.push(c));
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.palette-panel')).toBeNull();

    el.querySelector<HTMLButtonElement>('button[aria-label="More colours"]')?.click();
    fixture.detectChanges();

    const panel = el.querySelector('.palette-panel.top');
    expect(panel).toBeTruthy();
    expect(panel?.querySelectorAll('.palette-row').length).toBe(4);
    const allSwatches = panel!.querySelectorAll<HTMLButtonElement>('.swatch-btn');
    expect(allSwatches.length).toBe(28);

    // Pick Deep Teal (index 27)
    allSwatches[27].click();
    fixture.detectChanges();

    expect(highlighted).toEqual([HIGHLIGHT_PALETTE[27].hex]);
    expect(el.querySelector('.palette-panel')).toBeNull();
  });

  it('toggles off highlight when tapping the active swatch (including legacy hex)', () => {
    let cleared = 0;
    component.clear.subscribe(() => cleared++);
    // Legacy yellow hex maps to index 4 (Warm Amber Light)
    fixture.componentRef.setInput('activeColor', '#FEF08A');
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const swatches = el.querySelectorAll<HTMLButtonElement>('.action-row .swatch-btn');
    expect(swatches[0].classList.contains('active')).toBe(true);
    expect(swatches[0].getAttribute('aria-pressed')).toBe('true');
    swatches[0].click();
    expect(cleared).toBe(1);
  });

  it('surfaces most-used swatches from HighlightUsageService', () => {
    usage.record(17); // Violet Purple base
    usage.record(17);
    usage.record(22); // Royal Crimson Deep
    const top = usage.topSwatches(3);
    expect(top.map((s) => s.index)).toEqual([17, 22, 4]);
  });

  it('migrates legacy 4 web hexes and computes contrast color', () => {
    expect(migrateLegacyWebHex('#FEF08A')).toBe(HIGHLIGHT_PALETTE[4].hex);
    expect(migrateLegacyWebHex('#BBF7D0')).toBe(HIGHLIGHT_PALETTE[2].hex);
    expect(migrateLegacyWebHex('#BFDBFE')).toBe(HIGHLIGHT_PALETTE[0].hex);
    expect(migrateLegacyWebHex('#FBCFE8')).toBe(HIGHLIGHT_PALETTE[5].hex);

    // Light shade gets dark text, deep shade gets white text
    expect(contrastColorFor(HIGHLIGHT_PALETTE[4].hex)).toBe('#111827');
    expect(contrastColorFor(HIGHLIGHT_PALETTE[21].hex)).toBe('#FFFFFF');
  });

  it('renders contextual Bible actions (Bookmark, Note, Compare, Cross-Refs, Study) when enabled', () => {
    fixture.componentRef.setInput('showBookmark', true);
    fixture.componentRef.setInput('isBookmarked', true);
    fixture.componentRef.setInput('showNote', true);
    fixture.componentRef.setInput('hasNote', true);
    fixture.componentRef.setInput('showCompare', true);
    fixture.componentRef.setInput('crossRefCount', 4);
    fixture.componentRef.setInput('studyTermCount', 2);

    let bookmarked = 0;
    let noted = 0;
    let compared = 0;
    let crossRefs = 0;
    let studied = 0;

    component.toggleBookmark.subscribe(() => bookmarked++);
    component.openNote.subscribe(() => noted++);
    component.compare.subscribe(() => compared++);
    component.openCrossRefs.subscribe(() => crossRefs++);
    component.openStudy.subscribe(() => studied++);

    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;

    const bmBtn = el.querySelector<HTMLButtonElement>('button[aria-label="Bookmark"]');
    expect(bmBtn?.classList.contains('active')).toBe(true);
    expect(bmBtn?.getAttribute('aria-pressed')).toBe('true');
    bmBtn?.click();
    expect(bookmarked).toBe(1);

    const noteBtn = el.querySelector<HTMLButtonElement>('button[aria-label="Note"]');
    expect(noteBtn?.classList.contains('active')).toBe(true);
    expect(noteBtn?.getAttribute('aria-pressed')).toBe('true');
    noteBtn?.click();
    expect(noted).toBe(1);

    el.querySelector<HTMLButtonElement>('button[aria-label="Compare"]')?.click();
    expect(compared).toBe(1);

    el.querySelector<HTMLButtonElement>('button[aria-label="Cross-Refs"]')?.click();
    expect(crossRefs).toBe(1);

    el.querySelector<HTMLButtonElement>('button[aria-label="Study"]')?.click();
    expect(studied).toBe(1);
  });

  it('keeps Bible swatches separate and exposes cross references without a count', () => {
    const highlighted: string[] = [];
    let cleared = 0;
    let opened = 0;
    component.highlight.subscribe((color) => highlighted.push(color));
    component.clear.subscribe(() => cleared++);
    component.openCrossRefs.subscribe(() => opened++);
    fixture.componentRef.setInput('stacked', true);
    fixture.componentRef.setInput('showCrossRefs', true);
    fixture.componentRef.setInput('activeColor', HIGHLIGHT_PALETTE[0].hex);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const strip = el.querySelector('.swatch-strip')!;
    const swatches = strip.querySelectorAll<HTMLButtonElement>('.strip-swatch');
    expect(strip.firstElementChild?.matches('.swatch-edge[aria-hidden="true"]')).toBe(true);
    expect(strip.lastElementChild?.matches('.swatch-edge[aria-hidden="true"]')).toBe(true);
    expect(swatches.length).toBe(HIGHLIGHT_PALETTE.length);
    expect(el.querySelector('.action-row .swatch-btn')).toBeNull();
    expect(el.querySelector('.expand-btn')).toBeNull();
    const active = Array.from(swatches).find((swatch) => swatch.getAttribute('aria-pressed') === 'true');
    const other = Array.from(swatches).find((swatch) => swatch.getAttribute('aria-pressed') === 'false');
    expect(active).toBeDefined();
    expect(other).toBeDefined();
    active!.click();
    expect(cleared).toBe(1);
    other!.click();
    const otherIndex = Array.from(swatches).indexOf(other!);
    expect(highlighted).toEqual([component.orderedSwatches()[otherIndex].hex]);
    const refs = el.querySelector<HTMLButtonElement>('button[aria-label="Cross-References"]')!;
    expect(refs.textContent).not.toMatch(/\d/);
    refs.click();
    expect(opened).toBe(1);
  });

  it('computeInlineToolbarAnchor flips below when rect.top < 116', () => {
    const above = computeInlineToolbarAnchor({
      top: 260,
      bottom: 290,
      left: 200,
      width: 120,
    });
    expect(above.placement).toBe('above');

    const below = computeInlineToolbarAnchor({
      top: 70,
      bottom: 100,
      left: 200,
      width: 120,
    });
    expect(below.placement).toBe('below');
  });

  it('attaches highlightRange to tokens and selects clicked highlight element', () => {
    const range = {
      id: 'book:b1:0:1-6-11',
      scopeKey: 'book:b1:0',
      line: 1,
      start: 8,
      end: 13,
      text: 'grace',
      color: '#FCE0B1',
      createdAt: '2026-01-01T00:00:00Z',
    };
    const tokens = applyHighlightRangesToTokens(
      [{ text: 'Amazing grace indeed', ref: null }],
      [range],
    );
    const hlToken = tokens.find((t) => !!t.highlightColor);
    expect(hlToken?.text).toBe('grace');
    expect(hlToken?.highlightRange).toEqual(range);

    const mark = document.createElement('mark');
    mark.textContent = 'grace';
    document.body.appendChild(mark);
    const anchor = selectHighlightElement(mark, range);
    expect(anchor.scopeKey).toBe('book:b1:0');
    expect(anchor.start).toBe(8);
    expect(anchor.end).toBe(13);
    expect(anchor.text).toBe('grace');
    expect(window.getSelection()?.toString()).toBe('grace');
    mark.remove();
  });

  it('supports custom selectionUnitLabel, selectionTitle, and showClear in floatingSheet mode', () => {
    fixture.componentRef.setInput('floatingSheet', true);
    fixture.componentRef.setInput('selectionUnitLabel', 'sentence');
    fixture.componentRef.setInput('selectedCount', 1);
    fixture.componentRef.setInput('referenceLabel', 'Living by Faith · Ch. 1');
    fixture.componentRef.setInput('showAskAi', false);
    fixture.componentRef.setInput('showNote', true);
    fixture.componentRef.setInput('showClear', true);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.dock-heading-copy strong')?.textContent?.trim()).toBe('Selected sentence');
    expect(el.querySelector('.dock-action[aria-label="Ask AI"]')).toBeNull();
    expect(el.querySelector('.dock-clear')).toBeTruthy();

    fixture.componentRef.setInput('selectedCount', 2);
    fixture.detectChanges();
    expect(el.querySelector('.dock-heading-copy strong')?.textContent?.trim()).toBe('Selected sentences');
  });
});
