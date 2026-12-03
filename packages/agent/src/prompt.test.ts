import { describe, expect, it } from 'vitest';
import { definePrompt, fingerprintOf } from './prompt';

describe('definePrompt: a prompt is a released file with a version, never edited in place', () => {
  it('names a prompt by id and version, and fingerprints its text', () => {
    const prompt = definePrompt({ id: 'compose-page', version: 1, text: 'Compose a page.\n' });
    expect(prompt).toEqual({
      id: 'compose-page',
      version: 1,
      key: 'compose-page@1',
      text: 'Compose a page.\n',
      fingerprint: fingerprintOf('Compose a page.\n'),
    });
    expect(Object.isFrozen(prompt)).toBe(true);
  });

  it('fingerprints every character: one edit is a different prompt', () => {
    expect(fingerprintOf('Compose a page.')).toMatch(/^[0-9a-f]{8}$/);
    expect(fingerprintOf('Compose a page.')).not.toBe(fingerprintOf('Compose a page!'));
    expect(fingerprintOf('é')).not.toBe(fingerprintOf('é'));
    expect(fingerprintOf('')).toBe('811c9dc5');
  });

  it.each([
    [{ id: 'Compose Page', version: 1, text: 'x' }, /id/],
    [{ id: 'compose-page', version: 0, text: 'x' }, /version/],
    [{ id: 'compose-page', version: 1.5, text: 'x' }, /version/],
    [{ id: 'compose-page', version: 1, text: '   ' }, /text/],
  ])('refuses a prompt it could not name or pin: %j', (input, message) => {
    expect(() => definePrompt(input)).toThrow(message);
  });
});
