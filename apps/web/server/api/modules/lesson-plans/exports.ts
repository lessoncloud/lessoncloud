/** PDF and PowerPoint files for a lesson. No AI is involved, so the web app makes them directly. */
import { join } from 'node:path';
import {
  isLearningStoragePath,
  learningStorageRoot,
  readLearningFile,
  withTenant,
  writeLearningFile,
} from '@lessoncloud/db';
import type { AuthPrincipal, LessonPlan } from '@lessoncloud/types';
import PDFDocument from 'pdfkit';
import PptxGenJS from 'pptxgenjs';
import sharp from 'sharp';
import { z } from 'zod';
import { modulePath } from '../learning-hub/documents/pdf';
import { accessibleRelease, parsePlan } from './service';

const clean = (text: string) =>
  text
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .replace(/[–—]/g, '-')
    .replace(/→/g, 'to')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'");

/** The built-in PDF fonts have no Hindi or Odia letters, which lessons can be written in. */
const SCRIPTS = [
  { name: 'devanagari', test: /[\u0900-\u097f\ua8e0-\ua8ff]/ },
  { name: 'oriya', test: /[\u0b00-\u0b7f]/ },
] as const;
export function pdfWriter(doc: PDFKit.PDFDocument) {
  const registered = new Set<string>();
  const fontFor = (script: string, bold: boolean) => {
    const weight = bold ? 700 : 400;
    const name = `${script}-${weight}`;
    if (!registered.has(name)) {
      const file = modulePath(
        '@fontsource',
        `noto-sans-${script}`,
        'files',
        `noto-sans-${script}-${script}-${weight}-normal.woff`,
      );
      if (!file) return undefined;
      doc.registerFont(name, file);
      registered.add(name);
    }
    return name;
  };
  return (text: string, bold: boolean) => {
    const latin = bold ? 'Helvetica-Bold' : 'Helvetica';
    for (const line of text.split('\n')) {
      // Words keep their spaces and punctuation; each run uses one font.
      const runs: { font: string; text: string }[] = [];
      for (const word of line.match(/\S+\s*|\s+/g) ?? [' ']) {
        const script = SCRIPTS.find((s) => s.test.test(word));
        const font = (script && fontFor(script.name, bold)) || latin;
        const last = runs.at(-1);
        if (last?.font === font) last.text += word;
        else runs.push({ font, text: word });
      }
      runs.forEach((run, i) =>
        doc.font(run.font).text(run.text, { lineGap: 4, continued: i < runs.length - 1 }),
      );
    }
    doc.font(latin);
  };
}

interface ExportProgress {
  completed?: string[];
  activities?: Record<string, { mistakes: number; feedback: string; status: string }>;
}
function answerText(
  step: NonNullable<LessonPlan['sections'][number]['activity']>['steps'][number],
  targets: { id: string; label: string }[],
) {
  if (step.kind === 'choice')
    return step.choices
      .filter((c) => step.correctIds.includes(c.id))
      .map((c) => c.label)
      .join('; ');
  if (step.kind === 'order')
    return step.correctOrder.map((id) => step.items.find((x) => x.id === id)?.label).join(' → ');
  if (step.kind === 'match')
    return Object.entries(step.pairs)
      .map(
        ([a, b]) =>
          `${step.left.find((x) => x.id === a)?.label}: ${step.right.find((x) => x.id === b)?.label}`,
      )
      .join('; ');
  if (step.kind === 'identify')
    return targets.find((t) => t.id === step.targetId)?.label ?? step.targetId;
  if (step.kind === 'operate') return step.operation;
  return 'Formative reflection; no official grade.';
}
export async function renderLessonExport(
  def: LessonPlan,
  format: 'pdf' | 'pptx',
  teacher: boolean,
  progress: ExportProgress | null,
  lessonUrl: string,
  excerpts: { title: string; page: number; text: string }[] = [],
  images: Record<string, Buffer> = {},
) {
  const sections = def.sections.map((s) => ({
    s,
    feedback: progress?.activities?.[s.id],
    answers: teacher || progress?.completed?.includes(s.id),
  }));
  if (format === 'pdf') {
    const doc = new PDFDocument({
        size: 'A4',
        margin: 48,
        info: { Title: def.title, Author: 'LessonCloud' },
      }),
      chunks: Buffer[] = [];
    const done = new Promise<Buffer>((resolve, reject) => {
      doc.on('data', (c) => chunks.push(c));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);
    });
    const write = pdfWriter(doc);
    const heading = (text: string) => {
      if (doc.y > 720) doc.addPage();
      doc.moveDown(0.6).fontSize(16).fillColor('#172832');
      write(clean(text), true);
      doc.fontSize(11).fillColor('#273d49');
    };
    const body = (text: string) => {
      write(clean(text), false);
      doc.moveDown(0.5);
    };
    heading(def.title);
    body(
      `${def.durationMinutes} minutes | ${def.audience}\n${teacher ? 'Teacher lesson plan' : 'Personal learning recap'}`,
    );
    body(def.summary);
    body(def.objectives.map((x) => `- ${x}`).join('\n'));
    for (const { s, feedback, answers } of sections) {
      heading(`${s.title} (${s.minutes} min)`);
      body(s.body);
      if (teacher && s.notes) body(`Teaching notes: ${s.notes}`);
      if (
        s.activity?.scene.kind === 'diagram' &&
        s.activity.scene.imageSourceId &&
        images[s.activity.scene.imageSourceId]
      ) {
        if (doc.y > 480) doc.addPage();
        doc.image(images[s.activity.scene.imageSourceId]!, { fit: [480, 200] });
        doc.moveDown();
      }
      if (s.activity?.targets.length) {
        body(s.activity.targets.map((t) => `${t.label}: ${t.explanation}`).join('\n'));
      }
      for (const q of s.activity?.steps ?? []) {
        body(q.instruction);
        if (q.kind === 'choice') body(q.choices.map((c) => `- ${c.label}`).join('\n'));
        if (answers)
          body(`Reviewed answer: ${answerText(q, s.activity!.targets)}\n${q.explanation}`);
      }
      if (feedback)
        body(
          `Your practice: ${feedback.status}; ${feedback.mistakes} incorrect interactions. ${feedback.feedback}`,
        );
    }
    heading('Sources and interactive material');
    body(lessonUrl);
    if (def.sketchfabUrl) body(def.sketchfabUrl);
    if (def.attribution) body(`Attribution: ${def.attribution}`);
    for (const e of excerpts) body(`${e.title}, page ${e.page}: ${e.text}`);
    body(
      'Educational material. Practice feedback is formative and does not certify competence. Models are referenced rather than redistributed in this document.',
    );
    doc.end();
    return done;
  }
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE';
  pptx.title = def.title;
  pptx.author = 'LessonCloud';
  pptx.subject = def.summary;
  const add = (title: string, text: string, notes: string) => {
    const slide = pptx.addSlide();
    slide.background = { color: 'F5F3EC' };
    slide.addText(title, {
      x: 0.6,
      y: 0.45,
      w: 12,
      h: 0.8,
      fontFace: 'Aptos Display',
      fontSize: 28,
      bold: true,
      color: '172832',
      breakLine: false,
    });
    slide.addText(text, {
      x: 0.7,
      y: 1.5,
      w: 11.8,
      h: 4.8,
      fontFace: 'Aptos',
      fontSize: 20,
      color: '273D49',
      fit: 'shrink',
      valign: 'top',
      margin: 0.1,
    });
    slide.addText('Open interactive lesson', {
      x: 0.7,
      y: 6.8,
      w: 8,
      h: 0.25,
      fontSize: 11,
      color: '315B71',
      hyperlink: { url: lessonUrl },
    });
    slide.addNotes(notes);
    return slide;
  };
  add(
    def.title,
    `${def.durationMinutes} minutes\n${def.audience}\n\n${def.objectives.join('\n')}`,
    def.summary,
  );
  for (const { s } of sections) {
    const parts = s.body.match(/[\s\S]{1,1300}/g) ?? [s.body];
    parts.forEach((part, i) =>
      add(
        `${s.title}${i ? ' (continued)' : ''} · ${s.minutes} min`,
        part,
        [
          s.notes,
          ...(s.activity?.steps.map(
            (q) =>
              `${q.instruction}\nAnswer: ${answerText(q, s.activity!.targets)}\n${q.explanation}`,
          ) ?? []),
        ].join('\n\n'),
      ),
    );
    if (s.activity && s.activity.scene.kind !== 'none' && s.activity.scene.kind !== 'model') {
      const a = s.activity,
        slide = add(`${s.title}: explore`, '', s.notes);
      if (a.scene.kind === 'diagram' && a.scene.imageSourceId && images[a.scene.imageSourceId])
        slide.addImage({
          data: `image/png;base64,${images[a.scene.imageSourceId]!.toString('base64')}`,
          x: 1,
          y: 1.5,
          w: 11,
          h: 4.5,
        });
      for (const t of a.targets) {
        const x = 6 + t.position[0] * 4.5,
          y = 3.5 - t.position[1] * 1.7;
        slide.addShape(pptx.ShapeType.roundRect, {
          x: x - 0.7,
          y: y - 0.3,
          w: 1.6,
          h: 0.7,
          fill: { color: 'DDE8E9' },
          line: { color: '557784' },
        });
        slide.addText(t.label, {
          x: x - 0.7,
          y: y - 0.3,
          w: 1.6,
          h: 0.7,
          fontSize: 13,
          color: '172832',
          align: 'center',
          fit: 'shrink',
        });
      }
    }
  }
  add(
    'Sources and next steps',
    [
      def.attribution,
      def.sketchfabUrl,
      ...excerpts.map((e) => `${e.title}, page ${e.page}`),
      'Models remain available through the interactive lesson link.',
    ]
      .filter(Boolean)
      .join('\n'),
    'Respect the original asset and source licences.',
  );
  return Buffer.from((await pptx.write({ outputType: 'nodebuffer' })) as Uint8Array);
}

const exportInput = z.object({
  releaseId: z.string().uuid(),
  releaseTenantId: z.string().uuid(),
  format: z.enum(['pdf', 'pptx']),
  audience: z.enum(['student', 'teacher']),
  progress: z.unknown().nullable(),
});

export async function exportLesson(
  p: AuthPrincipal,
  taskId: string,
  input: unknown,
  options: { stagingDir: string; origin: string },
) {
  const data = exportInput.parse(input);
  const release = await accessibleRelease(p, data.releaseTenantId, data.releaseId);
  const def = parsePlan(release.definition);
  const images: Record<string, Buffer> = {};
  for (const section of def.sections) {
    const scene = section.activity?.scene;
    if (scene?.kind !== 'diagram' || !scene.imageSourceId || images[scene.imageSourceId]) continue;
    const source = await withTenant(data.releaseTenantId, (db) =>
      db.learningSource.findFirst({
        where: {
          id: scene.imageSourceId,
          ownerId: release.ownerId,
          status: 'ready',
        },
      }),
    );
    if (source?.storagePath && isLearningStoragePath(source.storagePath, options.stagingDir))
      images[source.id] = await sharp(
        await readLearningFile(source.storagePath, options.stagingDir),
        { limitInputPixels: 16_000_000 },
      )
        .rotate()
        .resize({
          width: 1600,
          height: 1000,
          fit: 'inside',
          withoutEnlargement: true,
        })
        .png()
        .toBuffer();
  }
  const buffer = await renderLessonExport(
    def,
    data.format,
    data.audience === 'teacher',
    data.progress as ExportProgress | null,
    `${options.origin}/console/learn/lessons/${release.id}?tenant=${release.tenantId}`,
    release.sourceExcerpts as { title: string; page: number; text: string }[],
    images,
  );
  const path = await writeLearningFile(
    join(
      learningStorageRoot(options.stagingDir),
      p.tenantId,
      'exports',
      `${taskId}.${data.format}`,
    ),
    buffer,
    options.stagingDir,
    data.format === 'pdf'
      ? 'application/pdf'
      : 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  );
  return { path, format: data.format, size: buffer.length };
}
