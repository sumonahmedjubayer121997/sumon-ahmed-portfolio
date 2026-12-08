/**
 * Guards shared by every formula. A formula that cannot produce a meaningful number throws: a thrown error
 * is found in testing, while a NaN propagates silently into a chart.
 */
export function assertFinite(value: number, name: string): void {
  if (!Number.isFinite(value)) throw new RangeError(`${name} must be a finite number, got ${value}`);
}

export function assertFiniteArray(values: readonly number[], name: string, minLength = 1): void {
  if (values.length < minLength) {
    throw new RangeError(
      `${name} needs at least ${minLength} value${minLength === 1 ? '' : 's'}, got ${values.length}`,
    );
  }
  values.forEach((v, i) => assertFinite(v, `${name}[${i}]`));
}

export function assertSameLength(a: readonly unknown[], b: readonly unknown[], what: string): void {
  if (a.length !== b.length) throw new RangeError(`${what}: lengths differ (${a.length} vs ${b.length})`);
}
