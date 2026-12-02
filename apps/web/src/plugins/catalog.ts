import { createPluginHost } from '@afa/plugins';
import { editInCms } from './edit-in-cms';
import { notes } from './notes';
import { outline } from './outline';
import { share } from './share';

/**
 * Every plugin of the app, one per directory of `plugins/`. Only the tests import it: it checks
 * that no two plugins share an id, and the contract tests compare it with the directories. A
 * route never imports it (it would put every plugin in that route's bundle): it enables its own
 * plugins in its `plugins.ts`.
 */
export const pluginCatalog = createPluginHost([editInCms, notes, outline, share]);
