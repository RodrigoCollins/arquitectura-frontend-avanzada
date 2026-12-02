'use server';

import { serverFunctions } from '../server-functions';
import { fieldsOf, serve } from '../server-functions/serve';

/*
 * The app's public endpoints. Each export is a Server Action: anyone who can send the POST can
 * call it, whatever the UI shows. So each one only hands its untrusted input to a server function
 * (`server-functions/index.ts`), which validates it, asks its policy and never throws.
 */

/** Publishes one block from the preview bar (`useActionState`: the previous answer comes first). */
export async function publishBlock(_previous: unknown, formData: FormData) {
  return serve(serverFunctions.publishBlock, fieldsOf(formData));
}
