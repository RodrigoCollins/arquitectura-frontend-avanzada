// A comment before the directive is allowed.
'use client';

import type { Secret } from './server';
import { format } from './shared';

export const show = (secret: Secret) => format(secret.label);
