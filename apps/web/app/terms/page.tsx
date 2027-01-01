import Link from 'next/link';
import { LegalPage, Mail, type LegalSection } from '../../components/legal/legal-page';
import { TERMS_UPDATED, TERMS_VERSION } from '../../lib/legal';
import { FREE_REFILL_MONTHLY_CAP, PLANS, REFILL_HOLD_DAYS } from '../../lib/free-credits';
import {
  PASSPORT_REWARD,
  PIONEER_FLAG_DAYS,
  PIONEER_PLUS_DAYS,
  PIONEER_REMOVE_DAYS,
  PIONEER_WELCOME,
  WORKSHOP_REWARD,
} from '../../lib/pioneers';

// Versions live in lib/legal.ts: bumping it makes sign-up and sign-in ask everyone to accept again.
const VERSION = TERMS_VERSION;
const UPDATED = TERMS_UPDATED;

const n = (value: number) => value.toLocaleString('en-IN');

export const metadata = {
  title: 'Terms of Service · LessonCloud',
  description:
    'The terms for using LessonCloud: accounts, plans and credits, AI features, your content, Sketchfab models, safety and your rights.',
};

const sections: LegalSection[] = [
  {
    id: 'about',
    title: 'About these terms',
    summary: 'By using LessonCloud you agree to these terms. If you use it for a school or college, you also confirm you may agree for it.',
    body: (
      <>
        <p>
          These Terms of Service (the “terms”) are an agreement between you and <strong>LessonCloud</strong>, which
          is developed and operated by MotionWave Studios (“LessonCloud”, “we”, “us”). They cover lessoncloud.app,
          the LessonCloud Academy at academy.lessoncloud.app, the lesson player, Discover, our 3D, VR and AR viewers,
          and any related service we offer (together, the “service”).
        </p>
        <p>
          Please read them with our <Link href="/privacy">Privacy Policy</Link>, which explains how we handle personal
          data. If you don’t agree with these terms, please don’t use the service.
        </p>
        <p>
          If you accept these terms for a school, college, university, coaching centre or other organisation (an
          “institution”), you confirm that you have authority to bind it, and “you” includes that institution.
        </p>
      </>
    ),
  },
  {
    id: 'who',
    title: 'Who can use LessonCloud',
    summary: 'You must be at least 13. Anyone under 18 needs a parent, guardian or their school to agree on their behalf.',
    body: (
      <>
        <p>
          LessonCloud is made for teachers, lecturers, tutors, teacher trainees, institutions and the students they
          teach, in schools, colleges and universities.
        </p>
        <ul>
          <li>
            <strong>Minimum age.</strong> You must be at least <strong>13 years old</strong> to create your own
            account.
          </li>
          <li>
            <strong>Under 18.</strong> If you are under 18 (or under the age of majority where you live), you may use
            LessonCloud only with the consent of a parent or lawful guardian, or through your school, college or
            teacher, who confirms that consent has been given. If you create your own account, we email your parent or
            guardian, and the account stays closed until they agree. They can withdraw their consent at any time. Students can also study a lesson shared by their
            teacher through a link or lesson code.
          </li>
          <li>
            <strong>Institutions.</strong> An institution or teacher that adds students, or asks them to use
            LessonCloud, is responsible for having any consent the law requires for those students.
          </li>
        </ul>
        <p>You may not use LessonCloud if we have previously closed your account for breaking these terms.</p>
      </>
    ),
  },
  {
    id: 'accounts',
    title: 'Your account and workspace',
    summary: 'Keep your sign-in safe and your details accurate. You are responsible for what happens in your account.',
    body: (
      <>
        <p>
          You can sign up with an email address (confirmed with a one-time code) or with Google. Each account belongs
          to one or more workspaces; a workspace may be your own or an institution’s.
        </p>
        <ul>
          <li>Give accurate information and keep it up to date.</li>
          <li>Keep your password and sign-in codes private. Don’t share an account between people.</li>
          <li>
            Tell us straight away at <Mail subject="Account security" /> if you think someone else has used your
            account.
          </li>
          <li>
            Workspace administrators can manage members, roles and the workspace’s content, and can see work shared
            within it.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: 'plans',
    title: 'Plans, tokens and credits',
    summary: 'Tokens pay for AI work. They have no cash value, renew monthly and don’t carry over. Paid plans are activated by our team.',
    body: (
      <>
        <p>
          AI features use <strong>LessonCloud tokens</strong> (also called credits; one token is one credit). Each plan
          includes a monthly allowance:
        </p>
        <table className="legal-table">
          <thead>
            <tr>
              <th>Plan</th>
              <th>Price</th>
              <th>Tokens each month</th>
            </tr>
          </thead>
          <tbody>
            {Object.values(PLANS).map((plan) => (
              <tr key={plan.name}>
                <td>
                  {plan.name}
                  {plan.teams ? ' (includes teaching Teams)' : ''}
                </td>
                <td>{plan.usd ? `US$${plan.usd} a month` : 'Free'}</td>
                <td>{n(plan.tokens)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <ul>
          <li>
            <strong>Activation.</strong> Paid plans are activated by our team after you request one on the{' '}
            <Link href="/pricing">pricing page</Link>. A request never charges you; we agree payment with you before
            activating. Prices may be shown in, and converted from, US dollars, and may include or exclude taxes as
            stated when you buy.
          </li>
          <li>
            <strong>Monthly allowance.</strong> Your balance is topped up to your plan’s allowance at the start of each
            month. Unused tokens don’t carry over or stack.
          </li>
          <li>
            <strong>No cash value.</strong> Tokens and credits are a measure of service use. They are not money, can’t
            be sold, transferred or exchanged for cash, and end when your account closes.
          </li>
          <li>
            <strong>How tokens are used.</strong> Some AI work has a fixed price; other work is charged by the size of
            each AI answer. The <Link href="/pricing">pricing page</Link> shows typical costs. If background work fails
            or stops without finishing, the tokens it used are refunded automatically.
          </li>
          <li>
            <strong>Changes and cancellation.</strong> We will give at least 30 days’ notice before raising the price
            of a plan you have. You can ask to change or cancel a paid plan at any time; it then ends at the close of
            the period you have paid for. Fees already paid are not refundable except where the law requires, or
            where we end the service without cause.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: 'refill',
    title: 'Publish & Refill',
    summary: `Share a lesson publicly on Discover and the tokens it used come back to you after ${REFILL_HOLD_DAYS} days, while it stays public.`,
    body: (
      <>
        <ul>
          <li>
            When a lesson you created is public on Discover (after any review), the tokens its AI work used are
            refilled to you after a holding period of <strong>{REFILL_HOLD_DAYS} days</strong>.
          </li>
          <li>
            If you move the lesson off Discover (to private, students only, institution or link sharing), a pending
            refill is cancelled and a refill already given is taken back. If your balance can’t cover it, the
            difference is recorded as owed and settled from your later refills.
          </li>
          <li>
            Free accounts can receive up to <strong>{n(FREE_REFILL_MONTHLY_CAP)}</strong> refilled tokens a month.
          </li>
          <li>
            Refills reward genuine, useful lessons. We may withhold or reverse refills for lessons that are copied,
            low-effort, misleading, against these terms, or published and withdrawn repeatedly to gain tokens.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: 'pioneers',
    title: 'LessonCloud Pioneers',
    summary: 'A programme for early educators who help shape LessonCloud. Membership is by our approval, and its benefits can change.',
    body: (
      <>
        <ul>
          <li>
            To apply, complete the basics of your teaching profile and have at least one lesson public on Discover.
            We approve applications at our discretion and may decline without giving reasons.
          </li>
          <li>
            Approved Pioneers receive a Pioneer number and, once only, {n(PIONEER_WELCOME)} welcome tokens; members on
            the Free plan also receive the Plus plan for {PIONEER_PLUS_DAYS} days, once. Completing your teaching
            profile earns {n(PASSPORT_REWARD)} tokens, once.
          </li>
          <li>
            Approved Pioneers can host Academy workshops. The host earns {n(WORKSHOP_REWARD)} credits once per workshop when the first attendee completes Day 2 online or the host confirms their completion. Hosts must confirm only genuine participation and keep attendance records private.
          </li>
          <li>
            Pioneers agree to share honest feedback. Members inactive for {PIONEER_FLAG_DAYS} days are reminded, and
            membership ends if there is still no activity {PIONEER_REMOVE_DAYS} days later.
          </li>
          <li>
            We may change, pause or end the programme or its benefits. Tokens already granted stay in your balance
            under these terms.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: 'ai',
    title: 'AI features',
    summary: 'AI drafts can be wrong. Check everything before you teach it: you stay responsible for what you teach.',
    body: (
      <>
        <p>
          LessonCloud uses artificial intelligence to draft lesson plans, slides, quizzes, notes, labels for 3D models,
          translations and interactive 3D scenes and simulations (“AI output”).
        </p>
        <ul>
          <li>
            <strong>Check before you teach.</strong> AI output can contain mistakes, out-of-date or incomplete
            information, or content unsuitable for your class. Review and edit it before using it with students. It
            is not professional, medical, legal or safety advice.
          </li>
          <li>
            <strong>What we send to the AI.</strong> To answer a request, your prompt and the materials you attach or
            select (for example your notes or the lesson being edited) are processed by the AI service that powers
            LessonCloud. See the <Link href="/privacy#ai">Privacy Policy</Link>.
          </li>
          <li>
            <strong>Your rights in AI output.</strong> As between you and us, AI output created for you belongs to you
            under section 9, to the extent the law allows. Similar requests from other people may produce similar
            output, which isn’t exclusive to you.
          </li>
          <li>
            <strong>Use responsibly.</strong> Don’t use AI features to create content that breaks section 11, or try
            to make them reveal their instructions or misbehave.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: 'content',
    title: 'Your content',
    summary: 'You own what you create. You give us the permission we need to host and show it, and you choose who can see it.',
    body: (
      <>
        <p>
          “Your content” means the lessons, plans, slides, notes, scenes, simulations, labels, files, 3D models,
          comments and feedback you create, upload or share on LessonCloud.
        </p>
        <ul>
          <li>
            <strong>You keep ownership.</strong> We don’t claim ownership of your content.
          </li>
          <li>
            <strong>Permission you give us.</strong> You give LessonCloud a worldwide, non-exclusive, royalty-free
            licence to host, store, copy, process, display, adapt (for example to fit a screen, a headset or a
            language you choose) and share your content, only as needed to run, secure and improve the service and to
            show it to the people you share it with. This licence ends when you delete the content, except for copies
            others have already lawfully made under a licence you chose, and backups kept for a limited time.
          </li>
          <li>
            <strong>Lessons start private.</strong> You decide who can see each lesson: only you, your students, your
            institution, anyone with the link, or everyone on Discover.
          </li>
          <li>
            <strong>Licences for public lessons.</strong> When you publish to Discover you choose a licence for your
            original material: All Rights Reserved (others may view it), Creative Commons Attribution 4.0 (CC BY), or
            Attribution-ShareAlike 4.0 (CC BY-SA). Third-party material in the lesson keeps its own licence.
          </li>
          <li>
            <strong>Your promises.</strong> You confirm you have the rights to the content you upload and share,
            including any images, documents and 3D models, and that it doesn’t break the law or anyone’s rights.
          </li>
          <li>
            <strong>Review and removal.</strong> We may review content published to Discover, and may decline, limit or
            remove content that breaks these terms or the law, or that we reasonably consider unsuitable for
            classrooms.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: 'third-party',
    title: '3D models from Sketchfab and other sources',
    summary: 'Models from Sketchfab belong to their creators and keep their own licences. Credit is shown with each model; please respect it.',
    body: (
      <>
        <p>
          LessonCloud lets you find and bring in downloadable 3D models from <strong>Sketchfab</strong>, using your
          own Sketchfab account, along with models in our library and models you upload. We are grateful to Sketchfab
          and its creators for making this possible; see <Link href="/credits">Credits and acknowledgements</Link>.
        </p>
        <ul>
          <li>
            Each Sketchfab model stays the work of its creator and is provided under the licence chosen by that
            creator, usually a Creative Commons licence. LessonCloud keeps the creator’s name, the licence and a link
            to the source with the model, and shows them where the model is used.
          </li>
          <li>
            You must follow each model’s licence. In particular, models marked <strong>NonCommercial</strong> (NC) may
            not be used commercially, and models marked <strong>NoDerivatives</strong> (ND) may not be shared in a
            changed form. Don’t remove or hide a model’s credit.
          </li>
          <li>
            Your use of Sketchfab is also subject to Sketchfab’s own terms. Sketchfab is a trademark of its owner.
            LessonCloud is not affiliated with, sponsored by or endorsed by Sketchfab.
          </li>
          <li>
            Creators and rights holders can ask us to correct a credit or remove a model at <Mail subject="Model credit or removal" />.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: 'ours',
    title: 'Our service and intellectual property',
    summary: 'LessonCloud itself (the software, design and brand) belongs to us. You may use it as these terms allow.',
    body: (
      <>
        <p>
          The service, including its software, design, artwork, Academy courses, templates, library models we provide
          and the LessonCloud name and logo, belongs to LessonCloud or its licensors. We give you a personal,
          non-exclusive, non-transferable right to use the service under these terms. Open-source parts are used under
          their own licences, listed on the <Link href="/credits">Credits</Link> page.
        </p>
        <p>
          If you send us feedback or ideas, we may use them freely without owing you anything; Pioneers agree to this
          as part of the programme.
        </p>
      </>
    ),
  },
  {
    id: 'use',
    title: 'Acceptable use',
    summary: 'Use LessonCloud to teach and learn. Keep it safe, lawful and suitable for classrooms.',
    body: (
      <>
        <p>You agree not to use LessonCloud to:</p>
        <ul>
          <li>break the law, or infringe anyone’s copyright, trademark, privacy or other rights;</li>
          <li>
            share content that is sexual, hateful, harassing, violent, extremist, or that endangers or exploits
            children, or that is otherwise unsuitable for an educational setting;
          </li>
          <li>bully, threaten or impersonate anyone, or mislead students with content you know to be false;</li>
          <li>collect other people’s personal data without permission, especially students’ data;</li>
          <li>
            upload malware, probe or break our security, overload the service, or get around limits, credit metering
            or access controls;
          </li>
          <li>scrape, copy in bulk or resell the service or its content, or use it to build a competing product;</li>
          <li>misuse Publish & Refill, referrals or programme benefits, for example with duplicate accounts.</li>
        </ul>
        <p>
          To report content that breaks these rules, use Report on its page. For anything else, write to{' '}
          <Mail subject="Report content" />.
        </p>
      </>
    ),
  },
  {
    id: 'safety',
    title: 'VR, AR and 3D safety',
    summary: 'Use headsets and phone AR in a clear, safe space, with breaks, and supervise younger students.',
    body: (
      <>
        <ul>
          <li>
            Follow the safety guidance of your headset, phone or viewer maker, including any age guidance they give.
          </li>
          <li>Clear the space around the user, and stay seated or still in VR unless the area is safe to move in.</li>
          <li>Take regular breaks. Stop at once if anyone feels dizzy, sick, has eye strain or discomfort.</li>
          <li>Teachers should supervise students using VR or AR, especially younger students.</li>
          <li>Simulations simplify the real world. Don’t rely on them for real-world safety decisions.</li>
        </ul>
      </>
    ),
  },
  {
    id: 'academy',
    title: 'LessonCloud Academy',
    summary: 'Academy courses and certificates show what you completed with us. They are not formal qualifications.',
    body: (
      <p>
        LessonCloud Academy offers guides, courses and workshops on teaching with LessonCloud. Certificates and badges
        confirm that you completed Academy activities; they are not accredited qualifications and don’t imply
        endorsement by any education authority. We may revoke a certificate obtained by misuse.
      </p>
    ),
  },
  {
    id: 'privacy',
    title: 'Privacy',
    summary: 'We handle personal data as described in the Privacy Policy, under India’s data protection law.',
    body: (
      <p>
        Our <Link href="/privacy">Privacy Policy</Link> explains what personal data we collect, why, who we share it
        with and the rights you have, including under India’s Digital Personal Data Protection Act, 2023. Teachers and
        institutions that add students’ personal data must have the right to do so and must use it only for teaching.
      </p>
    ),
  },
  {
    id: 'changes-service',
    title: 'Availability and changes to the service',
    summary: 'We work hard to keep LessonCloud running, but it may sometimes be unavailable, and features may change.',
    body: (
      <p>
        We may update, change or stop features, and the service may be unavailable at times, for example during
        maintenance or when a provider we rely on has an outage. We will try to give notice of significant changes
        that affect you. Keep your own copies of anything important; you can download lessons and models where the
        service offers it.
      </p>
    ),
  },
  {
    id: 'ending',
    title: 'Ending your use',
    summary: 'You can close your account at any time. We may suspend or close accounts that break these terms.',
    body: (
      <>
        <p>
          You can stop using LessonCloud and ask us to close your account at any time by writing to{' '}
          <Mail subject="Close my account" />. We may suspend or close your account, or remove content, if you
          seriously or repeatedly break these terms, if the law requires it, or to protect students, other users or
          the service. Where reasonable, we will tell you why and give you a chance to respond.
        </p>
        <p>
          When an account closes, its tokens and programme benefits end. Sections that by their nature should continue
          (such as 9, 10, 18 and 19) continue to apply.
        </p>
      </>
    ),
  },
  {
    id: 'disclaimers',
    title: 'Disclaimers',
    summary: 'We provide LessonCloud “as is”. We can’t promise it will always be error-free or suit every purpose.',
    body: (
      <p>
        To the extent the law allows, the service, AI output, simulations, library models and content shared by other
        users are provided “as is” and “as available”, without warranties of any kind, express or implied, including
        accuracy, fitness for a particular purpose and non-infringement. Content shared by other users is their
        responsibility, not ours. Nothing in these terms limits any guarantee or right that the law says can’t be
        excluded.
      </p>
    ),
  },
  {
    id: 'liability',
    title: 'Limits of liability',
    summary: 'If something goes wrong, our liability is limited, except where the law doesn’t allow a limit.',
    body: (
      <>
        <p>To the extent the law allows:</p>
        <ul>
          <li>
            we are not liable for indirect or consequential losses, or for loss of data, profits, goodwill or
            opportunity; and
          </li>
          <li>
            our total liability for all claims relating to the service is limited to the greater of the fees you paid
            us in the 12 months before the claim and US$50 (or the equivalent in your currency).
          </li>
        </ul>
        <p>
          These limits don’t apply to liability that can’t be limited by law, such as for fraud, or for death or
          personal injury caused by negligence, and they don’t take away your rights as a consumer under the Consumer
          Protection Act, 2019 or the consumer law of the country where you live.
        </p>
        <p>
          You agree to compensate us for reasonable losses caused by your content or your serious breach of these
          terms, to the extent the law allows.
        </p>
      </>
    ),
  },
  {
    id: 'law',
    title: 'Governing law and disputes',
    summary: 'These terms are governed by the laws of India. Please contact us first; most problems are solved that way.',
    body: (
      <>
        <p>
          These terms are governed by the laws of India. If you have a concern, please write to{' '}
          <Mail subject="Complaint" /> first and give us 30 days to resolve it. If we can’t, disputes will be decided by
          the competent courts in India.
        </p>
        <p>
          If you live outside India, you keep any protection given to you by the mandatory consumer laws of your
          country, and you may also bring a claim in your local courts where those laws allow.
        </p>
      </>
    ),
  },
  {
    id: 'changes',
    title: 'Changes to these terms',
    summary: 'If we change these terms in an important way, we will tell you at least 30 days before the change applies.',
    body: (
      <>
        <p>
          We may update these terms as LessonCloud changes or the law requires. For important changes we will notify
          you in the app or by email at least 30 days before they take effect. Continuing to use the service after
          that means you accept the new terms; if you don’t, you can close your account. The version and date at the
          top of this page show the current terms.
        </p>
        <h3>Change log</h3>
        <ul>
          <li>Version 1.3, 1 January 2027. The Privacy Policy now describes campaign attribution, anonymous arrival counts and optional teacher activity sharing.</li>
          <li>Version 1.3, 1 January 2027. No change to these terms; the Privacy Policy now covers the optional newsletter.</li>
          <li>Version 1.2, 31 December 2026. Explained how a parent or guardian gives consent for a student under 18.</li>
          <li>Version 1.1, 28 December 2026. Added Academy workshop hosting, participation and certificates.</li>
          <li>Version 1.0, 27 December 2026: first published.</li>
        </ul>
      </>
    ),
  },
  {
    id: 'general',
    title: 'General',
    summary: 'The usual legal housekeeping.',
    body: (
      <p>
        These terms, with the Privacy Policy and any terms you agree for a specific feature or paid plan, are the whole
        agreement between you and us about the service. If any part is found unenforceable, the rest stays in effect.
        If we don’t enforce a right straight away, we don’t give it up. You may not transfer these terms without our
        consent; we may transfer them as part of a reorganisation or sale of the service, and will tell you if we do.
        Neither of us is responsible for delays caused by events beyond reasonable control.
      </p>
    ),
  },
];

export default function TermsPage() {
  return (
    <LegalPage
      kicker="Legal"
      title="Terms of Service"
      intro={
        <p>
          The rules for using LessonCloud, written to be read. Each section starts with a short summary; the text
          beneath it is what applies.
        </p>
      }
      updated={UPDATED}
      version={VERSION}
      glance={[
        <>You must be <strong>13 or older</strong>; under-18s need a parent, guardian or their school to agree.</>,
        <><strong>You own your lessons.</strong> They start private, and you choose who sees them.</>,
        <><strong>Check AI drafts</strong> before you teach them. You stay responsible for what you teach.</>,
        <>Tokens have <strong>no cash value</strong>. Publish a lesson to Discover and its tokens come back after {REFILL_HOLD_DAYS} days.</>,
        <>Models from <strong>Sketchfab</strong> belong to their creators: keep their credit and follow their licence.</>,
        <>Governed by the <strong>laws of India</strong>. Questions or problems: <Mail />.</>,
      ]}
      sections={sections}
      related={[
        { href: '/privacy', label: 'Privacy Policy' },
        { href: '/credits', label: 'Credits and acknowledgements' },
        { href: '/pricing', label: 'Plans and pricing' },
      ]}
    />
  );
}
