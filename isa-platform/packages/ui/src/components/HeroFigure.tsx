import { useAnimatedValue } from '../hooks/useAnimatedValue';

export interface HeroFigureProps {
  value: number;
  format: (n: number) => string;
  /** Read by screen readers instead of the moving digits. */
  label: string;
}

/**
 * The one piece of decorative motion worth keeping: when the figure changes it counts from the old value to
 * the new one, which shows that it changed and by roughly how much. It stays still when the value has not
 * changed, and under prefers-reduced-motion it simply updates.
 */
export function HeroFigure({ value, format, label }: HeroFigureProps) {
  const shown = useAnimatedValue(value, 400);
  return (
    <p className="hero">
      <span aria-hidden="true">{format(shown)}</span>
      <span className="sr-only">
        {label}: {format(value)}
      </span>
    </p>
  );
}
