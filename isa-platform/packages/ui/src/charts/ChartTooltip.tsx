import type { ReactNode } from 'react';

const WIDTH = 176; // the tooltip's max width, so it can flip before it crosses the container edge

/**
 * Positioned absolutely inside the chart's own wrapper (never fixed, which would scroll away from its chart),
 * flipped to the other side of the point near the right edge, and shown at once with no enter animation.
 */
export function ChartTooltip({
  left,
  top,
  containerWidth,
  children,
}: {
  left: number;
  top: number;
  containerWidth: number;
  children: ReactNode;
}) {
  const flip = left + 12 + WIDTH > containerWidth;
  return (
    <div
      className="isa-chart__tooltip"
      style={{ left: flip ? left - 12 - WIDTH : left + 12, top: Math.max(0, top - 12), width: WIDTH }}
      aria-hidden="true"
    >
      {children}
    </div>
  );
}
