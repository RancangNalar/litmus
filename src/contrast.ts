// Colour maths for text on, or in, a color. Pure: no DOM.

export interface Rgba {
  r: number;
  g: number;
  b: number;
  /** 0 to 1. */
  a: number;
}

export const BLACK: Rgba = { r: 0, g: 0, b: 0, a: 1 };
export const WHITE: Rgba = { r: 255, g: 255, b: 255, a: 1 };

/** `top` at the given opacity over an opaque `bottom`. */
export function over(top: Rgba, bottom: Rgba, opacity = 1): Rgba {
  const a = top.a * opacity;
  const mix = (t: number, b: number) => Math.round(t * a + b * (1 - a));
  return { r: mix(top.r, bottom.r), g: mix(top.g, bottom.g), b: mix(top.b, bottom.b), a: 1 };
}

/** WCAG relative luminance. */
export function luminance({ r, g, b }: Rgba): number {
  const linear = (v: number) => (v <= 10.31 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

export function contrast(x: Rgba, y: Rgba): number {
  const [hi, lo] = [luminance(x), luminance(y)].sort((a, b) => b - a);
  return (hi + 0.05) / (lo + 0.05);
}

/** Black or white, whichever has the better worst case against both ends. */
export function textOn(left: Rgba, right: Rgba): Rgba {
  const worst = (text: Rgba) => Math.min(contrast(text, left), contrast(text, right));
  return worst(BLACK) >= worst(WHITE) ? BLACK : WHITE;
}

/** WCAG AA for normal text. */
export const READABLE = 4.5;

/** `color`, moved toward `text` only as far as it must be to read on `background`. */
export function readable(color: Rgba, text: Rgba, background: Rgba): Rgba {
  for (let step = 0; step < 20; step++) {
    const mixed = over(text, color, step / 20);
    if (contrast(mixed, background) >= READABLE) return mixed;
  }
  return text;
}

/** Both ends of a gradient, readable, and readable halfway too: red and blue blend darker than either. */
export function readablePair(left: Rgba, right: Rgba, text: Rgba, background: Rgba): [Rgba, Rgba] {
  const ends = [readable(left, text, background), readable(right, text, background)] as const;
  for (let step = 0; step < 20; step++) {
    const [from, to] = ends.map((end) => over(text, end, step / 20));
    if (contrast(over(to, from, 0.5), background) >= READABLE) return [from, to];
  }
  return [text, text];
}

export const rgb = ({ r, g, b }: Rgba) => `rgb(${r}, ${g}, ${b})`;
