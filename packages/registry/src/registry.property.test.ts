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

describe('resolveBlock properties', () => {
  it('accepts every valid block, in every supported version', async () => {
    await fc.assert(
      fc.asyncProperty(validBlock, async (raw) => {
        const result = await exampleRegistry.resolveBlock(raw);
        expect(result.ok).toBe(true);
      }),
    );
  });

  it('is idempotent: resolving a resolved block returns it unchanged, with no migration', async () => {
    await fc.assert(
      fc.asyncProperty(validBlock, async (raw) => {
        const first = await exampleRegistry.resolveBlock(raw);
        if (!first.ok) return;
        const second = await exampleRegistry.resolveBlock(first.value);
        expect(second).toEqual({ ok: true, value: first.value, migratedFrom: null });
      }),
    );
  });

  it('migrating v1 equals storing the migrated v2 by hand', async () => {
    await fc.assert(
      fc.asyncProperty(testimonialV1Props, async (props) => {
        const migrated = await exampleRegistry.resolveBlock({
          type: 'testimonial',
          version: 1,
          props,
        });
        const direct = await exampleRegistry.resolveBlock({
          type: 'testimonial',
          version: 2,
          props: { quote: props.quote, author: { name: props.author } },
        });
        expect(migrated.ok && direct.ok && migrated.value).toEqual(direct.ok && direct.value);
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
