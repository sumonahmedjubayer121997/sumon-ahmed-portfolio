import { ArrowDown, ArrowUp, Dash } from './icons';

export type Direction = 'up' | 'down' | 'flat';

export interface DeltaPillProps {
  direction: Direction;
  /** The magnitude without a sign, already formatted: "2.41%" or "£1,204". */
  value: string;
}

const WORD: Record<Direction, string> = { up: 'increase', down: 'decrease', flat: 'no change' };
const SIGN: Record<Direction, string> = { up: '+', down: '−', flat: '' };

/**
 * A change: arrow, explicit sign, value, tinted background. Colour is reinforcement, never the message: the
 * arrow is hidden from screen readers and a word carries the meaning instead.
 */
export function DeltaPill({ direction, value }: DeltaPillProps) {
  const Icon = direction === 'up' ? ArrowUp : direction === 'down' ? ArrowDown : Dash;
  return (
    <span className={`isa-pill isa-pill--${direction}`}>
      <Icon />
      <span aria-hidden="true">
        {SIGN[direction]}
        {value}
      </span>
      <span className="sr-only">
        {WORD[direction]} of {value}
      </span>
    </span>
  );
}

export function directionOf(change: number, epsilon = 1e-12): Direction {
  if (change > epsilon) return 'up';
  if (change < -epsilon) return 'down';
  return 'flat';
}
