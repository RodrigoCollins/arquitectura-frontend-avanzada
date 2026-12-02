import { describe, expect, it } from 'vitest';
import { isPreviewSecret } from './secret';

describe('isPreviewSecret', () => {
  it('accepts the configured secret', () => {
    expect(isPreviewSecret('s3cret-value', 's3cret-value')).toBe(true);
  });

  it.each([
    ['a wrong secret', 'nope', 's3cret-value'],
    ['a secret of another length', 's3cret-value-and-more', 's3cret-value'],
    ['no secret given', null, 's3cret-value'],
    ['no secret configured: preview is off', 'anything', undefined],
    ['an empty configured secret: preview is off', '', ''],
  ])('rejects %s', (_, given, expected) => {
    expect(isPreviewSecret(given, expected)).toBe(false);
  });
});
