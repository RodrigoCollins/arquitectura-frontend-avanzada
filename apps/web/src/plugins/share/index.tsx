import { definePlugin } from '@afa/plugins';
import { ShareButton } from './share-button';

/**
 * A page action. The contribution renders on the server; only `ShareButton`, the part that needs
 * the browser, crosses to the client, with two strings as props.
 */
export const share = definePlugin({
  id: 'share',
  description: 'Shares the link of the page, or copies it where the browser cannot share.',
  slots: {
    'page.actions': {
      order: 10,
      render: ({ path, title }) => <ShareButton path={path} title={title} />,
    },
  },
});
