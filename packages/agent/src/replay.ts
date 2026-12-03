import type { ModelPort, ModelRequest, ModelTurn, ToolSpec } from './model';
import { fingerprintOf } from './prompt';

/** A clock the caller moves: tests and replays measure time without waiting for it. */
export function manualClock(start = 0) {
  let current = start;
  return {
    now: () => current,
    advance(ms: number) {
      current += ms;
    },
  };
}

export type ManualClock = ReturnType<typeof manualClock>;

export interface RecordedTurn extends ModelTurn {
  readonly latencyMs: number;
  /** The fingerprint of the request this turn answered: what the model read before writing it. */
  readonly request: string;
}

/**
 * One eval case as a file: the request, the model and prompt it ran with, the catalog it was
 * offered (by fingerprint) and every turn the model answered. `source` says whether a live run
 * wrote it (`recorded`) or a person did (`hand-written`), and the evals report both apart.
 */
export interface Recording {
  readonly case: string;
  readonly source: 'recorded' | 'hand-written';
  readonly model: string;
  readonly prompt: string;
  readonly promptFingerprint: string;
  readonly catalogFingerprint: string;
  readonly request: string;
  readonly turns: readonly RecordedTurn[];
}

/**
 * A model that plays a recording back: the same turns, the same usage, the same latency, and only
 * to the same requests. A loop that changed what it sends (a rejection worded differently, a tool
 * output that leaked into `system`) fails here, instead of passing on answers to other questions.
 */
export function replayModel(
  recording: Recording,
  clock: ManualClock,
): ModelPort & { readonly problem: () => string | null } {
  let next = 0;
  // The loop reads a port that throws as a failed model, so the reason is also kept here.
  let problem: string | null = null;
  const fail = (message: string): never => {
    problem = message;
    throw new RangeError(message);
  };
  return {
    id: recording.model,
    problem: () => problem,
    async complete(request) {
      const turn = recording.turns[next];
      if (turn === undefined) {
        const count = recording.turns.length;
        return fail(
          `${recording.case}: the recording ends after ${count} turn${count === 1 ? '' : 's'}; record it again`,
        );
      }
      const sent = requestFingerprint(request);
      if (turn.request !== sent) {
        fail(
          `${recording.case}: turn ${next + 1} was recorded for request ${turn.request}, and the loop sent ${sent}; record it again`,
        );
      }
      next += 1;
      clock.advance(turn.latencyMs);
      const { latencyMs: _, request: __, ...answer } = turn;
      return answer;
    },
  };
}

/** Wraps a live model and keeps each turn it answered, with the latency the clock measured. */
export function recordingModel(model: ModelPort, clock: { now(): number }) {
  const turns: RecordedTurn[] = [];
  return {
    id: model.id,
    turns,
    async complete(request: Parameters<ModelPort['complete']>[0]) {
      const start = clock.now();
      const turn = await model.complete(request);
      turns.push({ ...turn, latencyMs: clock.now() - start, request: requestFingerprint(request) });
      return turn;
    },
  } satisfies ModelPort & { readonly turns: readonly RecordedTurn[] };
}

/** JSON with sorted keys: the same tools fingerprint the same, whatever order a library wrote. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${canonical(item)}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

/** What the model reads in a request: the system prompt, the history and the tools. */
export function requestFingerprint(request: ModelRequest): string {
  return fingerprintOf(
    canonical({ system: request.system, messages: request.messages, tools: request.tools }),
  );
}

/** The fingerprint of a tool catalog. A recording made against another catalog is stale. */
export function catalogFingerprint(tools: readonly ToolSpec[]): string {
  return fingerprintOf(canonical(tools));
}
