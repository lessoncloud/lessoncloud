import Link from 'next/link';
import { LegalPage, Mail, type LegalSection } from '../../components/legal/legal-page';

export const metadata = {
  title: 'Credits and acknowledgements · LessonCloud',
  description:
    'Thank you to Sketchfab and the 3D creators whose models bring LessonCloud lessons to life, and to the open-source projects LessonCloud is built on.',
};

const OPEN_SOURCE: { name: string; href: string; licence: string; what: string }[] = [
  { name: 'three.js', href: 'https://threejs.org', licence: 'MIT', what: '3D graphics in the browser' },
  {
    name: 'React Three Fiber, Drei and XR',
    href: 'https://github.com/pmndrs',
    licence: 'MIT',
    what: '3D scenes, VR and AR in React',
  },
  { name: 'React', href: 'https://react.dev', licence: 'MIT', what: 'the user interface' },
  { name: 'Next.js', href: 'https://nextjs.org', licence: 'MIT', what: 'the web application' },
  { name: 'TanStack Query', href: 'https://tanstack.com/query', licence: 'MIT', what: 'loading and caching data' },
  { name: 'Prisma', href: 'https://www.prisma.io', licence: 'Apache 2.0', what: 'database access' },
];

/** The 3D models in the welcome video (apps/web/public/welcome). */
const FILM_MODELS = [
  { name: 'Realistic Human Heart', author: 'neshallads', uid: '3f8072336ce94d18b3d0d055a1ece089' },
  { name: 'Compound Microscope Game Ready Asset', author: 'OneCoreDualThreadStudios', uid: 'ba776dbc49ea4f9e9841acc561da02e2' },
  { name: 'volcano with magma', author: 'sv1nks', uid: '590d56ceb7ec467c83b67c3f3a98a773' },
];

const sections: LegalSection[] = [
  {
    id: 'sketchfab',
    title: 'Thank you, Sketchfab',
    summary: 'Sketchfab’s creators and library help us bring real 3D models into every classroom.',
    body: (
      <>
        <p>
          A heart you can turn in your hand, a volcano that opens up, an engine you can take apart: many of the 3D
          models teachers use in LessonCloud lessons come from{' '}
          <a href="https://sketchfab.com" target="_blank" rel="noreferrer">
            Sketchfab
          </a>
          , the world’s largest community for sharing 3D models.
        </p>
        <p>
          We are deeply thankful to Sketchfab for giving educators access to downloadable models, and to the thousands
          of creators who share their work there. Together they are helping us change how classroom education is
          done: from pictures on a page to models students can explore, in the browser, in VR and in AR.
        </p>
        <p className="legal-note">
          3D models found through LessonCloud’s Sketchfab search are <strong>provided by Sketchfab</strong>. Sketchfab
          is a trademark of its owner. LessonCloud is an independent product and is not affiliated with, sponsored by
          or endorsed by Sketchfab.
        </p>
      </>
    ),
  },
  {
    id: 'creators',
    title: 'Credit for every creator',
    summary: 'Each model keeps its creator’s name, its licence and a link to where it came from.',
    body: (
      <>
        <ul>
          <li>
            When a teacher brings in a model from Sketchfab, LessonCloud saves the <strong>creator’s name</strong>,
            the <strong>licence</strong> the creator chose (usually a Creative Commons licence) and a{' '}
            <strong>link to the original model</strong>.
          </li>
          <li>That credit travels with the model into lessons, simulations and Discover, wherever the model is shown.</li>
          <li>
            Our welcome video shows{' '}
            {FILM_MODELS.map((model, i) => (
              <span key={model.uid}>
                {i ? (i === FILM_MODELS.length - 1 ? ' and ' : ', ') : ''}
                <a href={`https://sketchfab.com/3d-models/${model.uid}`} target="_blank" rel="noreferrer">
                  “{model.name}”
                </a>{' '}
                by {model.author}
              </span>
            ))}
            , used under{' '}
            <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">
              CC BY 4.0
            </a>
            .
          </li>
          <li>
            Teachers follow each model’s licence. Models marked NonCommercial (NC) or NoDerivatives (ND) carry extra
            limits, explained in our <Link href="/terms#third-party">Terms of Service</Link>.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: 'request',
    title: 'Creators: fix a credit or remove a model',
    summary: 'If your work is shown with the wrong credit, or you want it removed, tell us and we will act quickly.',
    body: (
      <p>
        Write to <Mail subject="Model credit or removal" /> with a link to your model on Sketchfab (or another proof
        that it is yours) and the LessonCloud page where you saw it. We will correct the credit or remove the model,
        usually within a few working days.
      </p>
    ),
  },
  {
    id: 'open-source',
    title: 'Built on open source',
    summary: 'LessonCloud stands on the work of open-source communities. Thank you.',
    body: (
      <>
        <table className="legal-table">
          <thead>
            <tr>
              <th>Project</th>
              <th>Used for</th>
              <th>Licence</th>
            </tr>
          </thead>
          <tbody>
            {OPEN_SOURCE.map((item) => (
              <tr key={item.name}>
                <td>
                  <a href={item.href} target="_blank" rel="noreferrer">
                    {item.name}
                  </a>
                </td>
                <td>{item.what}</td>
                <td>{item.licence}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p>Each project is used under its own licence, and the full licence texts ship with the software.</p>
      </>
    ),
  },
];

export default function CreditsPage() {
  return (
    <LegalPage
      kicker="Acknowledgements"
      title="Credits and acknowledgements"
      intro={
        <p>
          LessonCloud is made by MotionWave Studios, with help from many people we want to thank: 3D creators,
          Sketchfab and the open-source community.
        </p>
      }
      updated="27 December 2026"
      sections={sections}
      related={[
        { href: '/terms', label: 'Terms of Service' },
        { href: '/privacy', label: 'Privacy Policy' },
      ]}
    />
  );
}
