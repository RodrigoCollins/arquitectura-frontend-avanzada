import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { exampleRegistry } from './blocks';
import { FALLBACK_TYPE } from './define-block';

const text = (maxLength: number) => fc.string({ minLength: 1, maxLength });
const productId = fc.stringMatching(/^[A-Z0-9-]{3,32}$/);
const href = fc.constantFrom('https://example.com', 'https://example.com/sale?x=1', 'http://a.io/');

const heroProps = fc.record(
  {
    title: text(120),
    subtitle: fc.string({ maxLength: 240 }),
    cta: fc.record({ label: text(40), href }),
  },
  { requiredKeys: ['title'] },
);
const gridProps = fc.record(
  {
    title: fc.string({ maxLength: 120 }),
    columns: fc.constantFrom(2, 3, 4),
    productIds: fc.array(productId, { minLength: 1, maxLength: 24 }),
  },
  { requiredKeys: ['productIds'] },
);
const testimonialV1Props = fc.record({ quote: text(500), author: text(80) });
const testimonialV2Props = fc.record(
  {
    quote: text(500),
    author: fc.record({ name: text(80), role: text(80) }, { requiredKeys: ['name'] }),
  },
  { requiredKeys: ['quote', 'author'] },
);

/** Any block the example registry accepts, in any supported version. */
const validBlock = fc.oneof(
  heroProps.map((props) => ({ type: 'hero', version: 1, props })),
  gridProps.map((props) => ({ type: 'product-grid', version: 1, props })),
  testimonialV1Props.map((props) => ({ type: 'testimonial', version: 1, props })),
  testimonialV2Props.map((props) => ({ type: 'testimonial', version: 2, props })),
);

type Resolution = Awaited<ReturnType<typeof exampleRegistry.resolveBlock>>;

/** The failure message of an `ok` assertion: why the block fell back. */
const reasonOf = (result: Resolution) =>
  result.ok ? 'resolved' : `fell back: ${JSON.stringify(result.error.reason)}`;

const latestVersionOf = (type: string) => exampleRegistry.versionsOf(type).at(-1);

describe('resolveBlock properties', () => {
  it('accepts every valid block, in every supported version', async () => {
    await fc.assert(
      fc.asyncProperty(validBlock, async (raw) => {
        const result = await exampleRegistry.resolveBlock(raw);
        expect(result.ok, reasonOf(result)).toBe(true);
      }),
    );
  });

  it('is idempotent: resolving a resolved block returns it unchanged, with no migration', async () => {
    await fc.assert(
      fc.asyncProperty(validBlock, async (raw) => {
        const first = await exampleRegistry.resolveBlock(raw);
        expect(first.ok, reasonOf(first)).toBe(true);
        if (!first.ok) return;
        const second = await exampleRegistry.resolveBlock(first.value);
        expect(second).toEqual({ ok: true, value: first.value, migratedFrom: null });
      }),
    );
  });

  // The expected value is not a hand-written copy of `up`: the migrated props, stored as the
  // latest version, must resolve to the same block. The exact output of each `up` is pinned by
  // the example test of its block.
  it('migrating an old version equals storing its migrated props as the latest version', async () => {
    const oldBlock = validBlock.filter((raw) => raw.version !== latestVersionOf(raw.type));
    await fc.assert(
      fc.asyncProperty(oldBlock, async (raw) => {
        const migrated = await exampleRegistry.resolveBlock(raw);
        expect(migrated.ok, reasonOf(migrated)).toBe(true);
        if (!migrated.ok) return;
        expect(migrated.migratedFrom).toBe(raw.version);
        expect(migrated.value.version).toBe(latestVersionOf(raw.type));
        const stored = await exampleRegistry.resolveBlock({
          type: raw.type,
          version: migrated.value.version,
          props: migrated.value.props,
        });
        expect(stored).toEqual({ ok: true, value: migrated.value, migratedFrom: null });
      }),
    );
  });

  it('never rejects, and every fallback keeps the exact raw input', async () => {
    const anyBlock = fc.oneof(
      fc.anything(),
      fc.record({
        type: fc.oneof(fc.constantFrom(...exampleRegistry.types), fc.string()),
        version: fc.oneof(fc.integer({ min: -1, max: 4 }), fc.anything()),
        props: fc.anything(),
      }),
    );
    await fc.assert(
      fc.asyncProperty(anyBlock, async (raw) => {
        const result = await exampleRegistry.resolveBlock(raw);
        if (result.ok) return;
        expect(result.error.type).toBe(FALLBACK_TYPE);
        expect(result.error.raw).toBe(raw);
      }),
    );
  });
});

/**
 * Values a getter may throw, including ones whose `String()` throws too. Generated as factories:
 * fast-check probes generated values with `in`, which a revoked proxy rejects.
 */
const revoked = () => {
  const { proxy, revoke } = Proxy.revocable({}, {});
  revoke();
  return proxy;
};
const thrownValue = fc.oneof(
  fc.anything().map((value) => () => value),
  fc
    .constantFrom<unknown>(new Error('getter'), Symbol('thrown'), Object.create(null), {
      toString() {
        throw new Error('no string');
      },
    })
    .map((value) => () => value),
  fc.constant(revoked),
);

/** A block of a registered type in which at least one field is a getter that throws. */
const throwingBlock = fc
  .record({
    type: fc.constantFrom(...exampleRegistry.types),
    version: fc.constantFrom(1, 2),
    props: fc.anything(),
    throwing: fc.uniqueArray(fc.constantFrom('type', 'version', 'props'), { minLength: 1 }),
    thrown: thrownValue,
  })
  .map(({ throwing, thrown, ...block }) => {
    const raw: Record<string, unknown> = { ...block };
    for (const key of throwing) {
      Object.defineProperty(raw, key, {
        enumerable: true,
        get() {
          throw thrown();
        },
      });
    }
    return { raw, block, throwing };
  });

describe('input whose reads throw', () => {
  it('resolveBlock falls back with the reason of the first read that threw', async () => {
    await fc.assert(
      fc.asyncProperty(throwingBlock, async ({ raw, block, throwing }) => {
        const result = await exampleRegistry.resolveBlock(raw);
        expect(result.ok).toBe(false);
        if (result.ok) return;
        expect(result.error.raw).toBe(raw);
        const { reason } = result.error;
        if (throwing.includes('type') || throwing.includes('version')) {
          expect(reason.kind).toBe('malformed');
        } else if (exampleRegistry.versionsOf(block.type).includes(block.version)) {
          expect(reason).toMatchObject({ kind: 'threw', stage: 'read' });
        } else {
          expect(reason.kind).toBe('unsupported-version');
        }
      }),
    );
  });

  it('resolvePage never rejects: one result per block, or a malformed page', async () => {
    const blocks = fc.array(
      fc.oneof(
        throwingBlock.map(({ raw }) => raw),
        fc.anything(),
      ),
    );
    const page = fc.oneof(
      blocks.map((items) => ({ raw: () => ({ blocks: items }), length: items.length })),
      thrownValue.map((thrown) => ({
        raw: () => ({
          get blocks() {
            throw thrown();
          },
        }),
        length: null,
      })),
      fc.constant({ raw: revoked, length: null }),
    );
    await fc.assert(
      fc.asyncProperty(page, async ({ raw, length }) => {
        const result = await exampleRegistry.resolvePage(raw());
        if (length === null) {
          expect(result).toMatchObject({ ok: false, error: { kind: 'malformed-page' } });
        } else {
          expect(result.ok && result.value.blocks.length).toBe(length);
        }
      }),
    );
  });
});
