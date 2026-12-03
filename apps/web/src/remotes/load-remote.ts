import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { negotiate, type RemoteContract, readManifest } from '@afa/federation';
import { createInstance } from '@module-federation/runtime';
import type { SharedProvision } from './host-shared';

export interface RemoteHost {
  readonly shared: SharedProvision;
  readonly contract: RemoteContract;
  /** How long the host waits for the remote's entry and expose before it gives up on it. */
  readonly timeoutMs: number;
  /** Imports the entry. The default is the runtime's own `import()`; tests pass a fake. */
  readonly importEntry?: (url: string) => Promise<unknown>;
}

export type LoadedRemote =
  | { readonly status: 'ready'; readonly module: unknown }
  | { readonly status: 'unavailable'; readonly detail: string };

/**
 * A native `import()` of the entry's file URL. The comments keep the bundler of the host (here
 * Turbopack) from resolving it at build time: the remote is deployed apart, and only exists at
 * run time.
 */
const importEntry = (url: string): Promise<unknown> =>
  import(/* webpackIgnore: true */ /* turbopackIgnore: true */ url);

/**
 * The class of a thrown value, or a system error's code (`ENOENT`), never its message: a message
 * may quote a token, a host or a path.
 */
const kindOf = (error: unknown): string => {
  if (!(error instanceof Error)) return typeof error;
  const code = (error as { readonly code?: unknown }).code;
  return typeof code === 'string' && /^E[A-Z]+$/.test(code) ? code : error.name;
};

class Unavailable extends Error {}

async function manifestIn(dir: string): Promise<unknown> {
  let text: string;
  try {
    text = await readFile(join(dir, 'mf-manifest.json'), 'utf8');
  } catch (error) {
    throw new Unavailable(`its mf-manifest.json cannot be read (${kindOf(error)})`);
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new Unavailable('its mf-manifest.json is not JSON');
  }
}

/**
 * Loads one remote's contract module from the folder its release was deployed to. In order: read
 * and check its `mf-manifest.json`, negotiate the shared modules, and only then let the Module
 * Federation runtime import the entry and the expose, with the modules the host agreed to give.
 * Every failure is `unavailable` with a detail for the log; it never throws.
 */
export async function loadRemote(
  name: string,
  dir: string | undefined,
  host: RemoteHost,
): Promise<LoadedRemote> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    if (dir === undefined) throw new Unavailable(`no folder is configured for remote ${name}`);
    const manifest = readManifest(await manifestIn(dir));
    if (!manifest.ok) throw new Unavailable(manifest.error);
    if (manifest.value.name !== name) {
      throw new Unavailable(`the manifest is of remote ${manifest.value.name}, not ${name}`);
    }
    const agreed = negotiate(manifest.value, host.shared, host.contract);
    if (!agreed.ok) {
      throw new Unavailable(
        agreed.error.map(({ code, name, detail }) => `${code} ${name}: ${detail}`).join('; '),
      );
    }
    const { entry, expose, fromHost } = agreed.value;
    const federation = createInstance({
      name: 'web',
      remotes: [{ name, entry: pathToFileURL(join(dir, entry)).href, type: 'module' }],
      // Only what was agreed: a module the host did not agree to share is the remote's own copy.
      shared: Object.fromEntries(
        fromHost.map((module) => {
          const { version, lib } = host.shared[module] ?? { version: '0.0.0', lib: () => null };
          const singleton = host.contract.singletons.includes(module);
          return [module, { version, lib, shareConfig: { singleton, requiredVersion: false } }];
        }),
      ),
      plugins: [
        {
          name: 'host-entry',
          // The runtime calls the entry's `init` and `get`; a module without them rejects there,
          // and the rejection is `unavailable` below. So the import is handed over as is.
          loadEntry: async ({ remoteInfo }) =>
            (await (host.importEntry ?? importEntry)(remoteInfo.entry)) as never,
        },
      ],
    });
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () => reject(new Unavailable(`it did not load in ${host.timeoutMs} ms`)),
        host.timeoutMs,
      );
    });
    const module = await Promise.race([
      federation.loadRemote(`${name}/${expose.slice(2)}`),
      timeout,
    ]);
    return { status: 'ready', module };
  } catch (error) {
    const detail =
      error instanceof Unavailable ? error.message : `its entry failed to load: ${kindOf(error)}`;
    return { status: 'unavailable', detail };
  } finally {
    clearTimeout(timer);
  }
}
