import { describe, expect, it } from 'vitest';
import { type PublishAnswer, publishMessage } from './publish-message';

describe('publishMessage', () => {
  it.each([
    [{ ok: true, value: ['block:hero-1'] }, 'Published'],
    [{ ok: false, error: { code: 'UNKNOWN_BLOCK' } }, 'This block is no longer on the page'],
    [
      { ok: false, error: { code: 'INVALID_INPUT', issues: [] } },
      'This block cannot be published from here',
    ],
    [{ ok: false, error: { code: 'UNAUTHENTICATED' } }, 'Preview has ended: open it again'],
    [{ ok: false, error: { code: 'FORBIDDEN' } }, 'You cannot publish this block'],
    [{ ok: false, error: { code: 'RATE_LIMITED' } }, 'Too many publishes: try again in a minute'],
    [
      { ok: false, error: { code: 'INTERNAL', errorId: 'b1946ac9' } },
      'Publishing failed (error b1946ac9)',
    ],
  ] as const)('says what happened: %j', (answer, message) => {
    expect(publishMessage(answer)).toBe(message);
  });

  it('still says something when a server newer than this bundle answers a code it does not know', () => {
    // The types rule this out (see publish-message.test-d.ts); a deploy that changes the server
    // before the client can still send one.
    const answer = { ok: false, error: { code: 'MAINTENANCE' } } as unknown as PublishAnswer;
    expect(publishMessage(answer)).toBe('Publishing failed: try again');
  });
});
