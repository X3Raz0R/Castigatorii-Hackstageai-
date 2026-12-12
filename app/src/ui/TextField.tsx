import { useId } from 'react';
import type { HTMLAttributes, ReactNode, Ref } from 'react';
import { X } from 'lucide-react';
import { useStrings } from '@/lib/i18n';
import { cx } from './cx';
import { uiStrings } from './strings';

export interface TextFieldProps {
  value: string;
  onChange(value: string): void;
  /** Visible label above the field. Give `ariaLabel` instead when the design has none. */
  label?: ReactNode;
  ariaLabel?: string;
  placeholder?: string;
  /** Helper text under the field; replaced by `error` when set. */
  hint?: ReactNode;
  error?: ReactNode;
  /** Leading icon element. */
  icon?: ReactNode;
  /** Trailing control (e.g. a send IconButton). Hides the clear button. */
  trailing?: ReactNode;
  /** Show a clear (x) button while there is text. */
  clearable?: boolean;
  /** Grows from one line up to `maxRows`. */
  multiline?: boolean;
  maxRows?: number;
  type?: 'text' | 'search' | 'tel' | 'email' | 'url' | 'number' | 'password';
  inputMode?: HTMLAttributes<HTMLInputElement>['inputMode'];
  enterKeyHint?: 'enter' | 'done' | 'go' | 'next' | 'search' | 'send';
  autoCapitalize?: 'off' | 'none' | 'sentences' | 'words' | 'characters';
  autoComplete?: string;
  autoFocus?: boolean;
  maxLength?: number;
  disabled?: boolean;
  /** Enter (without Shift when multiline). */
  onSubmit?: () => void;
  onFocus?: () => void;
  onBlur?: () => void;
  /** `pill` for search bars and composers, `field` (default) for forms. */
  shape?: 'field' | 'pill';
  inputRef?: Ref<HTMLInputElement | HTMLTextAreaElement>;
  className?: string;
}

export function TextField({
  value,
  onChange,
  label,
  ariaLabel,
  placeholder,
  hint,
  error,
  icon,
  trailing,
  clearable = false,
  multiline = false,
  maxRows = 5,
  type = 'text',
  inputMode,
  enterKeyHint,
  autoCapitalize,
  autoComplete = 'off',
  autoFocus,
  maxLength,
  disabled = false,
  onSubmit,
  onFocus,
  onBlur,
  shape = 'field',
  inputRef,
  className,
}: TextFieldProps) {
  const t = useStrings(uiStrings);
  const id = useId();
  const noteId = `${id}-note`;
  const note = error || hint;

  const shared = {
    id,
    value,
    placeholder,
    disabled,
    maxLength,
    autoFocus,
    autoComplete,
    autoCapitalize,
    autoCorrect: 'off',
    spellCheck: false,
    enterKeyHint,
    'aria-label': ariaLabel,
    'aria-invalid': error ? true : undefined,
    'aria-describedby': note ? noteId : undefined,
    onFocus,
    onBlur,
  } as const;

  return (
    <div className={cx('nb-field', `nb-field--${shape}`, !!error && 'is-error', disabled && 'is-disabled', className)}>
      {label ? (
        <label className="nb-field__label t-footnote" htmlFor={id}>
          {label}
        </label>
      ) : null}
      <div className="nb-field__box">
        {icon ? (
          <span className="nb-field__icon" aria-hidden="true">
            {icon}
          </span>
        ) : null}
        {multiline ? (
          <textarea
            {...shared}
            ref={inputRef as Ref<HTMLTextAreaElement>}
            className="nb-field__input t-body"
            rows={1}
            // field-sizing grows the box with its content; max-height caps it at maxRows.
            style={{ maxHeight: maxRows * 22 + 2 }}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && onSubmit && !e.nativeEvent.isComposing) {
                e.preventDefault();
                onSubmit();
              }
            }}
          />
        ) : (
          <input
            {...shared}
            ref={inputRef as Ref<HTMLInputElement>}
            className="nb-field__input t-body"
            type={type}
            inputMode={inputMode}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && onSubmit && !e.nativeEvent.isComposing) {
                e.preventDefault();
                onSubmit();
              }
            }}
          />
        )}
        {clearable && !trailing && value ? (
          <button
            type="button"
            className="nb-field__clear"
            aria-label={t.clear}
            // Keep the keyboard up: do not let the button take focus.
            onPointerDown={(e) => e.preventDefault()}
            onClick={() => onChange('')}
          >
            <X size={12} strokeWidth={3} />
          </button>
        ) : null}
        {trailing ? <span className="nb-field__trailing">{trailing}</span> : null}
      </div>
      {note ? (
        <p id={noteId} className="nb-field__note t-footnote" role={error ? 'alert' : undefined}>
          {note}
        </p>
      ) : null}
    </div>
  );
}
