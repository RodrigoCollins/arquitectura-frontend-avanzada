import { type Compiled, compile } from '../compile.ts';

const srgb = (r: number, g: number, b: number) => ({
  $type: 'color',
  $value: { colorSpace: 'srgb', components: [r, g, b] },
});

/** Two brands (`a`, `b`) and two themes (`light`, `dark`), with one deprecated alias. */
export const FIXTURE_FILES: Readonly<Record<string, unknown>> = {
  'core.json': {
    palette: {
      black: srgb(0, 0, 0),
      white: srgb(1, 1, 1),
      blue: srgb(0, 0, 1),
      ink: { $value: '{palette.black}', $deprecated: 'Use {color.ink}.' },
    },
  },
  'brand/a.json': { brand: { select: { $value: '{palette.blue}' } } },
  'brand/b.json': { brand: { select: { $value: '{palette.black}' } } },
  'theme/light.json': {
    color: {
      $type: 'color',
      ink: { $value: '{palette.black}', $description: 'Text.' },
      canvas: { $value: '{palette.white}' },
    },
  },
  'theme/dark.json': {
    color: {
      $type: 'color',
      ink: { $value: '{palette.white}' },
      canvas: { $value: '{palette.black}' },
    },
  },
};

export const FIXTURE_RESOLVER = {
  version: '2025.10',
  sets: { core: { sources: [{ $ref: 'core.json' }] } },
  modifiers: {
    brand: {
      contexts: { a: [{ $ref: 'brand/a.json' }], b: [{ $ref: 'brand/b.json' }] },
      default: 'a',
    },
    theme: {
      contexts: { light: [{ $ref: 'theme/light.json' }], dark: [{ $ref: 'theme/dark.json' }] },
      default: 'light',
    },
  },
  resolutionOrder: [
    { $ref: '#/sets/core' },
    { $ref: '#/modifiers/brand' },
    { $ref: '#/modifiers/theme' },
  ],
};

export function compiledFixture(): Compiled {
  const result = compile(FIXTURE_RESOLVER, (ref) => FIXTURE_FILES[ref]);
  if (!result.ok) throw new Error(`the fixture does not compile: ${result.issues[0]?.code}`);
  return result.compiled;
}
