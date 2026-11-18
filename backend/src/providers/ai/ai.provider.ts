import type { BaseMessage } from '@langchain/core/messages';
import type { BaseChatModel } from '@langchain/core/language_models/chat_models';

/**
 * Interface every AI provider must satisfy.
 * Keeps modules decoupled from specific LangChain implementations.
 */
/** Per-call options. `signal` aborts the provider's HTTP request (our timeout fires it). */
export interface AiCallOptions {
  signal?: AbortSignal;
}

export interface AiProvider {
  /** Single-turn JSON or text response */
  invoke(messages: BaseMessage[], options?: AiCallOptions): Promise<string>;
  /** Token-by-token streaming for SSE endpoints */
  stream(messages: BaseMessage[], options?: AiCallOptions): AsyncIterable<string>;
  /** Underlying LangChain model — use for .withStructuredOutput() chains */
  readonly model: BaseChatModel;
}
