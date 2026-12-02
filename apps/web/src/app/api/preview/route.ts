import { draftMode } from 'next/headers';
import { redirect } from 'next/navigation';
import { isPreviewSecret } from '../../../preview/secret';

/** Opens preview: `/api/preview?secret=<PREVIEW_SECRET>` turns Draft Mode on, then shows home. */
export async function GET(request: Request) {
  const secret = new URL(request.url).searchParams.get('secret');
  if (!isPreviewSecret(secret, process.env['PREVIEW_SECRET'])) {
    return new Response('Not found', { status: 404 });
  }
  (await draftMode()).enable();
  redirect('/');
}
