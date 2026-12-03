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

  it('names the trace the incident belongs to, so support finds the request from the id', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    reportIncident(
      { errorId: 'err-9', fn: 'syncCart', stage: 'handler', error: new Error('x') },
      '4bf92f3577b34da6a3ce929d0e0e4736',
    );
    expect(format(...(log.mock.calls[0] ?? []))).toContain(
      'syncCart failed at handler (error err-9, trace 4bf92f3577b34da6a3ce929d0e0e4736)',
    );
  });
});
