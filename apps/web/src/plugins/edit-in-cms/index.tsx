import { definePlugin } from '@afa/plugins';

/** The editor of the in-memory CMS would live here; the demo links to a placeholder host. */
export const CMS_URL = 'https://cms.example.com';

/** A block toolbar link, server-only: it ships no JavaScript and shows only in preview. */
export const editInCms = definePlugin({
  id: 'edit-in-cms',
  description: 'Links each block to its entry in the CMS while the editor is in preview.',
  slots: {
    'block.toolbar': {
      when: ({ preview }) => preview,
      render: ({ slug, id }) => (
        <a
          className="toolbar-link"
          href={`${CMS_URL}/pages/${encodeURIComponent(slug)}/blocks/${encodeURIComponent(id)}`}
          aria-label={`Edit block ${id} in the CMS`}
        >
          Edit in CMS
        </a>
      ),
    },
  },
});
