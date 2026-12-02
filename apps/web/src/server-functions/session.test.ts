import { draftMode } from 'next/headers';
import { describe, expect, it, vi } from 'vitest';
import { draftEditor } from './policies';
import { draftModeSession } from './session';

vi.mock('next/headers', () => ({ draftMode: vi.fn() }));

const inDraft = (isEnabled: boolean) =>
  vi.mocked(draftMode).mockResolvedValue({ isEnabled } as Awaited<ReturnType<typeof draftMode>>);

describe('draftModeSession', () => {
  it('is the editor while Draft Mode is on: only the preview secret turns it on', async () => {
    inDraft(true);
    await expect(draftModeSession.current()).resolves.toEqual({
      role: 'editor',
      via: 'draft-mode',
    });
  });

  it('is nobody outside Draft Mode', async () => {
    inDraft(false);
    await expect(draftModeSession.current()).resolves.toBeNull();
  });
});

describe('draftEditor', () => {
  it('requires a principal and allows the editor', async () => {
    expect(draftEditor.name).toBe('draft-editor');
    expect(draftEditor.requiresPrincipal).toBe(true);
    await expect(draftEditor.decide({ role: 'editor', via: 'draft-mode' }, null)).resolves.toEqual({
      allow: true,
    });
  });
});
