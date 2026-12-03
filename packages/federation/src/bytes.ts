import type { FederationManifest } from './manifest';
import type { Agreement } from './negotiate';

export interface RemoteBytes {
  /** Bytes of every file the host loads for the agreed expose, each file once. */
  readonly loaded: number;
  readonly files: readonly string[];
  /** Bytes of each copy the remote ships and the host's agreement leaves unloaded. */
  readonly notLoaded: Readonly<Record<string, number>>;
}

/**
 * What a remote costs the host under an agreement: its entry, the files of the agreed expose and
 * the shared copies it keeps. The copies the host provides are shipped but never loaded. `sizeOf`
 * gives the bytes of a file of the remote's folder (raw, or gzipped: the caller decides).
 */
export function remoteBytes(
  manifest: FederationManifest,
  agreement: Agreement,
  sizeOf: (file: string) => number,
): RemoteBytes {
  const expose = manifest.exposes.find(({ path }) => path === agreement.expose);
  const copies = manifest.shared.filter(({ name }) => agreement.ownCopies.includes(name));
  const files = [
    ...new Set([
      agreement.entry,
      ...(expose?.assets ?? []),
      ...copies.flatMap(({ assets }) => assets),
    ]),
  ];
  const notLoaded = Object.fromEntries(
    manifest.shared
      .filter(({ name }) => !agreement.ownCopies.includes(name))
      .map(({ name, assets }) => [name, assets.reduce((sum, file) => sum + sizeOf(file), 0)]),
  );
  return { loaded: files.reduce((sum, file) => sum + sizeOf(file), 0), files, notLoaded };
}
