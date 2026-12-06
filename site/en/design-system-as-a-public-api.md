---
title: "Your design system is a public API: tokens, contrast, deprecations"
description: "Once other teams consume your design system, it's a public API. DTCG tokens as a contract, typed output, WCAG contrast as a test, and renames with a process."
tags: [designsystem, css, accessibility, typescript]
chapter: 5
---

*By the author of Advanced Frontend Architecture*

A design system starts as a folder of styles that one team owns. The day a second team imports it, it becomes something else: a public API. It has consumers you can't see, names you can't change without warning them, and behavior they rely on without knowing it.

Most design systems don't get treated that way, and the symptoms are familiar. Someone renames a CSS custom property. In the design system repo, search and replace works and the tests pass. In an app in another repo, `var(--old-name)` now points at nothing. CSS doesn't raise an error for that. The declaration becomes invalid when values are computed, the browser uses an inherited or default value instead, and a label quietly renders black on blue.

Other symptoms follow the same pattern. A team hardcodes `#1e40af` because it needed a slightly darker blue, and that button ignores the next rebrand and dark mode. A new token lands in the light theme but not the dark one. A popover component ships its own JavaScript positioning engine for something the browser now does natively.

This article walks through one way to fix all four. The code comes from the public companion repository of the book: a token compiler with no runtime dependencies, a typed output module, contrast checks that run as unit tests, a rename process with a codemod, and a popover that ships zero JavaScript.

## Tokens in a standard format: DTCG

The W3C Design Tokens Community Group released version 2025.10 of its format on 28 October 2025, its first stable release. That makes it a community standard rather than a formal W3C Recommendation, yet it has dated, stable sections you can point to. A token file is a JSON tree. Any object with `$value` is a token, and any other object is a group. An alias is a value that only holds a reference like `{group.token}`. A separate Resolver module describes how to combine files: base sets, modifiers such as brand and theme, and the order in which they merge.

The repo splits tokens into layers. Primitives hold the raw palette and sizes, and nothing outside the package reads them. Brand files define what changes with identity. Theme files define the semantic tokens that components actually use, and every one of them is an alias. From `packages/tokens/tokens/theme/light.tokens.json`:

```json
    "select": {
      "$value": "{brand.select.strong}",
      "$description": "The selection: block tags, the selected tab, focus rings"
    },
    "on-select": {
      "$value": "{palette.gray.0}",
      "$description": "Text and icons on the selection colour"
    },
```

A semantic token names a purpose, not a value. Its description also travels with it into the generated CSS as a comment and into the TypeScript output as JSDoc, so the rule appears in the editor of whoever uses it.

Order matters here. The resolver merges all layers first and resolves aliases second. The light theme says the selection color is `{brand.select.strong}`, and whichever brand was merged earlier decides what that is. The theme doesn't know the brand, and the brand doesn't know the theme. After merging, the compiler checks every brand and theme combination and fails with `MISSING_IN_CONTEXT` if a token exists in one and not another. That's the fix for themes drifting apart.

## A small, strict compiler

You could use Style Dictionary, which has read the DTCG format since version 4 and has outputs for web, iOS and Android. The repo uses its own compiler instead, about 1,150 lines when the chapter was written, for a few reasons. It wanted a specific CSS output strategy, described below. It wanted errors as data: each problem is a code from a closed list (`UNKNOWN_REFERENCE`, `CIRCULAR_REFERENCE`, `TYPE_MISMATCH`, and so on) with a token path, all reported in one run, and if there's even one error nothing gets written. And contrast checks, deprecation tooling and both generators all read the same compiled model.

The compiler supports a declared subset of the format and refuses everything else by name. A color in `oklch`, a composite `typography` token, or a feature like `$extends` is an error with a code. It never silently skips it. Skipping would compile something different from the source, and nobody would notice.

The cost is real. If you need native mobile outputs tomorrow, Style Dictionary already has them and this compiler doesn't.

## Keep aliases alive in the CSS

The obvious output is one resolved value per token: `--color-select: #2450e6`. It works, but it throws away the alias chain, and every brand and theme rule has to repeat every value that depends on a changed primitive. The repo keeps aliases as `var()` instead. From `packages/tokens/src/css.ts`:

```ts
const cssValue = (token: ResolvedToken) =>
  token.reference === undefined ? token.css : `var(${cssVarOf(token.reference)})`;
```

Now each brand or theme rule only writes what actually differs from the rules that already apply. The second brand in the repo, a monochrome one, comes out as this whole rule. From `packages/tokens/generated/tokens.css`:

```css
:root[data-brand="mono"] {
  --brand-select-strong: var(--palette-gray-900);
  --brand-select-soft: var(--palette-gray-50);
}
```

Two lines. Every semantic token that reads the selection color follows automatically through the cascade. The selectors are designed around specificity: `:root` for the defaults, `:root[data-theme="dark"]` and `:root[data-brand="mono"]` one step heavier, and a `prefers-color-scheme` block that uses `:root:not([data-theme])` so it only applies when the page hasn't picked a theme explicitly.

The trade-off is debuggability. A `var()` that points to another `var()` is harder to read in devtools than a literal, and a broken link in the chain surfaces as a blank value rather than an error.

## A typed twin, committed

The same compiler writes `generated/tokens.ts`: brands and themes as literal union types, every token as a documented key, and resolved values for the few places that can't take a `var()`. A browser's `<meta name="theme-color">` is one example, since it needs a literal color. In the repo's layout, that value is read from the typed module. If the token is renamed, the layout stops compiling.

The generated files are committed, which goes against the usual advice. Three consumers need them without a build step: the app's stylesheet import, the type checker, and reviewers who should see the real CSS effect of a token change in the diff. To prevent drift, a contract test regenerates both files in memory and compares them byte for byte with what's on disk. Forget to run `npm run tokens` and the test fails with a diff.

## Contrast as a unit test

WCAG 2.2 defines relative luminance for sRGB colors and a contrast ratio between two of them. The formula is short enough to implement exactly. From `packages/tokens/src/contrast.ts`:

```ts
function relativeLuminance(color: string): number {
  const match = HEX.exec(color);
  if (match === null) {
    throw new Error(`${color} is not an opaque #rrggbb colour: contrast needs one.`);
  }
  const [red, green, blue] = match.slice(1).map((channel) => {
    const srgb = Number.parseInt(channel, 16) / 255;
    return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}
```

The ratio then puts the lighter luminance on top, adds 0.05 to both sides and divides. That gives 21 for black on white and 1 for a color on itself. A common hand-rolled bug is dividing foreground by background instead of lighter by darker, so the repo also has a property test that checks the ratio is symmetric. A known reference case is pinned too: `#767676` on white comes out at 4.54. Translucent colors throw, because their contrast depends on what's underneath.

You don't test every possible pair. You test the pairs the product actually uses, typed against the generated token names so a rename breaks this list at compile time. From `packages/tokens/src/contrast-pairs.ts`:

```ts
  ['colorInk', 'colorCanvas', 4.5],
  ['colorInk', 'colorWorkspace', 4.5],
  ['colorInkMuted', 'colorCanvas', 4.5],
  ['colorInkMuted', 'colorWorkspace', 4.5],
  ['colorOnSelect', 'colorSelect', 4.5],
  ['colorSelect', 'colorCanvas', 4.5],
  ['colorWarn', 'colorCanvas', 4.5],
  ['colorAccent', 'colorCanvas', 3],
  ['colorAccent', 'colorWorkspace', 3],
```

Text needs 4.5 (success criterion 1.4.3). A non-text mark like a border needs 3 (criterion 1.4.11). Each pair runs against every brand and theme combination. Lighten the light theme's secondary text by a few shades and the test reports exactly which combinations fell below 4.5.

One honest limit: the list itself is a design decision. Add a new text color without adding its pair, and nothing turns red. The repo's contributor guide says so explicitly, so the gap gets reviewed instead of forgotten.

## Stop apps from bypassing the tokens

Tokens protect their own package. Apps need a second contract that keeps them from going around it. The repo parses the app's stylesheet with a small CSS reader and fails on any color literal. Hex values, color functions and named colors all count. From `apps/web/src/styles/tokens.contract.test.ts`:

```ts
  it('chooses no colour in globals.css: every colour is a token', () => {
    expect(
      colourChoicesIn(globals),
      'Forgotten: a colour is a token in packages/tokens/tokens, read with var() (AGENTS.md, "Adding a token")',
    ).toEqual([]);
  });
```

Sibling tests check that every `var()` names a property that exists, that the app never redefines a token, and that no custom property reads itself. That last one came from a real bug: a declaration like `--face-display: var(--font-schibsted), var(--face-display)` is a cycle. Per the spec, a cycle makes the property invalid, and the page silently rendered in the browser's default serif with every other test green.

## Renaming is a process, not a find-and-replace

The repo renamed `color.select-ink` to `color.on-select` with four steps. You can copy them.

1. **Keep the old name working** by pointing it at the new token from a compatibility file, with DTCG's `$deprecated` property holding an explanation whose first reference is the replacement. The old name keeps working everywhere.
2. **Warn loudly.** The generated CSS gets a comment, the TypeScript key gets `@deprecated` so editors strike it through, and the build prints every use with file and line.
3. **Ship a codemod.** A token appears as a custom property, as a key on the generated object, and as a DTCG reference. The codemod rewrites whole names only. From `packages/tokens/src/deprecation.ts`:

```ts
  return [
    {
      pattern: new RegExp(`(?<![\\w-])${escapeRegExp(cssVar)}(?![\\w-])`, 'g'),
      rewrite: (n) => n.cssVar,
    },
    { pattern: new RegExp(`\\.${name}(?![\\w$])`, 'g'), rewrite: (n) => `.${n.key}` },
// ...
    { pattern: new RegExp(escapeRegExp(`{${path}}`), 'g'), rewrite: (n) => `{${n.path}}` },
  ];
```

4. **Block regressions.** A contract test fails if any deprecated token is used anywhere under `apps/`.

The lookarounds are what keep `--color-select-ink-2` from being rewritten. It's a text codemod, not an AST one, because the names live in CSS, TypeScript and JSON at once. The cost: a regex matches how a name looks, not what it means in context. A rewrite that is correct in a destructuring pattern would produce invalid syntax in an import list. In this repo tokens are never imported by name, so it doesn't come up, but it's the kind of mistake an AST-based codemod wouldn't make.

At the repo's current HEAD the alias is gone, removed in a commit whose message says the migration ended. That's the last step: the period closes, and the old name stops existing.

The contract test only sees consumers inside the monorepo. For outside teams, the warning, the JSDoc and a published codemod are all you have, so the deprecation period has to be long.

## A popover with no JavaScript

The last symptom was components shipping their own engines. As of December 2026, the platform covers most of what a popover needs. The HTML `popover` attribute handles opening, closing on Escape or an outside click, and the top layer. CSS anchor positioning handles placement and flipping. `@starting-style` handles the entry animation. The repo's `Popover` is a Server Component that renders plain markup. From `packages/ui/src/popover.tsx`:

```tsx
      <button
        type="button"
        popoverTarget={panelId}
        className={classNames.trigger}
        aria-label={triggerLabel}
      >
        {trigger}
      </button>
      <div
        id={panelId}
        popover="auto"
        role="dialog"
        aria-labelledby={titleId}
        className={classNames.panel}
      >
```

The trigger button acts as the panel's implicit anchor, so the CSS needs no `anchor-name`. Placement sits behind a feature query that tests the exact value used. From `apps/web/src/styles/globals.css`:

```css
@supports (position-area: block-end) {
  .popover {
    inset: auto;
    margin: var(--space-1) 0 0;
    position-area: block-end span-inline-start;
    position-try-fallbacks: flip-block, flip-inline;
  }
}
```

Browsers without that value just center the popover, which still works. Browsers without the Popover API hide the trigger completely, so users lose a feature instead of getting a broken panel. The closing animation depends on transitioning `overlay`, which isn't Baseline, so Firefox and Safari users see the opening animation but an instant close. That's an accepted degradation, and it's written down.

## When not to do this

**Skip a custom token compiler** when you need iOS and Android outputs, or if your designers already export to Style Dictionary. A shared tool's value is its platforms and ecosystem.

**Don't build platform-only components** for things the platform doesn't solve. Opening, closing and positioning a popover or a simple menu is platform territory. Filterable comboboxes, date pickers and tables where rows can be selected involve complex ARIA patterns and keyboard behavior. Libraries like React Aria have already solved and tested those, and using one is the responsible choice even with the JavaScript it brings.

**Don't treat it as a public API** if it has one consumer. Deprecation periods, warnings and codemods pay off when you can't coordinate with every team by message. With a single team, rename and fix in the same commit.

## Going further

This article covers the core of chapter 5 of *Advanced Frontend Architecture*. The chapter goes deeper on the alias resolver and its error codes, the fast-check properties that test cycles and the CSS cascade, the specificity design of each rule, why the popover animation doesn't use React's `<ViewTransition>`, how coding agents follow the token guides, and how it all fails in production. All the code lives in the companion repository, [github.com/RodrigoCollins/arquitectura-frontend-avanzada](https://github.com/RodrigoCollins/arquitectura-frontend-avanzada). The book is on [Leanpub](https://leanpub.com/advanced-frontend-architecture), where chapter 2 is a free sample, and on [Hotmart](https://go.hotmart.com/R108820564W).
