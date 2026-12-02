import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { inlineServerDirectives, serverExports, serverModules } from './server-boundary';

const fixtures = join(import.meta.dirname, '__fixtures__', 'client-boundary');

describe('serverModules', () => {
  it('finds the files whose first statement is "use server", not a function-level one', () => {
    expect(
      serverModules([join(fixtures, 'good'), join(fixtures, 'bad')]).map((file) =>
        file.slice(fixtures.length),
      ),
    ).toEqual(['/good/action.ts']);
  });
});

describe('inlineServerDirectives', () => {
  it('names the line of each function-level "use server"', () => {
    const source = [
      "import { x } from './x';",
      'export async function a() {',
      "  'use server';",
      '  return x;',
      '}',
      'const b = async () => {',
      '  "use server"',
      '};',
      "// a comment that says 'use server' is not a directive",
    ].join('\n');
    expect(inlineServerDirectives(source)).toEqual([3, 7]);
  });

  it('ignores the module directive', () => {
    expect(
      inlineServerDirectives("// header\n'use server';\n\nexport async function a() {}\n"),
    ).toEqual([]);
  });
});

describe('serverExports', () => {
  it('reads each export and the server function it delegates to', () => {
    const source = [
      "'use server';",
      '',
      "import { serverFunctions } from './functions';",
      '',
      'export type Answer = string;',
      '',
      '/** Delegates. */',
      'export async function publishBlock(_previous: unknown, formData: FormData) {',
      '  return serve(serverFunctions.publishBlock, fieldsOf(formData));',
      '}',
      '',
      'export async function rawAction(id: string) {',
      '  await db.delete(id);',
      '  return serve(serverFunctions.rawAction, id);',
      '}',
      '',
      'export async function wrongName(id: string) {',
      '  return serve(serverFunctions.publishBlock, id);',
      '}',
      '',
      'export const leaked = async () => null;',
    ].join('\n');
    expect(serverExports(source)).toEqual([
      { name: 'publishBlock', delegatesTo: 'publishBlock' },
      { name: 'rawAction', delegatesTo: null },
      { name: 'wrongName', delegatesTo: 'publishBlock' },
      { name: 'leaked', delegatesTo: null },
    ]);
  });
});
