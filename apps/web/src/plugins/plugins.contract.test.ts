import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { pluginCatalog } from './catalog';

/**
 * The plugin directories are the source of truth; the catalog is kept by hand. These tests name
 * the step of "Adding a plugin" (AGENTS.md) that was forgotten.
 */
const pluginsDir = import.meta.dirname;
const directories = readdirSync(pluginsDir, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .sort();

describe('plugin directories contract', () => {
  it('finds the example plugins', () => {
    expect(directories.length).toBeGreaterThan(0);
  });

  it('every plugin directory has an index.tsx', () => {
    const missing = directories.filter((name) => !existsSync(join(pluginsDir, name, 'index.tsx')));
    expect(
      missing,
      `Forgotten: step 1 of "Adding a plugin". Each directory needs index.tsx exporting its definePlugin: ${missing.join(', ')}`,
    ).toEqual([]);
  });

  it('every plugin directory has its test', () => {
    const missing = directories.filter(
      (name) => !existsSync(join(pluginsDir, name, `${name}.test.tsx`)),
    );
    expect(
      missing,
      `Forgotten: step 2 of "Adding a plugin". Write <id>/<id>.test.tsx first: ${missing.join(', ')}`,
    ).toEqual([]);
  });

  it('every plugin directory is in the catalog', () => {
    const missing = directories.filter((name) => !pluginCatalog.has(name));
    expect(
      missing,
      `Forgotten: step 5 of "Adding a plugin". Add the plugin to pluginCatalog in src/plugins/catalog.ts: ${missing.join(', ')}`,
    ).toEqual([]);
  });

  it('every plugin in the catalog has a directory named after its id', () => {
    const orphans = pluginCatalog.ids.filter((id) => !directories.includes(id));
    expect(
      orphans,
      `Forgotten: step 1 of "Adding a plugin". The directory name must equal the plugin id: ${orphans.join(', ')}`,
    ).toEqual([]);
  });
});
