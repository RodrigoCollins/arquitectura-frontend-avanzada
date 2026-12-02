'use client';

import { readFileSync } from 'node:fs';
import { load } from './data';
import { check } from './inline-action';

export const show = () => [load(), readFileSync, check];
