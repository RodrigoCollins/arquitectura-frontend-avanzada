import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { VALID_PROPS, validBlockWhere } from '../__testing__/valid-props';
import { BLOCK_TAG_PREFIX } from '../load';
import { exampleRegistry } from '.';

/**
 * The block directories are the source of truth; the registry is kept by hand. These tests
 * name the step of "Adding a block" (AGENTS.md) that was forgotten.
 */
const blocksDir = import.meta.dirname;
const directories = readdirSync(blocksDir, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .sort();

describe('block directories contract', () => {
  it('finds the example blocks', () => {
    expect(directories.length).toBeGreaterThan(0);
  });

  it('every block directory has an index.ts', () => {
    const missing = directories.filter((name) => !existsSync(join(blocksDir, name, 'index.ts')));
    expect(
      missing,
      `Forgotten: step 1 of "Adding a block". Each directory needs index.ts exporting its defineBlock: ${missing.join(', ')}`,
    ).toEqual([]);
  });

  it('every block directory has its test', () => {
    const missing = directories.filter(
      (name) => !existsSync(join(blocksDir, name, `${name}.test.ts`)),
    );
    expect(
      missing,
      `Forgotten: step 2 of "Adding a block". Write <type>/<type>.test.ts first: ${missing.join(', ')}`,
    ).toEqual([]);
  });

  it('every block directory is registered in the example registry', () => {
    const missing = directories.filter((name) => !exampleRegistry.has(name));
    expect(
      missing,
      `Forgotten: step 4 of "Adding a block". Add the latest definition to createRegistry in src/blocks/index.ts: ${missing.join(', ')}`,
    ).toEqual([]);
  });

  it('every registered block has a directory named after its type', () => {
    const orphans = exampleRegistry.types.filter((type) => !directories.includes(type));
    expect(
      orphans,
      `Forgotten: step 1 of "Adding a block". The directory name must equal the block type: ${orphans.join(', ')}`,
    ).toEqual([]);
  });
});

describe('registered blocks contract', () => {
  it('every registered block has a description for the model', () => {
    const missing = exampleRegistry.definitions
      .filter((definition) => (definition.description ?? '').trim() === '')
      .map((definition) => definition.type);
    expect(
      missing,
      `Forgotten: step 3 of "Adding a block". Write the description: it is the tool description the model reads: ${missing.join(', ')}`,
    ).toEqual([]);
  });

  it('every registered block has valid props in the property tests', () => {
    const missing = exampleRegistry.types.filter((type) => VALID_PROPS[type] === undefined);
    expect(
      missing,
      `Forgotten: step 5 of "Adding a block". Add an arbitrary of valid props to VALID_PROPS in src/__testing__/valid-props.ts: ${missing.join(', ')}`,
    ).toEqual([]);
  });

  it('every supported version has valid props in the property tests', () => {
    const missing = exampleRegistry.types.flatMap((type) => {
      const versions = VALID_PROPS[type];
      if (versions === undefined) return [];
      return exampleRegistry
        .versionsOf(type)
        .filter((version) => versions[version] === undefined)
        .map((version) => `${type} v${version}`);
    });
    expect(
      missing,
      `Forgotten: step 4 of "Adding a block version". Add the new version to VALID_PROPS in src/__testing__/valid-props.ts: ${missing.join(', ')}`,
    ).toEqual([]);
  });
});

describe('block loaders contract', () => {
  const loaded = exampleRegistry.definitions.filter((definition) => definition.load !== undefined);

  // A loader without a cache cannot be registered (`defineBlock` throws LOAD_WITHOUT_CACHE at
  // module load), so no test checks it here; its load test can be forgotten.
  it('every block with a loader has its load test', () => {
    const missing = loaded
      .map((definition) => definition.type)
      .filter((type) => !existsSync(join(blocksDir, type, `${type}.load.test.ts`)));
    expect(
      missing,
      `Forgotten: step 1 of "Adding a loader to a block". Write <type>/<type>.load.test.ts first, with a fake of the port: ${missing.join(', ')}`,
    ).toEqual([]);
  });

  it('every cache tag a loader declares is its own: non-empty, no spaces, never block:', async () => {
    const offending: string[] = [];
    for (const definition of loaded) {
      const latest = (type: string, version: number) =>
        type === definition.type && version === definition.version;
      for (const raw of fc.sample(validBlockWhere(latest), 50)) {
        const resolved = await exampleRegistry.resolveBlock(raw);
        if (!resolved.ok) continue;
        // The registry erases `cache.tags` to `never` props; these are this block's output props.
        const tags = definition.cache?.tags(resolved.value.props as never) ?? [];
        for (const tag of tags) {
          if (tag === '' || /\s/.test(tag) || tag.startsWith(BLOCK_TAG_PREFIX)) {
            offending.push(`${definition.type}: ${JSON.stringify(tag)}`);
          }
        }
      }
    }
    expect(
      [...new Set(offending)].slice(0, 5),
      `Forgotten: step 2 of "Adding a loader to a block". Name each tag after the data it covers (e.g. product:<id>); ${BLOCK_TAG_PREFIX} is reserved for block instances`,
    ).toEqual([]);
  });
});
