/** The local AI gateway (lessiond/ai-text), which speaks the OpenAI format. */
import sharp from 'sharp';
import type { LeoConfig } from './config';
import type { Reporter, Usage } from './reporter';

/** Something the person can act on or should read. Never retried. */
export class WorkError extends Error {}
/** The AI computer is busy, restarting or off. The job is worth another try. */
export class AiUnavailable extends Error {}

export interface Message {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

const TEXT_TIMEOUT_MS = 8 * 60_000;
const IMAGE_TIMEOUT_MS = 6 * 60_000;

/** Local models may wrap JSON in a code fence or think aloud first. */
export function jsonText(text: string): string {
  const visible = text.replace(/<think>[\s\S]*?<\/think>/g, '').trim();
  const start = visible.indexOf('{');
  const end = visible.lastIndexOf('}');
  return start >= 0 && end > start ? visible.slice(start, end + 1) : visible;
}

export class Ai {
  constructor(
    private readonly config: LeoConfig,
    private readonly report: Reporter,
  ) {}

  private async post(path: string, body: unknown, timeoutMs: number): Promise<Response> {
    for (let attempt = 1; ; attempt++) {
      this.report.signal.throwIfAborted();
      let failure: string;
      try {
        const response = await fetch(`${this.config.LEO_AI_BASE_URL.replace(/\/$/, '')}${path}`, {
          method: 'POST',
          signal: AbortSignal.any([this.report.signal, AbortSignal.timeout(timeoutMs)]),
          headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${this.config.LEO_AI_KEY}`,
          },
          body: JSON.stringify(body),
        });
        if (response.ok) return response;
        failure = `HTTP ${response.status}: ${(await response.text()).slice(0, 300)}`;
        if (response.status === 401 || response.status === 403) {
          console.error(`The AI gateway refused LEO_AI_KEY. ${failure}`);
          throw new AiUnavailable('The AI service refused its key.');
        }
        if (response.status < 500 && response.status !== 429)
          throw new Error(`AI request rejected. ${failure}`);
      } catch (error) {
        this.report.signal.throwIfAborted();
        if (!(error instanceof TypeError)) {
          if ((error as Error).name === 'TimeoutError')
            throw new AiUnavailable('The AI took too long to answer.');
          if (error instanceof AiUnavailable || !(error as Error).message.startsWith('HTTP'))
            throw error;
        }
        failure = (error as Error).message;
      }
      if (attempt >= 4) {
        console.error(`AI gateway unavailable. ${failure}`);
        throw new AiUnavailable('The AI service is not answering.');
      }
      // The text model takes up to 40 seconds to load, and gives up the GPU while images render.
      await new Promise((resolve) => setTimeout(resolve, attempt * 8000));
    }
  }

  private body(messages: Message[], maxTokens: number, temperature: number) {
    return {
      model: this.config.LEO_TEXT_MODEL,
      messages,
      max_tokens: maxTokens,
      temperature,
      chat_template_kwargs: { enable_thinking: false },
    };
  }

  /**
   * Asks for JSON and returns what `parse` makes of it. When `parse` throws, the model gets its own
   * answer back with the reason, up to twice.
   */
  async json<T>(
    stage: string,
    messages: Message[],
    maxTokens: number,
    parse: (value: unknown) => T,
    onRepair?: (reason: string) => void,
  ): Promise<T> {
    let conversation = messages;
    for (let attempt = 0; ; attempt++) {
      const response = await this.post(
        '/chat/completions',
        {
          ...this.body(conversation, maxTokens, 0.2),
          response_format: { type: 'json_object' },
        },
        TEXT_TIMEOUT_MS,
      );
      const data = (await response.json()) as {
        model?: string;
        choices?: { message?: { content?: string }; finish_reason?: string }[];
        usage?: { prompt_tokens?: number; completion_tokens?: number };
      };
      this.report.usage(stage, this.usage(response, data.model, data.usage));
      const text = jsonText(data.choices?.[0]?.message?.content ?? '');
      try {
        return parse(JSON.parse(text));
      } catch (error) {
        const reason =
          data.choices?.[0]?.finish_reason === 'length'
            ? 'The answer was cut off. Write shorter text.'
            : (error as Error).message.slice(0, 2500);
        console.warn(`${stage}: answer ${attempt + 1} did not pass. ${reason.slice(0, 300)}`);
        if (attempt >= 2)
          throw new WorkError(
            'The AI could not write a result that passed our checks. Try again, or simplify the request.',
          );
        onRepair?.(reason);
        conversation = [
          ...messages,
          { role: 'assistant', content: text.slice(0, 40_000) },
          {
            role: 'user',
            content: `That answer failed validation: ${reason}\nReturn the complete corrected JSON only.`,
          },
        ];
      }
    }
  }

  /** A reply shown word by word as it is written. */
  async reply(stage: string, messages: Message[], maxTokens: number): Promise<string> {
    this.report.startText();
    const response = await this.post(
      '/chat/completions',
      {
        ...this.body(messages, maxTokens, 0.5),
        stream: true,
        stream_options: { include_usage: true },
      },
      TEXT_TIMEOUT_MS,
    );
    let text = '';
    let buffer = '';
    let model: string | undefined;
    let usage: { prompt_tokens?: number; completion_tokens?: number } | undefined;
    const read = (line: string) => {
      if (!line.startsWith('data:')) return;
      const payload = line.slice(5).trim();
      if (!payload || payload === '[DONE]') return;
      const chunk = JSON.parse(payload) as {
        model?: string;
        usage?: typeof usage;
        error?: { message?: string };
        choices?: { delta?: { content?: string | null } }[];
      };
      if (chunk.error) throw new AiUnavailable('The AI stopped before it finished.');
      model = chunk.model ?? model;
      usage = chunk.usage ?? usage;
      const delta = chunk.choices?.[0]?.delta?.content;
      if (!delta) return;
      text += delta;
      this.report.text(delta);
    };
    const decoder = new TextDecoder();
    try {
      for await (const part of response.body as unknown as AsyncIterable<Uint8Array>) {
        buffer += decoder.decode(part, { stream: true });
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop()!;
        lines.forEach(read);
      }
      read(buffer);
    } catch (error) {
      this.report.signal.throwIfAborted();
      throw error instanceof AiUnavailable
        ? error
        : new AiUnavailable('The connection to the AI was lost.');
    }
    this.report.endText();
    this.report.usage(stage, this.usage(response, model, usage));
    if (!text.trim()) throw new AiUnavailable('The AI returned an empty reply.');
    return text;
  }

  private usage(
    response: Response,
    model?: string,
    usage?: { prompt_tokens?: number; completion_tokens?: number },
  ): Usage {
    return {
      provider: 'LessonCloud AI',
      model: response.headers.get('x-lessoncloud-model') ?? model ?? this.config.LEO_TEXT_MODEL,
      inputTokens: usage?.prompt_tokens ?? 0,
      outputTokens: usage?.completion_tokens ?? 0,
    };
  }

  get imagesEnabled() {
    return this.config.LEO_IMAGES === 'true';
  }

  /** Returned as WebP: a PNG would not fit in a job result next to a lesson. */
  async image(prompt: string) {
    if (!this.imagesEnabled)
      throw new WorkError('Image generation is turned off. Upload an image in My sources instead.');
    const response = await this.post(
      '/images/generations',
      { prompt, size: '1024x1024', n: 1, response_format: 'b64_json' },
      IMAGE_TIMEOUT_MS,
    );
    const data = (await response.json()) as {
      model?: string;
      data?: { b64_json?: string }[];
    };
    const encoded = data.data?.[0]?.b64_json;
    if (!encoded) throw new AiUnavailable('The image model returned nothing.');
    const bytes = await sharp(Buffer.from(encoded, 'base64'), {
      limitInputPixels: 16_000_000,
    })
      .resize({
        width: 1280,
        height: 1280,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .webp({ quality: 86 })
      .toBuffer();
    return {
      mime: 'image/webp' as const,
      data: bytes.toString('base64'),
      model: (data.model ?? 'image').slice(0, 120),
    };
  }
}
