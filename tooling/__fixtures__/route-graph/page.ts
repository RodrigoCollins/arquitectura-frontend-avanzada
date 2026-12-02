import { act } from './action';
import { a } from './plugins/a';
import type { B } from './plugins/b';

export const page: B | unknown[] = [a, act];
