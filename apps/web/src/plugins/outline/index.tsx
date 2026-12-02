import { definePlugin } from '@afa/plugins';

/** A sidebar panel rendered on the server: the blocks of the page, as the registry resolved them. */
export const outline = definePlugin({
  id: 'outline',
  description: 'Lists the blocks of the page in order, with the type each one resolved to.',
  slots: {
    'sidebar.panels': {
      label: 'Outline',
      render: ({ blocks }) =>
        blocks.length === 0 ? (
          <p className="outline">This page has no blocks.</p>
        ) : (
          <ol className="outline">
            {blocks.map(({ id, type }) => (
              <li key={id}>
                <code>{type}</code> block:{id}
              </li>
            ))}
          </ol>
        ),
    },
  },
});
