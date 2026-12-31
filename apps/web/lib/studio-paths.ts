export const modelLabPath = '/workspace/model-lab';
/** 3D Model Lab's import screen. 3D Model Lab itself opens the list of the person's models. */
export const importModelPath = `${modelLabPath}/new`;
export const sceneBuilderPath = '/workspace/scene-builder';
/** Scene Builder opened for an AI-built simulation (same editor, same saved scene). */
export const simulationBuilderPath = `${sceneBuilderPath}?mode=simulation`;
/** Scene Builder that starts building `prompt` as soon as it opens. */
export const buildSimulationPath = (prompt: string) => `${simulationBuilderPath}&prompt=${encodeURIComponent(prompt.trim().slice(0, 2000))}`;
export const experienceGalleryPath = '/workspace/experience-gallery';

export function savedModelPath(id: string) {
  return `${modelLabPath}/saved/${encodeURIComponent(id)}`;
}
