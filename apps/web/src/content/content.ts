import 'server-only';
import { createInMemoryContentSource } from './in-memory-content-source';
import seed from './pages.json';

/**
 * The content adapter of the app: one in-memory CMS per server process. Publishing from preview
 * mutates it, as a CMS write would; a restart brings back the seed.
 */
export const content = createInMemoryContentSource(seed);
