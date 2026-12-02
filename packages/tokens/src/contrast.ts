const HEX = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i;

/** WCAG 2.2, "relative luminance", for sRGB with 8-bit channels (`R8bit / 255`). */
function relativeLuminance(color: string): number {
  const match = HEX.exec(color);
  if (match === null) {
    throw new Error(`${color} is not an opaque #rrggbb colour: contrast needs one.`);
  }
  const [red, green, blue] = match.slice(1).map((channel) => {
    const srgb = Number.parseInt(channel, 16) / 255;
    return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

/**
 * WCAG 2.2, "contrast ratio": `(L1 + 0.05) / (L2 + 0.05)`, L1 the lighter. AA asks 4.5 for body
 * text (1.4.3) and 3 for user interface components (1.4.11).
 */
export function contrastRatio(foreground: string, background: string): number {
  const [lighter, darker] = [relativeLuminance(foreground), relativeLuminance(background)].sort(
    (a, b) => b - a,
  ) as [number, number];
  return (lighter + 0.05) / (darker + 0.05);
}
