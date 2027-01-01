import { experienceGalleryPath, modelLabPath, sceneBuilderPath } from '../lib/studio-paths';
import Link from 'next/link';
import { ModelLabIcon, SceneBuilderIcon } from './studio-tools';
import { ArrowUpRight, Coins, Command, Glasses, Globe2, GraduationCap, Share2, Sparkles, Tags } from 'lucide-react';
import { CreditPricesGuide } from './credit-prices';
import { LearningLayout } from './learning-ui';

const guides = [
  {
    id: 'lesson',
    icon: Sparkles,
    title: 'Create a lesson from Home',
    steps: [
      'Type what you want to teach on Home, for example “Photosynthesis for Class 7, 40 minutes”.',
      'Leo opens a chat and starts at once. Ask a question at any time: only a request changes your lesson.',
      'Check the 3D models Leo suggests, adjust the timed outline, then choose Build the lesson.',
      'Leo writes the lesson, may add AI pictures, and saves it to My lessons as a draft. Review it before you teach.',
    ],
    href: '/workspace',
    link: 'Go to Home',
  },
  {
    id: 'models',
    icon: ModelLabIcon,
    title: 'Prepare a 3D model',
    steps: [
      'Open 3D Model Lab and upload a file, choose one from the model library, or search Sketchfab.',
      'Add labels by clicking + Add Label, then clicking the part of the model.',
      'Drag any pin to move it. Use undo if you change your mind.',
    ],
    href: modelLabPath,
    link: 'Open 3D Model Lab',
  },
  {
    id: 'ai-labels',
    icon: Tags,
    title: 'Label a model with AI',
    steps: [
      'In the Labels panel, press Generate with AI. Add the lesson topic and class if you like.',
      'Tick the labels you want. Each pin is placed on the part it describes.',
      'Read AI labels before teaching: they can contain mistakes, especially outside English.',
    ],
    href: modelLabPath,
    link: 'Try AI labels',
  },
  {
    id: 'scenes',
    icon: SceneBuilderIcon,
    title: 'Build a simulation',
    steps: [
      'On Home, type what you want to see, for example “Simulate a pendulum with a length slider”. AI builds it in the Scene Builder.',
      'Or open Build Simulation to arrange models into a guided experience yourself.',
      'Build on a laptop, PC or tablet. On a phone, saved simulations open in the viewer.',
      'Select Save, then Use in lesson. Share gives you a public link or a GLB file. Visit Experience Gallery to explore ready-made examples.',
    ],
    href: sceneBuilderPath,
    link: 'Open Build Simulation',
  },
  {
    id: 'vr-ar',
    icon: Glasses,
    title: 'View models and simulations in VR or AR',
    steps: [
      'Open a model, a simulation or a lesson with one, and choose VR or AR at the corner of the 3D view. On a laptop, choose VR / AR, pick AR or VR, scan the QR code with a phone or headset and tap once to start.',
      'Headsets (Quest, Pico, Vision Pro): open LessonCloud in the headset browser. Point and press the trigger, or pinch, to open labels and use the panel. Use the thumbstick to walk and turn.',
      'Google Cardboard: choose Cardboard or VR on the phone, turn it sideways and put it in the viewer. Look at a label or button for a moment to select it, or tap the screen.',
      'AR on Android: point at the floor or a table and tap to place, then turn, resize or switch to real size with the buttons. iPhone and iPad open Apple’s AR viewer, which shows the shapes without labels or controls.',
    ],
    href: experienceGalleryPath,
    link: 'Try it in Experience Gallery',
  },
  {
    id: 'sources',
    icon: GraduationCap,
    title: 'Use your own material',
    steps: [
      'Add PDFs, slides or notes under My sources.',
      'Attach them while planning a lesson so the lesson follows your material.',
    ],
    href: '/workspace/sources',
    link: 'Open My sources',
  },
  {
    id: 'languages',
    icon: Globe2,
    title: 'Teach in another language',
    steps: [
      'Name the language in your request, or write it in that language, for example in Hindi.',
      'Lessons and AI labels can be written in English, Hindi, Marathi, Telugu, Tamil, Kannada, Gujarati, Bengali, Malayalam, Punjabi, Odia, Indonesian or Malay.',
    ],
    href: '/workspace',
    link: 'Start a lesson',
  },
  {
    id: 'sharing',
    icon: Share2,
    title: 'Share with learners',
    steps: [
      'Open a lesson from My lessons and choose who can learn from it.',
      'Review facts, answers and image rights before publishing.',
    ],
    href: '/workspace/lessons',
    link: 'Open My lessons',
  },
  {
    id: 'credits',
    icon: Coins,
    title: 'Credits for AI work',
    steps: [
      'Every AI action uses credits from your balance: writing a lesson, drafting an outline, suggesting 3D markers, creating an illustration.',
      'LessonCloud checks your balance before AI work starts. A lesson that is being built is never stopped halfway.',
      'Background work that fails or never runs gives its credits back automatically.',
      'Your balance, the price list and your recent activity are in Settings → Subscriptions & billing.',
    ],
    href: '/workspace/settings?section=billing',
    link: 'Open billing',
  },
  {
    id: 'shortcuts',
    icon: Command,
    title: 'Keyboard shortcuts',
    steps: [
      '⌘K or Ctrl+K: search pages and your lessons from anywhere.',
      'Enter on Home: send your request. Shift+Enter adds a new line.',
    ],
    href: '/workspace',
    link: 'Back to Home',
  },
];

export default function DocsPage() {
  return (
    <LearningLayout title="Docs" description="Short guides to everything you can do in LessonCloud.">
      <a
        href="https://academy.lessoncloud.app/"
        target="_blank"
        rel="noopener noreferrer"
        className="docs-academy-banner"
      >
        <span className="docs-academy-icon" aria-hidden>
          <GraduationCap size={26} />
        </span>
        <span className="docs-academy-copy">
          <strong>LessonCloud Academy</strong>
          <span>Courses, walkthroughs and teaching ideas to get the most out of LessonCloud.</span>
        </span>
        <span className="docs-academy-cta">
          Visit the Academy <ArrowUpRight size={16} aria-hidden />
          <span className="sr-only"> (opens in a new tab)</span>
        </span>
      </a>
      <nav aria-label="Guides" className="flex flex-wrap gap-2">
        {guides.map((guide) => (
          <a
            key={guide.id}
            href={`#${guide.id}`}
            className="rounded-full border border-hairline px-3 py-1.5 text-sm text-ink-dim hover:border-brand hover:text-ink"
          >
            {guide.title}
          </a>
        ))}
      </nav>
      <div className="grid gap-4 md:grid-cols-2">
        {guides.map(({ id, icon: Icon, title, steps, href, link }) => (
          <section id={id} key={id} className="scroll-mt-20 rounded-2xl border border-hairline p-6">
            <span className="grid size-10 place-items-center rounded-xl bg-heat-8 text-brand">
              <Icon size={20} />
            </span>
            <h2 className="mt-4 text-lg font-semibold text-ink">{title}</h2>
            <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm leading-6 text-ink-dim">
              {steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
            <Link href={href} className="mt-4 inline-block text-sm font-semibold text-brand">
              {link} →
            </Link>
          </section>
        ))}
      </div>
      <CreditPricesGuide />
    </LearningLayout>
  );
}
