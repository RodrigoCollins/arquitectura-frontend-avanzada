import type { FederationManifest } from './manifest';
import type { Result } from './result';
import { satisfies } from './version';

/** The modules the host provides to its remotes, with the version it has installed. */
export type HostShared = Readonly<Record<string, { readonly version: string }>>;

/** What the host asks of every remote of one kind. */
export interface RemoteContract {
  /** The exposed module the host loads, versioned in its name: `./blocks-v1`. */
  readonly expose: string;
  /** Modules there may be only one of in the process: the remote must take the host's. */
  readonly singletons: readonly string[];
}

export interface Agreement {
  /** The remote's entry, relative to the remote's folder. */
  readonly entry: string;
  readonly expose: string;
  /** Shared modules the remote takes from the host. */
  readonly fromHost: readonly string[];
  /** Shared modules the remote loads its own copy of: allowed, and counted in its bytes. */
  readonly ownCopies: readonly string[];
}

export type NegotiationIssue = {
  readonly code:
    | 'ENTRY_TYPE'
    | 'MISSING_EXPOSE'
    | 'NOT_SHARED'
    | 'NOT_SINGLETON'
    | 'NOT_PROVIDED'
    | 'VERSION_MISMATCH'
    | 'UNSUPPORTED_RANGE';
  readonly name: string;
  readonly detail: string;
};

/**
 * Decides, from the manifest alone, whether the host loads a remote: before any of its code runs.
 * Module Federation's runtime negotiates too, but leniently: given a singleton outside the range a
 * remote asks for, it logs a warning and hands the remote the host's copy anyway. The host fails
 * closed instead, and lists every issue at once.
 */
export function negotiate(
  manifest: FederationManifest,
  host: HostShared,
  contract: RemoteContract,
): Result<Agreement, readonly NegotiationIssue[]> {
  const issues: NegotiationIssue[] = [];
  const fromHost: string[] = [];
  const ownCopies: string[] = [];
  if (manifest.remoteEntry.type !== 'module') {
    issues.push({
      code: 'ENTRY_TYPE',
      name: manifest.remoteEntry.file,
      detail: `the entry is a ${manifest.remoteEntry.type} script; the host loads ES modules`,
    });
  }
  if (!manifest.exposes.some(({ path }) => path === contract.expose)) {
    const exposed = manifest.exposes.map(({ path }) => path).join(', ') || 'none';
    issues.push({
      code: 'MISSING_EXPOSE',
      name: contract.expose,
      detail: `the remote exposes no ${contract.expose} (it exposes ${exposed})`,
    });
  }
  for (const { name, singleton, requiredVersion } of manifest.shared) {
    // Own keys only: `constructor` or `toString` are not modules the host provides.
    const provided = Object.hasOwn(host, name) ? host[name] : undefined;
    const mustBeSingleton = contract.singletons.includes(name);
    if (mustBeSingleton && !singleton) {
      issues.push({
        code: 'NOT_SINGLETON',
        name,
        detail: `the remote shares ${name} as a copy of its own: there is one ${name} per process`,
      });
      continue;
    }
    if (provided === undefined) {
      if (singleton) {
        issues.push({
          code: 'NOT_PROVIDED',
          name,
          detail: `the remote needs ${name} as a singleton; the host provides none`,
        });
      } else {
        ownCopies.push(name);
      }
      continue;
    }
    const inRange = satisfies(provided.version, requiredVersion);
    if (inRange === null) {
      issues.push({
        code: 'UNSUPPORTED_RANGE',
        name,
        detail: `the host reads ^, ~ and exact ranges; ${name} asks for ${requiredVersion}`,
      });
    } else if (inRange) {
      fromHost.push(name);
    } else if (singleton) {
      issues.push({
        code: 'VERSION_MISMATCH',
        name,
        detail: `the remote needs ${name} ${requiredVersion}; the host provides ${provided.version}`,
      });
    } else {
      ownCopies.push(name);
    }
  }
  for (const name of contract.singletons) {
    if (!manifest.shared.some((shared) => shared.name === name)) {
      issues.push({
        code: 'NOT_SHARED',
        name,
        detail: `the remote bundles its own ${name}: a singleton comes from the host`,
      });
    }
  }
  if (issues.length > 0) return { ok: false, error: issues };
  return {
    ok: true,
    value: { entry: manifest.remoteEntry.file, expose: contract.expose, fromHost, ownCopies },
  };
}
