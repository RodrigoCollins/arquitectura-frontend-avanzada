import {
  type Budget,
  type BudgetLimit,
  createMeter,
  type Price,
  type Spent,
  type Usage,
} from './budget';
import type {
  FinishReason,
  Message,
  ModelPort,
  ModelToolCall,
  ToolResult,
  ToolSpec,
} from './model';
import type { Prompt } from './prompt';

/** The longest tool output the model reads back; the rest is cut. */
export const MAX_TOOL_OUTPUT_CHARS = 4096;
/** Tool calls of one turn that run; the others are answered with an error. */
export const MAX_TOOL_CALLS_PER_STEP = 16;

/** What a tool answers the model: text it reads back, and whether it is an error. */
export interface ToolOutcome {
  readonly output: string;
  readonly isError: boolean;
}

export interface AgentOptions {
  readonly model: ModelPort;
  /** The versioned system prompt. It is the whole `system` of every step. */
  readonly prompt: Prompt;
  /** The person's request, the first user message. */
  readonly request: string;
  /** The only tools the model is offered, and the only names `handle` is ever called with. */
  readonly tools: readonly ToolSpec[];
  /** Runs one call of an offered tool. It owns the input's validation: the input is model output. */
  readonly handle: (call: ModelToolCall) => Promise<ToolOutcome>;
  readonly budget: Budget;
  readonly price: Price;
  /** Milliseconds, from the caller's clock: the core names no timer of its own. */
  readonly now: () => number;
  readonly maxToolCallsPerStep?: number;
}

/** One step, as a trace records it (chapter 15): never the prompt, the input or the output. */
export interface StepTrace {
  readonly step: number;
  readonly latencyMs: number;
  readonly usage: Usage;
  readonly finish: FinishReason;
  readonly toolCalls: readonly { readonly name: string; readonly isError: boolean }[];
}

export type AgentStatus = 'done' | 'budget-exceeded' | 'truncated' | 'model-failed';

export interface AgentRun {
  readonly status: AgentStatus;
  /** The limit that stopped a `budget-exceeded` run. */
  readonly limit?: BudgetLimit;
  /** The class of the error that stopped a `model-failed` run; never its message. */
  readonly error?: string;
  /** The model's last text. Plain text, rendered as text if it is shown at all. */
  readonly text: string;
  readonly steps: readonly StepTrace[];
  readonly spent: Spent;
  readonly model: string;
  readonly prompt: string;
}

const UNKNOWN_TOOL = 'Unknown tool. Call only the tools you were offered.';
const TOOL_FAILED = 'The tool failed.';
const TOO_MANY_CALLS = 'Too many tool calls in one turn. Call fewer tools at a time.';

/** The class of a thrown value, in a safe form: its message may carry a key or the input. */
function classOf(error: unknown): string {
  try {
    return error instanceof Error
      ? error.name.slice(0, 64).replace(/[^a-zA-Z0-9_]/g, '_')
      : typeof error;
  } catch {
    return 'unknown';
  }
}

const FINISHES: readonly FinishReason[] = ['stop', 'tool-calls', 'length', 'other'];

/** A turn as the loop trusts it: every field read once, every call with an id unique in the run. */
interface ReadTurn {
  readonly text: string;
  readonly usage: Usage;
  readonly finish: FinishReason;
  readonly calls: readonly ModelToolCall[];
}

/**
 * Reads what a port answered. A port is the app's code, but it relays a provider's JSON, so the
 * turn is read like any untrusted input: `null` when its shape is wrong, and each call's id made
 * unique (a provider that repeats one would otherwise make the next request invalid).
 */
function readTurn(raw: unknown, ids: Set<string>, step: number): ReadTurn | null {
  try {
    if (typeof raw !== 'object' || raw === null) return null;
    const { text, usage, finish, toolCalls } = raw as Record<string, unknown>;
    if (typeof usage !== 'object' || usage === null || !Array.isArray(toolCalls)) return null;
    const { inputTokens, outputTokens } = usage as Record<string, unknown>;
    const calls = toolCalls.map((item: unknown, index): ModelToolCall => {
      const { id, name, input } = (typeof item === 'object' && item !== null ? item : {}) as Record<
        string,
        unknown
      >;
      let unique = typeof id === 'string' && id.length <= 64 ? id : `call-${step}-${index}`;
      while (ids.has(unique)) unique = `${unique}-${index}`;
      ids.add(unique);
      return { id: unique, name: typeof name === 'string' ? name : '', input };
    });
    return {
      text: typeof text === 'string' ? text : '',
      usage: {
        inputTokens: typeof inputTokens === 'number' ? inputTokens : Number.NaN,
        outputTokens: typeof outputTokens === 'number' ? outputTokens : Number.NaN,
      },
      finish: FINISHES.includes(finish as FinishReason) ? (finish as FinishReason) : 'other',
      calls,
    };
  } catch {
    return null;
  }
}

/**
 * The agent loop: call the model, run the tool calls it asks for, send the results back, and stop
 * when the model stops or a limit is reached. Its guarantees are structural, not instructions to
 * the model: an injected text can make the model ASK for anything, but the loop only runs offered
 * tools through their owner, never edits the system prompt, and pays for every step. It never
 * throws: a failing model or tool is a status or an error result.
 */
export async function runAgent(options: AgentOptions): Promise<AgentRun> {
  const { model, prompt, tools, handle, now } = options;
  const maxCalls = options.maxToolCallsPerStep ?? MAX_TOOL_CALLS_PER_STEP;
  const offered = new Set(tools.map((tool) => tool.name));
  const meter = createMeter(options.budget, options.price);
  const start = now();
  const messages: Message[] = [{ role: 'user', text: options.request }];
  const ids = new Set<string>();
  const steps: StepTrace[] = [];
  let text = '';
  const finish = (status: AgentStatus, extra: { limit?: BudgetLimit; error?: string } = {}) => ({
    status,
    ...extra,
    text,
    steps,
    spent: meter.spent(),
    model: model.id,
    prompt: prompt.key,
  });

  for (;;) {
    const next = meter.nextStep(now() - start);
    if (!next.ok) return finish('budget-exceeded', { limit: next.error.limit });
    const stepStart = now();
    let answer: unknown;
    try {
      answer = await model.complete({
        system: prompt.text,
        messages: [...messages],
        tools,
        maxOutputTokens: next.value.maxOutputTokens,
        timeoutMs: next.value.timeLeftMs,
      });
    } catch (error) {
      return finish('model-failed', { error: classOf(error) });
    }
    const latencyMs = now() - stepStart;
    const turn = readTurn(answer, ids, steps.length + 1);
    if (turn === null) {
      // Paid all the same: the meter counts the step at the output it was offered.
      meter.charge({ inputTokens: Number.NaN, outputTokens: Number.NaN }, now() - start);
      return finish('model-failed', { error: 'MalformedTurn' });
    }
    text = turn.text;
    const charged = meter.charge(turn.usage, now() - start);
    const trace = { step: steps.length + 1, latencyMs, usage: turn.usage, finish: turn.finish };
    if (!charged.ok) {
      steps.push({ ...trace, toolCalls: [] });
      return finish('budget-exceeded', { limit: charged.error.limit });
    }
    if (turn.finish === 'length') {
      steps.push({ ...trace, toolCalls: [] });
      return finish('truncated');
    }
    if (turn.calls.length === 0) {
      steps.push({ ...trace, toolCalls: [] });
      return finish('done');
    }
    const results: ToolResult[] = [];
    for (const [index, call] of turn.calls.entries()) {
      const { id: callId, name } = call;
      let outcome: ToolOutcome;
      if (index >= maxCalls) outcome = { output: TOO_MANY_CALLS, isError: true };
      else if (!offered.has(name)) outcome = { output: UNKNOWN_TOOL, isError: true };
      else {
        try {
          outcome = await handle({ id: callId, name, input: call.input });
        } catch {
          outcome = { output: TOOL_FAILED, isError: true };
        }
      }
      results.push({
        callId,
        name: name === '' ? 'invalid' : name,
        output: String(outcome.output).slice(0, MAX_TOOL_OUTPUT_CHARS),
        isError: outcome.isError === true,
      });
    }
    steps.push({ ...trace, toolCalls: results.map(({ name, isError }) => ({ name, isError })) });
    messages.push({ role: 'assistant', text, toolCalls: turn.calls }, { role: 'tool', results });
  }
}
