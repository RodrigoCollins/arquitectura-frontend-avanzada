import { describe, expect, it } from 'vitest';
import { exampleRegistry } from '..';
import { hero } from '.';

describe('hero', () => {
  it('resolves a title with an optional call to action', async () => {
    const props = {
      title: 'Winter sale',
      cta: { label: 'Shop', href: 'https://example.com/sale' },
    };
    await expect(
      exampleRegistry.resolveBlock({ type: 'hero', version: 1, props }),
    ).resolves.toEqual({
      ok: true,
      value: { type: 'hero', version: 1, props },
      migratedFrom: null,
    });
  });

  it.each([
    [{}, ['title']],
    [{ title: 'x'.repeat(121) }, ['title']],
    [{ title: 'Sale', cta: { label: 'Go', href: 'javascript:alert(1)' } }, ['cta', 'href']],
  ])('falls back on %j', async (props, path) => {
    const result = await exampleRegistry.resolveBlock({ type: 'hero', version: 1, props });
    expect(result).toMatchObject({ ok: false, error: { reason: { kind: 'invalid-props' } } });
    expect(result.ok || result.error.reason).toHaveProperty('issues.0.path', path);
  });

  it('renders from its typed props', () => {
    expect(hero.component?.({ title: 'Sale', cta: { label: 'Shop', href: 'https://a.io' } })).toBe(
      'Sale | Shop',
    );
  });
});
