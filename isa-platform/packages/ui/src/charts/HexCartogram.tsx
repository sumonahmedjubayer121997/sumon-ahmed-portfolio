import { useMemo } from 'react';
import { ChartSvg } from './ChartFrame';

/** A tile-grid world: one equal hexagon per country, placed roughly where it sits (column, row). */
export const HEX_GRID: Record<string, { name: string; col: number; row: number }> = {
  CA: { name: 'Canada', col: 1, row: 0 },
  IS: { name: 'Iceland', col: 4, row: 0 },
  NO: { name: 'Norway', col: 6, row: 0 },
  SE: { name: 'Sweden', col: 7, row: 0 },
  FI: { name: 'Finland', col: 8, row: 0 },
  US: { name: 'United States', col: 1, row: 1 },
  IE: { name: 'Ireland', col: 4, row: 1 },
  GB: { name: 'United Kingdom', col: 5, row: 1 },
  NL: { name: 'Netherlands', col: 6, row: 1 },
  DK: { name: 'Denmark', col: 7, row: 1 },
  PL: { name: 'Poland', col: 8, row: 1 },
  RU: { name: 'Russia', col: 10, row: 1 },
  MX: { name: 'Mexico', col: 1, row: 2 },
  FR: { name: 'France', col: 5, row: 2 },
  BE: { name: 'Belgium', col: 6, row: 2 },
  DE: { name: 'Germany', col: 7, row: 2 },
  CZ: { name: 'Czechia', col: 8, row: 2 },
  UA: { name: 'Ukraine', col: 9, row: 2 },
  KZ: { name: 'Kazakhstan', col: 11, row: 2 },
  KR: { name: 'South Korea', col: 15, row: 2 },
  JP: { name: 'Japan', col: 16, row: 2 },
  CO: { name: 'Colombia', col: 2, row: 3 },
  ES: { name: 'Spain', col: 4, row: 3 },
  CH: { name: 'Switzerland', col: 6, row: 3 },
  AT: { name: 'Austria', col: 7, row: 3 },
  HU: { name: 'Hungary', col: 8, row: 3 },
  TR: { name: 'Turkey', col: 10, row: 3 },
  CN: { name: 'China', col: 13, row: 3 },
  TW: { name: 'Taiwan', col: 15, row: 3 },
  BR: { name: 'Brazil', col: 2, row: 4 },
  PT: { name: 'Portugal', col: 4, row: 4 },
  IT: { name: 'Italy', col: 6, row: 4 },
  GR: { name: 'Greece', col: 8, row: 4 },
  IL: { name: 'Israel', col: 9, row: 4 },
  SA: { name: 'Saudi Arabia', col: 10, row: 4 },
  AE: { name: 'United Arab Emirates', col: 11, row: 4 },
  IN: { name: 'India', col: 12, row: 4 },
  HK: { name: 'Hong Kong', col: 14, row: 4 },
  CL: { name: 'Chile', col: 1, row: 5 },
  AR: { name: 'Argentina', col: 2, row: 5 },
  MA: { name: 'Morocco', col: 5, row: 5 },
  EG: { name: 'Egypt', col: 8, row: 5 },
  TH: { name: 'Thailand', col: 13, row: 5 },
  VN: { name: 'Vietnam', col: 14, row: 5 },
  PH: { name: 'Philippines', col: 15, row: 5 },
  NG: { name: 'Nigeria', col: 6, row: 6 },
  KE: { name: 'Kenya', col: 9, row: 6 },
  SG: { name: 'Singapore', col: 13, row: 6 },
  ID: { name: 'Indonesia', col: 14, row: 6 },
  ZA: { name: 'South Africa', col: 7, row: 7 },
  AU: { name: 'Australia', col: 15, row: 7 },
  NZ: { name: 'New Zealand', col: 16, row: 8 },
};

const COLS = 18;
const ROWS = 9;

/** Five sequential steps from the largest exposure down; countries with none are drawn in the sunken surface. */
export function exposureBin(share: number, max: number): 0 | 1 | 2 | 3 | 4 {
  const f = max > 0 ? share / max : 0;
  return f > 0.8 ? 4 : f > 0.6 ? 3 : f > 0.4 ? 2 : f > 0.2 ? 1 : 0;
}

/**
 * Exposure by country as a hex cartogram (guide chapter 25): every country the same size, so the United Kingdom
 * or Taiwan does not vanish beside Canada the way it would on a choropleth, where area reads as value. Shaded by
 * share of the portfolio, never by pounds. The guide's advice is to build this beside the plain bars and keep
 * whichever a reader finds easier.
 */
export function HexCartogram({
  exposure,
  width,
}: {
  exposure: readonly { country: string; weight: number }[];
  width: number;
}) {
  const r = Math.max(9, Math.min(22, width / (COLS * Math.sqrt(3))));
  const w = Math.sqrt(3) * r;
  const height = Math.ceil(ROWS * 1.5 * r + r);
  const byCode = useMemo(() => new Map(exposure.map((e) => [e.country, e.weight])), [exposure]);
  const max = Math.max(0, ...exposure.map((e) => e.weight));
  const top3 = [...exposure].sort((a, b) => b.weight - a.weight).slice(0, 3);
  const hex = (cx: number, cy: number) =>
    Array.from({ length: 6 }, (_, i) => {
      const a = (Math.PI / 180) * (60 * i - 30);
      return `${(cx + (r - 1) * Math.cos(a)).toFixed(1)},${(cy + (r - 1) * Math.sin(a)).toFixed(1)}`;
    }).join(' ');
  const unknown = exposure.filter((e) => !HEX_GRID[e.country]);
  return (
    <ChartSvg
      label={`Exposure by country, one equal hexagon per country. Largest: ${top3.map((e) => `${HEX_GRID[e.country]?.name ?? e.country} ${(e.weight * 100).toFixed(1)}%`).join(', ')}.${unknown.length ? ` Not placed on the grid: ${unknown.map((e) => e.country).join(', ')}.` : ''}`}
      width={width}
      height={height}
    >
      {Object.entries(HEX_GRID).map(([code, c]) => {
        const cx = r + c.col * w + (c.row % 2 ? w / 2 : 0);
        const cy = r + c.row * 1.5 * r;
        const share = byCode.get(code) ?? 0;
        return (
          <g key={code}>
            <polygon
              className={share > 0 ? `isa-hex isa-seq--${exposureBin(share, max)}` : 'isa-hex isa-hex--none'}
              points={hex(cx, cy)}
            />
            {share > 0 && r >= 14 && (
              <text
                className={`isa-hex__label${exposureBin(share, max) >= 3 ? ' isa-hex__label--strong' : ''}`}
                x={cx}
                y={cy}
                dy="0.33em"
                textAnchor="middle"
              >
                {code}
              </text>
            )}
          </g>
        );
      })}
    </ChartSvg>
  );
}

export const hexHeight = (width: number) => {
  const r = Math.max(9, Math.min(22, width / (COLS * Math.sqrt(3))));
  return Math.ceil(ROWS * 1.5 * r + r);
};
