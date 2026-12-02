import { describe, expect, it } from 'vitest';
import { formatValue } from './values.ts';

const css = (type: string, value: unknown) => formatValue(type, value, 't');
const codeOf = (type: string, value: unknown) => {
  const result = css(type, value);
  return result.ok ? 'ok' : result.issue.code;
};

describe('formatValue', () => {
  it('writes an opaque sRGB colour as hex, from its components', () => {
    expect(css('color', { colorSpace: 'srgb', components: [0.1412, 0.3137, 0.902] })).toEqual({
      ok: true,
      css: '#2450e6',
    });
  });

  it('writes a translucent sRGB colour as rgb() with alpha', () => {
    expect(css('color', { colorSpace: 'srgb', components: [0, 0, 0], alpha: 0.5 })).toEqual({
      ok: true,
      css: 'rgb(0 0 0 / 0.5)',
    });
  });

  it('accepts a hex fallback only when it matches the components', () => {
    const value = { colorSpace: 'srgb', components: [1, 1, 1], hex: '#ffffff' };
    expect(codeOf('color', value)).toBe('ok');
    expect(codeOf('color', { ...value, hex: '#fffffe' })).toBe('INVALID_VALUE');
  });

  it('rejects components out of range, the wrong count, and a string colour', () => {
    expect(codeOf('color', { colorSpace: 'srgb', components: [1.2, 0, 0] })).toBe('INVALID_VALUE');
    expect(codeOf('color', { colorSpace: 'srgb', components: [1, 0] })).toBe('INVALID_VALUE');
    expect(codeOf('color', '#ffffff')).toBe('INVALID_VALUE');
  });

  it('names a colour space it does not output as unsupported, not invalid', () => {
    expect(codeOf('color', { colorSpace: 'oklch', components: [0.5, 0.1, 250] })).toBe(
      'UNSUPPORTED_TYPE',
    );
  });

  it('writes dimensions in px or rem, and durations in ms or s', () => {
    expect(css('dimension', { value: 1.5, unit: 'rem' })).toEqual({ ok: true, css: '1.5rem' });
    expect(codeOf('dimension', { value: 1, unit: 'em' })).toBe('INVALID_VALUE');
    expect(codeOf('dimension', '1rem')).toBe('INVALID_VALUE');
    expect(css('duration', { value: 120, unit: 'ms' })).toEqual({ ok: true, css: '120ms' });
    expect(codeOf('duration', { value: 1, unit: 'min' })).toBe('INVALID_VALUE');
  });

  it('quotes family names and leaves generic families bare', () => {
    expect(css('fontFamily', ['Helvetica Neue', 'Arial', 'sans-serif'])).toEqual({
      ok: true,
      css: '"Helvetica Neue", "Arial", sans-serif',
    });
    expect(css('fontFamily', 'Menlo')).toEqual({ ok: true, css: '"Menlo"' });
    expect(codeOf('fontFamily', [])).toBe('INVALID_VALUE');
  });

  it('reads font weights as numbers or as the aliases of the format', () => {
    expect(css('fontWeight', 'semi-bold')).toEqual({ ok: true, css: '600' });
    expect(css('fontWeight', 800)).toEqual({ ok: true, css: '800' });
    expect(codeOf('fontWeight', 1001)).toBe('INVALID_VALUE');
    expect(codeOf('fontWeight', 'heavyish')).toBe('INVALID_VALUE');
  });

  it('writes numbers as they are', () => {
    expect(css('number', -0.03)).toEqual({ ok: true, css: '-0.03' });
    expect(codeOf('number', '1')).toBe('INVALID_VALUE');
  });

  it('names an unknown type invalid and a composite type unsupported', () => {
    expect(codeOf('colour', {})).toBe('INVALID_TYPE');
    expect(codeOf('typography', {})).toBe('UNSUPPORTED_TYPE');
  });
});
