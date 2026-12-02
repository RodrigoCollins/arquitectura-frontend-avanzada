import { definePolicy } from '@afa/server-functions';

/**
 * Who calls a server function of the page builder. The companion app has one kind of user: the
 * editor in preview. Draft Mode is on only after `/api/preview` checked the secret, so its cookie
 * is the credential. A real app reads its auth session here instead (chapter 6, "Planned").
 */
export interface EditorPrincipal {
  readonly role: 'editor';
  readonly via: 'draft-mode';
}

/** The editor in preview, and nobody else. Outside Draft Mode the call is UNAUTHENTICATED. */
export const draftEditor = definePolicy<EditorPrincipal>({
  name: 'draft-editor',
  requiresPrincipal: true,
  decide: async () => ({ allow: true }),
});
