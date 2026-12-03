'use client';

import { lazy } from 'react';

/** Loaded when it first renders: still code the route can ship. */
export const Heavy = lazy(() => import('./heavy'));
