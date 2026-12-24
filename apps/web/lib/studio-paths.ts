export const modelLabPath = '/workspace/model-lab';
export const savedModelsPath = `${modelLabPath}/saved`;
export const sceneBuilderPath = '/workspace/scene-builder';
export const experienceGalleryPath = '/workspace/experience-gallery';

export function savedModelPath(id: string) {
  return `${savedModelsPath}/${encodeURIComponent(id)}`;
}
