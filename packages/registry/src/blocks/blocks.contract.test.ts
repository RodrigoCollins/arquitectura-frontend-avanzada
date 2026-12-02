import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { VALID_PROPS } from '../__testing__/valid-props';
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
