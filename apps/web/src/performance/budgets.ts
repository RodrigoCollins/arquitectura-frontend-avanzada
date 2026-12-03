/**
 * What each route must be, as data, checked before the build, by it and after it. `ensureStatic`
 * is the route segment config of Next.js 16.4 that makes `next build` fail when the route needs
 * request-time rendering ('navigation': the whole server-rendered route is static); the
 * performance contract holds each page to it. The bytes are what the build's HTML loads, framework
 * included, checked by `npm run check:shell` (`check-built-shell.ts`). Pinned on purpose:
 * a route that renders per request, or that ships more, is a decision a reviewer sees here.
 */
export interface RouteBudget {
  readonly ensureStatic: 'navigation' | 'prefetch' | 'shell' | false;
  readonly htmlBytes: number;
  readonly firstLoadJsBytes: number;
  readonly cssBytes: number;
}

export const PERFORMANCE_BUDGETS = {
  // Measured on the build of chapter 14 (npm run check:shell): / is 22,503 B of HTML, 483,454 B of
  // first-load JavaScript, of which about 468 KB is shared with /cart (React, Next.js and the root
  // layout), and 16,125 B of CSS. About 8 % of room for the JavaScript: a framework upgrade that
  // grows it fails here, and raising the number is a change a reviewer sees.
  '/': {
    ensureStatic: 'navigation',
    htmlBytes: 32_768,
    firstLoadJsBytes: 524_288,
    cssBytes: 20_480,
  },
  '/care': {
    ensureStatic: 'navigation',
    htmlBytes: 32_768,
    firstLoadJsBytes: 524_288,
    cssBytes: 20_480,
  },
  // The checkout: no plugins, no workspace URL, a frame the island fills.
  '/cart': {
    ensureStatic: 'navigation',
    htmlBytes: 16_384,
    firstLoadJsBytes: 524_288,
    cssBytes: 20_480,
  },
} as const satisfies Record<string, RouteBudget>;
