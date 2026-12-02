'use server';

/** Not followed: the client gets a reference to the action, never this module. */
export async function publish(): Promise<string | undefined> {
  return process.env['PREVIEW_SECRET'];
}
