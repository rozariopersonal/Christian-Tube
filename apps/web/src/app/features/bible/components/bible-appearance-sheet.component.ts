import { ChangeDetectionStrategy, Component, output } from '@angular/core';
import { CaModalSheetComponent } from '../../../shared/ui/feedback/ca-modal-sheet.component';
import { ReaderAppearanceControlsComponent } from '../../../shared/ui/reader-appearance-controls.component';

@Component({
  selector: 'app-bible-appearance-sheet',
  standalone: true,
  imports: [CaModalSheetComponent, ReaderAppearanceControlsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ca-modal-sheet [open]="true" title="Reader Appearance" (closed)="closed.emit()">
      <app-reader-appearance-controls reader="bible" />
    </ca-modal-sheet>
  `,
})
export class BibleAppearanceSheetComponent {
  readonly closed = output<void>();
}
