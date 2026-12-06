---
title: "A Typed Component Registry for React, with Versions and Migrations"
description: "A React architecture pattern for pages stored as data: a typed block registry on Standard Schema, versioned blocks, typed migrations and fallbacks that never throw."
tags: [react, typescript, architecture, designpatterns]
chapter: 2
---

*By the author of Advanced Frontend Architecture*

Sooner or later, a product's pages stop living in JSX. A CMS stores landing pages. An A/B tool reorders blocks. Another team ships its own widget. A language model assembles a page from a chat. In every case the page is now a document, a list of `{ type, props }` objects that someone outside your codebase wrote, and your React code must turn it into UI.

This article shows a sturdier React architecture for that problem: a typed component registry where each block's schema is the single contract, published blocks are versioned, old documents are migrated step by step, and bad input becomes a typed fallback instead of a crash. All code is copied from the public companion repository of the book (linked at the end), package `packages/registry`.

## The map with an `any`

The first version is usually a `Record<string, ComponentType<any>>` from type names to components, plus a loop that looks up each block's type and spreads its props into the component, or renders `null` when the type is missing. It works for months. Then it fails quietly, in production, on stored data:

- You rename a prop. Forty saved pages still use the old name and now render with a hole. React does not complain.
- An editor uses a new block while a rollback is in progress. Old instances meet an unknown type, and the block silently disappears.
- A prop changes from a string to an object. Old documents now render `undefined`, or throw a `TypeError` that takes down the page up to the nearest error boundary.
- A producer invents things: a grid with `columns: 5`, a `javascript:` link in a call to action, or a block type that does not exist.

The root causes are three. The shape of a block is defined in several places (component props, CMS model, experiment config) with nothing forcing agreement. Input crosses a trust boundary and is used unvalidated. And when something is off, the code improvises: `null`, half a render, or an exception.

## Decision 1: the schema is the contract, through Standard Schema

A TypeScript type disappears at runtime, and the input arrives at runtime. So the contract has to be a runtime schema, with the prop types inferred from it. The usual move is zod plus `z.infer`. The catch is coupling: if the registry core imports zod, every block and every consuming team is locked to zod and to its major version.

[Standard Schema](https://standardschema.dev) avoids that. It is a tiny interface, under the `~standard` key, that zod, valibot and ArkType all implement. The core calls `schema['~standard'].validate(value)` and uses the spec's type helpers. Two of those helpers matter immediately. From `packages/registry/src/define-block.ts`:

```ts
/** The props a block renders with: the OUTPUT of its schema (after defaults and transforms). */
export type Props<S extends StandardSchemaV1> = StandardSchemaV1.InferOutput<S>;

/** The props a stored document carries: the INPUT of its schema (before defaults and transforms). */
export type RawProps<S extends StandardSchemaV1> = StandardSchemaV1.InferInput<S>;
```

Input and output differ whenever a schema has a default. A stored document can omit `columns`; the component always gets a number. Two types let each side see what it really has, instead of making the component re-implement the default.

The rule "the core depends on no validation library" is enforced by a test, not a README. In the repository, a boundary contract test fails if any core file imports anything other than its own modules or `import type` from `@standard-schema/spec`. Another test registers a valibot block next to zod blocks in the same registry, to prove the claim.

## Decision 2: `defineBlock`, where props come from the schema

A block is defined once. From `packages/registry/src/blocks/hero/index.ts`:

```ts
export const heroSchema = z.object({
  title: z.string().min(1).max(120),
  subtitle: z.string().max(240).optional(),
  cta: z
    .object({
      label: z.string().min(1).max(40),
      href: z.url({ protocol: /^https?$/ }),
    })
    .optional(),
});

export const hero = defineBlock({
  type: 'hero',
  version: 1,
  schema: heroSchema,
  description:
    'Top-of-page banner: a title, an optional subtitle and an optional call to action link.',
  // Framework-free on purpose: the React view lives in packages/blocks-react (chapter 3).
  summary: (props) => [props.title, props.subtitle, props.cta?.label].filter(Boolean).join(' | '),
});
```

There is no hand-written props interface anywhere. The `summary` function receives `Props<S>`, inferred from the schema, so a function that expects different props is a compile error. The React view, in a separate package, derives its props from the definition too. From `packages/blocks-react/src/hero.tsx`:

```tsx
export const HeroView: BlockView<typeof hero> = ({ props }) => (
  <section className="hero">
    <h2 className="hero__title">{props.title}</h2>
    {props.subtitle === undefined ? null : <p className="hero__subtitle">{props.subtitle}</p>}
    {props.cta === undefined ? null : (
      <a className="hero__cta" href={props.cta.href}>
        {props.cta.label}
      </a>
    )}
  </section>
);
```

The limits in the schema are product decisions. `max(120)` means the layout breaks past 120 characters, so no producer may exceed it. The `protocol` rule blocks `javascript:` links from an editor, an experiment or a model. A schema made of bare `z.string()` calls compiles fine and protects nothing.

The registry core itself knows nothing about React. That is deliberate. Without React inside, the same registry can check content in a pre-publish worker, an audit script, or a server that offers blocks to a model.

`defineBlock` also validates the definition and throws a `BlockDefinitionError` at module load: kebab-case type, positive integer version, the reserved fallback type, migrations from the right type and version. Its type length is capped at 58 characters because blocks are exposed to models as tools named `block_<type>`, and the strictest common provider (OpenAI) caps tool names at 64. Anthropic allows 128.

So there are two error policies on purpose. **Definition errors** are developer mistakes and throw early, failing the build. **Data errors** come from outside and never throw, so one bad block cannot take down a page.

## Decision 3: derived document types

`createRegistry` takes the latest definition of each block. The union of document types is computed from it, so registering a block is the only edit. From `packages/registry/src/types.ts`:

```ts
/** One stored block of a definition, in any of its versions (raw, unvalidated props). */
export type BlockDocumentOf<D extends AnyBlockDefinition> = D extends AnyBlockDefinition
  ? DocumentEntry<D['type'], VersionsOf<D>>
  : never;

/**
 * The discriminated union of every block a stored page may contain: one member per type AND
 * version, discriminated by `type` and then by `version`. It is derived from the registry, so
 * registering a block or a version is the only edit.
 */
export type BlockDocument<R extends HasDefinitions> = BlockDocumentOf<DefinitionsOf<R>>;
```

How does it know every version when only the latest is registered? Each definition carries a phantom, type-only property, `'~versions'`, that accumulates one entry per version through the migration chain. The result is a union you can narrow first by `type`, then by `version`. Seed scripts, CMS adapters and e2e fixtures can all be typed as `PageDocument<typeof registry>`; a made-up block or wrong-version props then fail to compile.

The resolved side is simpler: a resolved block is always the latest version, with output props. Components never write `if (typeof props.author === 'string')`. Backward compatibility lives in migrations, not in render code.

## Decision 4: never edit a published version, add one

"Published" means documents with that shape exist and you do not control them. Editing the v1 schema silently invalidates all of them. So a change is a new version plus a migration. From `packages/registry/src/blocks/testimonial/index.ts`:

```ts
export const testimonial = defineBlock({
  type: 'testimonial',
  version: 2,
  schema: testimonialV2Schema,
  description: 'A customer quote with the name and, optionally, the role of its author.',
  migrate: {
    from: testimonialV1,
    up: (previous) => ({ quote: previous.quote, author: { name: previous.author } }),
  },
  summary: (props) =>
    `"${props.quote}" (${[props.author.name, props.author.role].filter(Boolean).join(', ')})`,
});
```

Only v2 is registered. v1 stays exported and is reached through `migrate.from`.

The direction of the types in `up` is the interesting part. From `packages/registry/src/define-block.ts`:

```ts
/**
 * Migrates the validated props of the previous version into the raw props of this one.
 * The result is validated again with this version's schema, so `up` returns INPUT props.
 */
export interface Migration<P extends AnyBlockDefinition, S extends StandardSchemaV1> {
  readonly from: P;
  readonly up: (previous: Props<P['schema']>) => RawProps<S>;
}
```

`up` gets the previous version's validated output, so it never has to guard against missing fields. It returns the next version's input, which is validated again. A buggy migration cannot smuggle an invalid block into a component: the next schema rejects it, and you get a `migration-failed` fallback with the issues.

A version can migrate only from the one right before it, enforced with a small tuple-arithmetic type, `Prev<V>`. A v3 that points `from` at v1 reduces to `never`, and `tsc` fails. Why not allow jumps? With single-step migrations, a new v4 needs exactly one function; older documents get there by composition. Allowing jumps from any version makes the number of migrations, and their tests, grow quadratically. The cost is a few extra validations for very old documents, usually negligible next to a CMS request.

## Decision 5: resolving never throws

The registry returns a `Result` instead of throwing. Invalid CMS data is an expected outcome, so it belongs in the return type, where the caller cannot forget it.

`resolveBlock` takes `unknown`, not `BlockDocument`. Typing it as the document type would invite an `as` cast on the CMS response, which is exactly the lie the registry exists to remove. It then runs a sequence of gates: is it an object, can `type` and `version` be read, is the type known, is the version supported, do the props validate, and does every migration step succeed. Even property reads are guarded, because a getter or a `Proxy` can throw on read. Each gate that fails produces a different reason.

The migration loop keeps one `try` per stage so a failure is blamed on the right code. From `packages/registry/src/registry.ts`:

```ts
    let value = current.value;
    for (const { definition: next, up } of steps.slice(start)) {
      const from = next.version - 1;
      // One `try` per stage, so a throw is reported where it happened: `up` belongs to the
      // migration from `from`, the schema to the validation of `next.version`.
      let input: unknown;
      try {
        input = up(value);
      } catch (error) {
        return fallback(raw, {
          kind: 'threw',
          type,
          version: from,
          stage: 'migrate',
          message: messageOf(error),
        });
      }
```

An early version wrapped `up` and the next validation in one `try`, and a v2 schema bug got reported as a v1 migration bug. Wrong blame sends someone to the wrong file.

At the end there is exactly one cast in the hot path, where the runtime check becomes the static type:

```ts
    const latest = definitions[definitions.length - 1] ?? stored;
    // The value has just passed the latest schema of this type: this is the one place where the
    // run-time check is turned into the static type the registry promises.
    const resolved = { type, version: latest.version, props: value } as ResolvedBlockOf<D>;
```

Zero casts is not realistic here, because the compiler cannot connect a runtime string to one member of a union. One cast, in one place, with its justification beside it, is. When reviewing a registry, ask to see that line. Casts in the renderer or the CMS adapter mean the boundary is in the wrong place.

`resolvePage` resolves blocks in parallel with `Promise.all`, which is safe only because `resolveBlock` never rejects. One broken block out of ten leaves nine rendered blocks and one recorded gap.

## Decision 6: an audited fallback, not `null`

A fallback is a value with the reserved type `~fallback`, the original input, and one of six typed reasons: `malformed`, `unknown-type`, `unsupported-version`, `invalid-props`, `migration-failed` and `threw` (with a stage: read, validate or migrate). The reasons are separate because each has a different owner. `migration-failed` is always a code bug, so it can page someone. `invalid-props` carries a field path and goes to the content team. A spike in `unknown-type` during a deploy points to a misaligned rollout.

Every fallback passes through one hook. From `packages/registry/src/registry.ts`:

```ts
  const fallback = (raw: unknown, reason: FallbackReason): ResolveResult<D> => {
    const error: FallbackBlock = { type: FALLBACK_TYPE, reason, raw };
    try {
      options.onFallback?.(error);
    } catch {
      // Observability must never take a page down.
    }
    return { ok: false, error };
  };
```

The empty `catch` is a rare justified one: if the logger is down, the page stays up. The registry does not decide what to render instead of a fallback. In production you might render nothing; in an editor preview, showing the reason and the failing field path is a great support tool.

## The same schema as an LLM tool

The schema can also describe the block to a language model. Through Standard JSON Schema, each block is exported as a tool `{ name, description, inputSchema }`, and blocks that cannot be converted are listed as skipped. A tool call comes back as a raw document with `unknown` props and goes through the same `resolveBlock` as CMS content. No prompt that drifts from the code.

## Trade-offs

- **Advanced types.** `Prev`, the phantom versions and distributive unions are hard to read, and their errors are long. Block authors write simple code; one or two people own the machinery, and type tests let others take over.
- **A migration per change.** A rename becomes a version, an `up`, and tests. If your schemas change weekly, they probably expose presentation details.
- **Validation on every read.** Usually small next to network and render, but measure it with your schemas. Cache resolved results if needed; do not skip validation.
- **Chains grow.** `migratedFrom` on every result tells you how many documents are still old, so you know when to rewrite them in the CMS and drop a version.
- **No type-changing transforms.** Resolution must be idempotent, and a transform cannot be expressed in the JSON Schema a model receives.

## When not to use a registry

- **Pages written in JSX by your own developers.** Typed JSX is already a compile-time contract. A registry pays off when the first producer outside your code appears.
- **One producer and one consumer, always deployed together.** A shared schema validated at the boundary is enough; versions insure against a risk you do not have.
- **Free-form design editors.** Arbitrary positions and styles do not fit bounded blocks. A block with a `style` prop has stopped being a block.
- **Nobody will read the fallbacks.** Wire `onFallback` to logs and metrics on day one, or the audit is just a quieter `null`.

## Going further

Chapter 2 of *Advanced Frontend Architecture* covers more than fits here: the erased definition type built without `any`, the property tests (idempotence, migration equivalence, hostile getters and proxies) and the real failures they found, the contract tests that name each forgotten step when someone adds a block, and the full tool-catalog export. The code runs at [github.com/RodrigoCollins/arquitectura-frontend-avanzada](https://github.com/RodrigoCollins/arquitectura-frontend-avanzada). Chapter 2 is the free sample of the book on [Leanpub](https://leanpub.com/advanced-frontend-architecture), and the book is also on [Hotmart](https://go.hotmart.com/R108820564W).
