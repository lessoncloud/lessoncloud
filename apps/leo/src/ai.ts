/** The LessonCloud AI API, which speaks the OpenAI format. */
import { randomUUID } from 'node:crypto';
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
const CALL_TIMEOUT_MS = 60_000;
const JOB_POLL_MS = 3000;

interface ImageJob {
  id: string;
  status: 'queued' | 'running' | 'succeeded' | 'failed' | 'cancelled';
  steps?: { output?: { files?: { url: string }[] } | null; error?: unknown }[];
}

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

  private url(path: string) {
    return `${this.config.LEO_AI_BASE_URL.replace(/\/$/, '')}${path}`;
  }

  /** A POST when there is a body, otherwise a GET. */
  private async request(
    path: string,
    timeoutMs: number,
    body?: unknown,
    headers: Record<string, string> = {},
  ): Promise<Response> {
    for (let attempt = 1; ; attempt++) {
      this.report.signal.throwIfAborted();
      let failure: string;
      try {
        const response = await fetch(this.url(path), {
          method: body === undefined ? 'GET' : 'POST',
          signal: AbortSignal.any([this.report.signal, AbortSignal.timeout(timeoutMs)]),
          headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${this.config.LEO_AI_KEY}`,
            ...headers,
          },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        });
        if (response.ok) return response;
        failure = `HTTP ${response.status}: ${(await response.text()).slice(0, 300)}`;
        if (response.status === 401 || response.status === 403) {
          console.error(
            response.status === 401
              ? `The AI gateway refused LEO_AI_KEY. ${failure}`
              : `LEO_AI_KEY may not use this type of model. Change its permissions in the AI control panel. ${failure}`,
          );
          throw new AiUnavailable('The AI service refused its key.');
        }
        // Cloudflare gave up after 100 seconds, but the model is still working. Asking again now
        // would only queue the same work behind it.
        if (response.status === 524) throw new AiUnavailable('The AI took too long to answer.');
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
      reasoning_effort: 'none',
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
      const answer = await this.chat(stage, {
        ...this.body(conversation, maxTokens, 0.2),
        response_format: { type: 'json_object' },
      });
      const text = jsonText(answer.text);
      try {
        return parse(JSON.parse(text));
      } catch (error) {
        const reason =
          answer.finish === 'length'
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
    const { text } = await this.chat(stage, this.body(messages, maxTokens, 0.5), (delta) =>
      this.report.text(delta),
    );
    this.report.endText();
    if (!text.trim()) throw new AiUnavailable('The AI returned an empty reply.');
    return text;
  }

  /**
   * Every text request is streamed, also when only the whole answer is of use: the public address
   * drops a request that stays silent for 100 seconds, and a long lesson can take longer.
   */
  private async chat(
    stage: string,
    body: Record<string, unknown>,
    onDelta?: (delta: string) => void,
  ): Promise<{ text: string; finish: string | undefined }> {
    const response = await this.request('/chat/completions', TEXT_TIMEOUT_MS, {
      ...body,
      stream: true,
      stream_options: { include_usage: true },
    });
    let text = '';
    let buffer = '';
    let done = false;
    let finish: string | undefined;
    let model: string | undefined;
    let usage: { prompt_tokens?: number; completion_tokens?: number } | undefined;
    const read = (line: string) => {
      if (!line.startsWith('data:')) return;
      const payload = line.slice(5).trim();
      if (payload === '[DONE]') done = true;
      if (!payload || done) return;
      const chunk = JSON.parse(payload) as {
        model?: string;
        usage?: typeof usage;
        error?: { message?: string };
        choices?: { delta?: { content?: string | null }; finish_reason?: string | null }[];
      };
      if (chunk.error) {
        console.error(`The AI stopped early. ${chunk.error.message ?? ''}`);
        throw new AiUnavailable('The AI stopped before it finished.');
      }
      model = chunk.model ?? model;
      usage = chunk.usage ?? usage;
      finish = chunk.choices?.[0]?.finish_reason ?? finish;
      const delta = chunk.choices?.[0]?.delta?.content;
      if (!delta) return;
      text += delta;
      onDelta?.(delta);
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
      if (error instanceof AiUnavailable) throw error;
      throw new AiUnavailable(
        (error as Error).name === 'TimeoutError'
          ? 'The AI took too long to answer.'
          : 'The connection to the AI was lost.',
      );
    }
    // A dropped tunnel can look like a normal end; half an answer must not pass for a whole one.
    if (!done && !finish) throw new AiUnavailable('The connection to the AI was lost.');
    this.report.usage(stage, this.usage(response, model, usage));
    return { text, finish };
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

  /**
   * Images wait in a queue behind other work, easily past the 100 seconds the public address allows
   * a silent request. A background job has no such limit.
   */
  private async imageJob(prompt: string): Promise<{ png: Buffer; model: string }> {
    const deadline = Date.now() + IMAGE_TIMEOUT_MS;
    const created = await this.request(
      '/jobs',
      CALL_TIMEOUT_MS,
      { type: 'image', input: { prompt, size: '1024x1024' } },
      // A repeated request after a lost answer must not make the picture twice.
      { 'idempotency-key': randomUUID() },
    );
    let job = (await created.json()) as ImageJob;
    const path = `/jobs/${encodeURIComponent(job.id)}`;
    try {
      while (job.status === 'queued' || job.status === 'running') {
        if (Date.now() > deadline) throw new AiUnavailable('The AI took too long to answer.');
        await new Promise((resolve) => setTimeout(resolve, JOB_POLL_MS));
        job = (await (await this.request(path, CALL_TIMEOUT_MS)).json()) as ImageJob;
      }
    } catch (error) {
      // Nobody is waiting for this picture any more; free the GPU for other work.
      await fetch(this.url(`${path}/cancel`), {
        method: 'POST',
        headers: { authorization: `Bearer ${this.config.LEO_AI_KEY}` },
        signal: AbortSignal.timeout(10_000),
      }).catch(() => undefined);
      throw error;
    }
    const name = job.steps?.[0]?.output?.files?.[0]?.url.split('/').pop();
    if (job.status !== 'succeeded' || !name) {
      console.error(`Image job ${job.id} ${job.status}.`, job.steps?.[0]?.error ?? '');
      throw new AiUnavailable('The image model returned nothing.');
    }
    for (let attempt = 1; ; attempt++) {
      const response = await this.request(`${path}/files/${name}`, CALL_TIMEOUT_MS);
      try {
        return {
          png: Buffer.from(await response.arrayBuffer()),
          model: response.headers.get('x-lessoncloud-model') ?? 'image',
        };
      } catch {
        this.report.signal.throwIfAborted();
        if (attempt >= 3) throw new AiUnavailable('The connection to the AI was lost.');
      }
    }
  }

  /** Returned as WebP: a PNG would not fit in a job result next to a lesson. */
  async image(prompt: string) {
    if (!this.imagesEnabled)
      throw new WorkError('Image generation is turned off. Upload an image in My sources instead.');
    const { png, model } = await this.imageJob(prompt);
    const bytes = await sharp(png, {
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
      model: model.slice(0, 120),
    };
  }
}
