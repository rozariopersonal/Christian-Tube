import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { BibleNoteSheetComponent } from './bible-note-sheet.component';

describe('BibleNoteSheetComponent', () => {
  function setup(initialNote = '', verseText = '') {
    TestBed.configureTestingModule({
      imports: [BibleNoteSheetComponent],
    });
    const fixture = TestBed.createComponent(BibleNoteSheetComponent);
    fixture.componentRef.setInput('referenceLabel', 'John 3:16');
    fixture.componentRef.setInput('initialNote', initialNote);
    fixture.componentRef.setInput('verseText', verseText);
    fixture.detectChanges();
    return fixture;
  }

  it('disables Save Note when creating a blank note and enables once text is entered', () => {
    const fixture = setup('', 'For God so loved the world.');
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('.verse-preview')?.textContent).toContain('For God so loved');
    const saveBtn = root.querySelector<HTMLButtonElement>('.primary-actions ca-button[variant="filled"] button')!;
    expect(saveBtn.disabled).toBe(true);
    expect(saveBtn.textContent?.trim()).toBe('Save Note');

    fixture.componentInstance.draft.set('Key promise');
    fixture.detectChanges();
    expect(saveBtn.disabled).toBe(false);
    expect(root.querySelector('.char-count')?.textContent).toContain('11 characters');

    const savedSpy = vi.fn();
    fixture.componentInstance.saved.subscribe(savedSpy);
    saveBtn.click();
    expect(savedSpy).toHaveBeenCalledWith('Key promise');
  });

  it('shows Update Note and requires confirmation to delete an existing note', () => {
    const fixture = setup('Existing thought');
    const root = fixture.nativeElement as HTMLElement;
    const savedSpy = vi.fn();
    const deletedSpy = vi.fn();
    fixture.componentInstance.saved.subscribe(savedSpy);
    fixture.componentInstance.deleted.subscribe(deletedSpy);

    expect(root.querySelector('.primary-actions ca-button[variant="filled"] button')?.textContent?.trim()).toBe('Update Note');
    root.querySelector<HTMLButtonElement>('.delete-btn')!.click();
    fixture.detectChanges();
    expect(root.querySelector('[role="alertdialog"]')).not.toBeNull();
    expect(deletedSpy).not.toHaveBeenCalled();

    root.querySelector<HTMLButtonElement>('.confirm-actions ca-button[variant="danger"] button')!.click();
    fixture.detectChanges();
    expect(deletedSpy).toHaveBeenCalledOnce();
    expect(savedSpy).toHaveBeenCalledWith('');
  });

  it('saves on Ctrl+Enter shortcut', () => {
    const fixture = setup('Updated note');
    const savedSpy = vi.fn();
    fixture.componentInstance.saved.subscribe(savedSpy);

    const textarea = (fixture.nativeElement as HTMLElement).querySelector('textarea')!;
    textarea.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true }));
    expect(savedSpy).toHaveBeenCalledWith('Updated note');
  });
});
