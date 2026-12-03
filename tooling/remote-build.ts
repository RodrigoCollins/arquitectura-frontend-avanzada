import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from 'vite';

export interface BuiltRemote {
  /** The folder the build wrote: `mf-manifest.json`, `remoteEntry.js`, `assets/`. */
  readonly dir: string;
  /** The parsed `mf-manifest.json`, as untrusted JSON: the host reads it with `readManifest`. */
  readonly manifest: unknown;
  /** Bytes of a file of the build, by its path inside the folder. */
  sizeOf(file: string): number;
  /** Deletes the folder. */
  remove(): void;
}

/**
 * Builds a remote with its own `vite.config.ts` into a temporary folder, as its CI would. Tests
 * and `npm run measure:remote` use it, so neither depends on a `dist/` someone built before.
 */
export async function buildRemote(appDir: string): Promise<BuiltRemote> {
  const dir = mkdtempSync(join(tmpdir(), 'afa-remote-'));
  // @module-federation/vite turns itself off under a test runner (VITEST, NODE_ENV=test), and
  // the build would then have no entry at all. The plugin reads this variable to skip that check.
  process.env['MFE_VITE_NO_TEST_ENV_CHECK'] = 'true';
  // The build a host loads is a production build: under a test runner NODE_ENV is `test`, and
  // React's packages would resolve to their development builds and land in the remote's chunks.
  // NODE_ENV is typed read-only; `Reflect` writes it, and puts it back after the build.
  const nodeEnv = process.env['NODE_ENV'];
  Reflect.set(process.env, 'NODE_ENV', 'production');
  try {
    await build({
      root: appDir,
      configFile: join(appDir, 'vite.config.ts'),
      mode: 'production',
      logLevel: 'silent',
      build: { outDir: dir, emptyOutDir: true },
    });
  } finally {
    if (nodeEnv === undefined) Reflect.deleteProperty(process.env, 'NODE_ENV');
    else Reflect.set(process.env, 'NODE_ENV', nodeEnv);
  }
  return {
    dir,
    manifest: JSON.parse(readFileSync(join(dir, 'mf-manifest.json'), 'utf8')),
    sizeOf: (file) => statSync(join(dir, file)).size,
    remove: () => rmSync(dir, { recursive: true, force: true }),
  };
}
