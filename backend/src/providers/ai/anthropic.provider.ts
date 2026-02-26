import { ChatAnthropic } from '@langchain/anthropic';
import type { BaseMessage } from '@langchain/core/messages';
import type { AiProvider } from './ai.provider';
import { env } from '../../config/env';

export class AnthropicProvider implements AiProvider {
  public readonly model: ChatAnthropic;

  constructor(modelId?: string) {
    if (!env.ANTHROPIC_API_KEY) {
      throw new Error(
        'ANTHROPIC_API_KEY is required when using Claude models. ' +
        'Add it to your GitHub Secrets as ANTHROPIC_API_KEY and redeploy.'
      );
    }
    this.model = new ChatAnthropic({
      model: modelId ?? env.ANTHROPIC_MODEL,
      anthropicApiKey: env.ANTHROPIC_API_KEY,
      temperature: 0.2,
      maxTokens: 4096,
    });
  }

  async invoke(messages: BaseMessage[]): Promise<string> {
    const response = await this.model.invoke(messages);
    return String(response.content);
  }

  async *stream(messages: BaseMessage[]): AsyncIterable<string> {
    const stream = await this.model.stream(messages);
    for await (const chunk of stream) {
      const text = String(chunk.content);
      if (text) yield text;
    }
  }
}
