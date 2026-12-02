import { describe, expect, it } from 'vitest';
import { definePlugin, PluginDefinitionError } from '.';
import './__testing__/slots';

const share = {
  id: 'share',
  description: 'A share action for every page.',
  slots: { 'test.actions': { render: ({ path }: { readonly path: string }) => `share ${path}` } },
};

const codeOf = (define: () => unknown) => {
  try {
    define();
  } catch (error) {
    if (error instanceof PluginDefinitionError) return error.code;
    throw error;
  }
  return 'no error';
};

describe('definePlugin', () => {
  it('returns the plugin as declared, frozen', () => {
    const plugin = definePlugin(share);
    expect(plugin.id).toBe('share');
    expect(plugin.slots['test.actions']?.render({ path: '/a' })).toBe('share /a');
    expect(Object.isFrozen(plugin)).toBe(true);
    expect(Object.isFrozen(plugin.slots)).toBe(true);
  });

  it('keeps a copy: changing the config later does not change the plugin', () => {
    const slots: Record<string, unknown> = { ...share.slots };
    const plugin = definePlugin({ ...share, slots: slots as typeof share.slots });
    slots['test.panels'] = { label: 'Late', render: () => 'late' };
    expect(Object.keys(plugin.slots)).toEqual(['test.actions']);
  });

  it.each(['Share', 'share_button', '-share', 'a'.repeat(65), ''])(
    'rejects the id %j: ids are kebab-case, at most 64 characters',
    (id) => {
      expect(codeOf(() => definePlugin({ ...share, id }))).toBe('INVALID_ID');
    },
  );

  it('rejects an empty description', () => {
    expect(codeOf(() => definePlugin({ ...share, description: '  ' }))).toBe('MISSING_DESCRIPTION');
  });

  it('rejects a plugin that contributes to no slot', () => {
    expect(codeOf(() => definePlugin({ ...share, slots: {} }))).toBe('NO_CONTRIBUTION');
  });

  it.each([
    ['no description', { id: 'share', slots: share.slots }, 'MISSING_DESCRIPTION'],
    ['a description that is not a string', { ...share, description: 7 }, 'MISSING_DESCRIPTION'],
    ['no slots', { id: 'share', description: share.description }, 'NO_CONTRIBUTION'],
    ['null slots', { ...share, slots: null }, 'NO_CONTRIBUTION'],
  ])('rejects a JavaScript config with %s, with a named code', (_, config, code) => {
    expect(codeOf(() => definePlugin(config as never))).toBe(code);
  });

  it('rejects a contribution without a render function', () => {
    const slots = { 'test.actions': { render: 'share' } } as never;
    expect(codeOf(() => definePlugin({ ...share, slots }))).toBe('INVALID_CONTRIBUTION');
  });

  it('rejects a when that is not a function', () => {
    const slots = { 'test.actions': { when: true, render: () => 'x' } } as never;
    expect(codeOf(() => definePlugin({ ...share, slots }))).toBe('INVALID_CONTRIBUTION');
  });

  it.each([Number.NaN, Number.POSITIVE_INFINITY])('rejects the order %d', (order) => {
    const slots = { 'test.actions': { order, render: () => 'x' } };
    expect(codeOf(() => definePlugin({ ...share, slots }))).toBe('INVALID_CONTRIBUTION');
  });

  it('names the plugin and the slot in the message', () => {
    const slots = { 'test.actions': { render: 'share' } } as never;
    expect(() => definePlugin({ ...share, slots })).toThrow(
      'INVALID_CONTRIBUTION: plugin "share" contributes to "test.actions" without a render function.',
    );
  });
});
