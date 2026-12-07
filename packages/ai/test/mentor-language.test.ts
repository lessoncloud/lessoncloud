import { describe, expect, it, vi } from 'vitest';
import { answerLessonQuestion } from '../src/mentor';

const lesson = {
  title: 'The solar system',
  summary: 'Earth orbits the Sun.',
  narration: 'Earth completes an orbit in one year.',
  outline: ['Earth and the Sun'],
};
const config = {
  AI_TEXT_BASE_URL: 'https://text.example/v1',
  AI_TEXT_MODEL: 'test-model',
  AI_TEXT_PROTOCOL: 'openai' as const,
};

describe('lesson tutor reply language', () => {
  it('requests and returns a Hindi answer for a Hindi voice question', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json({
        model: 'test-model',
        choices: [
          { message: { content: 'पृथ्वी सूर्य के चारों ओर घूमती है।' }, finish_reason: 'stop' },
        ],
      }),
    );
    const result = await answerLessonQuestion(
      lesson,
      'पृथ्वी किसके चारों ओर घूमती है?',
      config,
      fetchMock,
      'Hindi',
    );
    expect(result.mode).toBe('ai');
    expect(result.answer).toContain('पृथ्वी');
    const payload = JSON.parse(String(fetchMock.mock.calls[0]![1]!.body));
    expect(payload.messages[0].content).toContain(
      'natural Hindi sentences using only Devanagari script',
    );
  });

  it('does not speak an English fallback as if it answered in Hindi', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json({
        model: 'test-model',
        choices: [
          { message: { content: 'पृथ्वी Earth के चारों ओर घूमती है।' }, finish_reason: 'stop' },
        ],
      }),
    );
    const result = await answerLessonQuestion(
      lesson,
      'पृथ्वी क्या करती है?',
      config,
      fetchMock,
      'Hindi',
    );
    expect(result.mode).toBe('reference');
    expect(result.answer).toMatch(/[\u0900-\u097f]/u);
  });
});
