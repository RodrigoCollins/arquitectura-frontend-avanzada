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
  ModelTurn,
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
    let turn: ModelTurn;
    try {
      turn = await model.complete({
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
    text = typeof turn.text === 'string' ? turn.text : '';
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
    if (turn.toolCalls.length === 0) {
      steps.push({ ...trace, toolCalls: [] });
      return finish('done');
    }
    const results: ToolResult[] = [];
    for (const [index, call] of turn.toolCalls.entries()) {
      const name = typeof call.name === 'string' ? call.name : '';
      const callId = typeof call.id === 'string' ? call.id : `call-${index}`;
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
    messages.push(
      { role: 'assistant', text, toolCalls: turn.toolCalls },
      { role: 'tool', results },
    );
  }
}
