import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { runnerImport, version } from 'vite';
import { buildRemote } from './remote-build.ts';

/**
 * What the reviews remote costs its host: it builds the remote as its CI would, reads its
 * manifest and negotiates with two hosts, one that shares zod and one that does not, then prints
 * the files each one loads, raw and gzipped, and the shared copies left unloaded. Run it with
 * `npm run measure:remote`; chapter 9 quotes its output.
 */
type Federation = typeof import('@afa/federation');

const root = join(import.meta.dirname, '..');
// The federation package is TypeScript with extensionless imports: Vite's module runner loads
// it, as Vitest does, so the script measures with the very functions the host runs.
const { module: federation } = await runnerImport<Federation>(
  fileURLToPath(import.meta.resolve('@afa/federation')),
  { logLevel: 'silent' },
);
const built = await buildRemote(join(root, 'apps/reviews-remote'));
const manifest = federation.readManifest(built.manifest);
if (!manifest.ok) throw new Error(manifest.error);

const gzipOf = (file: string) => gzipSync(readFileSync(join(built.dir, file))).byteLength;
const contract = { expose: './blocks-v1', singletons: ['react', 'react/jsx-runtime'] };
const react = { version: '19.3.1' };
const hosts = {
  'host shares zod': { react, 'react/jsx-runtime': react, zod: { version: '4.6.7' } },
  'host keeps zod to itself': { react, 'react/jsx-runtime': react },
};

console.log(`vite ${version}, remote ${manifest.value.name} ${manifest.value.version}, minified`);
for (const [name, host] of Object.entries(hosts)) {
  const agreement = federation.negotiate(manifest.value, host, contract);
  if (!agreement.ok) throw new Error(JSON.stringify(agreement.error));
  const bytes = federation.remoteBytes(manifest.value, agreement.value, built.sizeOf);
  const gzip = bytes.files.reduce((sum, file) => sum + gzipOf(file), 0);
  const copies = agreement.value.ownCopies.join(', ') || 'none';
  console.log(
    `${name}: ${bytes.files.length} files, ${bytes.loaded} B, ${gzip} B gzip; own copies: ${copies}`,
  );
  const skipped = Object.entries(bytes.notLoaded).map(([module, size]) => `${module} ${size} B`);
  console.log(`  shipped, not loaded: ${skipped.join(', ')}`);
  for (const file of [...bytes.files]
    .sort((a, b) => built.sizeOf(b) - built.sizeOf(a))
    .slice(0, 4)) {
    console.log(
      `  ${String(built.sizeOf(file)).padStart(7)} B  ${file.replace(/__mfe_internal__\w+?__/, '…')}`,
    );
  }
}
built.remove();
