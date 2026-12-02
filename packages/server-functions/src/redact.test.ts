import { describe, expect, it } from 'vitest';
import { type Incident, redactIncident, SafeMessageError } from '.';

const secret = 'db password is hunter2';
const incident = (error: unknown): Incident => ({
  errorId: 'err-7',
  fn: 'renamePage',
  stage: 'handler',
  error,
});

describe('redactIncident', () => {
  it('keeps the id, the function, the stage, the class and the stack frames, never the message', () => {
    const redacted = redactIncident(incident(new TypeError(secret)));
    expect(redacted).toMatchObject({
      errorId: 'err-7',
      fn: 'renamePage',
      stage: 'handler',
      errorClass: 'TypeError',
    });
    expect(redacted.message).toBeUndefined();
    expect(redacted.frames.length).toBeGreaterThan(0);
    for (const frame of redacted.frames) expect(frame).toMatch(/^at /);
    expect(JSON.stringify(redacted)).not.toContain('hunter2');
  });

  it('keeps the message of an error marked safe to log', () => {
    const redacted = redactIncident(incident(new SafeMessageError('not a decision')));
    expect(redacted).toMatchObject({ errorClass: 'SafeMessageError', message: 'not a decision' });
    expect(redacted.frames.length).toBeGreaterThan(0);
  });

  it('drops a line of the message that looks like a stack frame', () => {
    const redacted = redactIncident(incident(new Error(`boom\n    at ${secret}`)));
    expect(JSON.stringify(redacted)).not.toContain('hunter2');
    expect(redacted.frames.length).toBeGreaterThan(0);
  });

  it('keeps no frame of a stack it cannot tell apart from the message', () => {
    const error = new Error(secret);
    error.stack = `Rewritten: ${secret}\n    at ${secret}`;
    expect(redactIncident(incident(error)).frames).toEqual([]);
  });

  it.each([
    ['a string', secret, 'string'],
    ['a plain object', { password: secret }, 'object'],
    ['undefined', undefined, 'undefined'],
  ])('names only the type of %s thrown instead of an Error', (_, thrown, kind) => {
    const redacted = redactIncident(incident(thrown));
    expect(redacted).toMatchObject({ errorClass: `${kind} (not an Error)`, frames: [] });
    expect(JSON.stringify(redacted)).not.toContain('hunter2');
  });

  it('never throws, even on an error whose properties throw when read', () => {
    const hostile = new Error(secret);
    Object.defineProperty(hostile, 'stack', {
      get() {
        throw new Error(secret);
      },
    });
    Object.defineProperty(hostile, 'name', {
      get() {
        throw new Error(secret);
      },
    });
    const redacted = redactIncident(incident(hostile));
    expect(redacted).toMatchObject({ errorClass: 'Error', frames: [] });
    expect(JSON.stringify(redacted)).not.toContain('hunter2');
  });

  it('does not take a class name that carries text instead of a name', () => {
    const error = new Error('x');
    error.name = secret;
    expect(redactIncident(incident(error)).errorClass).toBe('Error');
  });
});
