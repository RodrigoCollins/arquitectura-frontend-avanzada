import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { AnyBlockDefinition } from '../define-block';
import { createRegistry } from '../registry';
import { toToolDefinitions } from '../tool-definition';

export interface BlockExamples {
  /** An arbitrary of valid INPUT props for every version the block supports, oldest first. */
  readonly valid: Readonly<Record<number, fc.Arbitrary<unknown>>>;
  /** Props of the latest version that its schema must refuse. */
  readonly invalid: readonly unknown[];
}

/** Every version of a definition, oldest first, by walking `migrate.from`. */
function versionsOf(definition: AnyBlockDefinition): number[] {
  const versions: number[] = [];
  for (let current: AnyBlockDefinition | undefined = definition; current; ) {
    versions.unshift(current.version);
    current = current.migrate?.from;
  }
  return versions;
}

/**
 * The contract every block meets, wherever it is written: in `packages/registry/src/blocks/` or
 * in a remote that another team deploys. A remote runs it in its own CI on each block it
 * exposes, so the host's rules fail there, before a release, and not on the host's page.
 */
export function blockContract(definition: AnyBlockDefinition, examples: BlockExamples): void {
  const { type } = definition;
  const registry = createRegistry([definition]);

  describe(`${type} meets the block contract`, () => {
    it('describes itself for the model', () => {
      expect(definition.description?.trim() ?? '', `${type} has no description`).not.toBe('');
    });

    it('becomes a tool the model can call', () => {
      expect(toToolDefinitions(registry).skipped).toEqual([]);
    });

    it('has examples of valid props for every version it reads', () => {
      expect(Object.keys(examples.valid).map(Number)).toEqual(versionsOf(definition));
    });

    it.each(versionsOf(definition))(
      'resolves valid v%i props to the latest version, idempotently and as plain JSON',
      async (version) => {
        const arbitrary = examples.valid[version] ?? fc.constant(undefined);
        await fc.assert(
          fc.asyncProperty(arbitrary, async (props) => {
            const first = await registry.resolveBlock({ type, version, props });
            expect(first.ok, JSON.stringify(first.ok ? null : first.error.reason)).toBe(true);
            if (!first.ok) return;
            const again = await registry.resolveBlock(JSON.parse(JSON.stringify(first.value)));
            expect(again).toEqual({ ok: true, value: first.value, migratedFrom: null });
          }),
          { numRuns: 50 },
        );
      },
    );

    it.each(examples.invalid.map((props, index) => [index, props] as const))(
      'refuses invalid example %i with invalid-props',
      async (_, props) => {
        const result = await registry.resolveBlock({ type, version: definition.version, props });
        expect(result.ok ? null : result.error.reason.kind).toBe('invalid-props');
      },
    );
  });
}
