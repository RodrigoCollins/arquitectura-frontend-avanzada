'use client';

import { useId, useState } from 'react';

/**
 * A note held in React state only. The sidebar keeps it in an `<Activity>`, so switching to
 * another tab hides it without losing what was typed; a reload starts empty.
 */
export function NotesPanel({ slug }: { slug: string }) {
  const id = useId();
  const [note, setNote] = useState('');
  return (
    <div className="notes">
      <label htmlFor={id}>Notes on {slug}</label>
      <textarea id={id} rows={6} value={note} onChange={(event) => setNote(event.target.value)} />
      <p className="notes__count">
        {note.length} characters, kept while you switch tabs, gone on reload.
      </p>
    </div>
  );
}
