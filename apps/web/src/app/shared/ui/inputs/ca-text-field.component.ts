import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core';

let nextFieldId = 0;

@Component({
  selector: 'ca-text-field',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="ca-field"
      [class.has-error]="!!errorText()"
      [class.is-disabled]="disabled()"
      [class.is-readonly]="readOnly()"
      [class.is-floating]="labelStyle() === 'floating' && !!label()"
      [class.has-value]="!!value() || !!placeholder()"
      [class.has-leading-icon]="!!leadingIcon()"
    >
      @if (label() && labelStyle() === 'static') {
        <label class="field-label" [attr.for]="fieldId">
          <span>{{ label() }}</span>
          @if (required()) {
            <span class="req" aria-hidden="true">*</span>
          }
        </label>
      }

      <div class="field-box" [class.is-multiline]="multiline()">
        @if (label() && labelStyle() === 'floating') {
          <label class="field-float-label" [attr.for]="fieldId">
            <span>{{ label() }}</span>
            @if (required()) {
              <span class="req" aria-hidden="true">*</span>
            }
          </label>
        }
        @if (leadingIcon()) {
          <span class="material-symbols-rounded field-icon" aria-hidden="true">{{ leadingIcon() }}</span>
        }

        @if (multiline()) {
          <textarea
            [id]="fieldId"
            class="field-input field-textarea"
            [rows]="minLines()"
            [placeholder]="placeholder()"
            [value]="value()"
            [disabled]="disabled()"
            [readOnly]="readOnly()"
            [attr.maxlength]="maxLength() ?? null"
            [attr.aria-invalid]="errorText() ? 'true' : null"
            [attr.aria-required]="required() ? 'true' : null"
            [attr.aria-describedby]="describedBy()"
            (input)="onInput($event)"
            (blur)="blurred.emit()"
          ></textarea>
        } @else {
          <input
            [id]="fieldId"
            class="field-input"
            [type]="effectiveType()"
            [placeholder]="placeholder()"
            [value]="value()"
            [disabled]="disabled()"
            [readOnly]="readOnly()"
            [attr.maxlength]="maxLength() ?? null"
            [attr.aria-invalid]="errorText() ? 'true' : null"
            [attr.aria-required]="required() ? 'true' : null"
            [attr.aria-describedby]="describedBy()"
            (input)="onInput($event)"
            (blur)="blurred.emit()"
            (keydown.enter)="submitted.emit(value())"
          />
        }

        @if (clearable() && value() && !disabled() && !readOnly()) {
          <button type="button" class="field-action" aria-label="Clear" (click)="valueChange.emit('')">
            <span class="material-symbols-rounded" aria-hidden="true">close</span>
          </button>
        }

        @if (type() === 'password') {
          <button
            type="button"
            class="field-action"
            [attr.aria-label]="showPassword() ? 'Hide password' : 'Show password'"
            (click)="showPassword.set(!showPassword())"
          >
            <span class="material-symbols-rounded" aria-hidden="true">
              {{ showPassword() ? 'visibility_off' : 'visibility' }}
            </span>
          </button>
        } @else if (trailingIcon()) {
          <span class="material-symbols-rounded field-icon" aria-hidden="true">{{ trailingIcon() }}</span>
        }
      </div>

      @if (errorText() || helperText() || maxLength()) {
        <div class="field-meta">
          @if (errorText()) {
            <span class="meta-error" [id]="errorId" role="alert">
              <span class="material-symbols-rounded error-icon" aria-hidden="true">error_outline</span>
              <span>{{ errorText() }}</span>
            </span>
          } @else if (helperText()) {
            <span class="meta-helper" [id]="helperId">{{ helperText() }}</span>
          } @else {
            <span></span>
          }
          @if (maxLength()) {
            <span class="meta-count tabular-nums">{{ value().length }}/{{ maxLength() }}</span>
          }
        </div>
      }
    </div>
  `,
  styles: [
    `
      :host {
        display: block;
      }

      .ca-field {
        display: flex;
        flex-direction: column;
        gap: 6px;
      }

      .field-label {
        display: inline-flex;
        align-items: center;
        gap: 3px;
        font-size: var(--text-label-md);
        font-weight: 600;
        color: var(--on-surface);
      }

      .req {
        color: var(--error);
      }

      .field-box {
        position: relative;
        display: flex;
        align-items: center;
        gap: var(--space-2);
        min-width: 0;
        min-height: 48px;
        padding: 0 var(--space-3);
        border-radius: var(--radius-sm);
        background-color: var(--ca-field-bg, var(--surface));
        border: var(--border-hairline) solid var(--surface-border-strong);
        transition:
          border-color var(--dur-fast) var(--ease-standard),
          background-color var(--dur-fast) var(--ease-standard),
          box-shadow var(--dur-fast) var(--ease-standard);
      }

      .field-float-label {
        position: absolute;
        inset-inline-start: 10px;
        inset-block-start: 50%;
        transform: translateY(-50%);
        padding-inline: 4px;
        background-color: transparent;
        color: var(--on-surface-muted);
        font-size: var(--text-body-md);
        line-height: 1.1;
        pointer-events: none;
        display: inline-flex;
        align-items: center;
        gap: 2px;
        max-width: calc(100% - 24px);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        transition:
          inset-block-start var(--dur-fast) var(--ease-standard),
          inset-inline-start var(--dur-fast) var(--ease-standard),
          transform var(--dur-fast) var(--ease-standard),
          font-size var(--dur-fast) var(--ease-standard),
          color var(--dur-fast) var(--ease-standard);
      }

      .is-multiline .field-float-label {
        inset-block-start: 18px;
      }

      .has-leading-icon .field-float-label {
        inset-inline-start: 34px;
      }

      .ca-field.has-value .field-float-label,
      .ca-field .field-box:focus-within .field-float-label {
        inset-block-start: 0;
        inset-inline-start: 10px;
        transform: translateY(-50%);
        background-color: var(--ca-field-label-bg, var(--ca-field-bg, var(--surface)));
        font-size: var(--text-label-md);
        font-weight: 600;
      }

      .ca-field .field-box:focus-within .field-float-label {
        color: var(--accent-text);
      }

      .ca-field.has-error .field-float-label {
        color: var(--error);
      }

      @media (hover: hover) {
        .ca-field:not(.is-disabled):not(.is-readonly):not(.has-error) .field-box:hover:not(:focus-within) {
          border-color: var(--on-surface);
        }
      }

      .is-readonly .field-box {
        background-color: var(--surface);
      }

      .field-box.is-multiline {
        align-items: flex-start;
        padding: 10px var(--space-3);
      }

      .field-box:focus-within {
        background-color: var(--surface);
        border-color: var(--accent-text);
        box-shadow: inset 0 0 0 1px var(--accent-text);
      }

      .has-error .field-box {
        border-color: var(--error);
        box-shadow: inset 0 0 0 1px var(--error);
      }

      .is-disabled {
        opacity: var(--opacity-disabled-fg);
      }

      .field-input {
        flex: 1;
        min-width: 0;
        border: none;
        background: transparent;
        outline: none;
        font-size: var(--text-body-md);
        color: var(--on-surface);
        padding-block: 8px;
      }

      .field-textarea {
        padding-block: 0;
        resize: vertical;
        line-height: 1.5;
      }

      .field-input::placeholder {
        color: var(--on-surface-muted);
      }

      .field-icon {
        font-size: 18px;
        color: var(--on-surface-muted);
        flex-shrink: 0;
      }

      .field-action {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 28px;
        height: 28px;
        border-radius: 50%;
        color: var(--on-surface-muted);
        flex-shrink: 0;
        transition:
          background-color var(--dur-fast) var(--ease-standard),
          color var(--dur-fast) var(--ease-standard);
      }
      @media (hover: hover) {
        .field-action:hover {
          background-color: var(--surface-hover);
          color: var(--on-surface);
        }
      }
      .field-action:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }
      .field-action .material-symbols-rounded {
        font-size: 18px;
      }

      @media (pointer: coarse) {
        .field-box:not(.is-multiline) {
          min-height: var(--touch-min);
        }

        .field-action {
          width: var(--touch-desktop);
          height: var(--touch-desktop);
        }
      }

      .field-meta {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: var(--space-2);
        min-width: 0;
        font-size: var(--text-body-sm);
      }

      .meta-helper {
        min-width: 0;
        overflow-wrap: anywhere;
        color: var(--on-surface-muted);
      }

      .meta-error {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        min-width: 0;
        overflow-wrap: anywhere;
        color: var(--error);
        font-weight: 500;
      }

      .error-icon {
        font-size: 16px;
      }

      .meta-count {
        font-size: var(--text-label-md);
        color: var(--on-surface-muted);
        flex-shrink: 0;
      }
    `,
  ],
})
export class CaTextFieldComponent {
  protected readonly fieldId = `ca-field-${++nextFieldId}`;
  protected readonly errorId = `${this.fieldId}-error`;
  protected readonly helperId = `${this.fieldId}-helper`;

  readonly label = input<string | undefined>(undefined);
  readonly placeholder = input('');
  readonly value = input('');
  readonly type = input<'text' | 'email' | 'password' | 'number' | 'url'>('text');
  readonly multiline = input(false);
  readonly minLines = input(3);
  readonly maxLength = input<number | undefined>(undefined);
  readonly required = input(false);
  readonly helperText = input<string | undefined>(undefined);
  readonly errorText = input<string | undefined>(undefined);
  readonly leadingIcon = input<string | undefined>(undefined);
  readonly trailingIcon = input<string | undefined>(undefined);
  readonly clearable = input(false);
  readonly disabled = input(false);
  readonly readOnly = input(false);
  readonly labelStyle = input<'floating' | 'static'>('floating');

  readonly valueChange = output<string>();
  readonly blurred = output<void>();
  readonly submitted = output<string>();

  protected readonly showPassword = signal(false);

  protected describedBy(): string | null {
    if (this.errorText()) return this.errorId;
    if (this.helperText()) return this.helperId;
    return null;
  }

  protected effectiveType(): string {
    if (this.type() === 'password') {
      return this.showPassword() ? 'text' : 'password';
    }
    return this.type();
  }

  protected onInput(event: Event): void {
    const target = event.target as HTMLInputElement | HTMLTextAreaElement;
    this.valueChange.emit(target.value);
  }
}
