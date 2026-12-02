import 'server-only';
import { draftMode } from 'next/headers';

export const load = () => draftMode;
