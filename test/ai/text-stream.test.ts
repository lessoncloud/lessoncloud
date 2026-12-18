import { describe, expect, it, vi } from 'vitest';
import { generateText } from '../../src/lib/ai/text';
const config = {
  AI_TEXT_BASE_URL: 'https://primary.example/v1',
  AI_TEXT_MODEL: 'primary',
  AI_TEXT_TIMEOUT_MS: 2000,
};
const request = { messages: [{ role: 'user' as const, content: 'Explain photosynthesis.' }] };
const frame = (data: unknown) =>
  `data: ${typeof data === 'string' ? data : JSON.stringify(data)}\r\n\r\n`;
function stream(parts: string[]) {
  return new Response(
    new ReadableStream({
      start(controller) {
        for (const part of parts) controller.enqueue(new TextEncoder().encode(part));
        controller.close();
      },
    }),
    { headers: { 'content-type': 'text/event-stream' } },
  );
}
describe('visible provider streaming', () => {
  it('finishes and releases a provider stream at its explicit terminal marker', async () => {
    const cancel = vi.fn();
    const response = new Response(
      new ReadableStream({
        start(controller) {
          controller.enqueue(
            new TextEncoder().encode(
              frame({ choices: [{ delta: { content: 'Done.' }, finish_reason: 'stop' }] }) +
                frame('[DONE]'),
            ),
          );
        },
        cancel,
      }),
      { headers: { 'content-type': 'text/event-stream' } },
    );
    expect(
      (
        await generateText(
          config,
          { ...request, onTextDelta: () => {} },
          vi.fn<typeof fetch>().mockResolvedValue(response),
        )
      ).text,
    ).toBe('Done.');
    expect(cancel).toHaveBeenCalledTimes(1);
  }, 1000);
  it('streams native Ollama NDJSON and reports the served model and usage', async () => {
    const deltas: string[] = [];
    const response = new Response(
      [
        JSON.stringify({ model: 'served-native', response: 'Blood ' }),
        JSON.stringify({ response: 'flows.', done: true, prompt_eval_count: 8, eval_count: 3 }),
      ].join('\n'),
      { headers: { 'content-type': 'application/x-ndjson' } },
    );
    const result = await generateText(
      { ...config, AI_TEXT_PROTOCOL: 'ollama' },
      {
        ...request,
        onTextDelta: (text) => {
          deltas.push(text);
        },
      },
      vi.fn<typeof fetch>().mockResolvedValue(response),
    );
    expect(result).toMatchObject({
      text: 'Blood flows.',
      model: 'served-native',
      inputTokens: 8,
      outputTokens: 3,
    });
    expect(deltas).toEqual(['Blood ', 'flows.']);
  });
  it('supports providers that return a buffered JSON answer to a streaming request', async () => {
    const delta = vi.fn();
    const result = await generateText(
      config,
      { ...request, onTextDelta: delta },
      vi.fn<typeof fetch>().mockResolvedValue(
        Response.json({
          model: 'served-buffered',
          choices: [{ message: { content: 'A complete answer.' }, finish_reason: 'stop' }],
        }),
      ),
    );
    expect(result.model).toBe('served-buffered');
    expect(delta).toHaveBeenCalledTimes(1);
    expect(delta).toHaveBeenCalledWith('A complete answer.');
  });
  it('emits visible text before the provider finishes and ignores reasoning', async () => {
    let finish!: () => void;
    const first = frame({ choices: [{ delta: { content: 'Plants ' } }] });
    const response = new Response(
      new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode(first));
          finish = () => {
            controller.enqueue(
              new TextEncoder().encode(
                frame({
                  choices: [
                    {
                      delta: { reasoning_content: 'private thoughts', content: 'use sunlight.' },
                      finish_reason: 'stop',
                    },
                  ],
                }) +
                  frame({ choices: [], usage: { prompt_tokens: 4, completion_tokens: 3 } }) +
                  frame('[DONE]'),
              ),
            );
            controller.close();
          };
        },
      }),
      { headers: { 'content-type': 'text/event-stream' } },
    );
    const received: string[] = [];
    let sawFirst!: () => void;
    const firstVisible = new Promise<void>((resolve) => (sawFirst = resolve));
    const task = generateText(
      config,
      {
        ...request,
        onTextDelta: (delta) => {
          received.push(delta);
          sawFirst();
        },
      },
      vi.fn<typeof fetch>().mockResolvedValue(response),
    );
    await firstVisible;
    expect(received).toEqual(['Plants ']);
    finish();
    expect(await task).toMatchObject({
      text: 'Plants use sunlight.',
      inputTokens: 4,
      outputTokens: 3,
    });
    expect(received.join('')).not.toContain('private thoughts');
  });
  it('handles split frame delimiters and UTF-8 chunks', async () => {
    const bytes = new TextEncoder().encode(
      frame({ choices: [{ delta: { content: 'Olá 👋' }, finish_reason: 'stop' }] }) +
        frame('[DONE]'),
    );
    const response = new Response(
      new ReadableStream({
        start(c) {
          for (const byte of bytes) c.enqueue(Uint8Array.of(byte));
          c.close();
        },
      }),
      { headers: { 'content-type': 'text/event-stream' } },
    );
    const received: string[] = [];
    expect(
      (
        await generateText(
          config,
          {
            ...request,
            onTextDelta: (d) => {
              received.push(d);
            },
          },
          vi.fn<typeof fetch>().mockResolvedValue(response),
        )
      ).text,
    ).toBe('Olá 👋');
  });
  it('resets partial output before a fallback rather than concatenating answers', async () => {
    let text = '',
      resets = 0;
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        stream([frame({ choices: [{ delta: { content: 'Wrong partial' } }] })]),
      )
      .mockResolvedValueOnce(
        stream([
          frame({ choices: [{ delta: { content: 'Complete answer' }, finish_reason: 'stop' }] }),
          frame('[DONE]'),
        ]),
      );
    const result = await generateText(
      { ...config, AI_TEXT_FALLBACK_MODEL: 'backup' },
      {
        ...request,
        onTextReset: () => {
          text = '';
          resets++;
        },
        onTextDelta: (d) => {
          text += d;
        },
      },
      fetcher,
    );
    expect(result.text).toBe('Complete answer');
    expect(text).toBe('Complete answer');
    expect(resets).toBe(2);
  });
  it('does not retry a cancelled or failed output consumer against another provider', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        stream([
          frame({ choices: [{ delta: { content: 'Hello' }, finish_reason: 'stop' }] }),
          frame('[DONE]'),
        ]),
      );
    await expect(
      generateText(
        { ...config, AI_TEXT_FALLBACK_MODEL: 'backup' },
        {
          ...request,
          onTextDelta: () => {
            throw new Error('Generation stopped.');
          },
        },
        fetcher,
      ),
    ).rejects.toThrow('Generation stopped.');
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it('keeps structured planner JSON out of the public text stream', async () => {
    const onTextDelta = vi.fn(),
      fetcher = vi.fn<typeof fetch>().mockResolvedValue(
        Response.json({
          choices: [{ message: { content: '{"action":"respond"}' }, finish_reason: 'stop' }],
        }),
      );
    await generateText(config, { ...request, json: true, onTextDelta }, fetcher);
    expect(JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body)).stream).toBe(false);
    expect(onTextDelta).not.toHaveBeenCalled();
  });
});
