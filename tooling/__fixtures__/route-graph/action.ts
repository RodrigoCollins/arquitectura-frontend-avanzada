'use server';

import { secret } from './secret';

export async function act() {
  return secret;
}
