import { AxisBottom, AxisLeft } from '@visx/axis';
import { GridRows } from '@visx/grid';
import type { ComponentProps } from 'react';

/**
 * Chrome defaults, applied so no chart has to remember them (guide chapter 21): horizontal hairline gridlines
 * only, no axis domain line, no tick marks, about five ticks whatever the width. Tick labels use the secondary
 * ink rather than the guide's tertiary: they are text, and tertiary ink fails text contrast (D-027).
 */
const label = { className: 'isa-chart__tick', fontSize: 11 } as const;

export function ChartAxisLeft(props: Omit<ComponentProps<typeof AxisLeft>, 'hideAxisLine' | 'hideTicks'>) {
  return (
    <AxisLeft
      hideAxisLine
      hideTicks
      numTicks={5}
      tickLabelProps={() => ({ ...label, textAnchor: 'end', dx: -4, dy: '0.33em' })}
      {...props}
    />
  );
}

export function ChartAxisBottom(props: Omit<ComponentProps<typeof AxisBottom>, 'hideAxisLine' | 'hideTicks'>) {
  return (
    <AxisBottom
      hideAxisLine
      hideTicks
      numTicks={5}
      tickLabelProps={() => ({ ...label, textAnchor: 'middle', dy: 4 })}
      {...props}
    />
  );
}

export function ChartGrid(props: ComponentProps<typeof GridRows>) {
  return <GridRows numTicks={5} className="isa-chart__grid" {...props} />;
}
