import type { ReactNode } from 'react';
import { useMeasure } from '../hooks/useMeasure';
import { Disclosure } from '../components/Disclosure';
import { EmptyState, ErrorState, Skeleton } from '../components/States';
import type { DataState } from '../state';

export interface ChartFrameProps<T> {
  state: DataState<T>;
  /** Every state reserves this height, so a chart that loads or fails never moves what is below it. */
  height: number;
  /** Rendered once the data is ready and the width is known. */
  children: (data: T, size: { width: number; height: number }) => ReactNode;
  /** The same data as a table, behind a disclosure: the accessible equivalent, and the fastest debugging tool. */
  table?: (data: T) => ReactNode;
  /** One line under the chart: method, bin width, what a mark means. */
  caption?: (data: T) => ReactNode;
  emptyTitle?: string;
  emptyText?: string;
}

/**
 * Every chart's frame (guide chapter 21): four states at one fixed height, the chart sized from its container,
 * a caption, and a table view. Empty and error look different, because they call for different actions.
 */
export function ChartFrame<T>({
  state,
  height,
  children,
  table,
  caption,
  emptyTitle = 'No data for this range',
  emptyText,
  ...rest
}: ChartFrameProps<T>) {
  const [ref, { width }] = useMeasure<HTMLDivElement>();
  return (
    <figure className="isa-chart" {...rest}>
      <div ref={ref} className="isa-chart__plot" style={{ height }} aria-busy={state.status === 'loading' || undefined}>
        {state.status === 'loading' && <Skeleton height={`${height}px`} />}
        {state.status === 'empty' && <EmptyState title={emptyTitle}>{emptyText}</EmptyState>}
        {state.status === 'error' && <ErrorState title="This chart failed to load" message={state.message} />}
        {state.status === 'ready' && width > 0 && children(state.data, { width, height })}
      </div>
      {state.status === 'ready' && caption && <figcaption className="caption">{caption(state.data)}</figcaption>}
      {state.status === 'ready' && table && <Disclosure summary="View as table">{table(state.data)}</Disclosure>}
    </figure>
  );
}

/**
 * The svg element itself: one image to assistive technology, named by a sentence generated from the data so it
 * cannot go stale. Focusable when the chart responds to the keyboard.
 */
export function ChartSvg({
  label,
  width,
  height,
  focusable = false,
  children,
  ...handlers
}: {
  label: string;
  width: number;
  height: number;
  focusable?: boolean;
  children: ReactNode;
} & React.SVGProps<SVGSVGElement>) {
  return (
    <svg
      role="img"
      aria-label={label}
      width={width}
      height={height}
      className="isa-chart__svg"
      tabIndex={focusable ? 0 : undefined}
      {...handlers}
    >
      {children}
    </svg>
  );
}
