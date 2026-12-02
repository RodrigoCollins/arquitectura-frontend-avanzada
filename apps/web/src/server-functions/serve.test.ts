import { format } from 'node:util';
import { describe, expect, it, vi } from 'vitest';
import { reportIncident } from './serve';

vi.mock('next/headers', () => ({ draftMode: vi.fn() }));

describe('reportIncident', () => {
  it('logs the id, the function, the stage and the frames, never the thrown message', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    reportIncident({
      errorId: 'err-9',
      fn: 'publishBlock',
      stage: 'handler',
      error: new Error('token=sk_live_hunter2'),
    });
    expect(log).toHaveBeenCalledOnce();
    // What the console prints: `format` is how Node renders console arguments, an Error included.
    const logged = format(...(log.mock.calls[0] ?? []));
    expect(logged).toContain('err-9');
    expect(logged).toContain('publishBlock');
    expect(logged).toContain('handler');
    expect(logged).not.toContain('hunter2');
  });
});
