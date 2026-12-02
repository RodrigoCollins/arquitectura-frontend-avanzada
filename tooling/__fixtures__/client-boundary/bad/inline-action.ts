import { draftMode } from 'next/headers';

/** A function-level directive does not make the module a Server Action module. */
export async function check(): Promise<boolean> {
  'use server';
  return (await draftMode()).isEnabled;
}
