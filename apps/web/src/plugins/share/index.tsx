import { definePlugin } from '@afa/plugins';
import { Popover } from '@afa/ui';
import { ShareActions } from './share-actions';

/**
 * A page action: a Share button that opens a popover. The popover is `@afa/ui`'s, rendered on the
 * server with no script; only `ShareActions`, the part that needs the browser, crosses to the
 * client, with two strings as props.
 */
export const share = definePlugin({
  id: 'share',
  description: 'Shares the link of the page, or copies it where the browser cannot share.',
  slots: {
    'page.actions': {
      order: 10,
      render: ({ path, title }) => (
        <Popover
          trigger="Share"
          triggerLabel={`Share ${title}`}
          title="Share this page"
          classNames={{
            trigger: 'share__trigger',
            panel: 'popover',
            title: 'popover__title',
            close: 'popover__close',
          }}
        >
          <p className="share__path">
            <code>{path}</code>
          </p>
          <ShareActions path={path} title={title} />
        </Popover>
      ),
    },
  },
});
