import {
  useId,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';

/**
 * Form fields with their label, hint and error tied to the input (for/id, aria-describedby, aria-invalid), so a
 * screen reader announces all three. Errors appear on blur, not on every keystroke: these forms are rare and
 * consequential, and telling someone £1 is too small while they are typing £1,000 helps nobody.
 */
interface FieldShell {
  label: string;
  hint?: string | undefined;
  error?: string | undefined;
}

function useFieldIds(error: string | undefined, hint: string | undefined) {
  const id = useId();
  const describedBy = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ') || undefined;
  return { id, describedBy };
}

function Frame({ id, label, hint, error, children }: FieldShell & { id: string; children: ReactNode }) {
  return (
    <div className="isa-field">
      <label className="isa-field__label" htmlFor={id}>
        {label}
      </label>
      {hint && (
        <span className="isa-field__hint" id={`${id}-hint`}>
          {hint}
        </span>
      )}
      {children}
      {error && (
        <span className="isa-field__error" id={`${id}-error`}>
          {error}
        </span>
      )}
    </div>
  );
}

export function TextField({ label, hint, error, ...input }: FieldShell & InputHTMLAttributes<HTMLInputElement>) {
  const { id, describedBy } = useFieldIds(error, hint);
  return (
    <Frame id={id} label={label} hint={hint} error={error}>
      <input
        id={id}
        className="isa-input"
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        {...input}
      />
    </Frame>
  );
}

export function TextArea({ label, hint, error, ...input }: FieldShell & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const { id, describedBy } = useFieldIds(error, hint);
  return (
    <Frame id={id} label={label} hint={hint} error={error}>
      <textarea
        id={id}
        className="isa-input isa-input--area"
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        {...input}
      />
    </Frame>
  );
}

export function SelectField({
  label,
  hint,
  error,
  children,
  ...input
}: FieldShell & SelectHTMLAttributes<HTMLSelectElement>) {
  const { id, describedBy } = useFieldIds(error, hint);
  return (
    <Frame id={id} label={label} hint={hint} error={error}>
      <select
        id={id}
        className="isa-input"
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        {...input}
      >
        {children}
      </select>
    </Frame>
  );
}

/** A small set of exclusive choices shown together, such as emotional state 1 to 5. */
export function RadioRow<V extends string>({
  label,
  hint,
  error,
  name,
  options,
  value,
  onChange,
}: FieldShell & {
  name: string;
  options: readonly { value: V; label: string }[];
  value: V | '';
  onChange: (v: V) => void;
}) {
  const id = useId();
  return (
    <fieldset
      className="isa-field isa-radio"
      aria-describedby={[hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ') || undefined}
    >
      <legend className="isa-field__label">{label}</legend>
      {hint && (
        <span className="isa-field__hint" id={`${id}-hint`}>
          {hint}
        </span>
      )}
      <div className="isa-radio__options">
        {options.map((o) => (
          <label key={o.value} className="isa-radio__option">
            <input
              type="radio"
              name={name}
              value={o.value}
              checked={value === o.value}
              onChange={() => onChange(o.value)}
            />
            <span>{o.label}</span>
          </label>
        ))}
      </div>
      {error && (
        <span className="isa-field__error" id={`${id}-error`}>
          {error}
        </span>
      )}
    </fieldset>
  );
}
