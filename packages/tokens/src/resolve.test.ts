import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { flatten } from './flatten.ts';
import { resolveTokens } from './resolve.ts';

const resolveTree = (tree: unknown) => resolveTokens(flatten(tree).tokens);
const codes = (tree: unknown) => resolveTree(tree).issues.map(({ code, path }) => [code, path]);

describe('resolveTokens', () => {
  it('follows a chain of references to the literal, keeping the direct target', () => {
    const { tokens, issues } = resolveTree({
      palette: { blue: { $type: 'color', $value: { colorSpace: 'srgb', components: [0, 0, 1] } } },
      brand: { select: { $value: '{palette.blue}' } },
      color: { select: { $type: 'color', $value: '{brand.select}', $description: 'Selection.' } },
    });
    expect(issues).toEqual([]);
    expect(tokens.get('color.select')).toEqual({
      path: 'color.select',
      type: 'color',
      css: '#0000ff',
      reference: 'brand.select',
      description: 'Selection.',
      deprecated: false,
    });
    expect(tokens.get('brand.select')?.type).toBe('color');
  });

  it('names a reference to a token that does not exist', () => {
    expect(codes({ a: { $type: 'number', $value: '{b}' } })).toEqual([['UNKNOWN_REFERENCE', 'a']]);
  });

  it('names every token of a cycle, and nothing else', () => {
    expect(
      codes({
        a: { $type: 'number', $value: '{b}' },
        b: { $type: 'number', $value: '{a}' },
        c: { $type: 'number', $value: 1 },
      }),
    ).toEqual([
      ['CIRCULAR_REFERENCE', 'a'],
      ['CIRCULAR_REFERENCE', 'b'],
    ]);
    expect(codes({ self: { $type: 'number', $value: '{self}' } })).toEqual([
      ['CIRCULAR_REFERENCE', 'self'],
    ]);
  });

  it('names a declared type that differs from the referenced type', () => {
    expect(
      codes({
        size: { $type: 'dimension', $value: { value: 1, unit: 'rem' } },
        ratio: { $type: 'number', $value: '{size}' },
      }),
    ).toEqual([['TYPE_MISMATCH', 'ratio']]);
  });

  it('names a literal token with no type', () => {
    expect(codes({ a: { $value: 1 } })).toEqual([['MISSING_TYPE', 'a']]);
  });

  it('treats a reference inside a longer string as a plain (invalid) value', () => {
    expect(
      codes({ a: { $type: 'number', $value: 1 }, b: { $type: 'number', $value: '{a} 2' } }),
    ).toEqual([['INVALID_VALUE', 'b']]);
  });
});

/**
 * A random token graph: each of `size` tokens is a literal or a reference to any token, itself
 * included. The oracle walks the pointers on its own: a token on a cycle comes back to itself.
 */
const graph = fc.integer({ min: 1, max: 12 }).chain((size) =>
  fc.array(
    fc.oneof(
      fc.integer({ min: 0, max: 99 }).map((n) => ({ literal: n })),
      fc.nat(size - 1).map((to) => ({ to })),
    ),
    {
      minLength: size,
      maxLength: size,
    },
  ),
);

type Node = { literal: number } | { to: number };
const treeOf = (nodes: readonly Node[], order: readonly number[]) =>
  Object.fromEntries(
    order.map((index) => {
      const node = nodes[index] as Node;
      return [
        `t${index}`,
        { $type: 'number', $value: 'to' in node ? `{t${node.to}}` : node.literal },
      ];
    }),
  );

function oracle(nodes: readonly Node[]) {
  const follow = (start: number) => {
    let at = start;
    for (let step = 0; step <= nodes.length; step += 1) {
      const node = nodes[at] as Node;
      if (!('to' in node)) return { value: String(node.literal), onCycle: false };
      at = node.to;
      if (at === start) return { value: null, onCycle: true };
    }
    return { value: null, onCycle: false };
  };
  return nodes.map((_, index) => follow(index));
}

describe('resolveTokens (properties)', () => {
  it('rejects exactly the tokens on a cycle and resolves every other token to its literal', () => {
    fc.assert(
      fc.property(graph, (nodes) => {
        const order = nodes.map((_, index) => index);
        const { tokens, issues } = resolveTree(treeOf(nodes, order));
        const expected = oracle(nodes);
        const cyclic = expected.flatMap(({ onCycle }, index) => (onCycle ? [`t${index}`] : []));
        expect(issues.map(({ path }) => path).sort()).toEqual(cyclic.sort());
        expect(issues.every(({ code }) => code === 'CIRCULAR_REFERENCE')).toBe(true);
        expected.forEach(({ value }, index) => {
          expect(tokens.get(`t${index}`)?.css ?? null).toBe(value);
        });
      }),
    );
  });

  it('is deterministic: the order of the source does not change the result', () => {
    fc.assert(
      fc.property(
        graph.chain((nodes) =>
          fc.tuple(
            fc.constant(nodes),
            fc.shuffledSubarray(
              nodes.map((_, i) => i),
              { minLength: nodes.length },
            ),
          ),
        ),
        ([nodes, shuffled]) => {
          const inOrder = resolveTree(
            treeOf(
              nodes,
              nodes.map((_, i) => i),
            ),
          );
          const reordered = resolveTree(treeOf(nodes, shuffled));
          const sorted = (map: typeof inOrder.tokens) =>
            [...map.entries()].sort(([a], [b]) => (a < b ? -1 : 1));
          expect(sorted(reordered.tokens)).toEqual(sorted(inOrder.tokens));
          expect(reordered.issues.map(({ path }) => path).sort()).toEqual(
            inOrder.issues.map(({ path }) => path).sort(),
          );
        },
      ),
    );
  });
});
