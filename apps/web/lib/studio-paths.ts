export const modelLabPath = '/workspace/model-lab';
export const savedModelsPath = `${modelLabPath}/saved`;
export const sceneBuilderPath = '/workspace/scene-builder';
/** Scene Builder opened for an AI-built simulation (same editor, same saved scene). */
export const simulationBuilderPath = `${sceneBuilderPath}?mode=simulation`;
export const experienceGalleryPath = '/workspace/experience-gallery';

export function savedModelPath(id: string) {
  return `${savedModelsPath}/${encodeURIComponent(id)}`;
}
