import { Download } from 'lucide-react';
import { LegalPage, Mail, type LegalSection } from '../../components/legal/legal-page';
import './brand.css';

export const metadata = {
  title: 'Brand and logo · LessonCloud',
  description:
    'LessonCloud logos to download, colours, typefaces and themes, and the brand policy that governs their use.',
};

/** Bump when the policy changes in substance, and add a line to the change log. */
const BRAND_POLICY_VERSION = '1.0';

const KIT = '/brand/lessoncloud-brand-kit.zip';

type Logo = { name: string; file: string; on: 'light' | 'dark'; use: string; png?: string };

const LOGOS: Logo[] = [
  { name: 'Icon and name', file: 'lessoncloud-lockup', on: 'light', use: 'The app-icon tile with the name, as in our site header. Light backgrounds.' },
  { name: 'Icon and name, dark', file: 'lessoncloud-lockup-dark', on: 'dark', use: 'The same lockup with a white name, for dark backgrounds.' },
  { name: 'Wordmark', file: 'lessoncloud-wordmark', on: 'light', use: 'The default. Websites, documents and slides on light backgrounds.' },
  { name: 'Wordmark, dark', file: 'lessoncloud-wordmark-dark', on: 'dark', use: 'Dark backgrounds and dark-mode screens.' },
  { name: 'Wordmark, black', file: 'lessoncloud-wordmark-black', on: 'light', use: 'One-colour print, stamps and fax-style documents.' },
  { name: 'Wordmark, white', file: 'lessoncloud-wordmark-white', on: 'dark', use: 'One colour on photos or brand-coloured backgrounds.' },
  { name: 'Mark', file: 'lessoncloud-mark', on: 'light', use: 'Where the name is already nearby: avatars, favicons, stickers.' },
  { name: 'Mark, dark', file: 'lessoncloud-mark-dark', on: 'dark', use: 'The mark on dark backgrounds.' },
  { name: 'Mark, black', file: 'lessoncloud-mark-black', on: 'light', use: 'One-colour mark on light backgrounds.' },
  { name: 'Mark, white', file: 'lessoncloud-mark-white', on: 'dark', use: 'One-colour mark on dark backgrounds.' },
  { name: 'App icon', file: 'lessoncloud-icon', on: 'light', use: 'App stores, home screens and social profiles.', png: '/logo/lessoncloud-icon-1024.png' },
  { name: 'App icon, dark', file: 'lessoncloud-icon-dark', on: 'dark', use: 'App icon for dark surroundings.', png: '/logo/lessoncloud-icon-dark-1024.png' },
];

type Swatch = { name: string; hex: string; role: string; ink?: 'light' | 'dark' };

const PRIMARY: Swatch[] = [
  { name: 'Indigo', hex: '#4338CA', role: 'Primary actions, links, focus and highlights', ink: 'light' },
  { name: 'Indigo deep', hex: '#3730A3', role: 'Hover and pressed states, codes', ink: 'light' },
  { name: 'Indigo light', hex: '#6366F1', role: 'Gradients and illustrations', ink: 'light' },
  { name: 'Night navy', hex: '#161B2E', role: 'Text and dark surfaces', ink: 'light' },
];
const LOGO_COLOURS: Swatch[] = [
  { name: 'Planet blue', hex: '#2563EB', role: 'The planet in the logo', ink: 'light' },
  { name: 'Moon orange', hex: '#F97316', role: 'The moon in the logo; a rare spark in the interface', ink: 'dark' },
  { name: 'Logo ink', hex: '#111827', role: 'The orbit and the name in the logo', ink: 'light' },
];
const NEUTRALS: Swatch[] = [
  { name: 'Paper', hex: '#FFFFFF', role: 'Page background', ink: 'dark' },
  { name: 'Mist', hex: '#F5F5F5', role: 'Raised and quiet surfaces', ink: 'dark' },
  { name: 'Line', hex: '#E5E5E9', role: 'Borders and dividers', ink: 'dark' },
  { name: 'Slate', hex: '#62646D', role: 'Secondary text', ink: 'light' },
];
const SIGNALS: Swatch[] = [
  { name: 'Success', hex: '#257448', role: 'Done, published, approved', ink: 'light' },
  { name: 'Signal green', hex: '#42C366', role: 'Live and online indicators', ink: 'dark' },
  { name: 'Warning', hex: '#806016', role: 'Waiting and pending', ink: 'light' },
  { name: 'Error', hex: '#BD3023', role: 'Failed and destructive actions', ink: 'light' },
];

function Swatches({ items }: { items: Swatch[] }) {
  return (
    <ul className="brand-swatches">
      {items.map((s) => (
        <li key={s.hex}>
          <span className={`brand-chip ${s.ink === 'dark' ? 'on-light' : 'on-dark'}`} style={{ background: s.hex }}>
            {s.hex}
          </span>
          <strong>{s.name}</strong>
          <span>{s.role}</span>
        </li>
      ))}
    </ul>
  );
}

const sections: LegalSection[] = [
  {
    id: 'kit',
    title: 'Brand kit',
    summary: 'Every logo in SVG and PNG, with colours and font links, in one download.',
    body: (
      <>
        <a className="brand-kit" href={KIT} download>
          <Download size={18} aria-hidden />
          <span>
            <strong>Download the LessonCloud brand kit</strong>
            <small>ZIP · SVG and PNG logos, colour values, font links · about 420 KB</small>
          </span>
        </a>
        <p>
          Using the kit means you agree to the <a href="#policy">brand policy</a> below. Please don’t redraw, recolour or
          re-export the logos from screenshots — use these files.
        </p>
      </>
    ),
  },
  {
    id: 'logos',
    title: 'Logos',
    summary: 'A planet with a moon in orbit: a whole lesson world, with the learner’s curiosity circling it.',
    body: (
      <>
        <p>
          The <strong>mark</strong> is the planet and moon. The <strong>wordmark</strong> pairs the mark with the name and is
          the default for documents; the <strong>icon and name</strong> lockup is what our website and apps show. Use the mark on its own only where “LessonCloud” already appears nearby or space is very small.
        </p>
        <ul className="brand-logos">
          {LOGOS.map((logo) => (
            <li key={logo.file}>
              <div className={`brand-stage ${logo.on}`}>
                <img src={`/logo/${logo.file}.svg`} alt={`LessonCloud ${logo.name.toLowerCase()}`} />
              </div>
              <div className="brand-logo-meta">
                <strong>{logo.name}</strong>
                <span>{logo.use}</span>
                <span className="brand-downloads">
                  <a href={`/logo/${logo.file}.svg`} download>
                    SVG
                  </a>
                  <a href={logo.png ?? `/brand/${logo.file}.png`} download>
                    PNG
                  </a>
                </span>
              </div>
            </li>
          ))}
        </ul>
        <h3>Clear space and size</h3>
        <ul>
          <li>Keep clear space around the logo at least the height of the moon on every side.</li>
          <li>Smallest sizes: the wordmark 96 px (25 mm) wide, the mark 20 px (6 mm) wide.</li>
          <li>Prefer SVG on screens and PDF; use PNG only where SVG isn’t accepted.</li>
        </ul>
      </>
    ),
  },
  {
    id: 'colours',
    title: 'Colours',
    summary: 'Indigo leads, night navy carries the words, and moon orange is a rare spark.',
    body: (
      <>
        <h3>Primary</h3>
        <Swatches items={PRIMARY} />
        <h3>From the logo</h3>
        <Swatches items={LOGO_COLOURS} />
        <h3>Neutrals</h3>
        <Swatches items={NEUTRALS} />
        <h3>Status</h3>
        <Swatches items={SIGNALS} />
        <h3>Using colour</h3>
        <ul>
          <li>Mostly white and neutral, with indigo for what people can act on. One primary button per view.</li>
          <li>Moon orange is for small accents — a badge, a dot, the end of a gradient — never large areas or body text.</li>
          <li>Text must meet WCAG AA contrast: night navy or slate on light surfaces, white on indigo or navy.</li>
          <li>
            The brand gradient runs indigo → indigo light → moon orange (<code>#4338CA → #6366F1 → #F97316</code>), used as a
            thin bar or a soft wash, as at the top of our emails.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: 'type',
    title: 'Typography',
    summary: 'Plus Jakarta Sans for everything people read; JetBrains Mono for codes and figures.',
    body: (
      <>
        <div className="brand-type">
          <div>
            <span className="brand-type-label">Plus Jakarta Sans · 400 · 600 · 700 · 800</span>
            <p className="brand-type-sample jakarta">Learn through exploration.</p>
            <p className="brand-type-body">
              Headings 700–800 with tight letter spacing; body 400 at 15–17 px with relaxed line height; buttons and labels
              600.
            </p>
            <a href="https://fonts.google.com/specimen/Plus+Jakarta+Sans" target="_blank" rel="noreferrer">
              Get Plus Jakarta Sans
            </a>
          </div>
          <div>
            <span className="brand-type-label">JetBrains Mono · 400 · 500</span>
            <p className="brand-type-sample mono">C7XT89 · 2,400 credits</p>
            <p className="brand-type-body">Workshop codes, IDs, numbers in tables and small all-caps labels.</p>
            <a href="https://www.jetbrains.com/lp/mono/" target="_blank" rel="noreferrer">
              Get JetBrains Mono
            </a>
          </div>
        </div>
        <p>
          Both are free under the SIL Open Font Licence. Where they aren’t available (for example in email), fall back to the
          system font: <code>-apple-system, Segoe UI, Roboto, Arial, sans-serif</code>.
        </p>
      </>
    ),
  },
  {
    id: 'themes',
    title: 'Themes',
    summary: 'One calm light theme for the product, and a night theme for 3D stages and dark slides.',
    body: (
      <>
        <div className="brand-themes">
          <div className="brand-theme light">
            <span className="brand-theme-bar" />
            <strong>Light · the default</strong>
            <p>White paper, night-navy text, indigo actions, hairline borders and soft shadows.</p>
            <span className="brand-theme-button">Create a lesson</span>
          </div>
          <div className="brand-theme dark">
            <span className="brand-theme-bar" />
            <strong>Night · 3D and presenting</strong>
            <p>Night-navy surfaces, light text, indigo light for actions and the dark logo.</p>
            <span className="brand-theme-button">Present</span>
          </div>
        </div>
        <ul>
          <li>Corners are rounded: 10 px for controls, 16–20 px for cards and dialogs, full rounds for pills.</li>
          <li>Icons are simple line icons (Lucide), 1.75–2 px stroke, in the colour of the text beside them.</li>
          <li>Imagery shows the subject — the leaf, the circuit, the planet — never stock photos of posed people.</li>
        </ul>
      </>
    ),
  },
  {
    id: 'voice',
    title: 'Name and voice',
    summary: 'Write “LessonCloud” as one word with two capitals, and talk like a helpful colleague.',
    body: (
      <>
        <ul>
          <li>
            Always <strong>LessonCloud</strong> — not “Lesson Cloud”, “Lessoncloud”, “LC” or “LESSONCLOUD” in running text.
          </li>
          <li>
            <strong>Leo</strong> is the learning agent; <strong>Pioneers</strong>, <strong>Academy</strong> and{' '}
            <strong>Discover</strong> are capitalised product names.
          </li>
          <li>Plain, warm and specific. Say what happens (“Your lesson is ready”), not what the system did.</li>
          <li>Teachers lead; LessonCloud helps. Avoid hype, and never promise results we can’t show.</li>
        </ul>
      </>
    ),
  },
  {
    id: 'policy',
    title: 'Brand policy',
    summary:
      'The LessonCloud name and logos belong to MotionWave Studios. You may use them only as this policy allows; anything else needs written permission.',
    body: (
      <>
        <p>
          Version {BRAND_POLICY_VERSION}. This policy forms part of our <a href="/terms">Terms of Service</a>. It applies to
          everyone: teachers, schools, Pioneers, workshop hosts, partners, press and the public.
        </p>
        <h3>1. Ownership</h3>
        <p>
          “LessonCloud”, the LessonCloud logos, the planet-and-moon mark, “Leo” as used for our learning agent, and the look of
          our product (together, the <strong>Brand Assets</strong>) are owned by MotionWave Studios. Nothing on this page or
          in the brand kit transfers ownership or grants a licence beyond what this policy states.
        </p>
        <h3>2. What you may do without asking</h3>
        <ul>
          <li>Refer to LessonCloud by name, accurately, when you write or talk about it.</li>
          <li>Show the unaltered logo next to a lesson, worksheet or slide you made with LessonCloud, or link to it.</li>
          <li>Use the logo in news coverage, reviews, research and teaching about LessonCloud.</li>
          <li>
            As an approved Pioneer or Academy host, use the logo on materials for your own LessonCloud workshops, and name a
            workshop “LessonCloud × <em>your institution</em>”.
          </li>
        </ul>
        <h3>3. What you may not do</h3>
        <ul>
          <li>Change the logos in any way: colour, proportions, rotation, effects, outlines, shadows or added elements.</li>
          <li>Redraw the logo, rebuild it from a screenshot, or combine it with another mark into a new logo.</li>
          <li>
            Use “LessonCloud”, “Leo” or anything confusingly similar in your own product, company, app, domain, social handle
            or course name.
          </li>
          <li>
            Suggest that LessonCloud or MotionWave Studios sponsors, endorses, certifies or partners with you, your product or
            your institution unless we have agreed it in writing.
          </li>
          <li>Present workshop materials or certificates as official LessonCloud accreditation.</li>
          <li>Sell merchandise or paid materials that carry the Brand Assets.</li>
          <li>
            Use the Brand Assets with content that is misleading, unlawful, hateful, unsafe for children, political or
            otherwise against our <a href="/terms">Terms</a>.
          </li>
          <li>Use the logo larger or more prominently than your own name on your own materials.</li>
          <li>Use the Brand Assets in advertising, including search keywords, without written permission.</li>
        </ul>
        <h3>4. Third-party brands</h3>
        <p>
          3D models are provided by Sketchfab and their creators. Credit them as shown on our{' '}
          <a href="/credits">Credits</a> page, and don’t imply that Sketchfab endorses LessonCloud or your work. Other
          companies’ names and logos belong to them.
        </p>
        <h3>5. Asking permission</h3>
        <p>
          For co-branding, partnerships, sponsorship, events, merchandise or anything not covered above, email <Mail subject="Brand permission request" />{' '}
          with what you plan to make, where it will appear and a draft. Permission is given only in writing, for the use
          described, and can be withdrawn.
        </p>
        <h3>6. Enforcement</h3>
        <p>
          We may ask you to change or stop any use of the Brand Assets at any time, and you agree to do so promptly. Misuse may
          lead to the suspension of an account, removal from Pioneers or Academy hosting, and legal action, including under
          India’s Trade Marks Act, 1999. This policy is governed by the law of India.
        </p>
        <h3>7. Changes</h3>
        <p>
          We may update this policy; the version and date at the top of this page show the latest. Continuing to use the
          Brand Assets after a change means you accept it.
        </p>
      </>
    ),
  },
];

export default function BrandPage() {
  return (
    <LegalPage
      kicker="Brand"
      title="LessonCloud brand"
      intro={
        <p>
          Logos, colours, typefaces and themes for anyone writing about LessonCloud, presenting it or running a workshop — and
          the policy that says how they may be used.
        </p>
      }
      updated="28 December 2026"
      version={BRAND_POLICY_VERSION}
      glance={[
        <>Download the logos from the <a href="#kit">brand kit</a>; never redraw or recolour them.</>,
        <>Indigo <code>#4338CA</code> leads; night navy <code>#161B2E</code> for text; moon orange only as a spark.</>,
        <>Plus Jakarta Sans for words, JetBrains Mono for codes and figures.</>,
        <>Write <strong>LessonCloud</strong> as one word with two capitals.</>,
        <>No endorsement, co-branding or merchandise without written permission — see the <a href="#policy">brand policy</a>.</>,
      ]}
      sections={sections}
      related={[
        { href: '/terms', label: 'Terms of Service' },
        { href: '/privacy', label: 'Privacy Policy' },
        { href: '/credits', label: 'Credits' },
      ]}
    />
  );
}
