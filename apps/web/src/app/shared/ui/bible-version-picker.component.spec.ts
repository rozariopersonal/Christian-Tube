import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { BibleVersionSelectionService } from '../../core/services/bible-version-selection.service';
import { ContentPreferencesService } from '../../core/services/content-preferences.service';
import { OnlineBibleService } from '../../features/bible/services/online-bible.service';
import { BibleParallelSheetComponent } from '../../features/bible/components/bible-parallel-sheet.component';
import { BibleVersionPickerComponent } from './bible-version-picker.component';

describe('BibleVersionPickerComponent online availability', () => {
  let fixture: ComponentFixture<BibleVersionPickerComponent>;
  let unavailableState: ReturnType<
    typeof signal<Record<string, { reason: string; retryAt: number }>>
  >;
  let versions: ReturnType<typeof signal<string[]>>;
  let preferredLanguages: ReturnType<typeof signal<string[]>>;
  let toggleVersion: ReturnType<typeof vi.fn>;
  let ensureAvailabilityChecked: ReturnType<typeof vi.fn>;
  let selected: string[];

  beforeEach(async () => {
    unavailableState = signal({});
    selected = [];
    versions = signal(['nlt']);
    preferredLanguages = signal(['en']);
    toggleVersion = vi.fn(() => 'comparison-changed');
    ensureAvailabilityChecked = vi.fn().mockResolvedValue(undefined);
    const selectionStub = {
      selectedVersionsSignal: () => versions,
      getSelectedVersions: () => versions(),
      selectSingle: (_context: string, id: string) => {
        selected.push(id);
        return 'primary-changed';
      },
      toggleVersion,
      promoteToPrimary: vi.fn(() => true),
    };
    const onlineBibleStub = {
      isUnavailable: (id: string) => Boolean(unavailableState()[id.toLowerCase()]),
      unavailableLabel: (id: string) => {
        const reason = unavailableState()[id.toLowerCase()]?.reason;
        return reason === 'rateLimited'
          ? 'Unavailable'
          : reason === 'accessUnavailable'
            ? 'Access unavailable'
            : reason
              ? 'Temporarily unavailable'
              : null;
      },
      ensureAvailabilityChecked,
    };

    await TestBed.configureTestingModule({
      imports: [BibleVersionPickerComponent],
      providers: [
        { provide: BibleVersionSelectionService, useValue: selectionStub },
        { provide: ContentPreferencesService, useValue: { preferredLanguages } },
        { provide: OnlineBibleService, useValue: onlineBibleStub },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(BibleVersionPickerComponent);
    fixture.componentRef.setInput('contextKey', 'test-picker');
    fixture.componentRef.setInput('maxSelections', 1);
    fixture.detectChanges();
  });

  it('disables MSG after its online provider is unavailable and guards selection', () => {
    expect(ensureAvailabilityChecked).toHaveBeenCalledTimes(1);
    const trigger = fixture.nativeElement.querySelector('.version-trigger') as HTMLButtonElement;
    expect(trigger.getAttribute('aria-haspopup')).toBe('dialog');
    expect(trigger.getAttribute('aria-label')).toContain('Bible Translation:');
    trigger.click();
    fixture.detectChanges();
    const panel = fixture.nativeElement.querySelector('.dropdown-panel') as HTMLElement;
    expect(panel.getAttribute('role')).toBe('dialog');
    expect(panel.getAttribute('aria-label')).toBeTruthy();
    unavailableState.set({ msg: { reason: 'temporarilyUnavailable', retryAt: Date.now() + 1000 } });
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    const msgButton = Array.from(
      root.querySelectorAll<HTMLButtonElement>('.ver-main'),
    ).find((button) => button.textContent?.includes('The Message'));
    expect(msgButton).toBeTruthy();
    expect(msgButton?.disabled).toBe(true);
    expect(fixture.nativeElement.textContent).toContain('Temporarily unavailable');

    msgButton?.click();
    expect(selected).toEqual([]);
  });

  it('keeps an unavailable selected comparison removable but prevents promoting it', () => {
    fixture.componentRef.setInput('maxSelections', 2);
    versions.set(['nlt', 'msg']);
    unavailableState.set({ msg: { reason: 'accessUnavailable', retryAt: Date.now() + 1000 } });
    fixture.detectChanges();
    fixture.nativeElement.querySelector('.version-trigger').click();
    fixture.detectChanges();

    const selectedRow = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('.ver-row.selected'),
    ).find((row) => row.textContent?.includes('The Message'));
    expect(selectedRow).toBeTruthy();
    expect(selectedRow?.querySelector<HTMLButtonElement>('.ver-main')?.disabled).toBe(true);
    expect(selectedRow?.querySelector<HTMLButtonElement>('.pin-btn')?.disabled).toBe(true);
    const removeCompare = selectedRow?.querySelector<HTMLButtonElement>('.ver-compare-btn');
    expect(removeCompare?.disabled).toBe(false);
    removeCompare?.click();
    expect(toggleVersion).toHaveBeenCalledWith('test-picker', 'msg', 2);

    fixture.componentInstance.onMakePrimary('msg');
    expect(fixture.componentInstance['selectionService'].promoteToPrimary).not.toHaveBeenCalled();
  });

  it('disables unavailable versions under other languages for primary and comparison selection', () => {
    fixture.componentRef.setInput('maxSelections', 2);
    preferredLanguages.set(['ta']);
    unavailableState.set({ msg: { reason: 'rateLimited', retryAt: Date.now() + 1000 } });
    fixture.componentInstance.showOthers.set(true);
    fixture.detectChanges();
    fixture.nativeElement.querySelector('.version-trigger').click();
    fixture.detectChanges();

    const msgRow = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('.ver-row'),
    ).find((row) => row.textContent?.includes('The Message'));
    expect(msgRow).toBeTruthy();
    expect(msgRow?.querySelector<HTMLButtonElement>('.ver-main')?.disabled).toBe(true);
    expect(msgRow?.querySelector<HTMLButtonElement>('.ver-compare-btn')?.disabled).toBe(true);
    expect(msgRow?.textContent).toContain('Unavailable');
  });

  it('disables unavailable unselected versions in BibleParallelSheetComponent while allowing removal', () => {
    unavailableState.set({
      msg: { reason: 'rateLimited', retryAt: Date.now() + 1000 },
      nlt: { reason: 'accessUnavailable', retryAt: Date.now() + 1000 },
    });

    const sheetFixture = TestBed.createComponent(BibleParallelSheetComponent);
    sheetFixture.componentRef.setInput('primaryId', 'kjv');
    sheetFixture.componentRef.setInput('compareIds', ['nlt']);
    sheetFixture.detectChanges();

    const toggled: string[] = [];
    sheetFixture.componentInstance.toggled.subscribe((id) => toggled.push(id));

    const rows = Array.from(
      (sheetFixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('.version-row'),
    );
    const msgBtn = rows.find((r) => r.textContent?.includes('The Message'));
    const nltBtn = rows.find((r) => r.textContent?.includes('New Living Translation'));

    expect(msgBtn?.disabled).toBe(true);
    expect(msgBtn?.textContent).toContain('Unavailable');
    msgBtn?.click();
    expect(toggled).toEqual([]);

    expect(nltBtn?.disabled).toBe(false);
    nltBtn?.click();
    expect(toggled).toEqual(['nlt']);
  });
});
