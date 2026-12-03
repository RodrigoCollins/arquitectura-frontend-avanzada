import { describe, expect, it } from 'vitest';
import type { AnyBlockDefinition } from '../define-block';
import { createRegistry, type FallbackReason } from '../registry';

/**
 * A consumer-driven contract for blocks: what one consumer stores of a provider's blocks, as the
 * consumer recorded it. The provider keeps the pact of each of its consumers beside its code and
 * verifies every release against them in its own CI, so a release that would break a page that
 * someone else stores fails before it ships, naming that consumer and where the block is stored.
 */
export interface ConsumerPact {
  /** The package that stores the blocks: `@afa/web`. */
  readonly consumer: string;
  /** The remote that provides them: `reviews`. */
  readonly provider: string;
  /** The module of the provider the consumer loads: `./blocks-v1`. */
  readonly expose: string;
  /** Each stored block, raw as the consumer stores it, and where: `<page>/<block id>`. */
  readonly blocks: readonly { readonly at: string; readonly block: unknown }[];
}

/** What a release exposes: its definitions and one view per type. */
export interface Release {
  readonly blocks: readonly AnyBlockDefinition[];
  readonly views: Readonly<Record<string, unknown>>;
}

const describeReason = (reason: FallbackReason): string => {
  if (reason.kind === 'invalid-props' || reason.kind === 'migration-failed') {
    const paths = reason.issues.map(({ path }) => path.map(String).join('.') || '(root)');
    return `${reason.kind} at ${[...new Set(paths)].join(', ')}`;
  }
  return reason.kind;
};

/** `<at>: <type> v<version> falls back as <reason>` or `<at>: <type> has no view`, per block. */
export async function pactFindings(pact: ConsumerPact, release: Release): Promise<string[]> {
  const registry = createRegistry(release.blocks);
  const findings: string[] = [];
  for (const { at, block } of pact.blocks) {
    const result = await registry.resolveBlock(block);
    if (!result.ok) {
      const { type, version } = block as { type?: unknown; version?: unknown };
      findings.push(
        `${at}: ${String(type)} v${String(version)} falls back as ${describeReason(result.error.reason)}`,
      );
    } else if (typeof release.views[result.value.type] !== 'function') {
      findings.push(`${at}: ${result.value.type} has no view`);
    }
  }
  return findings;
}

/** The provider's side: run it from a test of the remote, once per consumer pact it keeps. */
export function consumerPactContract(pact: ConsumerPact, release: Release): void {
  describe(`the pact of ${pact.consumer} with ${pact.provider} ${pact.expose}`, () => {
    it('records at least one block: a pact with nothing in it verifies nothing', () => {
      expect(pact.blocks.length).toBeGreaterThan(0);
    });

    it('reads every block the consumer stores, and renders it', async () => {
      expect(
        await pactFindings(pact, release),
        `Forgotten: ${pact.consumer} stores these blocks and this release no longer reads them. Add a version with a migration; never edit or drop a published one (AGENTS.md, "Adding a remote block")`,
      ).toEqual([]);
    });
  });
}
