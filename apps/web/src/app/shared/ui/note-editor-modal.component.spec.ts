import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { NoteEditorModalComponent } from './note-editor-modal.component';

describe('NoteEditorModalComponent', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [NoteEditorModalComponent],
    }).compileComponents();
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('renders context text, close button, and gates Save on non-empty draft', () => {
    const fixture = TestBed.createComponent(NoteEditorModalComponent);
    fixture.componentRef.setInput('title', 'Genesis 1:3');
    fixture.componentRef.setInput('contextText', 'And God said, Let there be light.');
    fixture.componentRef.setInput('initialText', '');
    fixture.componentRef.setInput('hasExistingNote', false);
    const closed = vi.fn();
    const saved = vi.fn();
    fixture.componentInstance.closeModal.subscribe(closed);
    fixture.componentInstance.saveNote.subscribe(saved);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const dialog = el.querySelector('dialog.note-dialog');
    expect(dialog?.getAttribute('aria-labelledby')).toBe('note-editor-title');
    expect(el.querySelector('#note-editor-title')?.textContent?.trim()).toBe('Genesis 1:3');
    expect(el.querySelector('.note-context')?.textContent?.trim()).toBe(
      'And God said, Let there be light.',
    );
    expect(el.querySelector('.btn-danger')).toBeNull();
    const saveBtn = el.querySelector('.btn-primary') as HTMLButtonElement;
    expect(saveBtn.disabled).toBe(true);

    fixture.componentInstance.draft.set('  Key promise  ');
    fixture.detectChanges();
    expect(saveBtn.disabled).toBe(false);
    saveBtn.click();
    expect(saved).toHaveBeenCalledWith('Key promise');

    const closeBtn = el.querySelector('.close-btn') as HTMLButtonElement;
    expect(closeBtn.getAttribute('aria-label')).toBe('Close');
    closeBtn.click();
    expect(closed).toHaveBeenCalledTimes(1);
  });

  it('supports Ctrl+Enter save shortcut and Delete action for existing notes', () => {
    const fixture = TestBed.createComponent(NoteEditorModalComponent);
    fixture.componentRef.setInput('initialText', 'Existing note');
    fixture.componentRef.setInput('hasExistingNote', true);
    const saved = vi.fn();
    const deleted = vi.fn();
    fixture.componentInstance.saveNote.subscribe(saved);
    fixture.componentInstance.deleteNote.subscribe(deleted);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const textarea = el.querySelector('textarea') as HTMLTextAreaElement;
    textarea.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, cancelable: true }),
    );
    expect(saved).toHaveBeenCalledWith('Existing note');

    const deleteBtn = el.querySelector('.btn-danger') as HTMLButtonElement;
    deleteBtn.click();
    expect(deleted).toHaveBeenCalledTimes(1);
  });
});
