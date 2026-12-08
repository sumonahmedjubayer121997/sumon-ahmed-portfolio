import type { ReactNode } from 'react';

/**
 * Every component that shows data has four states, built together. A discriminated union forces each one to
 * exist: with loose optional fields TypeScript would allow a render path that handles none of them.
 */
export type DataState<T> =
  { status: 'loading' } | { status: 'empty' } | { status: 'error'; message: string } | { status: 'ready'; data: T };

export const loading = { status: 'loading' } as const;
export const empty = { status: 'empty' } as const;
export const failed = (message: string) => ({ status: 'error', message }) as const;
export const ready = <T,>(data: T) => ({ status: 'ready', data }) as const;

export interface StateViewProps<T> {
  state: DataState<T>;
  loading: () => ReactNode;
  empty: () => ReactNode;
  error: (message: string) => ReactNode;
  children: (data: T) => ReactNode;
}

/** Renders exactly one arm per state. Every arm is a required prop, so none can be forgotten. */
export function StateView<T>({ state, loading, empty, error, children }: StateViewProps<T>) {
  switch (state.status) {
    case 'loading':
      return <>{loading()}</>;
    case 'empty':
      return <>{empty()}</>;
    case 'error':
      return <>{error(state.message)}</>;
    case 'ready':
      return <>{children(state.data)}</>;
  }
}
