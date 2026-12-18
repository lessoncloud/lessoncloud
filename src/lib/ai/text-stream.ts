/** Decode provider bytes without ever exposing reasoning, tool arguments or raw envelopes. */
export class TextStreamSinkError extends Error {
  constructor(readonly original: unknown) {
    super('Response stream consumer failed');
  }
}
export async function emitText(callback: (text: string) => void | Promise<void>, text: string) {
  try {
    await callback(text);
  } catch (error) {
    throw new TextStreamSinkError(error);
  }
}
export async function readProviderTextStream(
  response: Response,
  protocol: 'openai' | 'ollama',
  onDelta: (text: string) => void | Promise<void>,
) {
  const reader = response.body?.getReader();
  if (!reader) throw new Error('Empty generation');
  const decoder = new TextDecoder();
  let buffer = '',
    text = '',
    model: string | undefined,
    finished = false,
    ended = false;
  let inputTokens = 0,
    outputTokens = 0,
    finishReason = 'stop';
  function object(value: unknown): Record<string, unknown> {
    if (!value || typeof value !== 'object' || Array.isArray(value))
      throw new Error('Invalid stream event');
    return value as Record<string, unknown>;
  }
  async function event(data: string) {
    if (!data.trim()) return;
    if (data.trim() === '[DONE]') {
      finished = true;
      ended = true;
      return;
    }
    const value = object(JSON.parse(data));
    if (value.error) throw new Error('Provider reported an error');
    if (typeof value.model === 'string') model = value.model;
    let delta = '';
    if (protocol === 'ollama') {
      delta = typeof value.response === 'string' ? value.response : '';
      if (value.done === true) {
        finished = true;
        ended = true;
        inputTokens = Number(value.prompt_eval_count) || 0;
        outputTokens = Number(value.eval_count) || 0;
        finishReason = typeof value.done_reason === 'string' ? value.done_reason : 'stop';
      }
    } else {
      const choice =
        Array.isArray(value.choices) && value.choices.length ? object(value.choices[0]) : {};
      const content = choice.delta ? object(choice.delta) : {};
      if (Array.isArray(content.tool_calls) && content.tool_calls.length)
        throw new Error('Unexpected tool calls');
      delta = typeof content.content === 'string' ? content.content : '';
      if (typeof choice.finish_reason === 'string' && choice.finish_reason) {
        finished = true;
        finishReason = choice.finish_reason;
      }
      if (value.usage) {
        const usage = object(value.usage);
        inputTokens = Number(usage.prompt_tokens) || 0;
        outputTokens = Number(usage.completion_tokens) || 0;
      }
    }
    if (delta) {
      text += delta;
      if (text.length > 100000) throw new Error('Oversized generation');
      await emitText(onDelta, delta);
    }
  }
  async function drain(final = false) {
    // Normalize CRLF only after complete lines arrive; network chunks may split UTF-8 or delimiters.
    if (protocol === 'ollama') {
      let end: number;
      while ((end = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, end).trim();
        buffer = buffer.slice(end + 1);
        if (line) await event(line);
      }
      if (final && buffer.trim()) {
        await event(buffer.trim());
        buffer = '';
      }
    } else {
      let match: RegExpExecArray | null;
      while ((match = /\r?\n\r?\n/.exec(buffer))) {
        const frame = buffer.slice(0, match.index);
        buffer = buffer.slice(match.index + match[0].length);
        const data = frame
          .split(/\r?\n/)
          .filter((line) => line.startsWith('data:'))
          .map((line) => line.slice(5).trimStart())
          .join('\n');
        if (data) await event(data);
      }
      if (final && buffer.trim()) throw new Error('Incomplete generation');
    }
  }
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      buffer += decoder.decode(part.value, { stream: true });
      await drain();
      if (buffer.length > 1024 * 1024) throw new Error('Oversized stream event');
      if (ended) break;
    }
    buffer += decoder.decode();
    await drain(true);
    if (!finished || !text.trim())
      throw new Error(!finished ? 'Incomplete generation' : 'Empty generation');
    return { text: text.trim(), model, inputTokens, outputTokens, finishReason };
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
