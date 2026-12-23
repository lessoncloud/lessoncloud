import { AnnotationStudioWorkspace } from '../../../../../../components/annotation-studio-workspace';
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <AnnotationStudioWorkspace modelId={id} />;
}
export const metadata = { title: 'Create Experience — LessonCloud' };
