import { ChatOpenAI } from '@langchain/openai';
import type { BaseMessage } from '@langchain/core/messages';
import type { AiProvider } from './ai.provider';
import { env } from '../../config/env';

export class OpenAiProvider implements AiProvider {
  public readonly model: ChatOpenAI;

  constructor() {
    if (!env.OPENAI_API_KEY) {
      throw new Error('OPENAI_API_KEY is required when AI_PROVIDER=openai');
    }
    this.model = new ChatOpenAI({
      model: env.OPENAI_MODEL,
      openAIApiKey: env.OPENAI_API_KEY,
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
