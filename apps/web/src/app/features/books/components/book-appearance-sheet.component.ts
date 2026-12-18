import { ChangeDetectionStrategy, Component, output } from '@angular/core';
import { ModalSheetComponent } from '../../../shared/ui/modal-sheet.component';
import { ReaderAppearanceControlsComponent } from '../../../shared/ui/reader-appearance-controls.component';

@Component({
  selector: 'app-book-appearance-sheet',
  standalone: true,
  imports: [ModalSheetComponent, ReaderAppearanceControlsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-modal-sheet title="Display & Layout" (closed)="closed.emit()">
      <app-reader-appearance-controls reader="book" />
    </app-modal-sheet>
  `,
})
export class BookAppearanceSheetComponent {
  readonly closed = output<void>();
}
