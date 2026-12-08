import type { ReactNode } from 'react';

export type SortDir = 'asc' | 'desc';

export interface Column<R> {
  key: string;
  header: string;
  /** Numbers right-aligned with tabular figures; text left-aligned. */
  align?: 'left' | 'right';
  render: (row: R) => ReactNode;
  /** When given, the column can be sorted by clicking its header. */
  sortValue?: (row: R) => number | string | null;
}

export interface DataTableProps<R> {
  caption: string;
  columns: readonly Column<R>[];
  rows: readonly R[];
  rowKey: (row: R) => string;
  /** Sort state is controlled by the caller, so it can live in the URL. */
  sort?: { key: string; dir: SortDir };
  onSort?: (key: string, dir: SortDir) => void;
  footer?: ReactNode;
}

/** Sorts a copy of rows by a column's sortValue; nulls always last. */
export function sortRows<R>(
  rows: readonly R[],
  columns: readonly Column<R>[],
  sort?: { key: string; dir: SortDir },
): R[] {
  if (!sort) return [...rows];
  const col = columns.find((c) => c.key === sort.key);
  if (!col?.sortValue) return [...rows];
  const get = col.sortValue;
  const sign = sort.dir === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    const x = get(a);
    const y = get(b);
    if (x === null) return y === null ? 0 : 1;
    if (y === null) return -1;
    return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y))) * sign;
  });
}

/**
 * Where precision lives. Right-aligned numbers, tabular figures, sortable headers that report their state to
 * assistive technology, and a sticky header. At most one row action, which belongs in a cell (a link to detail).
 */
export function DataTable<R>({ caption, columns, rows, rowKey, sort, onSort, footer }: DataTableProps<R>) {
  const sorted = sortRows(rows, columns, sort);
  return (
    // A scrollable region must be reachable by keyboard: focusable, and named after the table it scrolls.
    <div className="isa-table-wrap" tabIndex={0} role="region" aria-label={caption}>
      <table className="isa-table">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            {columns.map((c) => {
              const active = sort?.key === c.key;
              const ariaSort = active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined;
              return (
                <th key={c.key} scope="col" className={c.align === 'right' ? 'is-num' : undefined} aria-sort={ariaSort}>
                  {c.sortValue && onSort ? (
                    <button
                      type="button"
                      className="isa-table__sort"
                      onClick={() => onSort(c.key, active && sort.dir === 'desc' ? 'asc' : 'desc')}
                    >
                      {c.header}
                      <span aria-hidden="true" className="isa-table__arrow">
                        {active ? (sort.dir === 'asc' ? '↑' : '↓') : ''}
                      </span>
                    </button>
                  ) : (
                    c.header
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {sorted.map((r) => (
            <tr key={rowKey(r)}>
              {columns.map((c) => (
                <td key={c.key} className={c.align === 'right' ? 'is-num' : undefined}>
                  {c.render(r)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        {footer && <tfoot>{footer}</tfoot>}
      </table>
    </div>
  );
}
