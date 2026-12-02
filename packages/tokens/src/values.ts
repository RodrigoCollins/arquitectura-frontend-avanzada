import { issue, type TokenIssue } from './issues.ts';

export type Formatted = { ok: true; css: string } | { ok: false; issue: TokenIssue };

/** The types this compiler outputs (Format module 2025.10, section 8). */
export const SUPPORTED_TYPES = [
  'color',
  'dimension',
  'fontFamily',
  'fontWeight',
  'duration',
  'number',
] as const;

/** Types the format defines that this compiler does not output yet (sections 8 and 9). */
const UNSUPPORTED_TYPES = [
  'cubicBezier',
  'strokeStyle',
  'border',
  'transition',
  'shadow',
  'gradient',
  'typography',
];

/** Format module 2025.10, section 8.4: the string aliases of a font weight. */
const FONT_WEIGHTS: Readonly<Record<string, number>> = {
  thin: 100,
  hairline: 100,
  'extra-light': 200,
  'ultra-light': 200,
  light: 300,
  normal: 400,
  regular: 400,
  book: 400,
  medium: 500,
  'semi-bold': 600,
  'demi-bold': 600,
  bold: 700,
  'extra-bold': 800,
  'ultra-bold': 800,
  black: 900,
  heavy: 900,
  'extra-black': 950,
  'ultra-black': 950,
};

const GENERIC_FAMILIES = new Set([
  'serif',
  'sans-serif',
  'monospace',
  'cursive',
  'fantasy',
  'system-ui',
  'ui-serif',
  'ui-sans-serif',
  'ui-monospace',
  'ui-rounded',
  'math',
  'emoji',
  'fangsong',
]);

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isUnit = (value: unknown): value is number =>
  typeof value === 'number' && value >= 0 && value <= 1;
const byte = (component: number) => Math.round(component * 255);
const hexOf = (components: readonly number[]) =>
  `#${components.map((c) => byte(c).toString(16).padStart(2, '0')).join('')}`;

/**
 * The sRGB components of a colour value, or null. Shared with the contrast check, which needs
 * the numbers rather than the CSS.
 */
export function srgbComponents(value: unknown): readonly [number, number, number] | null {
  if (!isObject(value) || value['colorSpace'] !== 'srgb') return null;
  const components: unknown = value['components'];
  if (!Array.isArray(components)) return null;
  const [red, green, blue, ...rest] = components;
  if (!isUnit(red) || !isUnit(green) || !isUnit(blue) || rest.length > 0) return null;
  return [red, green, blue];
}

function formatColor(value: unknown, path: string): Formatted {
  const fail = (message: string): Formatted => ({
    ok: false,
    issue: issue('INVALID_VALUE', path, message),
  });
  if (!isObject(value) || typeof value['colorSpace'] !== 'string') {
    return fail('a colour is an object with colorSpace and components (Color module 2025.10).');
  }
  if (value['colorSpace'] !== 'srgb') {
    return {
      ok: false,
      issue: issue('UNSUPPORTED_TYPE', path, `colorSpace "${value['colorSpace']}": only srgb.`),
    };
  }
  const components = srgbComponents(value);
  if (components === null) return fail('srgb takes three components between 0 and 1.');
  const alpha = value['alpha'] ?? 1;
  if (!isUnit(alpha)) return fail('alpha is a number between 0 and 1.');
  const hex = hexOf(components);
  const fallback = value['hex'];
  if (fallback !== undefined && (typeof fallback !== 'string' || fallback.toLowerCase() !== hex)) {
    return fail(`hex ${String(fallback)} does not match the components (${hex}).`);
  }
  if (alpha === 1) return { ok: true, css: hex };
  return { ok: true, css: `rgb(${components.map(byte).join(' ')} / ${alpha})` };
}

function formatMeasure(value: unknown, path: string, units: readonly string[]): Formatted {
  if (
    isObject(value) &&
    typeof value['value'] === 'number' &&
    Number.isFinite(value['value']) &&
    typeof value['unit'] === 'string' &&
    units.includes(value['unit'])
  ) {
    return { ok: true, css: `${value['value']}${value['unit']}` };
  }
  return {
    ok: false,
    issue: issue('INVALID_VALUE', path, `expected { value: number, unit: ${units.join(' | ')} }.`),
  };
}

function formatFamily(value: unknown, path: string): Formatted {
  const names = typeof value === 'string' ? [value] : value;
  if (
    !Array.isArray(names) ||
    names.length === 0 ||
    !names.every((name) => typeof name === 'string' && name !== '')
  ) {
    return {
      ok: false,
      issue: issue('INVALID_VALUE', path, 'a font family is a name or a non-empty list of names.'),
    };
  }
  const css = names
    .map((name: string) =>
      GENERIC_FAMILIES.has(name)
        ? name
        : `"${name.replaceAll('\\', '\\\\').replaceAll('"', '\\"')}"`,
    )
    .join(', ');
  return { ok: true, css };
}

function formatWeight(value: unknown, path: string): Formatted {
  const weight = typeof value === 'string' ? FONT_WEIGHTS[value] : value;
  if (typeof weight === 'number' && weight >= 1 && weight <= 1000) {
    return { ok: true, css: String(weight) };
  }
  return {
    ok: false,
    issue: issue('INVALID_VALUE', path, 'a font weight is 1 to 1000 or one of the format aliases.'),
  };
}

/** Validates a literal `$value` against its type and writes it as CSS. */
export function formatValue(type: string, value: unknown, path: string): Formatted {
  switch (type) {
    case 'color':
      return formatColor(value, path);
    case 'dimension':
      return formatMeasure(value, path, ['px', 'rem']);
    case 'duration':
      return formatMeasure(value, path, ['ms', 's']);
    case 'fontFamily':
      return formatFamily(value, path);
    case 'fontWeight':
      return formatWeight(value, path);
    case 'number':
      return typeof value === 'number' && Number.isFinite(value)
        ? { ok: true, css: String(value) }
        : { ok: false, issue: issue('INVALID_VALUE', path, 'a number token holds a JSON number.') };
    default:
      return {
        ok: false,
        issue: UNSUPPORTED_TYPES.includes(type)
          ? issue('UNSUPPORTED_TYPE', path, `type "${type}" is not compiled yet.`)
          : issue('INVALID_TYPE', path, `"${type}" is not a DTCG type.`),
      };
  }
}
