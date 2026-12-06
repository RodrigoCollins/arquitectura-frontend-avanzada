import 'server-only';
import { join } from 'node:path';
import { type FederatedRegistry, federateRegistry } from '@afa/registry';
import { type AppRegistry, appRegistry } from '../page-builder/registry';
import { reportFallback, reportRemoteUnavailable } from '../page-builder/report-fallback';
import { composeRemotes, type RemoteView } from './compose';
import { blocksContract, hostShared } from './host-shared';
import { loadRemote } from './load-remote';

/**
 * The remotes of the page builder. Each is deployed to a folder of its own: a release is a
 * folder, written once, never changed. `AFA_REMOTE_<NAME>` names it; without it, the folder the
 * monorepo builds the remote into, next to this app.
 */
export const REMOTES = [{ name: 'reviews' }] as const;

// The namespaces are a definition, checked when this module loads (and so in `next build`), not
// on the first page: two owners of one type throw NAMESPACE_TAKEN here.
federateRegistry(
  appRegistry,
  REMOTES.map(({ name }) => ({ name, state: { status: 'unavailable', detail: 'not loaded yet' } })),
);

const folderOf = (name: string): string =>
  process.env[`AFA_REMOTE_${name.toUpperCase()}`] ??
  join(process.cwd(), '..', `${name}-remote`, 'dist');

/** How long a request waits for a remote before the page renders without it. */
const TIMEOUT_MS = 5_000;

export interface PageFederation {
  readonly registry: FederatedRegistry<AppRegistry['definitions'][number]>;
  readonly views: ReadonlyMap<string, RemoteView>;
}

let composition: Promise<PageFederation> | undefined;

async function compose(): Promise<PageFederation> {
  const host = { shared: hostShared, contract: blocksContract, timeoutMs: TIMEOUT_MS };
  const loaded = await Promise.all(
    REMOTES.map(async ({ name }) => ({
      name,
      loaded: await loadRemote(name, folderOf(name), host),
    })),
  );
  const { registrations, views, unavailable, deprecated } = composeRemotes(
    appRegistry.types,
    loaded,
  );
  for (const { name, detail } of unavailable) reportRemoteUnavailable(name, detail);
  // What a deprecation's telemetry counts: the callers this repository cannot search (ADR-0004).
  for (const { name, detail } of deprecated) {
    console.warn('[remote-deprecated]', name, detail);
  }
  return {
    registry: federateRegistry(appRegistry, registrations, { onFallback: reportFallback }),
    views,
  };
}

/**
 * The composition root of the remotes: once per server process, the registry of the page builder
 * federated with every remote it could load and admit, and their views. A remote that failed
 * stays out until the process restarts, and a page prerendered without it until it renders again
 * (see "Planned" in AGENTS.md).
 */
export function pageFederation(): Promise<PageFederation> {
  composition ??= compose().catch((error: unknown) => {
    // A composition that failed is not kept: the next render tries again.
    composition = undefined;
    throw error;
  });
  return composition;
}
