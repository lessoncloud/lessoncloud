import Link from 'next/link';
import { LegalPage, Mail, type LegalSection } from '../../components/legal/legal-page';
import { TERMS_UPDATED, TERMS_VERSION } from '../../lib/legal';

// Versions live in lib/legal.ts: bumping it makes sign-up and sign-in ask everyone to accept again.
const VERSION = TERMS_VERSION;
const UPDATED = TERMS_UPDATED;

export const metadata = {
  title: 'Privacy Policy · LessonCloud',
  description:
    'How LessonCloud collects, uses, shares and protects personal data, and the rights you have under India’s Digital Personal Data Protection Act, 2023.',
};

const sections: LegalSection[] = [
  {
    id: 'about',
    title: 'About this policy',
    summary: 'This explains what personal data LessonCloud uses, why, and the choices and rights you have.',
    body: (
      <>
        <p>
          LessonCloud is developed and operated by MotionWave Studios (“LessonCloud”, “we”, “us”). This policy covers
          lessoncloud.app, the LessonCloud Academy at academy.lessoncloud.app, and our lesson player, 3D, VR and AR
          viewers (the “service”). It should be read with our <Link href="/terms">Terms of Service</Link>.
        </p>
        <p>
          For personal data you give us directly, we act as the <strong>Data Fiduciary</strong> under India’s Digital
          Personal Data Protection Act, 2023 (the “DPDP Act”). When a school, college, university or other
          institution uses LessonCloud for its staff and students, the institution decides how its members use the
          service, and we process that data to provide the service to it.
        </p>
      </>
    ),
  },
  {
    id: 'collect',
    title: 'What we collect',
    summary: 'Only what we need to run LessonCloud: your account, your teaching work, and basic technical records.',
    body: (
      <table className="legal-table">
        <thead>
          <tr>
            <th>Kind of data</th>
            <th>Examples</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Account</td>
            <td>
              Name, email address, password (stored only as a secure hash), and your Google account’s name, email and
              picture if you sign in with Google.
            </td>
          </tr>
          <tr>
            <td>Students under 18</td>
            <td>
              Your age group, and your parent’s or guardian’s name, email address, relationship to you, and whether and
              when they agreed. If your institution invited you, who there confirmed that consent was given.
            </td>
          </tr>
          <tr>
            <td>Workspace</td>
            <td>The workspaces and teams you belong to, your role in each, and invitations.</td>
          </tr>
          <tr>
            <td>Teaching profile (optional)</td>
            <td>
              Your institution type, role, country, city, school or college, boards or curricula, subjects, classes or
              years and typical class size, if you choose to fill it in, for example for the Pioneers programme.
            </td>
          </tr>
          <tr>
            <td>Academy workshops</td>
            <td>We store your enrolment, responses, progress and certificate. Hosts can view and export names, attendance times, step counts and completion status, and confirm completion. They cannot read your responses. Anyone with your certificate link can see your name, workshop and completion date.</td>
          </tr>
          <tr>
            <td>Your content</td>
            <td>
              Lessons, plans, slides, notes, scenes, simulations, uploaded files and 3D models, and the prompts you
              write for AI features.
            </td>
          </tr>
          <tr>
            <td>Learning activity</td>
            <td>Lessons a student opens, answers and progress, and Academy course progress and certificates.</td>
          </tr>
          <tr>
            <td>Plans and credits</td>
            <td>
              Your plan, plan requests, and a record of tokens granted, used, refilled and refunded. We don’t store
              card numbers.
            </td>
          </tr>
          <tr>
            <td>Feedback and support</td>
            <td>Messages, ratings, feedback and content reports you send us, and our replies.</td>
          </tr>
          <tr>
            <td>Connected accounts</td>
            <td>If you connect Sketchfab, a sign-in token that lets us search and download models for you.</td>
          </tr>
          <tr>
            <td>Product activity</td>
            <td>
              On Home, Pricing, Pioneers and Contact we count page arrivals by page, referral category,
              marketing channel, browser family and device type. These daily totals use no tracking cookies
              or visitor IDs. Your browser skips this measurement when Do Not Track or Global Privacy Control is on.
              We count signup attempts without recording names or email addresses in those counts.
              We use existing service records to measure lesson creation, file processing and AI reliability.
              Teachers can choose to share feature use and estimated active time in Settings under Privacy &amp; security.
              This choice applies to the current account and browser. You can turn it off there at any time.
              Administrators can see account activity to investigate problems. Optional activity records contain
              no prompts or file contents. We keep those records for up to 90 days and daily counts for 12 months.
            </td>
          </tr>
          <tr>
            <td>Technical and security</td>
            <td>
              IP address, browser and device type, sign-in times, error logs, and records of important actions (such
              as changing roles or publishing), kept to secure the service and investigate problems.
            </td>
          </tr>
        </tbody>
      </table>
    ),
  },
  {
    id: 'use',
    title: 'How we use it',
    summary: 'To provide and secure LessonCloud. Never to sell your data or show you advertising.',
    body: (
      <>
        <ul>
          <li>to create and run your account, workspaces, lessons and the Academy;</li>
          <li>to answer AI requests you make (see the next section);</li>
          <li>to keep track of tokens, refills, refunds and plans;</li>
          <li>to keep the service secure, prevent abuse and fix problems;</li>
          <li>
            to send you service emails, such as sign-in codes, invitations, publishing reminders and important
            changes;
          </li>
          <li>
            to send you our newsletter, only if you ask for it. It is for people aged 18 or older, and you
            can stop it at any time in your account, under Settings &gt; Notifications, or by writing to us. We count how often its links are opened, not who opens them;
          </li>
          <li>to answer support questions and feedback, and to improve LessonCloud;</li>
          <li>to meet our legal obligations.</li>
        </ul>
        <p>
          <strong>Research.</strong> We use teaching-profile answers for research about how educators teach (for
          example, combined statistics by country, board or class size) only if you opt in, and you can withdraw that
          choice at any time.
        </p>
        <p>
          We process your data on the basis of your consent, which you give when you create an account or choose a
          feature, and for the legitimate uses the DPDP Act allows, such as providing a service you asked for and
          meeting legal requirements.
        </p>
      </>
    ),
  },
  {
    id: 'ai',
    title: 'AI features',
    summary: 'When you use AI, your request and the material it needs are sent to the AI service that powers LessonCloud.',
    body: (
      <>
        <p>
          AI features in LessonCloud run on an AI service operated for LessonCloud, not inside your browser. When you
          ask for AI help, we send the AI service your prompt and the material it needs to answer, such as the lesson
          you are editing, notes you attach or the scene you are changing. The answer is returned to your account and
          saved with your work.
        </p>
        <ul>
          <li>Please don’t put sensitive personal data (for example a student’s health details) in AI prompts.</li>
          <li>
            We keep a record of AI requests and their size, so we can charge the right number of tokens, refund failed
            work and fix problems.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: 'sharing',
    title: 'Who we share it with',
    summary: 'Service providers who help us run LessonCloud, people you choose to share with, and authorities where the law requires.',
    body: (
      <>
        <p>We don’t sell personal data. We share it only:</p>
        <ul>
          <li>
            <strong>With service providers</strong> who process it on our instructions to run LessonCloud: hosting
            (Railway), our database and file servers, network security and bot protection (Cloudflare), email delivery
            (Microsoft 365), sign-in with Google (Google), and the AI service that powers LessonCloud.
          </li>
          <li>
            <strong>With Sketchfab,</strong> if you connect your Sketchfab account, to search and download models for
            you under Sketchfab’s own privacy policy.
          </li>
          <li>
            <strong>With people you share with.</strong> Your workspace administrators and team members can see work
            shared within the workspace. Lessons you publish to Discover are public, together with your display name.
          </li>
          <li>
            <strong>With your institution,</strong> if you use LessonCloud through one, as needed to manage its
            workspace.
          </li>
          <li>
            <strong>Where the law requires,</strong> or to protect the safety of students, users or the public, and
            the security of the service.
          </li>
          <li>
            <strong>If the service changes hands,</strong> as part of a reorganisation or sale, under the same
            protections, and we will tell you.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: 'cookies',
    title: 'Cookies and browser storage',
    summary: 'We use only the cookies needed to keep you signed in. No advertising or cross-site tracking cookies.',
    body: (
      <>
        <ul>
          <li>
            <strong>Sign-in cookies</strong> (<code>vs_access</code> and <code>vs_refresh</code>) keep you signed in
            across lessoncloud.app, the Academy and our admin site. They are essential, and the service doesn’t work
            without them.
          </li>
          <li>
            <strong>Browser storage</strong> keeps a copy of basic account details (such as your name, workspace and
            Pioneer status) so pages open quickly, and the 3D models you open so they load faster next time. Both are cleared when
            you sign out, and you can clear the models at any time in Settings &gt; Your Data. It also keeps settings
            such as your last-used options.
          </li>
          <li>
            <strong>Campaign links</strong> can save a campaign code in this tab for 24 hours. If you
            register as a teacher, the tab can then use a signed receipt for 24 hours to count your first
            saved lesson. We check the receipt against your signed-in account. The campaign report keeps
            only daily counts, without account IDs. Closing the tab ends this attribution. Do Not Track
            and Global Privacy Control disable it.
          </li>
          <li>
            <strong>Bot protection</strong> by Cloudflare Turnstile may run on sign-in and sign-up forms to stop
            automated abuse.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: 'children',
    title: 'Children and students',
    summary: 'Under-18s use LessonCloud only with consent from a parent, guardian or their school. We never track or target them.',
    body: (
      <>
        <ul>
          <li>You must be at least 13 to create your own account.</li>
          <li>
            Under the DPDP Act, anyone under 18 is a child. We process a child’s personal data only with the verifiable
            consent of a parent or lawful guardian, or through their school, college or teacher, which is responsible
            for obtaining that consent.
          </li>
          <li>
            When a student aged 13 to 17 creates an account, we email the parent or guardian they name. The account stays
            closed until that person agrees. They can withdraw their consent at any time with the link in our email; the
            account then closes, and they can ask us to delete its data.
          </li>
          <li>
            We don’t track children’s behaviour across sites, show them targeted advertising, or use their data in ways
            likely to harm their well-being.
          </li>
          <li>
            If you believe we hold a child’s data without the right consent, write to{' '}
            <Mail subject="Child data" /> and we will act promptly, including deleting it.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: 'keep',
    title: 'How long we keep it',
    summary: 'For as long as your account is open, then deleted, except what the law requires us to keep.',
    body: (
      <>
        <ul>
          <li>Account and content: while your account is open. You can delete lessons and files at any time.</li>
          <li>
            When you close your account, we delete or anonymise your personal data within 90 days, except lessons
            others have lawfully copied under a licence you chose, and records we must keep by law (for example
            payment records).
          </li>
          <li>Security logs: for a limited period, usually no longer than one year.</li>
          <li>Backups: overwritten on a rolling basis.</li>
        </ul>
      </>
    ),
  },
  {
    id: 'security',
    title: 'How we protect it',
    summary: 'Encryption in transit, hashed passwords, signed access between our systems and limited staff access.',
    body: (
      <p>
        We use reasonable security safeguards, including encrypted connections (HTTPS), hashed passwords, signed and
        restricted connections between our application and database, two-step sign-in for our admin staff, and access
        limited to people who need it. No system is perfectly secure. If a personal data breach affects you, we will
        tell you and the Data Protection Board of India as the law requires.
      </p>
    ),
  },
  {
    id: 'rights',
    title: 'Your rights',
    summary: 'You can see, correct and delete your data, withdraw consent, nominate someone, and complain.',
    body: (
      <>
        <p>Under the DPDP Act you have the right to:</p>
        <ul>
          <li>get a summary of the personal data we process about you and who we have shared it with;</li>
          <li>have inaccurate or incomplete data corrected and updated;</li>
          <li>have your data erased when it is no longer needed, or when you withdraw consent;</li>
          <li>withdraw consent at any time, as easily as you gave it (this doesn’t affect what was done before);</li>
          <li>have your grievances addressed by us;</li>
          <li>nominate another person to exercise your rights if you die or become unable to.</li>
        </ul>
        <p>
          Most of your details can be changed in your profile and settings. For anything else, write to{' '}
          <Mail subject="Privacy request" />. We may need to confirm your identity first, and will reply within 30
          days. If you aren’t satisfied with our answer, you can complain to the Data Protection Board of India.
        </p>
        <p>
          If you live outside India, you may have similar or additional rights under your local law, and we will
          honour them.
        </p>
      </>
    ),
  },
  {
    id: 'international',
    title: 'Where data is processed',
    summary: 'Some of our providers process data outside India, under the protections described here.',
    body: (
      <p>
        Our hosting, email, sign-in and security providers may process data in India and in other countries. Where data
        is transferred outside India, we do so as the DPDP Act allows, and we expect our providers to protect it to the
        standard described in this policy.
      </p>
    ),
  },
  {
    id: 'changes',
    title: 'Changes to this policy',
    summary: 'We will tell you before important changes take effect.',
    body: (
      <>
        <p>
          We may update this policy as LessonCloud or the law changes. For important changes we will tell you in the
          app or by email before they take effect, and ask for your consent again where the law requires.
        </p>
        <h3>Change log</h3>
        <ul>
          <li>Version 1.3, 2 January 2027. Our hosting provider is now Railway. Your browser can keep the 3D models you open.</li>
          <li>Version 1.3, 1 January 2027. Added campaign attribution, anonymous arrival counts, optional teacher activity sharing and retention periods.</li>
          <li>Version 1.3, 1 January 2027. Added the optional newsletter.</li>
          <li>
            Version 1.2, 31 December 2026. Explained how a parent or guardian gives and withdraws consent, and what we
            keep about it.
          </li>
          <li>Version 1.1, 28 December 2026. Added Academy workshop hosting, participation and certificates.</li>
          <li>Version 1.0, 27 December 2026: first published.</li>
        </ul>
      </>
    ),
  },
  {
    id: 'contact',
    title: 'Contact and grievances',
    summary: 'Questions, requests and complaints go to support@lessoncloud.app.',
    body: (
      <p>
        For privacy questions, requests to exercise your rights, and grievances, contact our grievance officer at{' '}
        <Mail subject="Privacy grievance" />. Please say which account the request is about.
      </p>
    ),
  },
];

export default function PrivacyPage() {
  return (
    <LegalPage
      kicker="Legal"
      title="Privacy Policy"
      intro={
        <p>
          How LessonCloud handles personal data, in plain words. Each section starts with a short summary; the text
          beneath it is what applies.
        </p>
      }
      updated={UPDATED}
      version={VERSION}
      glance={[
        <>
          We collect <strong>only what LessonCloud needs</strong>: your account, your teaching work and basic technical
          records.
        </>,
        <>
          We <strong>never sell</strong> personal data or show advertising.
        </>,
        <>
          AI requests send your prompt and the material it needs to <strong>the AI service that powers LessonCloud</strong>.
        </>,
        <>
          Under-18s use LessonCloud <strong>only with consent</strong> from a parent, guardian or their school.
        </>,
        <>
          You can <strong>see, correct and delete</strong> your data. Write to <Mail />.
        </>,
      ]}
      sections={sections}
      related={[
        { href: '/terms', label: 'Terms of Service' },
        { href: '/credits', label: 'Credits and acknowledgements' },
      ]}
    />
  );
}
