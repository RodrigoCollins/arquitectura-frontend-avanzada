import 'server-only';
import type { Session } from '@afa/server-functions';
import { draftMode } from 'next/headers';
import type { EditorPrincipal } from './policies';

const EDITOR: EditorPrincipal = Object.freeze({ role: 'editor', via: 'draft-mode' });

/** The session port of the app: the editor while Draft Mode is on, nobody otherwise. */
export const draftModeSession: Session<EditorPrincipal> = {
  current: async () => ((await draftMode()).isEnabled ? EDITOR : null),
};
