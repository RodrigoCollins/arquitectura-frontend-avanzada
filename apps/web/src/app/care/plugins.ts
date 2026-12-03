import { createPluginHost } from '@afa/plugins';
import { pluginFallbackReporter } from '../../plugin-host/report-plugin-fallback';
import { outline } from '../../plugins/outline';
import { share } from '../../plugins/share';
import { serverTracer } from '../../telemetry/server-telemetry';

/** The care guide is read, not edited: no notes, no CMS link, so neither ships with it. */
export const plugins = createPluginHost([share, outline], {
  onFallback: pluginFallbackReporter(serverTracer),
});
