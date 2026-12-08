declare const brand: unique symbol;
type Brand<T, B> = T & { readonly [brand]: B };

/** An amount in pounds sterling. */
export type GBP = Brand<number, 'GBP'>;
/** A rate or share as a decimal fraction: 0.0714 means 7.14%. The only percentage representation in the system. */
export type Pct = Brand<number, 'Pct'>;
/** Basis points: 714 means 7.14%. Display and input only; convert with fromBasisPoints. */
export type BasisPt = Brand<number, 'BasisPt'>;

export const gbp = (n: number) => n as GBP;
export const pct = (n: number) => n as Pct;
export const basisPt = (n: number) => n as BasisPt;

export const fromBasisPoints = (bp: BasisPt): Pct => pct(bp / 10_000);
export const toBasisPoints = (p: Pct): BasisPt => basisPt(p * 10_000);

// Assigning across brands is a compile error rather than a silent bug:
//   const wrong: GBP = pct(0.05);
