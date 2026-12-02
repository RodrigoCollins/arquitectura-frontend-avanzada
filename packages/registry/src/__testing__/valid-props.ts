import fc from 'fast-check';

/**
 * Test support: one fast-check arbitrary of valid INPUT props (what a stored document holds)
 * for every registered block type and every supported version. `blocks.contract.test.ts` fails,
 * naming the step, when a registered type or version is missing here.
 */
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

export const VALID_PROPS: Readonly<
  Record<string, Readonly<Record<number, fc.Arbitrary<unknown>>>>
> = {
  hero: { 1: heroProps },
  'product-grid': { 1: gridProps },
  testimonial: { 1: testimonialV1Props, 2: testimonialV2Props },
};

/**
 * Valid blocks of the versions `select` keeps, derived from VALID_PROPS. Selecting here, not with
 * `.filter`, keeps every generated run on the versions a property is about.
 */
export const validBlockWhere = (select: (type: string, version: number) => boolean) =>
  fc.oneof(
    ...Object.entries(VALID_PROPS).flatMap(([type, versions]) =>
      Object.entries(versions)
        .filter(([version]) => select(type, Number(version)))
        .map(([version, props]) =>
          props.map((value) => ({ type, version: Number(version), props: value })),
        ),
    ),
  );

/** Any block the example registry accepts, in any supported version. */
export const validBlock = validBlockWhere(() => true);
