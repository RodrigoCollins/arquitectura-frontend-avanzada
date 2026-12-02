'use client';

import { apiKey } from './config';
import { publish } from './server-action';

/** A client module may read a public variable: Next.js inlines it into the bundle. */
export const site = process.env['NEXT_PUBLIC_SITE_URL'];

export const island = () => [apiKey, publish];
