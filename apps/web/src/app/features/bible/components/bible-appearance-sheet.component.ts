import { ChangeDetectionStrategy, Component, output } from '@angular/core';
import { ModalSheetComponent } from '../../../shared/ui/modal-sheet.component';
import { ReaderAppearanceControlsComponent } from '../../../shared/ui/reader-appearance-controls.component';

@Component({
  selector: 'app-bible-appearance-sheet',
  standalone: true,
  imports: [ModalSheetComponent, ReaderAppearanceControlsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-modal-sheet title="Reader Appearance" (closed)="closed.emit()">
      <app-reader-appearance-controls reader="bible" />
    </app-modal-sheet>
  `,
})
export class BibleAppearanceSheetComponent {
  readonly closed = output<void>();
}
