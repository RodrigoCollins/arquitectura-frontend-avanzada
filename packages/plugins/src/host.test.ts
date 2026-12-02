import { describe, expect, it, vi } from 'vitest';
import { createPluginHost, definePlugin, PluginDefinitionError, type PluginFallback } from '.';
import { actionPlugin } from './__testing__/plugins';

const panel = definePlugin({
  id: 'stats',
  description: 'Stats.',
  slots: { 'test.panels': { label: 'Stats', render: ({ count }) => `${count} blocks` } },
});

const rendered = async (host: ReturnType<typeof createPluginHost>, path = '/a') =>
  (await host.render('test.actions', { path })).map((outcome) =>
    outcome.ok ? outcome.node : `fallback ${outcome.fallback.plugin}`,
  );

describe('createPluginHost', () => {
  it('lists the ids of its plugins, in the order given', () => {
    const host = createPluginHost([actionPlugin('share'), panel]);
    expect(host.ids).toEqual(['share', 'stats']);
    expect(host.has('stats')).toBe(true);
    expect(host.has('edit')).toBe(false);
  });

  it('freezes its ids, so a caller cannot enable a plugin by pushing an id', () => {
    const host = createPluginHost([actionPlugin('share')]);
    expect(Object.isFrozen(host.ids)).toBe(true);
    expect(() => (host.ids as string[]).push('edit')).toThrow(TypeError);
    expect(host.has('edit')).toBe(false);
  });

  it('rejects two plugins with the same id, naming it', () => {
    expect(() => createPluginHost([actionPlugin('share'), panel, actionPlugin('share')])).toThrow(
      new PluginDefinitionError('DUPLICATE_ID', 'two plugins have the id "share".'),
    );
  });

  it('keeps to each slot only the plugins that contribute to it', () => {
    const host = createPluginHost([actionPlugin('share'), panel]);
    expect(host.contributionsTo('test.actions').map(({ plugin }) => plugin)).toEqual(['share']);
    expect(host.contributionsTo('test.panels').map(({ plugin }) => plugin)).toEqual(['stats']);
  });

  it('orders a slot by order, then by plugin id, whatever the order plugins are given in', () => {
    const host = createPluginHost([
      actionPlugin('zoom', { order: -1 }),
      actionPlugin('share'),
      actionPlugin('print', { order: 10 }),
      actionPlugin('copy'),
    ]);
    expect(host.contributionsTo('test.actions').map(({ plugin }) => plugin)).toEqual([
      'zoom',
      'copy',
      'share',
      'print',
    ]);
  });
});

describe('host.render', () => {
  it('renders each contribution with the props of the slot, in order', async () => {
    const host = createPluginHost([actionPlugin('share'), actionPlugin('copy')]);
    expect(await rendered(host, '/care')).toEqual(['copy /care', 'share /care']);
  });

  it('awaits an async render', async () => {
    const host = createPluginHost([
      actionPlugin('later', { render: async ({ path }) => `later ${path}` }),
    ]);
    expect(await rendered(host)).toEqual(['later /a']);
  });

  it('leaves out a contribution whose when is false for these props', async () => {
    const host = createPluginHost([
      actionPlugin('share'),
      actionPlugin('edit', { when: ({ path }) => path.startsWith('/draft') }),
    ]);
    expect(await rendered(host, '/a')).toEqual(['share /a']);
    expect(await rendered(host, '/draft/a')).toEqual(['edit /draft/a', 'share /draft/a']);
  });

  it('turns a render that throws into a fallback in its place; the others still render', async () => {
    const host = createPluginHost([
      actionPlugin('copy'),
      actionPlugin('broken', {
        render: () => {
          throw new Error('boom');
        },
      }),
      actionPlugin('share'),
    ]);
    const outcomes = await host.render('test.actions', { path: '/a' });
    expect(outcomes.map((outcome) => outcome.ok)).toEqual([false, true, true]);
    expect(outcomes[0]).toMatchObject({
      ok: false,
      plugin: 'broken',
      fallback: { plugin: 'broken', slot: 'test.actions', stage: 'render', message: 'boom' },
    });
  });

  it('turns an async render that rejects, or a when that throws, into a fallback', async () => {
    const host = createPluginHost([
      actionPlugin('late', { render: () => Promise.reject(new Error('timeout')) }),
      actionPlugin('picky', {
        when: () => {
          throw 'not an error';
        },
      }),
    ]);
    const fallbacks = (await host.render('test.actions', { path: '/a' })).flatMap((outcome) =>
      outcome.ok ? [] : [outcome.fallback],
    );
    expect(fallbacks).toEqual<PluginFallback[]>([
      { plugin: 'late', slot: 'test.actions', stage: 'render', message: 'timeout' },
      { plugin: 'picky', slot: 'test.actions', stage: 'when', message: 'not an error' },
    ]);
  });

  it('reports every fallback to onFallback, once', async () => {
    const onFallback = vi.fn();
    const host = createPluginHost(
      [
        actionPlugin('broken', {
          render: () => {
            throw new Error('boom');
          },
        }),
        actionPlugin('share'),
      ],
      { onFallback },
    );
    await host.render('test.actions', { path: '/a' });
    expect(onFallback).toHaveBeenCalledExactlyOnceWith({
      plugin: 'broken',
      slot: 'test.actions',
      stage: 'render',
      message: 'boom',
    });
  });

  it('never rejects, even when onFallback throws or the error cannot be printed', async () => {
    const unprintable = {
      toString() {
        throw new Error('no');
      },
    };
    const host = createPluginHost(
      [
        actionPlugin('broken', {
          render: () => {
            throw unprintable;
          },
        }),
      ],
      {
        onFallback: () => {
          throw new Error('logger down');
        },
      },
    );
    await expect(host.render('test.actions', { path: '/a' })).resolves.toMatchObject([
      { ok: false, fallback: { message: 'unprintable thrown value' } },
    ]);
  });

  it('renders nothing for a slot no plugin contributes to', async () => {
    expect(await createPluginHost([panel]).render('test.actions', { path: '/a' })).toEqual([]);
  });
});
