/**
 * What each route must be, as data, checked before the build and by it. `ensureStatic` is the
 * route segment config of Next.js 16.4 that makes `next build` fail when the route needs request-
 * time rendering ('navigation': the whole server-rendered route is static). Pinned on purpose: a
 * route that may render per request is a decision a reviewer sees here.
 */
export interface RouteBudget {
  readonly ensureStatic: 'navigation' | 'prefetch' | 'shell' | false;
}

export const PERFORMANCE_BUDGETS = {
  '/': { ensureStatic: 'navigation' },
  '/care': { ensureStatic: 'navigation' },
  '/cart': { ensureStatic: 'navigation' },
} as const satisfies Record<string, RouteBudget>;
