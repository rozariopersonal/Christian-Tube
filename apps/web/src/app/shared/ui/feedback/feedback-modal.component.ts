import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { CaModalSheetComponent } from './ca-modal-sheet.component';
import {
  FEEDBACK_CATEGORIES,
  FEEDBACK_MAX_LENGTH,
  FeedbackCategory,
  FeedbackModalService,
} from './feedback-modal.service';

@Component({
  selector: 'app-feedback-modal',
  standalone: true,
  imports: [CaModalSheetComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (feedback.isOpen()) {
      <ca-modal-sheet [open]="true"
        title="Send Feedback"
        accessibleLabel="Send feedback"
        (closed)="feedback.close()"
      >
        @if (feedback.submitState() === 'success') {
          <section class="success-panel" role="status" aria-live="polite">
            <span class="material-symbols-rounded success-icon" aria-hidden="true">
              check_circle
            </span>
            <h3 class="success-title">Thank you for your feedback!</h3>
            <p class="success-copy">
              @if (feedback.submittedIssueNumber(); as issueNum) {
                Your report was submitted as issue #{{ issueNum }}.
              } @else {
                Your feedback has been received and recorded.
              }
            </p>
            @if (feedback.submittedIssueUrl(); as issueUrl) {
              <a
                class="issue-link"
                [href]="issueUrl"
                target="_blank"
                rel="noopener noreferrer"
              >
                <span class="material-symbols-rounded" aria-hidden="true">open_in_new</span>
                View issue #{{ feedback.submittedIssueNumber() }}
              </a>
            }
            <div class="actions success-actions">
              <button
                type="button"
                class="btn-primary"
                (click)="feedback.close()"
              >
                Done
              </button>
            </div>
          </section>
        } @else {
          <form class="feedback-form" (submit)="onSubmit($event)" novalidate>
            <div class="context-chip" [title]="feedback.route()">
              <span class="material-symbols-rounded chip-icon" aria-hidden="true">
                location_on
              </span>
              <span class="chip-label">{{ feedback.screenContext() }}</span>
            </div>

            <fieldset class="category-fieldset" [disabled]="isSubmitting()">
              <legend class="field-label">Category</legend>
              <div class="category-grid" role="radiogroup" aria-label="Feedback category">
                @for (cat of categories; track cat.id) {
                  <button
                    type="button"
                    class="category-pill"
                    role="radio"
                    [attr.aria-checked]="feedback.category() === cat.id"
                    [class.active]="feedback.category() === cat.id"
                    [disabled]="isSubmitting()"
                    (click)="selectCategory(cat.id)"
                  >
                    <span class="material-symbols-rounded cat-icon" aria-hidden="true">
                      {{ cat.icon }}
                    </span>
                    <span>{{ cat.label }}</span>
                  </button>
                }
              </div>
            </fieldset>

            <div class="message-group">
              <div class="label-row">
                <label class="field-label" for="feedback-message">Details</label>
                <span
                  class="char-count"
                  [class.over-limit]="feedback.message().length > maxLength"
                  aria-live="polite"
                >
                  {{ feedback.message().length }} / {{ maxLength }}
                </span>
              </div>
              <textarea
                id="feedback-message"
                class="message-input"
                rows="5"
                [attr.placeholder]="feedback.activeCategoryOption().placeholder"
                [attr.maxlength]="maxLength + 100"
                [attr.aria-invalid]="showValidationError() ? 'true' : null"
                [attr.aria-describedby]="showValidationError() ? 'feedback-validation-error' : null"
                [disabled]="isSubmitting()"
                [value]="feedback.message()"
                (input)="onMessageInput($event)"
              ></textarea>
              @if (showValidationError()) {
                <p id="feedback-validation-error" class="validation-error" role="alert">
                  {{ feedback.validationError() }}
                </p>
              }
            </div>

            <div class="diagnostics-box">
              <label class="diagnostics-toggle">
                <input
                  type="checkbox"
                  [checked]="feedback.includeDiagnostics()"
                  [disabled]="isSubmitting()"
                  (change)="onDiagnosticsToggle($event)"
                />
                <span class="toggle-text">
                  <span class="toggle-title">Include diagnostic info</span>
                  <span class="toggle-subtitle">Screen size, theme, route &amp; browser locale</span>
                </span>
              </label>

              @if (feedback.includeDiagnostics()) {
                <details class="diagnostics-preview">
                  <summary>Preview diagnostic details</summary>
                  <dl class="diag-list">
                    <div class="diag-row">
                      <dt>route</dt>
                      <dd>{{ feedback.route() }}</dd>
                    </div>
                    @for (entry of feedback.diagnosticEntries(); track entry.key) {
                      <div class="diag-row">
                        <dt>{{ entry.key }}</dt>
                        <dd>{{ entry.value }}</dd>
                      </div>
                    }
                  </dl>
                </details>
              }
            </div>

            @if (feedback.submitState() === 'error' && feedback.errorMessage()) {
              <div class="error-banner" role="alert">
                <span class="material-symbols-rounded error-icon" aria-hidden="true">
                  error_outline
                </span>
                <span>{{ feedback.errorMessage() }}</span>
              </div>
            }

            <div class="actions">
              <button
                type="button"
                class="btn-text"
                [disabled]="isSubmitting()"
                (click)="feedback.close()"
              >
                Cancel
              </button>

              @if (feedback.submitState() === 'error') {
                <button
                  type="button"
                  class="btn-outline"
                  (click)="onRetry()"
                >
                  <span class="material-symbols-rounded btn-icon" aria-hidden="true">
                    refresh
                  </span>
                  Retry
                </button>
              } @else {
                <button
                  type="submit"
                  class="btn-primary"
                  [disabled]="!feedback.canSubmit()"
                  [attr.aria-busy]="isSubmitting() ? 'true' : null"
                >
                  @if (isSubmitting()) {
                    <span class="spinner" aria-hidden="true"></span>
                    Sending...
                  } @else {
                    Submit
                  }
                </button>
              }
            </div>
          </form>
        }
      </ca-modal-sheet>
    }
  `,
  styles: [
    `
      .feedback-form {
        display: flex;
        flex-direction: column;
        gap: var(--space-3);
        max-height: 75dvh;
        overflow-y: auto;
      }

      .context-chip {
        display: inline-flex;
        align-items: center;
        gap: var(--space-1);
        align-self: flex-start;
        max-width: 100%;
        padding: 6px 12px;
        border-radius: var(--radius-pill);
        background-color: var(--surface-variant);
        border: var(--border-hairline) solid var(--surface-border);
        color: var(--on-surface);
        font-size: var(--text-label-md);
        font-weight: 600;
      }

      .chip-icon {
        font-size: var(--icon-sm);
        color: var(--accent-text);
        flex-shrink: 0;
      }

      .chip-label {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .category-fieldset {
        margin: 0;
        padding: 0;
        border: none;
        display: flex;
        flex-direction: column;
        gap: var(--space-2);
      }

      .field-label {
        font-size: var(--text-label-md);
        font-weight: 600;
        color: var(--on-surface-muted);
      }

      .category-grid {
        display: flex;
        flex-wrap: wrap;
        gap: var(--space-2);
      }

      .category-pill {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 6px 12px;
        border-radius: var(--radius-pill);
        border: var(--border-hairline) solid var(--surface-border);
        background-color: var(--surface-variant);
        color: var(--on-surface);
        font-size: var(--text-label-md);
        font-weight: 600;
        cursor: pointer;
        transition:
          background-color var(--dur-fast) var(--ease-standard),
          border-color var(--dur-fast) var(--ease-standard),
          color var(--dur-fast) var(--ease-standard);
      }

      @media (hover: hover) {
        .category-pill:hover:not(:disabled) {
          background-color: var(--surface-hover);
        }
      }

      .category-pill:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      .category-pill.active {
        background-color: var(--accent-soft);
        border-color: var(--accent);
        color: var(--accent-text);
      }

      .category-pill:disabled {
        opacity: var(--opacity-disabled-fg);
        cursor: not-allowed;
      }

      .cat-icon {
        font-size: var(--icon-sm);
      }

      .message-group {
        display: flex;
        flex-direction: column;
        gap: var(--space-1);
      }

      .label-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: var(--space-2);
      }

      .char-count {
        font-size: var(--text-label-sm);
        color: var(--on-surface-muted);
      }

      .char-count.over-limit {
        color: var(--error);
        font-weight: 600;
      }

      .message-input {
        width: 100%;
        box-sizing: border-box;
        min-height: 112px;
        max-height: 240px;
        resize: vertical;
        padding: var(--space-3);
        border-radius: var(--radius-md);
        border: var(--border-hairline) solid var(--surface-border);
        background-color: var(--surface-variant);
        color: var(--on-surface);
        font-family: inherit;
        font-size: var(--text-body-md);
        line-height: 1.45;
      }

      .message-input:focus {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 0;
        border-color: var(--accent);
      }

      .message-input[aria-invalid='true'] {
        border-color: var(--error);
      }

      .message-input:disabled {
        opacity: 0.7;
      }

      .validation-error {
        margin: 0;
        font-size: var(--text-label-md);
        color: var(--error);
      }

      .diagnostics-box {
        border: var(--border-hairline) solid var(--surface-border);
        border-radius: var(--radius-md);
        padding: var(--space-2) var(--space-3);
        background-color: var(--surface-variant);
        display: flex;
        flex-direction: column;
        gap: var(--space-2);
      }

      .diagnostics-toggle {
        display: flex;
        align-items: flex-start;
        gap: var(--space-2);
        cursor: pointer;
        user-select: none;
      }

      .diagnostics-toggle input[type='checkbox'] {
        margin-top: 2px;
        width: 16px;
        height: 16px;
        accent-color: var(--accent);
        flex-shrink: 0;
      }

      .toggle-text {
        display: flex;
        flex-direction: column;
        gap: 2px;
      }

      .toggle-title {
        font-size: var(--text-label-md);
        font-weight: 600;
        color: var(--on-surface);
      }

      .toggle-subtitle {
        font-size: var(--text-label-sm);
        color: var(--on-surface-muted);
      }

      .diagnostics-preview summary {
        font-size: var(--text-label-sm);
        color: var(--on-surface-muted);
        cursor: pointer;
      }

      .diagnostics-preview summary:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
        border-radius: var(--radius-xs);
      }

      .diag-list {
        margin: var(--space-2) 0 0;
        display: grid;
        grid-template-columns: auto 1fr;
        gap: 4px var(--space-3);
        font-family: var(--font-mono);
        font-size: var(--text-label-sm);
      }

      .diag-row {
        display: contents;
      }

      .diag-row dt {
        color: var(--on-surface-muted);
      }

      .diag-row dd {
        margin: 0;
        color: var(--on-surface);
        word-break: break-word;
      }

      .error-banner {
        display: flex;
        align-items: center;
        gap: var(--space-2);
        padding: var(--space-3);
        border-radius: var(--radius-md);
        background-color: var(--error-soft);
        border: var(--border-hairline) solid var(--error);
        color: var(--error);
        font-size: var(--text-body-sm);
      }

      .error-icon {
        font-size: var(--icon-md);
        flex-shrink: 0;
      }

      .actions {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: var(--space-2);
        padding-top: var(--space-1);
      }

      .success-actions {
        justify-content: center;
      }

      .btn-text,
      .btn-outline,
      .btn-primary {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        border-radius: var(--radius-pill);
        font-size: var(--text-label-lg);
        font-weight: 600;
        cursor: pointer;
        padding: 10px 20px;
        border: var(--border-hairline) solid transparent;
      }

      .btn-text {
        background: transparent;
        color: var(--on-surface-muted);
        padding-inline: 12px;
      }

      @media (hover: hover) {
        .btn-text:hover:not(:disabled) {
          color: var(--on-surface);
          background-color: var(--surface-hover);
        }
      }

      .btn-outline {
        background-color: transparent;
        border-color: var(--surface-border);
        color: var(--on-surface);
      }

      @media (hover: hover) {
        .btn-outline:hover:not(:disabled) {
          background-color: var(--surface-hover);
        }
      }

      .btn-primary {
        background-color: var(--accent);
        color: var(--on-accent);
        padding-inline: 24px;
      }

      @media (hover: hover) {
        .btn-primary:hover:not(:disabled) {
          background-color: var(--accent-hover);
        }
      }

      .btn-text:focus-visible,
      .btn-outline:focus-visible,
      .btn-primary:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      .btn-text:disabled,
      .btn-outline:disabled,
      .btn-primary:disabled {
        opacity: var(--opacity-disabled-fg);
        cursor: not-allowed;
      }

      .btn-icon {
        font-size: var(--icon-sm);
      }

      .spinner {
        width: 14px;
        height: 14px;
        border: 2px solid currentColor;
        border-right-color: transparent;
        border-radius: var(--radius-pill);
        animation: feedback-spin 0.7s linear infinite;
      }

      @keyframes feedback-spin {
        to {
          transform: rotate(360deg);
        }
      }

      .success-panel {
        display: flex;
        flex-direction: column;
        align-items: center;
        text-align: center;
        gap: var(--space-3);
        padding: var(--space-4) var(--space-2);
      }

      .success-icon {
        font-size: var(--icon-xxl);
        color: var(--success);
      }

      .success-title {
        margin: 0;
        font-size: var(--text-title-lg);
        color: var(--on-surface);
      }

      .success-copy {
        margin: 0;
        font-size: var(--text-body-md);
        color: var(--on-surface-muted);
      }

      .issue-link {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        color: var(--accent-text);
        font-size: var(--text-label-lg);
        font-weight: 600;
        text-decoration: none;
      }

      @media (hover: hover) {
        .issue-link:hover {
          text-decoration: underline;
        }
      }

      .issue-link:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
        border-radius: var(--radius-xs);
      }
    `,
  ],
})
export class FeedbackModalComponent {
  readonly feedback = inject(FeedbackModalService);
  readonly categories = FEEDBACK_CATEGORIES;
  readonly maxLength = FEEDBACK_MAX_LENGTH;

  isSubmitting(): boolean {
    return this.feedback.submitState() === 'submitting';
  }

  showValidationError(): boolean {
    return this.feedback.touched() && this.feedback.validationError() !== null;
  }

  selectCategory(category: FeedbackCategory): void {
    this.feedback.setCategory(category);
  }

  onMessageInput(event: Event): void {
    const value = (event.target as HTMLTextAreaElement).value;
    this.feedback.updateMessage(value);
  }

  onDiagnosticsToggle(event: Event): void {
    const checked = (event.target as HTMLInputElement).checked;
    this.feedback.setIncludeDiagnostics(checked);
  }

  onSubmit(event: Event): void {
    event.preventDefault();
    void this.feedback.submit();
  }

  onRetry(): void {
    this.feedback.resetToIdle();
    void this.feedback.submit();
  }
}
