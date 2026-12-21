import { describe, expect, it } from 'vitest';
import { modelTitle } from '../../src/server/api/modules/learning-agent/library';

describe('modelTitle', () => {
  it('turns a filename into a readable title', () => {
    expect(modelTitle('layers_of-the-earth.glb')).toBe('Layers of the earth');
    expect(modelTitle('Heart (2).GLB')).toBe('Heart (2)');
    expect(modelTitle('.glb')).toBe('3D model');
  });
});
