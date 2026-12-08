/**
 * Colour arithmetic for validating the token palette: WCAG contrast, colour-vision-deficiency simulation
 * (Machado, Oliveira & Fernandes 2009, full severity, in linear RGB) and perceptual distance in OKLab.
 * Used by tokens.test.ts and by the Foundations stories, never at runtime in the application.
 */

export type Rgb = [number, number, number];
export type Vision = 'normal' | 'protan' | 'deutan' | 'tritan';
export const VISIONS: Vision[] = ['normal', 'protan', 'deutan', 'tritan'];

export function parseHex(hex: string): Rgb {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) throw new Error(`not a 6-digit hex colour: ${hex}`);
  const n = parseInt(m[1]!, 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

export function luminance(hex: string): number {
  const [r, g, b] = parseHex(hex).map(toLinear) as Rgb;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG 2.x contrast ratio, from 1 to 21. */
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

const MACHADO: Record<Exclude<Vision, 'normal'>, number[][]> = {
  protan: [
    [0.152286, 1.052583, -0.204868],
    [0.114503, 0.786281, 0.099216],
    [-0.003882, -0.048116, 1.051998],
  ],
  deutan: [
    [0.367322, 0.860646, -0.227968],
    [0.280085, 0.672501, 0.047413],
    [-0.01182, 0.04294, 0.968881],
  ],
  tritan: [
    [1.255528, -0.076749, -0.178779],
    [-0.078411, 0.930809, 0.147602],
    [0.004733, 0.691367, 0.3039],
  ],
};

function simulate(hex: string, vision: Vision): Rgb {
  const lin = parseHex(hex).map(toLinear) as Rgb;
  if (vision === 'normal') return lin;
  const m = MACHADO[vision];
  return m.map((row) => Math.min(1, Math.max(0, row[0]! * lin[0] + row[1]! * lin[1] + row[2]! * lin[2]))) as Rgb;
}

function oklab([r, g, b]: Rgb): Rgb {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

/** Perceptual distance (OKLab, ×100) between two colours as seen with the given vision. */
export function distance(a: string, b: string, vision: Vision = 'normal'): number {
  const [l1, a1, b1] = oklab(simulate(a, vision));
  const [l2, a2, b2] = oklab(simulate(b, vision));
  return 100 * Math.hypot(l1 - l2, a1 - a2, b1 - b2);
}

/** OKLab lightness (0 to 1) and chroma. */
export function lightnessChroma(hex: string): { l: number; c: number } {
  const [l, a, b] = oklab(simulate(hex, 'normal'));
  return { l, c: Math.hypot(a, b) };
}

/** Parses the custom properties of tokens.css into light and dark maps (dark inherits what it does not override). */
export function parseTokens(css: string): { light: Record<string, string>; dark: Record<string, string> } {
  const block = (selector: RegExp) => {
    const m = selector.exec(css);
    if (!m) throw new Error(`block not found: ${selector}`);
    const body = css.slice(m.index + m[0].length, css.indexOf('}', m.index));
    const out: Record<string, string> = {};
    for (const [, name, value] of body.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/--([\w-]+)\s*:\s*([^;]+);/g)) {
      out[name!] = value!.trim();
    }
    return out;
  };
  const light = block(/:root\s*\{/);
  const dark = { ...light, ...block(/\[data-theme='dark'\]\s*\{/) };
  return { light, dark };
}
