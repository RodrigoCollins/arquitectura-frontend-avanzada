import { definePlugin } from '@afa/plugins';
import { NotesPanel } from './notes-panel';

/** An interactive sidebar panel: the only part of this plugin that ships is `NotesPanel`. */
export const notes = definePlugin({
  id: 'notes',
  description: 'A scratch note per page for the editor, kept while they switch sidebar tabs.',
  slots: {
    'sidebar.panels': {
      label: 'Notes',
      order: 10,
      render: ({ slug }) => <NotesPanel slug={slug} />,
    },
  },
});
