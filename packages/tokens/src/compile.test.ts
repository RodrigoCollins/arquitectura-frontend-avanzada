import { describe, expect, it } from 'vitest';
import { compile } from './compile.ts';

const srgb = (r: number, g: number, b: number) => ({
  $type: 'color',
  $value: { colorSpace: 'srgb', components: [r, g, b] },
});

const files: Record<string, unknown> = {
  'core.json': { palette: { black: srgb(0, 0, 0), white: srgb(1, 1, 1), blue: srgb(0, 0, 1) } },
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

const resolver = {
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

const read = (source: Record<string, unknown>) => (ref: string) => source[ref];
const compiled = (document: unknown = resolver, source = files) => {
  const result = compile(document, read(source));
  if (!result.ok) throw new Error(result.issues.map((i) => `${i.code} ${i.path}`).join('\n'));
  return result.compiled;
};
const codes = (document: unknown, source = files) => {
  const result = compile(document, read(source));
  return result.ok ? [] : result.issues.map(({ code, path }) => [code, path]);
};

describe('compile', () => {
  it('reads the brands and themes from the resolver modifiers, defaults first', () => {
    const { brands, themes } = compiled();
    expect(brands).toEqual(['a', 'b']);
    expect(themes).toEqual(['light', 'dark']);
  });

  it('describes each token once, in source order, with its CSS name and TypeScript key', () => {
    const ink = compiled().tokens.find(({ path }) => path === 'color.ink');
    expect(ink).toEqual({
      path: 'color.ink',
      cssVar: '--color-ink',
      key: 'colorInk',
      type: 'color',
      description: 'Text.',
      deprecated: false,
    });
    expect(compiled().tokens.map(({ path }) => path)).toEqual([
      'palette.black',
      'palette.white',
      'palette.blue',
      'brand.select',
      'color.ink',
      'color.canvas',
    ]);
  });

  it('resolves every brand and theme, later sources winning (Resolver module, 4.1.4)', () => {
    const { values } = compiled();
    expect(values['a']?.['dark']?.get('color.ink')?.css).toBe('#ffffff');
    expect(values['b']?.['light']?.get('brand.select')).toMatchObject({
      css: '#000000',
      reference: 'palette.black',
    });
  });

  it('resolves aliases after merging, so a theme may point at a token of the brand', () => {
    const source = {
      ...files,
      'theme/light.json': {
        color: {
          $type: 'color',
          ink: { $value: '{brand.select}' },
          canvas: { $value: '{palette.white}' },
        },
      },
    };
    const { values } = compiled(resolver, source);
    expect(values['b']?.['light']?.get('color.ink')?.css).toBe('#000000');
    expect(values['a']?.['light']?.get('color.ink')?.css).toBe('#0000ff');
  });

  it('names a token one theme defines and another does not', () => {
    const source = {
      ...files,
      'theme/dark.json': { color: { $type: 'color', ink: { $value: '{palette.white}' } } },
    };
    expect(codes(resolver, source)).toEqual([['MISSING_IN_CONTEXT', 'color.canvas']]);
  });

  it('reports the issues of every brand and theme, each once', () => {
    const source = {
      ...files,
      'theme/dark.json': {
        color: { $type: 'color', ink: { $value: '{palette.grey}' }, canvas: { $value: 3 } },
      },
    };
    expect(codes(resolver, source)).toEqual([
      ['UNKNOWN_REFERENCE', 'color.ink'],
      ['INVALID_VALUE', 'color.canvas'],
    ]);
  });

  it('names two paths that become one custom property', () => {
    const source = {
      ...files,
      'core.json': {
        ...(files['core.json'] as object),
        a: { 'b-c': { $type: 'number', $value: 1 } },
        'a-b': { c: { $type: 'number', $value: 2 } },
      },
    };
    expect(codes(resolver, source)).toEqual([['NAME_COLLISION', 'a-b.c']]);
  });

  it('names a group that $extends another: the compiler does not inherit, it says so', () => {
    const source = {
      ...files,
      'theme/dark.json': {
        color: {
          $type: 'color',
          $extends: '{color}',
          ink: { $value: '{palette.white}' },
          canvas: { $value: '{palette.black}' },
        },
      },
    };
    expect(codes(resolver, source)).toEqual([['UNSUPPORTED_FEATURE', 'color.$extends']]);
  });

  it('names a resolver outside the subset it reads', () => {
    expect(codes({ ...resolver, version: '2024' })).toEqual([['INVALID_RESOLVER', 'version']]);
    const noDefault = {
      ...resolver,
      modifiers: { ...resolver.modifiers, theme: { contexts: resolver.modifiers.theme.contexts } },
    };
    expect(codes(noDefault)).toEqual([['INVALID_RESOLVER', 'modifiers.theme']]);
    const extra = { ...resolver, modifiers: { ...resolver.modifiers, density: { contexts: {} } } };
    expect(codes(extra)).toEqual([['INVALID_RESOLVER', 'modifiers.density']]);
    expect(codes({ ...resolver, resolutionOrder: [{ $ref: '#/sets/nope' }] })).toEqual([
      ['INVALID_RESOLVER', 'resolutionOrder.0'],
    ]);
    expect(codes(resolver, { ...files, 'core.json': undefined })).toEqual([
      ['INVALID_RESOLVER', 'core.json'],
    ]);
  });
});
