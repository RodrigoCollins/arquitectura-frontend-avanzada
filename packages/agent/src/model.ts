import type { Usage } from './budget';

/**
 * The model behind a port. The loop knows these shapes and nothing of a provider: the app's
 * provider module adapts one SDK to `ModelPort`, and the evals replay a recording through it.
 */

/** A tool as a model is offered it: the MCP shape the registry exports (chapter 2). */
export interface ToolSpec {
  readonly name: string;
  readonly description: string;
  readonly inputSchema: Readonly<Record<string, unknown>>;
}

/** One tool call as the model wrote it. `input` is untrusted until a tool's owner validates it. */
export interface ModelToolCall {
  readonly id: string;
  readonly name: string;
  readonly input: unknown;
}

/** What the loop sends back to the model for one call: plain text, marked as an error or not. */
export interface ToolResult {
  readonly callId: string;
  readonly name: string;
  readonly output: string;
  readonly isError: boolean;
}

export type Message =
  | { readonly role: 'user'; readonly text: string }
  | {
      readonly role: 'assistant';
      readonly text: string;
      readonly toolCalls: readonly ModelToolCall[];
    }
  | { readonly role: 'tool'; readonly results: readonly ToolResult[] };

/** `length`: the output hit its cap, and a tool call in it may be cut short. */
export type FinishReason = 'stop' | 'tool-calls' | 'length' | 'other';

export interface ModelTurn {
  readonly text: string;
  readonly toolCalls: readonly ModelToolCall[];
  readonly usage: Usage;
  readonly finish: FinishReason;
}

export interface ModelRequest {
  /** The versioned prompt's text, and only that: nothing a tool returned is ever put here. */
  readonly system: string;
  readonly messages: readonly Message[];
  readonly tools: readonly ToolSpec[];
  readonly maxOutputTokens: number;
  /**
   * The time this step may take: what is left of the run's budget. The port enforces it (the core
   * has no timer): a provider call past it is aborted, and the loop reads that as `model-failed`.
   */
  readonly timeoutMs: number;
}

export interface ModelPort {
  /** The provider's model id, recorded in every run and fixture. */
  readonly id: string;
  /** One model call. It may reject (network, timeout, provider error); the loop turns that into data. */
  complete(request: ModelRequest): Promise<ModelTurn>;
}
