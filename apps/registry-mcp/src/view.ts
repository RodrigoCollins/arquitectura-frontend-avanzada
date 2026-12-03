/**
 * The preview as an MCP App: one HTML document the host loads in a sandboxed iframe and may
 * prefetch, so it holds no data. The host sends each tool result over `postMessage`; the script
 * reads the validated block from `structuredContent` and writes it with `textContent` only. No
 * HTML from the server or the model is ever parsed here: the page has nothing to inject into.
 */
export const PREVIEW_URI = 'ui://afa/block-preview.html';

/** The MCP Apps protocol version this view speaks (ext-apps, `LATEST_PROTOCOL_VERSION`). */
export const APPS_PROTOCOL_VERSION = '2026-01-26';

const SCRIPT = `
(() => {
  const parent = window.parent;
  const list = document.getElementById('blocks');
  let nextId = 1;
  const pending = new Map();
  const send = (message) => parent.postMessage({ jsonrpc: '2.0', ...message }, '*');
  const request = (method, params) => new Promise((resolve) => {
    const id = nextId++;
    pending.set(id, resolve);
    send({ id, method, params });
  });
  const show = (result) => {
    const content = result && result.structuredContent;
    if (!content || typeof content.tag !== 'string' || typeof content.summary !== 'string') return;
    const item = document.createElement('li');
    const tag = document.createElement('span');
    tag.className = 'tag';
    tag.textContent = content.tag;
    const summary = document.createElement('p');
    summary.textContent = content.summary;
    item.append(tag, summary);
    list.append(item);
  };
  window.addEventListener('message', (event) => {
    if (event.source !== parent) return;
    const message = event.data;
    if (!message || message.jsonrpc !== '2.0') return;
    if ('id' in message && pending.has(message.id)) {
      pending.get(message.id)(message.result);
      pending.delete(message.id);
      return;
    }
    if (message.method === 'ui/notifications/tool-result') show(message.params);
  });
  request('ui/initialize', {
    appInfo: { name: 'afa-block-preview', version: '1.0.0' },
    appCapabilities: {},
    protocolVersion: '${APPS_PROTOCOL_VERSION}',
  }).then(() => send({ method: 'ui/notifications/initialized', params: {} }));
})();
`;

const STYLE = `
:root { color-scheme: light dark; font: 15px/1.45 system-ui, sans-serif; }
body { margin: 0; padding: 12px; }
ol { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
li { border: 1px solid color-mix(in srgb, currentColor 25%, transparent); padding: 8px 10px; }
.tag { font: 12px ui-monospace, monospace; padding: 1px 6px; border: 1px solid; }
p { margin: 6px 0 0; }
`;

export function previewHtml(): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Block preview</title>
<style>${STYLE}</style>
</head>
<body>
<ol id="blocks" aria-label="Blocks the registry admitted"></ol>
<script>${SCRIPT}</script>
</body>
</html>
`;
}
