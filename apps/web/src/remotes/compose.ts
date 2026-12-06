import {
  admitRemoteBlocks,
  deprecatedFieldsOf,
  type RemoteRegistration,
  type Result,
} from '@afa/registry';
import type { ReactNode } from 'react';
import type { LoadedRemote } from './load-remote';

/** A remote's Server Component for one block type: it receives the props the block resolved. */
export type RemoteView = (input: { readonly props: unknown }) => ReactNode;

/** The views a remote exports, one function per admitted block type and none for another type. */
export function admitRemoteViews(
  remote: string,
  exported: unknown,
  types: readonly string[],
): Result<ReadonlyMap<string, RemoteView>, string> {
  try {
    const views: unknown = (exported as { readonly views?: unknown }).views;
    if (typeof views !== 'object' || views === null) {
      return { ok: false, error: `remote ${remote}: exports no views` };
    }
    const admitted = new Map<string, RemoteView>();
    for (const type of types) {
      const view: unknown = (views as Record<string, unknown>)[type];
      if (typeof view !== 'function') {
        return { ok: false, error: `remote ${remote}: no view for "${type}"` };
      }
      // A function of the remote's module: the host calls it with props, as a Server Component.
      admitted.set(type, view as RemoteView);
    }
    const extra = Object.keys(views).find((type) => !types.includes(type));
    if (extra !== undefined) {
      return {
        ok: false,
        error: `remote ${remote}: a view for "${extra}", which it exposes no block of`,
      };
    }
    return { ok: true, value: admitted };
  } catch {
    return { ok: false, error: `remote ${remote}: its views cannot be read` };
  }
}

export interface Composition {
  readonly registrations: readonly RemoteRegistration[];
  readonly views: ReadonlyMap<string, RemoteView>;
  /** The remotes the page builder runs without, and why: one log line each. */
  readonly unavailable: readonly { readonly name: string; readonly detail: string }[];
  /**
   * Each deprecated field an admitted remote still sends: one log line each. The callers of a
   * deprecated API that no search of this repository finds (ADR-0004).
   */
  readonly deprecated: readonly { readonly name: string; readonly detail: string }[];
}

/**
 * What the page builder makes of its loaded remotes: each one either admitted (its blocks by the
 * registry's rules, its views by the host's) or unavailable with a reason. A remote is admitted
 * whole or not at all: half a remote would be blocks that resolve and never render.
 */
export function composeRemotes(
  localTypes: readonly string[],
  remotes: readonly { readonly name: string; readonly loaded: LoadedRemote }[],
): Composition {
  const views = new Map<string, RemoteView>();
  const unavailable: { name: string; detail: string }[] = [];
  const deprecated: { name: string; detail: string }[] = [];
  const registrations = remotes.map(({ name, loaded }): RemoteRegistration => {
    const refuse = (detail: string): RemoteRegistration => {
      unavailable.push({ name, detail });
      return { name, state: { status: 'unavailable', detail } };
    };
    if (loaded.status === 'unavailable') return refuse(loaded.detail);
    const blocks = admitRemoteBlocks(name, loaded.module, localTypes);
    if (!blocks.ok) return refuse(blocks.error);
    const types = blocks.value.map(({ type }) => type);
    const remoteViews = admitRemoteViews(name, loaded.module, types);
    if (!remoteViews.ok) return refuse(remoteViews.error);
    for (const [type, view] of remoteViews.value) views.set(type, view);
    for (const { type, version, field, replacement } of blocks.value.flatMap(deprecatedFieldsOf)) {
      const detail = `${type}@${version} sends ${field}; rename it to ${replacement} (ADR-0004)`;
      deprecated.push({ name, detail });
    }
    return { name, state: { status: 'ready', definitions: blocks.value } };
  });
  return { registrations, views, unavailable, deprecated };
}
