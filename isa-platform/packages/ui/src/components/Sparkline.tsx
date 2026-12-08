import { useMeasure } from '../hooks/useMeasure';
import { directionOf } from './Pill';

export interface SparklineProps {
  values: readonly number[];
  /**
   * When given, the sparkline is exposed as an image with this description. Without it, it is decorative:
   * in a list row the figures beside it already say what it shows.
   */
  label?: string;
}

const HEIGHT = 30; // matches --h-sparkline
const PAD = 2; // room for the end dot and the stroke

/**
 * A list unit, not a chart: no axes, no gridlines, no labels, no tooltip. One colour for the whole line, by the
 * period's net direction, and a dot on the final point. Fixed height; full width of its container.
 */
export function Sparkline({ values, label }: SparklineProps) {
  const [ref, { width }] = useMeasure<SVGSVGElement>();
  const direction = values.length >= 2 ? directionOf(values.at(-1)! - values[0]!) : 'flat';
  let d = '';
  let end: { x: number; y: number } | null = null;
  if (width > 0 && values.length >= 2) {
    const min = Math.min(...values);
    const max = Math.max(...values);
    const span = max - min || 1;
    const x = (i: number) => PAD + (i / (values.length - 1)) * (width - 2 * PAD);
    const y = (v: number) => (max === min ? HEIGHT / 2 : PAD + (1 - (v - min) / span) * (HEIGHT - 2 * PAD));
    d = values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('');
    end = { x: x(values.length - 1), y: y(values.at(-1)!) };
  }
  return (
    <svg
      ref={ref}
      className={`isa-sparkline isa-sparkline--${direction}`}
      height={HEIGHT}
      {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}
    >
      {d && <path d={d} />}
      {end && <circle cx={end.x} cy={end.y} r={2.5} />}
    </svg>
  );
}
