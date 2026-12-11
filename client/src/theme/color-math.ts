/** Contraste WCAG, OKLab e simulação de daltonismo (matrizes de Machado et al., severidade 1). */

export type Rgb = readonly [number, number, number];
export type Cvd = 'protanopia' | 'deuteranopia' | 'tritanopia';
export const CVD_KINDS: readonly Cvd[] = ['protanopia', 'deuteranopia', 'tritanopia'];

const MACHADO: Record<Cvd, readonly Rgb[]> = {
  protanopia: [
    [0.152286, 1.052583, -0.204868],
    [0.114503, 0.786281, 0.099216],
    [-0.003882, -0.048116, 1.051998],
  ],
  deuteranopia: [
    [0.367322, 0.860646, -0.227968],
    [0.280085, 0.672501, 0.047413],
    [-0.01182, 0.04294, 0.968881],
  ],
  tritanopia: [
    [1.255528, -0.076749, -0.178779],
    [-0.078411, 0.930809, 0.147602],
    [0.004733, 0.691367, 0.3039],
  ],
};

export function parseHex(hex: string): Rgb {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) throw new Error(`cor inválida: ${hex}`);
  const n = parseInt(m[1]!, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

const toLinear = (c: number): number => {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};

function linear(hex: string): Rgb {
  const [r, g, b] = parseHex(hex);
  return [toLinear(r), toLinear(g), toLinear(b)];
}

export function relativeLuminance(hex: string): number {
  const [r, g, b] = linear(hex);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a: string, b: string): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

function simulate(rgb: Rgb, kind: Cvd | null): Rgb {
  if (!kind) return rgb;
  const m = MACHADO[kind];
  return [0, 1, 2].map((i) => m[i]![0] * rgb[0] + m[i]![1] * rgb[1] + m[i]![2] * rgb[2]) as unknown as Rgb;
}

function oklab(rgb: Rgb): Rgb {
  const [r, g, b] = rgb.map((v) => Math.min(1, Math.max(0, v))) as unknown as Rgb;
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

/** Distância euclidiana em OKLab × 100, com a visão simulada (`null` = visão típica). */
export function oklabDistance(a: string, b: string, kind: Cvd | null = null): number {
  const pa = oklab(simulate(linear(a), kind));
  const pb = oklab(simulate(linear(b), kind));
  return 100 * Math.hypot(pa[0] - pb[0], pa[1] - pb[1], pa[2] - pb[2]);
}

/** Matiz OKLCH em graus (0–360), na visão típica. */
export function oklchHue(hex: string): number {
  const [, a, b] = oklab(linear(hex));
  return ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360;
}
