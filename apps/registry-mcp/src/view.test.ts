import { runInNewContext } from 'node:vm';
import {
  LATEST_PROTOCOL_VERSION,
  McpUiInitializedNotificationSchema,
  McpUiInitializeRequestSchema,
} from '@modelcontextprotocol/ext-apps/app-bridge';
import { describe, expect, it } from 'vitest';
import { APPS_PROTOCOL_VERSION, previewHtml } from './view';

/**
 * The view's script, run in a VM with just the DOM it uses: a parent that records what is posted
 * to it, a message listener, and elements that only have `textContent`. Setting `innerHTML` on
 * them throws, so the test fails if the view ever parses HTML it was sent.
 */
function mount() {
  const posted: unknown[] = [];
  const parent = { postMessage: (message: unknown) => posted.push(structuredClone(message)) };
  const stranger = { postMessage: () => {} };
  const listeners: ((event: { data: unknown; source: unknown }) => void)[] = [];
  const element = (tag: string) => {
    const node = {
      tag,
      className: '',
      textContent: '',
      children: [] as unknown[],
      append: (...items: unknown[]) => node.children.push(...items),
    };
    return Object.defineProperty(node, 'innerHTML', {
      set() {
        throw new Error('the view parsed HTML');
      },
    });
  };
  const list = element('ol');
  const window = {
    parent,
    addEventListener: (type: string, listener: (typeof listeners)[number]) => {
      if (type === 'message') listeners.push(listener);
    },
  };
  const document = { getElementById: () => list, createElement: element };
  const script = /<script>([\s\S]*)<\/script>/.exec(previewHtml())?.[1] ?? '';
  runInNewContext(script, { window, document, Map, Promise });
  const deliver = (data: unknown, source: unknown = parent) => {
    for (const listener of listeners) listener({ data, source });
  };
  return { posted, list, deliver, stranger };
}

const flush = () => new Promise((resolve) => setImmediate(resolve));
const toolResult = (structuredContent: unknown) => ({
  jsonrpc: '2.0',
  method: 'ui/notifications/tool-result',
  params: { content: [], structuredContent },
});

describe('the block preview, an MCP App view', () => {
  it('speaks the MCP Apps version the SDK ships', () => {
    expect(APPS_PROTOCOL_VERSION).toBe(LATEST_PROTOCOL_VERSION);
  });

  it('opens with ui/initialize, and says initialized once the host answers', async () => {
    const view = mount();
    const [initialize] = view.posted as { id: number; method: string; params: unknown }[];
    expect(McpUiInitializeRequestSchema.safeParse(initialize).success).toBe(true);
    view.deliver({
      jsonrpc: '2.0',
      id: initialize?.id,
      result: { protocolVersion: APPS_PROTOCOL_VERSION },
    });
    await flush();
    expect(view.posted).toHaveLength(2);
    expect(McpUiInitializedNotificationSchema.safeParse(view.posted[1]).success).toBe(true);
  });

  it('shows each admitted block as its tag and its summary, as text', () => {
    const view = mount();
    view.deliver(toolResult({ tag: 'hero@1', summary: '<img src=x onerror=alert(1)>' }));
    expect(view.list.children).toMatchObject([
      {
        tag: 'li',
        children: [
          { className: 'tag', textContent: 'hero@1' },
          { textContent: '<img src=x onerror=alert(1)>' },
        ],
      },
    ]);
  });

  it('ignores messages that do not come from its host, and results it cannot read', () => {
    const view = mount();
    view.deliver(toolResult({ tag: 'hero@1', summary: 'forged' }), view.stranger);
    view.deliver(toolResult({ tag: 42, summary: 'no tag' }));
    view.deliver('not json-rpc');
    view.deliver(null);
    expect(view.list.children).toEqual([]);
  });
});
