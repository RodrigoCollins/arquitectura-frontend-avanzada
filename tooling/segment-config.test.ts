import { describe, expect, it } from 'vitest';
import { segmentConfigOf } from './segment-config';

describe('segmentConfigOf', () => {
  it('reads the literal values a page or layout exports as route segment config', () => {
    const source = [
      "export const ensureStatic = 'navigation';",
      'export const instant = false;',
      'export const dynamic = `force-static`;',
      'export default function Page() { return null; }',
    ].join('\n');
    expect(segmentConfigOf(source, 'page.tsx')).toEqual({
      ensureStatic: 'navigation',
      instant: false,
      dynamic: 'force-static',
    });
  });

  it('says it cannot read a value that is not a literal, instead of guessing', () => {
    const source = "const level = 'navigation';\nexport const ensureStatic = level;";
    expect(segmentConfigOf(source, 'page.tsx')).toEqual({ ensureStatic: null });
  });

  it('is empty for a page that exports no config', () => {
    expect(segmentConfigOf('export default function Page() { return null; }', 'page.tsx')).toEqual(
      {},
    );
  });
});

describe('segmentConfigOf, with a type assertion', () => {
  it('reads through `as const` and `satisfies`, which leave the value as written', () => {
    const source = [
      "export const ensureStatic = 'navigation' as const;",
      'export const instant = true satisfies boolean;',
    ].join('\n');
    expect(segmentConfigOf(source, 'page.tsx')).toEqual({
      ensureStatic: 'navigation',
      instant: true,
    });
  });
});
