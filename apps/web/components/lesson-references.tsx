/** Where a lesson comes from: its textbook pages, its 3D models with their creators, and AI pictures. */
import { pageList, type LessonPlan, type LessonReference } from '@lessoncloud/types';
import { BookOpen, Box, Image as ImageIcon } from 'lucide-react';
import st from './lesson-references.module.css';

export const bookDetail = (book: Extract<LessonReference, { kind: 'textbook' }>) =>
  [
    [book.board, book.class && `Class ${book.class}`].filter(Boolean).join(' '),
    book.pages.length ? `${book.pages.length === 1 ? 'page' : 'pages'} ${pageList(book.pages)}` : '',
  ].filter(Boolean).join(' · ');

export function lessonSources(plan: Pick<LessonPlan, 'references' | 'sections'>) {
  const references = plan.references ?? [];
  return {
    books: references.filter((r) => r.kind === 'textbook'),
    models: references.filter((r) => r.kind === 'model'),
    pictures: plan.sections.flatMap((s) => (s.visual?.kind === 'picture' ? [s.visual] : [])),
  };
}

export function LessonReferences({ plan }: { plan: Pick<LessonPlan, 'references' | 'sections' | 'attribution'> }) {
  const { books, models, pictures } = lessonSources(plan);
  if (!books.length && !models.length && !pictures.length && !plan.attribution) return null;
  return (
    <section className={st.sources} aria-label="Sources">
      <h2>Sources</h2>
      <ul>
        {books.map((book, i) => (
          <li key={`b${i}`}>
            <BookOpen size={17} aria-hidden />
            <div><strong>{book.title}</strong><span>{['Textbook', bookDetail(book)].filter(Boolean).join(' · ')}</span></div>
          </li>
        ))}
        {models.map((model, i) => (
          <li key={`m${i}`}>
            <Box size={17} aria-hidden />
            <div>
              <strong>
                {model.url ? <a href={model.url} target="_blank" rel="noopener noreferrer">{model.title}</a> : model.title}
              </strong>
              <span>{['3D model', model.author && `by ${model.author}`, model.license].filter(Boolean).join(' · ')}</span>
            </div>
          </li>
        ))}
        {pictures.length > 0 && (
          <li>
            <ImageIcon size={17} aria-hidden />
            <div>
              <strong>{pictures.length === 1 ? '1 picture' : `${pictures.length} pictures`} drawn by AI</strong>
              <span>Made for this lesson with LessonCloud. Not photographs.</span>
            </div>
          </li>
        )}
      </ul>
      {plan.attribution && <p>{plan.attribution}</p>}
    </section>
  );
}
