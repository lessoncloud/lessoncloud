import type { LessonPlan } from '@lessoncloud/types';
import { API_PUBLIC_BASE } from '../lib/api';
import st from './lesson-picture.module.css';

type Picture = Extract<NonNullable<LessonPlan['sections'][number]['visual']>, { kind: 'picture' }>;

/** A picture the AI drew for a section. It always says so, because a class may take it as a photo. */
export function LessonPicture({ picture, src }: { picture: Picture; src?: string }) {
  return (
    <figure className={st.picture}>
      <img src={src ?? `${API_PUBLIC_BASE}/learning/pictures/${picture.sourceId}`} alt={picture.title} />
      <figcaption>AI picture</figcaption>
    </figure>
  );
}
