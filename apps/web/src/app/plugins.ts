import { createPluginHost } from '@afa/plugins';
import { pluginFallbackReporter } from '../plugin-host/report-plugin-fallback';
import { editInCms } from '../plugins/edit-in-cms';
import { notes } from '../plugins/notes';
import { outline } from '../plugins/outline';
import { share } from '../plugins/share';
import { serverTracer } from '../telemetry/server-telemetry';

/**
 * The plugins of the home page. A route enables a plugin by importing it here: what this module
 * does not import is not in the route's bundle (`plugins/bundle.contract.test.ts`).
 */
export const plugins = createPluginHost([share, editInCms, outline, notes], {
  onFallback: pluginFallbackReporter(serverTracer),
});
