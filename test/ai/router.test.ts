import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  beginAttempt,
  providerHealth,
  providerKey,
  resetRouterHealth,
  routeProviders,
} from '../../src/lib/ai/router';
import { generateText, probeTextProviders, textProviders } from '../../src/lib/ai/text';

const primary = {
  url: 'https://a.example/v1/chat/completions',
  model: 'm1',
  name: 'compatible',
  tier: 'local' as const,
};
const secondary = {
  url: 'https://b.example/v1/chat/completions',
  model: 'm2',
  name: 'secondary',
  tier: 'local' as const,
};
const cloud = {
  url: 'https://openrouter.ai/api/v1/chat/completions',
  model: 'c',
  name: 'openrouter',
  tier: 'cloud' as const,
};
const all = [cloud, primary, secondary];
const ok = (content: string, model = 'served') =>
  Response.json({ model, choices: [{ message: { content }, finish_reason: 'stop' }], usage: {} });
const dual = {
  AI_TEXT_BASE_URL: 'https://a.example/v1',
  AI_TEXT_MODEL: 'm1',
  AI_TEXT_SECONDARY_BASE_URL: 'https://b.example/v1',
  AI_TEXT_SECONDARY_MODEL: 'm2',
  AI_TEXT_TIMEOUT_MS: 2000,
};
const ask = { messages: [{ role: 'user' as const, content: 'Explain photosynthesis.' }] };

beforeEach(() => resetRouterHealth());

describe('smart text routing', () => {
  it('always tries self-hosted endpoints before cloud fallbacks', () => {
    expect(routeProviders(all, { purpose: 'draft' }).map((p) => p.name)).toEqual([
      'compatible',
      'secondary',
      'openrouter',
    ]);
  });

  it('keeps the configured order when routing is ordered', () => {
    expect(routeProviders(all, { strategy: 'ordered' })).toEqual(all);
  });

  it('opens the circuit after repeated transport failures and routes around it', () => {
    for (let i = 0; i < 2; i++) beginAttempt(primary).failed('Provider HTTP 503');
    expect(routeProviders(all, { purpose: 'draft' })[0]!.name).toBe('secondary');
    expect(providerHealth([primary])[0]!.state).toBe('unavailable');
  });

  it('does not treat a malformed answer or a cancellation as an outage', () => {
    for (let i = 0; i < 3; i++) beginAttempt(primary).failed('Output validation failed');
    beginAttempt(primary).failed('', true);
    expect(routeProviders(all, { purpose: 'draft' })[0]!.name).toBe('compatible');
  });

  it('spreads load to the second model when the primary is busy', () => {
    beginAttempt(primary);
    beginAttempt(primary);
    expect(routeProviders(all, { purpose: 'chat' })[0]!.name).toBe('secondary');
  });

  it('sends reviews to a different model from the producer', () => {
    expect(routeProviders(all, { purpose: 'review', avoid: [providerKey(primary)] })[0]!.name).toBe(
      'secondary',
    );
  });

  it('configures the secondary as a local endpoint and requires both of its settings', () => {
    expect(textProviders(dual).map((p) => [p.name, p.tier])).toEqual([
      ['compatible', 'local'],
      ['secondary', 'local'],
    ]);
    expect(() => textProviders({ ...dual, AI_TEXT_SECONDARY_MODEL: undefined })).toThrow(
      'AI_TEXT_SECONDARY',
    );
  });

  it('fails over to the second model and reports which endpoint answered', async () => {
    const f = vi
      .fn<typeof fetch>()
      .mockImplementation(async (url) =>
        String(url).startsWith('https://a.example')
          ? new Response('down', { status: 503 })
          : ok('Plants turn light into chemical energy.'),
      );
    const result = await generateText(dual, ask, f);
    expect(result.provider).toBe('secondary');
    expect(result.providerKey).toBe(
      providerKey({ url: 'https://b.example/v1/chat/completions', model: 'm2' }),
    );
  });

  it('probes endpoints without exposing credentials and flags an unserved model', async () => {
    const f = vi.fn<typeof fetch>().mockImplementation(async (url, init) => {
      expect(String(url)).toMatch(/\/v1\/models$/);
      expect((init?.headers as Record<string, string>).authorization).toBe('Bearer secret');
      return String(url).startsWith('https://a.example')
        ? Response.json({ data: [{ id: 'm1' }] })
        : Response.json({ data: [{ id: 'other' }] });
    });
    const probes = await probeTextProviders(
      { ...dual, AI_TEXT_API_KEY: 'secret', AI_TEXT_SECONDARY_API_KEY: 'secret' },
      f,
    );
    expect(probes.map((p) => [p.provider, p.reachable, p.modelServed])).toEqual([
      ['compatible', true, true],
      ['secondary', true, false],
    ]);
    expect(JSON.stringify(probes)).not.toContain('secret');
  });
});
