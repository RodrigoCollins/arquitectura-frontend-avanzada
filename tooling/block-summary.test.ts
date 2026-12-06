import { describe, expect, it } from 'vitest';
import { componentUses, definitionsIn, renameComponent } from './block-summary';

const hero = '/repo/packages/registry/src/blocks/hero/index.ts';
const heroSource = `import { defineBlock } from '../../define-block';
export const hero = defineBlock({
  type: 'hero',
  version: 1,
  schema,
  // The text a preview shows: not the 'component' of a view.
  component: (props) => props.title,
});
`;
const definitions = definitionsIn([{ file: hero, source: heroSource }]);

const rename = (source: string, file = '/repo/packages/registry/src/note.ts') =>
  renameComponent(source, file, definitions);

describe('definitionsIn', () => {
  it('names the definitions each module exports, by file', () => {
    expect(definitions).toEqual(new Map([[hero, new Set(['hero'])]]));
  });
});

describe('renameComponent: the block-component codemod (ADR-0005)', () => {
  it('renames the component of a defineBlock config, and nothing in comments or strings', () => {
    const { source, renamed, left } = rename(heroSource, hero);
    expect(source).toBe(heroSource.replace('  component: (props)', '  summary: (props)'));
    expect(renamed).toBe(1);
    expect(left).toEqual([]);
  });

  it('keeps the local name of a shorthand property', () => {
    expect(rename('defineBlock({ type, component });').source).toBe(
      'defineBlock({ type, summary: component });',
    );
  });

  it('renames a read of a definition this module defines', () => {
    const before = 'const note = defineBlock({ type }); note.component?.(props);';
    expect(rename(before).source).toBe(
      'const note = defineBlock({ type }); note.summary?.(props);',
    );
  });

  it('renames a read of a definition another module exports, under any local name', () => {
    const test = '/repo/packages/registry/src/blocks/hero/hero.test.ts';
    const before = "import { hero as banner } from '.';\nbanner.component?.({ title: 'Sale' });\n";
    expect(rename(before, test).source).toBe(
      "import { hero as banner } from '.';\nbanner.summary?.({ title: 'Sale' });\n",
    );
  });

  it('leaves a component key of any other call alone, and counts nothing there', () => {
    const before = "render({ component: View }); const x = { component: 'a' };";
    expect(rename(before)).toEqual({ source: before, renamed: 0, left: [] });
  });

  it('leaves what it cannot prove to a person, with the line: a read of an unknown object', () => {
    const before =
      'const definition = registry.definitions[0];\n\ndefinition?.component?.(props);\n';
    expect(rename(before)).toEqual({
      source: before,
      renamed: 0,
      left: [
        { file: '/repo/packages/registry/src/note.ts', line: 3, kind: 'read', fixable: false },
      ],
    });
  });

  it('leaves a type that names the field to a person', () => {
    const before = 'type C<D> = D extends { readonly component?: infer C } ? C : never;';
    expect(rename(before).left).toEqual([
      { file: '/repo/packages/registry/src/note.ts', line: 1, kind: 'type', fixable: false },
    ]);
  });

  it('changes nothing the second time', () => {
    const once = rename(heroSource, hero).source;
    expect(rename(once, hero)).toEqual({ source: once, renamed: 0, left: [] });
  });
});

describe('componentUses: what the fitness function counts', () => {
  it('counts every use, the ones the codemod fixes and the ones it leaves', () => {
    const source = `const note = defineBlock({ component: () => 'a' });
note.component;
thing.component;
`;
    expect(componentUses(source, '/repo/a.ts', definitions)).toEqual([
      { file: '/repo/a.ts', line: 1, kind: 'config', fixable: true },
      { file: '/repo/a.ts', line: 2, kind: 'read', fixable: true },
      { file: '/repo/a.ts', line: 3, kind: 'read', fixable: false },
    ]);
  });

  it('reads TSX', () => {
    const source = 'const node = <View>{note.component}</View>; const note = defineBlock({});';
    expect(componentUses(source, '/repo/a.tsx', definitions)).toHaveLength(1);
  });
});

describe('found by the review of chapter 16', () => {
  const count = (source: string) =>
    componentUses(source, '/repo/a.ts', definitions).map(
      ({ kind, fixable }) => `${kind}${fixable ? '' : '?'}`,
    );

  it('counts a string key, a computed read, a destructured read and a method signature', () => {
    expect(
      count(`const note = defineBlock({ 'component': () => 'a' });
note['component'];
const { component } = note;
interface I { component(): void }
`),
    ).toEqual(['config?', 'read?', 'read?', 'type?']);
  });

  it("renames only a defineBlock called by its own name, never another library's method", () => {
    expect(rename('other.defineBlock({ component: View });').renamed).toBe(0);
  });
});
