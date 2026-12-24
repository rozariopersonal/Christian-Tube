import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { SearchInputComponent } from '../../../shared/ui/search-input.component';
import { BibleBook } from '../models/bible.model';
import { BibleSearchSession } from '../services/bible-search-session.service';
import { BibleSearchHit, BibleSearchSheetComponent } from './bible-search-sheet.component';

@Component({
  selector: 'app-bible-reader-search-controls',
  standalone: true,
  imports: [FormsModule, SearchInputComponent, BibleSearchSheetComponent],
  templateUrl: './bible-reader-search-controls.component.html',
  styles: `
    .reader-search-form {
      flex: 0 1 240px;
      width: min(240px, 22vw);
      min-width: 150px;
    }

    .reader-search-form app-search-input { --search-control-height: 40px; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BibleReaderSearchControlsComponent {
  private readonly session = inject(BibleSearchSession);

  readonly version = input.required<string>();
  readonly currentBook = input.required<BibleBook>();
  readonly buttonOnly = input(false);
  readonly jumpTo = output<Pick<BibleSearchHit, 'bookNumber' | 'chapter' | 'verse'>>();

  readonly query = this.session.query;
  readonly popupOpen = this.session.popupOpen;

  openSearch(query?: string): void {
    this.session.open(query);
  }

  closeSearch(): void {
    this.session.close();
  }

  onJumpTo(target: Pick<BibleSearchHit, 'bookNumber' | 'chapter' | 'verse'>): void {
    this.session.close();
    this.jumpTo.emit(target);
  }
}
