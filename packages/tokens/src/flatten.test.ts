import { describe, expect, it } from 'vitest';
import { flatten } from './flatten.ts';

describe('flatten', () => {
  it('turns nested groups into dotted token paths', () => {
    const { tokens, issues } = flatten({
      color: {
        ink: { $type: 'color', $value: '{palette.gray.900}', $description: 'Body text.' },
      },
    });
    expect(issues).toEqual([]);
    expect(tokens.get('color.ink')).toEqual({
      path: 'color.ink',
      type: 'color',
      value: '{palette.gray.900}',
      description: 'Body text.',
      deprecated: false,
    });
  });

  it('inherits $type from the nearest group that declares one', () => {
    const { tokens } = flatten({
      space: {
        $type: 'dimension',
        small: { $value: { value: 0.5, unit: 'rem' } },
        nested: { $type: 'number', ratio: { $value: 1.5 } },
      },
    });
    expect(tokens.get('space.small')?.type).toBe('dimension');
    expect(tokens.get('space.nested.ratio')?.type).toBe('number');
  });

  it('keeps a token without a type as untyped: an alias takes the type of its target', () => {
    const { tokens, issues } = flatten({ a: { $value: '{b}' } });
    expect(issues).toEqual([]);
    expect(tokens.get('a')?.type).toBeUndefined();
  });

  it('reads $deprecated as true, false or an explanation', () => {
    const { tokens } = flatten({
      old: { $type: 'number', $value: 1, $deprecated: 'Use {new}.' },
      gone: { $type: 'number', $value: 1, $deprecated: true },
      kept: { $type: 'number', $value: 1, $deprecated: false },
    });
    expect(tokens.get('old')?.deprecated).toBe('Use {new}.');
    expect(tokens.get('gone')?.deprecated).toBe(true);
    expect(tokens.get('kept')?.deprecated).toBe(false);
  });

  it('rejects names the CSS output cannot carry, naming the path', () => {
    const { issues } = flatten({ Color: { 'Ink Muted': { $type: 'number', $value: 1 } } });
    expect(issues.map(({ code, path }) => [code, path])).toEqual([['INVALID_NAME', 'Color']]);
  });

  it('rejects a member that is neither a token nor a group', () => {
    const { issues } = flatten({ space: { small: 4 } });
    expect(issues).toEqual([
      expect.objectContaining({ code: 'INVALID_GROUP', path: 'space.small' }),
    ]);
  });

  it('ignores the $-properties of a group', () => {
    const { tokens, issues } = flatten({
      color: { $description: 'Colours.', $extensions: {}, ink: { $type: 'number', $value: 1 } },
    });
    expect(issues).toEqual([]);
    expect([...tokens.keys()]).toEqual(['color.ink']);
  });
});
