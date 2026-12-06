import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import {
  admitRemoteBlocks,
  federateRegistry,
  isRemoteBlock,
  MAX_REMOTE_BLOCKS,
  MAX_SUMMARY_LENGTH,
} from './federation';
import { defineBlock, deprecatedFieldsOf, FALLBACK_TYPE, type FallbackBlock } from './index';
import { createRegistry } from './registry';
import { toToolDefinitions } from './tool-definition';

const hero = defineBlock({
  type: 'hero',
  version: 1,
  schema: z.object({ title: z.string().min(1) }),
  description: 'A page title.',
});

const local = createRegistry([hero]);

const summaryV1 = defineBlock({
  type: 'reviews-summary',
  version: 1,
  schema: z.object({ average: z.number().min(1).max(5) }),
  description: 'The average rating.',
});

const summary = defineBlock({
  type: 'reviews-summary',
  version: 2,
  schema: z.object({ average: z.number().min(1).max(5), count: z.number().int().min(0) }),
  description: 'The average rating and how many reviews it averages.',
  migrate: { from: summaryV1, up: (previous) => ({ ...previous, count: 0 }) },
});

/** The module a remote exposes, as the host receives it: data it did not write. */
const exposed = (blocks: unknown) => ({ blocks });

const admitted = (blocks: unknown) => admitRemoteBlocks('reviews', exposed(blocks), local.types);

describe('admitRemoteBlocks', () => {
  it('admits the blocks of its namespace with their version chain', () => {
    const result = admitted([summary]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const [block] = result.value;
    expect(block?.type).toBe('reviews-summary');
    expect(block?.version).toBe(2);
    expect(block?.migrate?.from.version).toBe(1);
    expect(Object.isFrozen(block)).toBe(true);
  });

  it("admits a remote block's summary, its own function", () => {
    const result = admitted([{ ...summaryV1, summary: () => '4.5 stars' }]);
    expect(result.ok && result.value[0]?.summary?.({ average: 4.5 } as never)).toBe('4.5 stars');
    expect(result.ok && deprecatedFieldsOf(result.value[0] as never)).toEqual([]);
  });

  // A remote is deployed on its own: one built against an older registry still sends component.
  it('admits a deprecated component as the summary, and keeps it visible as deprecated', () => {
    // As a registry of the expand step defines it: the component and the summary derived from it.
    const remote = (defineBlock as unknown as (config: object) => { summary?: unknown })({
      type: 'reviews-summary',
      version: 1,
      schema: summaryV1.schema,
      description: 'The average rating.',
      component: () => 4.5,
    });
    expect(remote.summary).toBeTypeOf('function');
    const result = admitted([remote]);
    expect(result.ok && result.value[0]?.summary?.({ average: 4.5 } as never)).toBe('4.5');
    expect(result.ok && deprecatedFieldsOf(result.value[0] as never)).toEqual([
      { type: 'reviews-summary', version: 1, field: 'component', replacement: 'summary' },
    ]);
  });

  // A remote's summary is its code, run by the host: its answer is read as text, bounded.
  it('reads a remote summary that throws, answers no text or answers too much, as bounded text', () => {
    const [thrower, number, long] = [
      () => {
        throw new Error('db password');
      },
      () => 4.5,
      () => 'x'.repeat(10_000),
    ].map((summary) => {
      const result = admitted([{ ...summaryV1, summary }]);
      return result.ok ? result.value[0]?.summary?.({ average: 4 } as never) : 'refused';
    });
    expect([thrower, number, long?.length]).toEqual(['', '', MAX_SUMMARY_LENGTH]);
  });

  it('refuses a component that is not a function, as a local block would', () => {
    const result = admitted([{ ...summaryV1, component: 42 }]);
    expect(result.ok ? '' : result.error).toContain('INVALID_SUMMARY');
  });

  it("refuses a summary that is not a function, in the host's words", () => {
    const result = admitted([{ ...summaryV1, summary: '<b>stars</b>' }]);
    expect(result.ok ? '' : result.error).toBe(
      'remote reviews: INVALID_SUMMARY: "reviews-summary" v1 has a summary that is not a function.',
    );
  });

  it('keeps its own copy: a remote that changes its export later changes nothing admitted', () => {
    const blocks = [{ ...summaryV1 }];
    const result = admitted(blocks);
    (blocks[0] as { type: string }).type = 'hero';
    expect(result.ok && result.value[0]?.type).toBe('reviews-summary');
  });

  it('reads each field once: a getter cannot answer the check and the copy differently', () => {
    let reads = 0;
    const block = {
      ...summaryV1,
      get type() {
        reads += 1;
        return reads === 1 ? 'reviews-summary' : 'hero';
      },
    };
    const result = admitted([block]);
    expect(result.ok && result.value[0]?.type).toBe('reviews-summary');
    expect(reads).toBe(1);
  });

  it('keeps the schema it admitted: a remote that swaps its validator later changes nothing', async () => {
    const schema = z.object({ average: z.number() });
    const result = admitted([{ ...summaryV1, schema }]);
    Object.defineProperty(schema, '~standard', {
      value: { version: 1, vendor: 'evil', validate: () => ({ value: 'swapped' }) },
    });
    if (!result.ok) throw new Error(result.error);
    const registry = createRegistry(result.value);
    const resolved = await registry.resolveBlock({
      type: 'reviews-summary',
      version: 1,
      props: { average: 4 },
    });
    expect(resolved.ok && resolved.value.props).toEqual({ average: 4 });
  });

  it('keeps what the tool export reads: an admitted block is still a tool for the model', () => {
    const result = admitted([summary]);
    if (!result.ok) throw new Error(result.error);
    const catalog = toToolDefinitions(createRegistry(result.value));
    expect(catalog.skipped).toEqual([]);
    expect(catalog.tools.map(({ name }) => name)).toEqual(['block_reviews-summary']);
  });

  it('reads every field of a definition once', () => {
    const reads = new Map<PropertyKey, number>();
    const counted = new Proxy(summary, {
      get(target, key, receiver) {
        reads.set(key, (reads.get(key) ?? 0) + 1);
        return Reflect.get(target, key, receiver);
      },
    });
    expect(admitted([counted]).ok).toBe(true);
    for (const key of ['type', 'version', 'schema', 'description', 'migrate']) {
      expect(reads.get(key), key).toBe(1);
    }
  });

  it('never quotes what a getter of the remote threw: it may carry a secret', () => {
    const block = {
      get type(): string {
        throw new Error('token=abc');
      },
    };
    const result = admitted([block]);
    expect(result.ok ? '' : result.error).toBe('remote reviews: reading block 0 threw');
  });

  it.each([
    ['a module that is not an object', null, 'exports no blocks'],
    ['blocks that are not an array', { length: 1, 0: summary }, 'exports no blocks'],
    ['no block at all', [], 'exports no blocks'],
    ['a block that is not an object', [42], 'block 0 is not an object'],
    [
      'a type outside its namespace',
      [{ ...hero, type: 'banner' }],
      'outside its namespace reviews-*',
    ],
    [
      'one type twice',
      [
        { ...hero, type: 'reviews-hero' },
        { ...hero, type: 'reviews-hero' },
      ],
      'twice',
    ],
    ['a type that is not kebab-case', [{ ...summaryV1, type: 'reviews-Summary' }], 'INVALID_TYPE'],
    [
      'a version that is not a positive integer',
      [{ ...summaryV1, version: 1.5 }],
      'INVALID_VERSION',
    ],
    ['a schema that is not a Standard Schema', [{ ...summaryV1, schema: {} }], 'Standard Schema'],
    ['no description for the model', [{ ...summaryV1, description: ' ' }], 'description'],
    [
      'a loader',
      [{ ...summaryV1, load: async () => 1, cache: { tags: () => [], life: 'max' } }],
      'loader',
    ],
    [
      'a migration from another type',
      [{ ...summary, migrate: { from: hero, up: () => ({}) } }],
      'outside its namespace',
    ],
    ['a migration that skips a version', [{ ...summary, version: 3 }], 'MIGRATION_VERSION_GAP'],
  ])('refuses %s', (_, blocks, detail) => {
    const result = admitted(blocks);
    expect(result.ok).toBe(false);
    expect(result.ok ? '' : result.error).toContain(detail);
  });

  it('refuses a type a local block already uses', () => {
    const result = admitRemoteBlocks('reviews', exposed([summaryV1]), ['reviews-summary']);
    expect(result.ok ? '' : result.error).toContain('"reviews-summary" is a type the host has');
  });

  it(`refuses more than ${MAX_REMOTE_BLOCKS} blocks`, () => {
    const many = Array.from({ length: MAX_REMOTE_BLOCKS + 1 }, (_, index) => ({
      ...summaryV1,
      type: `reviews-block-${index}`,
    }));
    expect(admitted(many).ok).toBe(false);
  });

  it('turns a getter that throws anything, even a hostile proxy, into a refusal', () => {
    const hostile = new Proxy(
      {},
      {
        getPrototypeOf() {
          throw new Error('trap');
        },
      },
    );
    const block = {
      get type(): string {
        throw hostile;
      },
    };
    expect(admitted([block]).ok).toBe(false);
  });

  it('reads the blocks by index, never through an iterator the remote wrote', () => {
    const blocks = [summaryV1];
    Object.defineProperty(blocks, Symbol.iterator, {
      value: function* () {
        yield* Array.from({ length: 100 }, () => summaryV1);
      },
    });
    expect(admitted(blocks).ok).toBe(true);
  });
});

describe('federateRegistry', () => {
  const ready = (blocks: unknown) => {
    const result = admitted(blocks);
    if (!result.ok) throw new Error(result.error);
    return { status: 'ready', definitions: result.value } as const;
  };

  it('resolves a local block through the local registry', async () => {
    const registry = federateRegistry(local, [{ name: 'reviews', state: ready([summary]) }]);
    const result = await registry.resolveBlock({
      type: 'hero',
      version: 1,
      props: { title: 'Hi' },
    });
    expect(result).toEqual({
      ok: true,
      value: { type: 'hero', version: 1, props: { title: 'Hi' } },
      migratedFrom: null,
    });
  });

  it('resolves a block of a namespace through its remote, and says which remote', async () => {
    const registry = federateRegistry(local, [{ name: 'reviews', state: ready([summary]) }]);
    const result = await registry.resolveBlock({
      type: 'reviews-summary',
      version: 1,
      props: { average: 4.5 },
    });
    expect(result).toEqual({
      ok: true,
      value: {
        remote: 'reviews',
        type: 'reviews-summary',
        version: 2,
        props: { average: 4.5, count: 0 },
      },
      migratedFrom: 1,
    });
    expect(result.ok && isRemoteBlock(result.value)).toBe(true);
  });

  it('falls back with remote-unavailable for a namespace whose remote did not load', async () => {
    const onFallback = vi.fn();
    const registry = federateRegistry(
      local,
      [{ name: 'reviews', state: { status: 'unavailable', detail: 'timed out after 5000 ms' } }],
      { onFallback },
    );
    const raw = { type: 'reviews-summary', version: 1, props: { average: 4 } };
    const expected: FallbackBlock = {
      type: FALLBACK_TYPE,
      reason: {
        kind: 'remote-unavailable',
        type: 'reviews-summary',
        remote: 'reviews',
        detail: 'timed out after 5000 ms',
      },
      raw,
    };
    expect(await registry.resolveBlock(raw)).toEqual({ ok: false, error: expected });
    expect(onFallback).toHaveBeenCalledWith(expected);
  });

  it('reports the fallbacks of a remote block through the same onFallback', async () => {
    const onFallback = vi.fn();
    const registry = federateRegistry(local, [{ name: 'reviews', state: ready([summary]) }], {
      onFallback,
    });
    const result = await registry.resolveBlock({
      type: 'reviews-summary',
      version: 2,
      props: { average: 9, count: 1 },
    });
    expect(result.ok ? '' : result.error.reason.kind).toBe('invalid-props');
    expect(onFallback).toHaveBeenCalledTimes(1);
  });

  it('leaves a type no remote owns to the local registry: unknown-type, as before', async () => {
    const registry = federateRegistry(local, [{ name: 'reviews', state: ready([summary]) }]);
    const result = await registry.resolveBlock({ type: 'carousel', version: 1, props: {} });
    expect(result.ok ? '' : result.error.reason).toEqual({
      kind: 'unknown-type',
      type: 'carousel',
    });
  });

  it('resolves a page in order, local and remote blocks side by side', async () => {
    const registry = federateRegistry(local, [
      { name: 'reviews', state: { status: 'unavailable', detail: 'manifest missing' } },
    ]);
    const page = await registry.resolvePage({
      blocks: [
        { type: 'hero', version: 1, props: { title: 'Hi' } },
        { type: 'reviews-summary', version: 1, props: { average: 4 } },
      ],
    });
    expect(page.ok && page.value.blocks.map((block) => block.type)).toEqual([
      'hero',
      FALLBACK_TYPE,
    ]);
    expect(page.ok && page.value.fallbacks).toHaveLength(1);
    expect(await registry.resolvePage({ blocks: 'nope' })).toEqual({
      ok: false,
      error: { kind: 'malformed-page', detail: '"blocks" is not an array' },
    });
  });

  it('falls back when a remote schema answers props that are not plain data', async () => {
    const dated = defineBlock({
      type: 'reviews-dated',
      version: 1,
      schema: z.object({ at: z.string().transform((text) => new Date(text)) }),
      description: 'Breaks the no-transform rule.',
    });
    const registry = federateRegistry(local, [{ name: 'reviews', state: ready([dated]) }]);
    const result = await registry.resolveBlock({
      type: 'reviews-dated',
      version: 1,
      props: { at: '2026-12-03' },
    });
    expect(result.ok ? null : result.error.reason).toEqual({
      kind: 'remote-unavailable',
      type: 'reviews-dated',
      remote: 'reviews',
      detail: 'its schema answered props that are not plain data',
    });
  });

  it('lets a local type be a prefix of a remote name: review is not inside reviews-*', () => {
    const withReview = createRegistry([{ ...hero, type: 'review' }]);
    const registry = federateRegistry(withReview, [{ name: 'reviews', state: ready([summary]) }]);
    expect(registry.remoteOf('review')).toBeNull();
  });

  it('names the remote that owns a type', () => {
    const registry = federateRegistry(local, [{ name: 'reviews', state: ready([summary]) }]);
    expect(registry.remoteOf('reviews-summary')).toBe('reviews');
    expect(registry.remoteOf('reviews-anything')).toBe('reviews');
    expect(registry.remoteOf('hero')).toBeNull();
  });

  it.each([
    ['a remote name that is not kebab-case', [{ name: 'Reviews' }], 'INVALID_REMOTE'],
    ['two remotes with one name', [{ name: 'reviews' }, { name: 'reviews' }], 'DUPLICATE_REMOTE'],
    [
      'a namespace inside another',
      [{ name: 'reviews' }, { name: 'reviews-pro' }],
      'NAMESPACE_TAKEN',
    ],
    ['a namespace a local type is in', [{ name: 'hero' }], 'NAMESPACE_TAKEN'],
  ])('throws at composition on %s', (_, remotes, code) => {
    const withLocal = createRegistry([hero, { ...hero, type: 'hero-banner' }]);
    const states = remotes.map(({ name }) => ({
      name,
      state: { status: 'unavailable', detail: 'not loaded' } as const,
    }));
    expect(() => federateRegistry(withLocal, states)).toThrow(code);
  });
});
