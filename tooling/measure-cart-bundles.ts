import { gzipSync } from 'node:zlib';
import { build, VERSION } from 'rolldown';

/**
 * What each composition of the cart costs a browser: one entry per composition, bundled and
 * minified by Rolldown for the browser, then measured raw and gzipped. Run it with
 * `npm run measure:cart`; chapter 7 quotes its output.
 */
const ENTRIES = {
  plain: 'tooling/cart-bundles/plain.ts',
  effect: 'tooling/cart-bundles/effect.ts',
};

console.log(`rolldown ${VERSION}, minified ESM for the browser`);
for (const [name, input] of Object.entries(ENTRIES)) {
  const { output } = await build({
    input,
    platform: 'browser',
    write: false,
    output: { format: 'esm', minify: true },
  });
  const code = output.map((chunk) => (chunk.type === 'chunk' ? chunk.code : '')).join('');
  const bytes = Buffer.byteLength(code);
  console.log(`${name.padEnd(6)} ${bytes} B, ${gzipSync(code).byteLength} B gzip`);
}
