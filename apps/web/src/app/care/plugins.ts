import { createPluginHost } from '@afa/plugins';
import { reportPluginFallback } from '../../plugin-host/report-plugin-fallback';
import { outline } from '../../plugins/outline';
import { share } from '../../plugins/share';

/** The care guide is read, not edited: no notes, no CMS link, so neither ships with it. */
export const plugins = createPluginHost([share, outline], { onFallback: reportPluginFallback });
