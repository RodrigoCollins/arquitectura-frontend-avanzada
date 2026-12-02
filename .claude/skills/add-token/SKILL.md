---
name: add-token
description: Adds, renames or deprecates a design token, or adds a theme or a brand, in the DTCG 2025.10 sources of @afa/tokens, regenerates the CSS custom properties and the TypeScript module, checks contrast and migrates the app with the token codemod, following "Adding a token", "Adding a theme or a brand" and "Deprecating a token" in AGENTS.md. Use when asked to add or change a colour, size, font, spacing or duration of the design system, to add a dark, high-contrast or brand theme, or to rename or remove a token.
---

# Add a token

The golden paths are "Adding a token", "Adding a theme or a brand" and "Deprecating a token" in
`AGENTS.md`; this skill is their checklist. Never write a colour, a font or a size into
`apps/web/src/styles/globals.css`: it only composes tokens.

## Inputs

- What it is for, in the app's words (`the border of a selected block`), which decides its
  semantic name (`color.select`), not its value (`blue`).
- Its DTCG `$type`: `color` (srgb), `dimension` (px or rem), `fontFamily`, `fontWeight`,
  `duration` or `number`. Anything else is `UNSUPPORTED_TYPE` today.
- Whether it changes per theme (a colour usually does) or per brand.

## Steps

1. Primitive first: the raw value in `packages/tokens/tokens/core.tokens.json`, under its group
   (`palette.*`, `space.*`, ...). Colours as `{ colorSpace: 'srgb', components: [r, g, b], hex }`;
   the compiler checks that `hex` matches the components.
2. Semantic alias: `"$value": "{palette.…}"` in `theme/light.tokens.json` with a
   `$description`, and in every other file of that modifier (`theme/dark.tokens.json`, or every
   `brand/*.tokens.json`).
3. `npm run tokens`. It prints each issue with its code and path and writes nothing until the
   source is clean; then commit `packages/tokens/generated/` with the source.
4. A text or mark colour: add its pairs to `CONTRAST_PAIRS` in
   `packages/tokens/src/contrast-pairs.ts` (4.5 text, 3 non-text). `npm test` checks every brand
   and theme.
5. Use it: `var(--<path with dashes>)` in `globals.css`, or `cssVars.<key>` /
   `values.<brand>.<theme>.<key>` from `@afa/tokens`.

## Renaming (deprecating) a token

1. Add the new token (steps above).
2. In `packages/tokens/tokens/compat.tokens.json`, keep the old path as
   `{ "$value": "{<new.path>}", "$deprecated": "Use {<new.path>}: <why>." }`.
3. `npm run tokens` (it warns about each use under `apps/`), then `npm run tokens:codemod`, and
   commit the rewritten files apart from the token change.

## Done when

- `npm test` passes: `packages/tokens/src/tokens.contract.test.ts` (sources compile, generated
  files current, every semantic token in every brand and theme, contrast AA, a replacement for
  each deprecation) and `apps/web/src/styles/tokens.contract.test.ts` (no colour literal, no
  unknown `var()`, no deprecated token in `apps/`).
- `npm run verify` is green; delete `apps/web/.next` after.
