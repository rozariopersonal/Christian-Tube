import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ModalSheetComponent } from './modal-sheet.component';

describe('ModalSheetComponent', () => {
  let fixture: ComponentFixture<ModalSheetComponent>;

  beforeEach(async () => {
    Object.defineProperties(HTMLDialogElement.prototype, {
      showModal: {
        configurable: true,
        value(this: HTMLDialogElement) {
          this.open = true;
        },
      },
      close: {
        configurable: true,
        value(this: HTMLDialogElement) {
          this.open = false;
        },
      },
    });
    await TestBed.configureTestingModule({
      imports: [ModalSheetComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(ModalSheetComponent);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('uses title for aria-label, renders drag handle by default, and emits closed on close button', () => {
    fixture.componentRef.setInput('title', 'Sort options');
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    const dialog = root.querySelector('dialog')!;
    expect(dialog.getAttribute('aria-label')).toBe('Sort options');
    expect(root.querySelector('.drag-handle')).not.toBeNull();
    expect(root.querySelector('.modal-head')?.classList.contains('no-title')).toBe(false);

    let closedCount = 0;
    fixture.componentInstance.closed.subscribe(() => closedCount++);
    root.querySelector<HTMLButtonElement>('.close-btn')!.click();
    expect(closedCount).toBe(1);
  });

  it('falls back to accessibleLabel and aligns close button when title is empty', () => {
    fixture.componentRef.setInput('accessibleLabel', 'Filter actions');
    fixture.componentRef.setInput('showHandle', false);
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    const dialog = root.querySelector('dialog')!;
    expect(dialog.getAttribute('aria-label')).toBe('Filter actions');
    expect(root.querySelector('.drag-handle')).toBeNull();
    expect(root.querySelector('.modal-head')?.classList.contains('no-title')).toBe(true);
  });
});
