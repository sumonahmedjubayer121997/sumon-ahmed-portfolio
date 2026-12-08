import { useCallback, useMemo, useState, type ChangeEvent } from 'react';
import type { z } from 'zod';

/**
 * Form state for the three forms (policy, journal, watchlist): raw strings while typing, parsed into the shared
 * schema from @isa/domain. Errors show once a field has been left (on blur), never on every keystroke, and all
 * at once on submit. Nothing auto-saves.
 */
export function useForm<V extends Record<string, string>, S extends z.ZodType>(
  initial: V,
  schema: S,
  parse: (values: V) => unknown,
) {
  const [values, setValues] = useState<V>(initial);
  const [touched, setTouched] = useState<Partial<Record<keyof V | string, boolean>>>({});
  const result = useMemo(() => schema.safeParse(parse(values)), [schema, parse, values]);

  const errors = useMemo(() => {
    const out: Record<string, string> = {};
    if (!result.success) {
      for (const issue of result.error.issues) {
        const key = String(issue.path[0] ?? '');
        out[key] ??= issue.message;
      }
    }
    return out;
  }, [result]);

  const set = useCallback((name: keyof V, value: string) => setValues((v) => ({ ...v, [name]: value })), []);
  const field = (name: keyof V & string) => ({
    name,
    value: values[name],
    onChange: (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => set(name, e.target.value),
    onBlur: () => setTouched((t) => ({ ...t, [name]: true })),
    error: touched[name] ? errors[name] : undefined,
  });
  /** Marks every field touched and returns the parsed value, or null when anything is invalid. */
  const validate = (): z.infer<S> | null => {
    setTouched(
      Object.fromEntries([...Object.keys(values), ...Object.keys(errors)].map((k) => [k, true])) as Partial<
        Record<keyof V | string, boolean>
      >,
    );
    return result.success ? result.data : null;
  };
  const reset = () => {
    setValues(initial);
    setTouched({});
  };
  return { values, set, field, errors, touched, validate, reset, valid: result.success };
}

/** '' → undefined; otherwise a number (NaN fails validation with the field's message). */
export const num = (s: string) => (s.trim() === '' ? undefined : Number(s.replace(/[£,\s]/g, '')));
/** A percentage typed by a person ('12.5') → the fraction stored everywhere (0.125). */
export const pctIn = (s: string) => {
  const n = num(s.replace('%', ''));
  return n === undefined ? undefined : n / 100;
};
/** The fraction → the percentage a person types, without float noise. */
export const pctOut = (f: number | null | undefined) => (f == null ? '' : String(Math.round(f * 100 * 1e6) / 1e6));
