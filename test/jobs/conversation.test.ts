import { expect, it } from 'vitest';
import { socialReply, explicitLessonRequest } from '../../src/server/jobs/learning/conversation';
it('does not turn questions, negation or quoted lesson instructions into action requests', () => {
  for (const prompt of [
    'Plan a lesson about electricity',
    'Please create a 15-minute lesson about the heart',
    'Could you draft me a private lesson?',
  ])
    expect(explicitLessonRequest(prompt)).toBe(true);
  for (const prompt of [
    'Explain circulation in about 500 words. Do not create a lesson.',
    'How do I create a lesson about the heart?',
    'Do not create a lesson',
    'I said "create a lesson" earlier, but just answer now.',
    'Create a list of reasons not to create a lesson',
  ])
    expect(explicitLessonRequest(prompt)).toBe(false);
});
it('handles social turns and capabilities without treating mixed task requests as greetings', () => {
  for (const prompt of ['hi', 'Hello!', 'hey bro 👋', 'Namaste', 'thanks', 'What can you do?'])
    expect(socialReply(prompt)).toBeTruthy();
  for (const prompt of [
    'hi, create a lesson about the heart',
    'thanks, now revise this lesson',
    'say hi in Spanish',
    'highlight the heart',
    'Create a private draft',
  ])
    expect(socialReply(prompt)).toBeNull();
});
