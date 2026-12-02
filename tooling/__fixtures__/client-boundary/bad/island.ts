'use client';

import { readFileSync } from 'node:fs';
import { load } from './data';

export const show = () => [load(), readFileSync];
