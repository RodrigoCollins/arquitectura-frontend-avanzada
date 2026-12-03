import { FALLBACK_TYPE, type FallbackReason } from '@afa/registry';
import { isAttributeValue } from '@afa/telemetry';
import { describe, expect, it } from 'vitest';
import { blockFallbackEvent, pluginFallbackEvent, remoteFallbackEvent } from './fallback-events';

/** One reason of each kind, with the free text a fallback may hold (messages, issues, raw input). */
const REASONS: Readonly<Record<FallbackReason['kind'], FallbackReason>> = {
  malformed: { kind: 'malformed', detail: 'expected an object, got ana@example.com' },
  'unknown-type': { kind: 'unknown-type', type: 'heroo' },
  'unsupported-version': {
    kind: 'unsupported-version',
    type: 'hero',
    version: 9,
    supported: [1, 2],
  },
  'invalid-props': {
    kind: 'invalid-props',
    type: 'hero',
    version: 2,
    issues: [{ message: 'Too long: ana@example.com', path: ['title'] }],
  },
  'migration-failed': { kind: 'migration-failed', type: 'hero', from: 1, to: 2, issues: [] },
  'remote-unavailable': {
    kind: 'remote-unavailable',
    type: 'reviews-list',
    remote: 'reviews',
    detail: 'ENOENT',
  },
  threw: {
    kind: 'threw',
    type: 'product-grid',
    version: 1,
    stage: 'load',
    message: 'connect ECONNREFUSED db.internal:5432 user=admin',
  },
};

describe('fallback events', () => {
  it.each(Object.values(REASONS))(
    'maps a $kind block fallback to listed attributes only',
    (reason) => {
      const event = blockFallbackEvent({
        type: FALLBACK_TYPE,
        reason,
        raw: { email: 'ana@example.com' },
      });
      expect(event.name).toBe('fallback.block');
      expect(event.attributes['afa.block.reason']).toBe(reason.kind);
      for (const [key, value] of Object.entries(event.attributes))
        expect(isAttributeValue(key, value)).toBe(true);
      const text = JSON.stringify(event);
      for (const secret of ['ana@example.com', 'ECONNREFUSED', 'admin'])
        expect(text).not.toContain(secret);
    },
  );

  it('names the block type when it is one, the remote and the stage', () => {
    expect(
      blockFallbackEvent({ type: FALLBACK_TYPE, reason: REASONS.threw, raw: null }).attributes,
    ).toEqual({
      'afa.block.reason': 'threw',
      'afa.block.type': 'product-grid',
      'afa.stage': 'load',
    });
    expect(
      blockFallbackEvent({ type: FALLBACK_TYPE, reason: REASONS['remote-unavailable'], raw: null })
        .attributes,
    ).toEqual({
      'afa.block.reason': 'remote-unavailable',
      'afa.block.type': 'reviews-list',
      'afa.remote': 'reviews',
      'error.type': 'ENOENT',
    });
    // A stored type that is not one (it came from content) is left out, never sent as text.
    expect(
      blockFallbackEvent({
        type: FALLBACK_TYPE,
        reason: { kind: 'unknown-type', type: 'Hero <script>' },
        raw: null,
      }).attributes,
    ).toEqual({
      'afa.block.reason': 'unknown-type',
    });
  });

  it('maps a plugin fallback without its message, and a remote that did not load by its class', () => {
    expect(
      pluginFallbackEvent({
        plugin: 'share',
        slot: 'page.actions',
        stage: 'render',
        message: 'token=abc',
      }),
    ).toEqual({
      name: 'fallback.plugin',
      attributes: { 'afa.plugin': 'share', 'afa.stage': 'render' },
    });
    expect(remoteFallbackEvent('reviews', 'TypeError')).toEqual({
      name: 'fallback.remote',
      attributes: { 'afa.remote': 'reviews', 'error.type': 'TypeError' },
    });
  });
});
