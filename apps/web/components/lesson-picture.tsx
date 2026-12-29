import type { LessonPlan, PictureLabel } from '@lessoncloud/types';
import { API_PUBLIC_BASE } from '../lib/api';
import st from './lesson-picture.module.css';

export type Picture = Extract<NonNullable<LessonPlan['sections'][number]['visual']>, { kind: 'picture' }>;

export const pictureUrl = (sourceId: string) => `${API_PUBLIC_BASE}/learning/pictures/${sourceId}`;

/**
 * A picture the AI drew to explain a section: numbered parts with a key, or a caption under each
 * panel. The names are text, never part of the drawing. It always says it is an AI picture, because
 * a class may take it as a photo.
 */
export function LessonPicture({
  picture,
  src,
  onPoint,
}: {
  picture: Picture;
  src?: string;
  /** In the editor: where the teacher clicked, from 0 to 1. */
  onPoint?: (x: number, y: number) => void;
}) {
  const labels = picture.labels ?? [];
  const panels = picture.form === 'steps' || picture.form === 'compare';
  return (
    <figure className={st.picture} data-form={picture.form ?? 'plain'}>
      <div className={st.fit}>
        <div
          className={st.frame}
          data-placing={onPoint ? '' : undefined}
          onClick={
            onPoint &&
            ((e) => {
              const box = e.currentTarget.getBoundingClientRect();
              onPoint((e.clientX - box.left) / box.width, (e.clientY - box.top) / box.height);
            })
          }
        >
          <img src={src ?? pictureUrl(picture.sourceId)} alt={picture.title} />
          {labels.map((label, i) => (
            <span key={i} className={st.point} aria-hidden style={place(label, i, labels.length, panels)}>
              {i + 1}
            </span>
          ))}
        </div>
      </div>
      {labels.length > 0 && (
        <ol
          className={panels ? st.panels : st.key}
          style={panels ? { gridTemplateColumns: `repeat(${labels.length}, minmax(0, 1fr))` } : undefined}
        >
          {labels.map((label, i) => (
            <li key={i}>
              <span className={st.number} aria-hidden>{i + 1}</span>
              <div>
                <strong>{label.name}</strong>
                {label.note && <span>{label.note}</span>}
              </div>
            </li>
          ))}
        </ol>
      )}
      <figcaption>
        {picture.caption && <strong>{picture.caption}</strong>} <span>AI picture</span>
      </figcaption>
    </figure>
  );
}

/** A part's number sits on the part; a panel's sits in the panel's top corner. */
function place(label: PictureLabel, i: number, count: number, panels: boolean) {
  return panels
    ? { left: `calc(${(i / count) * 100}% + 20px)`, top: 20 }
    : { left: `${label.x * 100}%`, top: `${label.y * 100}%` };
}
