import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { BibleVersionSelectionService } from '../../core/services/bible-version-selection.service';
import { ContentPreferencesService } from '../../core/services/content-preferences.service';
import { OnlineBibleService } from '../../features/bible/services/online-bible.service';
import { BibleVersionPickerComponent } from './bible-version-picker.component';

describe('BibleVersionPickerComponent online availability', () => {
  let fixture: ComponentFixture<BibleVersionPickerComponent>;
  let unavailableState: ReturnType<
    typeof signal<Record<string, { reason: string; retryAt: number }>>
  >;
  let selected: string[];

  beforeEach(async () => {
    unavailableState = signal({});
    selected = [];
    const versions = signal(['nlt']);
    const selectionStub = {
      selectedVersionsSignal: () => versions,
      getSelectedVersions: () => versions(),
      selectSingle: (_context: string, id: string) => {
        selected.push(id);
        return 'primary-changed';
      },
      toggleVersion: vi.fn(() => 'comparison-changed'),
      promoteToPrimary: vi.fn(() => true),
    };
    const onlineBibleStub = {
      isUnavailable: (id: string) => Boolean(unavailableState()[id.toLowerCase()]),
      unavailableLabel: (id: string) => {
        const reason = unavailableState()[id.toLowerCase()]?.reason;
        return reason === 'rateLimited'
          ? 'API limit reached'
          : reason === 'accessUnavailable'
            ? 'Access unavailable'
            : reason
              ? 'Temporarily unavailable'
              : null;
      },
    };

    await TestBed.configureTestingModule({
      imports: [BibleVersionPickerComponent],
      providers: [
        { provide: BibleVersionSelectionService, useValue: selectionStub },
        { provide: ContentPreferencesService, useValue: { preferredLanguages: signal(['en']) } },
        { provide: OnlineBibleService, useValue: onlineBibleStub },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(BibleVersionPickerComponent);
    fixture.componentRef.setInput('contextKey', 'test-picker');
    fixture.componentRef.setInput('maxSelections', 1);
    fixture.detectChanges();
  });

  it('disables MSG after its online provider is unavailable and guards selection', () => {
    fixture.nativeElement.querySelector('.version-trigger').click();
    fixture.detectChanges();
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
});
