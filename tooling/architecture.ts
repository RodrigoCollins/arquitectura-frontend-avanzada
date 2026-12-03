/**
 * The architecture of the workspace as data: where each package sits, and what each layer may
 * import. `workspace.contract.test.ts` holds the modules to it. Changing a row is an
 * architecture decision: it goes in its own commit, with the reason in the message.
 */
export type Layer = 'core' | 'view' | 'comparison' | 'app';

export const LAYERS: Readonly<Record<string, Layer>> = {
  // Framework-free and runtime-free: each stands alone, so any app or runtime can take it.
  '@afa/registry': 'core',
  '@afa/plugins': 'core',
  '@afa/server-functions': 'core',
  '@afa/tokens': 'core',
  '@afa/cart': 'core',
  '@afa/federation': 'core',
  '@afa/url-state': 'core',
  '@afa/sync': 'core',
  '@afa/agent': 'core',
  '@afa/telemetry': 'core',
  // React views over the cores: markup, islands, headless components.
  '@afa/blocks-react': 'view',
  '@afa/ui': 'view',
  // A second implementation kept to measure the first: nothing ships it.
  '@afa/cart-effect': 'comparison',
  // Composition roots: they pick the adapters and wire the rest. Nothing imports an app.
  '@afa/web': 'app',
  '@afa/cart-api': 'app',
  // The registry served to agents over MCP (chapter 12): a composition root, like the web app.
  '@afa/registry-mcp': 'app',
  // A remote is an app another team deploys: the host loads it at run time, never imports it.
  '@afa/reviews-remote': 'app',
};

export const MAY_DEPEND_ON: Readonly<Record<Layer, readonly Layer[]>> = {
  core: [],
  view: ['core'],
  comparison: ['core'],
  app: ['core', 'view'],
};
