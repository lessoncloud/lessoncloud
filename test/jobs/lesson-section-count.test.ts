import { describe, expect, it } from 'vitest';
import {
  requestedSectionCount,
  sectionCountGuidance,
  lessonSectionTarget,
} from '../../src/server/jobs/learning/lesson-composition';

describe('requested lesson length', () => {
  it('reads a stated section, slide or part count', () => {
    expect(requestedSectionCount('Create a short lesson on the heart, 3 sections.')).toBe(3);
    expect(requestedSectionCount('make it five slides long')).toBe(5);
    expect(requestedSectionCount('a 4-part lesson about volcanoes')).toBe(4);
    expect(requestedSectionCount('Use ten short sections')).toBe(10);
  });
  it('ignores lengths a lesson plan cannot hold and unrelated numbers', () => {
    expect(requestedSectionCount('two sections please')).toBeUndefined();
    expect(requestedSectionCount('20 slides')).toBeUndefined();
    expect(requestedSectionCount('a lesson for 14 year olds with 3 questions')).toBeUndefined();
  });
  it('asks for exactly that many sections, in a shape the plan schema accepts', () => {
    expect(sectionCountGuidance(3)).toContain('exactly 3 sections');
    expect(sectionCountGuidance(3)).toContain('final "recap"');
    expect(sectionCountGuidance(4, true)).toContain('"exploration" of the selected model');
  });
  it('rounds a too-short request up to the smallest valid lesson', () => {
    expect(lessonSectionTarget(3, false)).toBe(3);
    expect(lessonSectionTarget(3, true)).toBe(4);
    expect(lessonSectionTarget(6, true)).toBe(6);
  });
});
