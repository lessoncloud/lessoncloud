/**
 * LessonCloud's email templates: the default wording of every email the platform sends, and the
 * renderer that turns a template and its values into a branded HTML email plus a plain-text copy.
 *
 * Admins can change the wording (subject, heading, body, button label, note) and switch an email off
 * in the admin app; those changes live in the `email_templates` table and override the defaults
 * here. The structure — which values exist, where the button goes, whether a code is shown — stays
 * in code, so an edit can never break a link or drop a code.
 *
 * Pure: no database or network access, so the admin app can render a live preview in the browser.
 *
 * Body syntax: a blank line starts a new paragraph, `**text**` is bold, lines starting with "- "
 * form a list, `{{name}}` inserts a value, and a line `[code]` places the code box (otherwise it
 * follows the message). Values are escaped; the template text is too.
 */

import { ASSETS, BRAND, DIM, FONT, LINE, copyStyle, emailButton, emailLayout, escapeHtml, eyebrow, numberMark, table, titleStyle } from './email-layout';
export { ASSETS, BRAND, DIM, FONT, INK, LINE, escapeHtml } from './email-layout';

export type EmailGroup = 'Account' | 'Lessons' | 'Pioneers' | 'Academy' | 'Team';

export interface EmailVariable {
  readonly key: string;
  readonly label: string;
  readonly sample: string;
}

export interface EmailTemplateDef {
  readonly key: string;
  readonly group: EmailGroup;
  readonly name: string;
  /** When it is sent, in plain words, for the admin list. */
  readonly trigger: string;
  readonly variables: readonly EmailVariable[];
  readonly subject: string;
  readonly heading: string;
  /** A wide picture across the top of the message, 560 pixels wide as shown. Not editable. */
  readonly banner?: { readonly path: string; readonly alt: string; readonly height: number };
  readonly body: string;
  /** A value shown large and spaced out, like a code. Not editable. */
  readonly highlight?: string;
  readonly button?: { readonly label: string; readonly url: string };
  readonly note?: string;
  /** Off unless an admin switches it on. */
  readonly offByDefault?: boolean;
  /** Can't be switched off: sign-up and password changes depend on it. */
  readonly required?: boolean;
}

/** What an admin may change. Absent fields keep the default. */
export interface EmailTemplateOverride {
  readonly subject?: string | null;
  readonly heading?: string | null;
  readonly body?: string | null;
  readonly buttonLabel?: string | null;
  readonly note?: string | null;
  readonly enabled?: boolean | null;
}

export interface RenderedEmail {
  readonly subject: string;
  readonly html: string;
  readonly text: string;
}

const NAME: EmailVariable = { key: 'firstName', label: 'First name', sample: 'Priya' };
const APP: EmailVariable = { key: 'appUrl', label: 'LessonCloud link', sample: 'https://lessoncloud.app' };
const ACADEMY: EmailVariable = { key: 'academyUrl', label: 'Academy link', sample: 'https://academy.lessoncloud.app' };
const CODE: EmailVariable = { key: 'code', label: 'Six-digit code', sample: '482913' };
const LESSON: EmailVariable = { key: 'lessonTitle', label: 'Lesson title', sample: 'How seeds sprout' };
const LESSON_URL: EmailVariable = { key: 'lessonUrl', label: 'Lesson link', sample: 'https://lessoncloud.app/workspace/lessons/1' };
const STUDENT: EmailVariable = { key: 'studentName', label: 'Student’s name', sample: 'Riya Das' };
const CONSENT_URL: EmailVariable = { key: 'consentUrl', label: 'Permission page link', sample: 'https://lessoncloud.app/guardian' };
const CREDITS: EmailVariable = { key: 'credits', label: 'Credits', sample: '2,400' };
const PLAN: EmailVariable = { key: 'plan', label: 'Plan', sample: 'Plus' };
const END_DATE: EmailVariable = { key: 'endDate', label: 'End date', sample: '31 Jan 2027' };
const WORKSHOP: EmailVariable = { key: 'workshopName', label: 'Workshop name', sample: 'LessonCloud x ESRC' };
const WORKSHOP_CODE: EmailVariable = { key: 'workshopCode', label: 'Workshop code', sample: 'C7XT89' };
const WHERE: EmailVariable = { key: 'place', label: 'Institution and city', sample: 'Centurion University, Bhubaneswar' };
const WHEN: EmailVariable = { key: 'dates', label: 'Dates (both days)', sample: '29 Dec 2026' };
const HOST: EmailVariable = { key: 'hostName', label: 'Host name', sample: 'Abhi Mitra' };
const WORKSHOP_URL: EmailVariable = { key: 'workshopUrl', label: 'Workshop link', sample: 'https://academy.lessoncloud.app/workshops' };

export const EMAIL_TEMPLATES: readonly EmailTemplateDef[] = [
  // ------------------------------------------------------------------ account
  {
    key: 'new_year_2027',
    group: 'Account',
    name: 'New Year 2027',
    trigger: 'Sent once by the team to say thank you. Nothing sends it by itself.',
    variables: [NAME, APP],
    subject: 'Happy New Year, and thank you',
    heading: 'You bring our values to life.',
    banner: { path: '/new-year/email-banner-v2.jpg', alt: 'Happy New Year 2027. Thank you for a curious year.', height: 320 },
    body: `Hi {{firstName}},

As a new year begins, we want to say **thank you**. Three values guide LessonCloud, and it is people like you who make them real.

**Curiosity comes first.**
Thank you for every question, and for every model turned around to find the answer.

**Teach in familiar words.**
Thank you for helping ideas make sense in words the class knows.

**Educators have the final say.**
Thank you for every draft checked, corrected and made better.

We wish you a year of good health, curious questions and some well-earned rest.

With gratitude,
**The LessonCloud team**`,
    button: { label: 'Visit LessonCloud', url: '{{appUrl}}' },
    note: 'Is there something you’d like to see in 2027? Just reply to this email. We’d love to hear it.',
  },
  {
    key: 'welcome',
    group: 'Account',
    name: 'Welcome',
    trigger: 'Someone creates an account, by email or with Google.',
    variables: [NAME, APP],
    subject: 'Welcome to LessonCloud, {{firstName}}',
    heading: 'Welcome to LessonCloud',
    body: `Hi {{firstName}},

Thanks for joining. LessonCloud turns a topic into a full lesson — slides, 3D models, simulations and quizzes — that you can teach in class or share with students.

A good first step:
- Tell Leo what you're teaching next, like "Photosynthesis for Grade 7".
- Review the outline, then let Leo build the lesson.
- Present it in class, or publish it on Discover to earn back the credits it used.`,
    button: { label: 'Create your first lesson', url: '{{appUrl}}/workspace' },
    note: 'Questions? Just reply to this email.',
  },
  {
    key: 'signup_code',
    required: true,
    group: 'Account',
    name: 'Verification code',
    trigger: 'Someone signs up with email and needs to confirm the address.',
    variables: [CODE],
    subject: 'Your LessonCloud verification code',
    heading: 'Confirm your email',
    body: 'Use this code to finish creating your LessonCloud account.',
    highlight: '{{code}}',
    note: 'The code expires in 10 minutes. If you didn’t ask for it, you can ignore this email.',
  },
  {
    key: 'password_reset_code',
    required: true,
    group: 'Account',
    name: 'Password reset code',
    trigger: 'Someone uses “Forgot password”.',
    variables: [CODE],
    subject: 'Your LessonCloud password reset code',
    heading: 'Reset your password',
    body: 'Use this code to reset your LessonCloud password.',
    highlight: '{{code}}',
    note: 'The code expires in 10 minutes. If you didn’t ask for it, your password stays as it is.',
  },
  {
    key: 'password_change_code',
    required: true,
    group: 'Account',
    name: 'Password change code',
    trigger: 'A signed-in person asks to change their password.',
    variables: [CODE],
    subject: 'Your LessonCloud password change code',
    heading: 'Change your password',
    body: 'Use this code to change your LessonCloud password.',
    highlight: '{{code}}',
    note: 'The code expires in 10 minutes. If you didn’t ask for it, someone may know your password — reset it now.',
  },
  {
    key: 'password_changed',
    group: 'Account',
    name: 'Password changed',
    trigger: 'A password was changed or reset.',
    variables: [NAME, APP],
    subject: 'Your LessonCloud password was changed',
    heading: 'Your password was changed',
    body: `Hi {{firstName}},

The password for your LessonCloud account was just changed, and you were signed out on your other devices.

If this was you, there's nothing else to do.`,
    button: { label: 'Not you? Reset your password', url: '{{appUrl}}/login?forgot=1' },
    note: 'If you didn’t change it, reset your password and reply to this email so we can help.',
  },
  // ------------------------------------------------------------------ lessons
  {
    key: 'lesson_created',
    group: 'Lessons',
    name: 'Lesson ready',
    trigger: 'Leo finishes building a lesson.',
    variables: [NAME, LESSON, LESSON_URL],
    subject: 'Your lesson “{{lessonTitle}}” is ready',
    heading: 'Your lesson is ready',
    body: `Hi {{firstName}},

Leo has finished **{{lessonTitle}}**. Open it to review the slides, adjust anything you like, and present it in class.

Publish it on Discover and the credits it used come back to you.`,
    button: { label: 'Open the lesson', url: '{{lessonUrl}}' },
  },
  {
    key: 'publish_reminder',
    group: 'Lessons',
    name: 'Publish reminder',
    trigger: 'A finished lesson has stayed private for a while (daily job).',
    variables: [NAME, LESSON, LESSON_URL, APP],
    subject: 'Your lesson “{{lessonTitle}}” is ready to publish',
    heading: 'Share it on Discover?',
    body: `Hi {{firstName}},

**{{lessonTitle}}** is finished but still private. Publish it on Discover and other teachers can use it — and the credits it used come back to you.`,
    button: { label: 'Publish the lesson', url: '{{lessonUrl}}' },
    note: 'Don’t want these reminders? Turn them off in Settings: {{appUrl}}/workspace/settings?section=notifications',
  },
  {
    key: 'lesson_published',
    group: 'Lessons',
    name: 'Lesson published',
    trigger: 'A lesson goes public on Discover and its refill is booked.',
    variables: [NAME, LESSON, LESSON_URL, CREDITS, { key: 'holdDays', label: 'Days until the refill', sample: '14' }],
    subject: '“{{lessonTitle}}” is on Discover',
    heading: 'Thanks for sharing',
    body: `Hi {{firstName}},

**{{lessonTitle}}** is now public on Discover. The {{credits}} credits it used come back to you in {{holdDays}} days, as long as it stays public.`,
    button: { label: 'See it on Discover', url: '{{lessonUrl}}' },
  },
  {
    key: 'refill_released',
    group: 'Lessons',
    name: 'Credits refilled',
    trigger: 'A published lesson’s refill is released (daily job).',
    variables: [NAME, LESSON, CREDITS, APP],
    subject: '{{credits}} credits are back in your account',
    heading: 'Your credits are back',
    body: `Hi {{firstName}},

**{{lessonTitle}}** has stayed public on Discover, so the {{credits}} credits it used are back in your account.`,
    button: { label: 'Make another lesson', url: '{{appUrl}}/workspace' },
  },
  {
    key: 'refill_taken_back',
    group: 'Lessons',
    name: 'Credits taken back',
    trigger: 'A published lesson is made private or removed from Discover.',
    variables: [NAME, LESSON, CREDITS, LESSON_URL],
    subject: 'Refilled credits for “{{lessonTitle}}” were taken back',
    heading: 'Your lesson left Discover',
    body: `Hi {{firstName}},

**{{lessonTitle}}** is no longer public on Discover, so its {{credits}} refilled credits were taken back.

Publish it again and you'll earn them back.`,
    button: { label: 'Open the lesson', url: '{{lessonUrl}}' },
  },
  {
    key: 'lesson_first_completion',
    group: 'Lessons',
    name: 'First student finished',
    trigger: 'The first student completes one of your lessons.',
    variables: [NAME, LESSON, LESSON_URL],
    subject: 'A student just finished “{{lessonTitle}}”',
    heading: 'Your first completion',
    body: `Hi {{firstName}},

A student has just completed **{{lessonTitle}}** — the first one to do so. Open the lesson to see how they did.`,
    button: { label: 'See results', url: '{{lessonUrl}}' },
  },
  {
    key: 'ai_task_refunded',
    group: 'Lessons',
    name: 'AI work refunded',
    trigger: 'AI work stopped without finishing and its credits were refunded.',
    variables: [NAME, { key: 'taskTitle', label: 'What was being made', sample: 'Build a lesson with Leo' }, CREDITS, APP],
    subject: 'We refunded {{credits}} credits',
    heading: 'Something didn’t finish',
    body: `Hi {{firstName}},

**{{taskTitle}}** stopped before it finished, so we refunded the {{credits}} credits it used. Please start it again.`,
    button: { label: 'Open LessonCloud', url: '{{appUrl}}/workspace' },
    offByDefault: true,
  },
  {
    key: 'credits_added',
    group: 'Account',
    name: 'Credits added by the team',
    trigger: 'An administrator adds credits to an account.',
    variables: [NAME, CREDITS, { key: 'note', label: 'Note from the team', sample: 'Thank you for testing the new editor.' }, APP],
    subject: 'You received {{credits}} credits',
    heading: 'Credits added',
    body: `Hi {{firstName}},

The LessonCloud team added **{{credits}} credits** to your account.

{{note}}`,
    button: { label: 'Open LessonCloud', url: '{{appUrl}}/workspace' },
  },
  {
    key: 'plan_changed',
    group: 'Account',
    name: 'Plan changed or renewed',
    trigger: 'An administrator changes, activates or renews someone’s plan.',
    variables: [NAME, PLAN, { key: 'planEnds', label: 'When it ends', sample: 'It runs until 31 Jan 2027.' }, APP],
    subject: 'You’re on the {{plan}} plan',
    heading: 'You’re on the {{plan}} plan',
    body: `Hi {{firstName}},

Your LessonCloud plan is now **{{plan}}**. {{planEnds}}`,
    button: { label: 'See your plan', url: '{{appUrl}}/workspace/settings?section=billing' },
  },
  {
    key: 'plan_ending',
    group: 'Account',
    name: 'Plan ends soon',
    trigger: 'A week before a paid plan with an end date runs out.',
    variables: [NAME, PLAN, END_DATE, APP],
    subject: 'Your {{plan}} plan ends on {{endDate}}',
    heading: 'Your {{plan}} plan ends on {{endDate}}',
    body: `Hi {{firstName}},

To keep the **{{plan}}** plan, request a renewal on the pricing page and our team will contact you. You are not charged for asking.

If you do nothing, you move to the Free plan. Your lessons and remaining tokens stay.`,
    button: { label: 'Request a renewal', url: '{{appUrl}}/pricing' },
  },
  {
    key: 'plan_ended',
    group: 'Account',
    name: 'Plan ended',
    trigger: 'A paid plan reached its end date and the person moved to Free.',
    variables: [NAME, PLAN, END_DATE, APP],
    subject: 'Your {{plan}} plan has ended',
    heading: 'Your {{plan}} plan has ended',
    body: `Hi {{firstName}},

Your **{{plan}}** plan ended on {{endDate}}, and you’re on the Free plan now. Your lessons and remaining tokens are still here.

You can request a paid plan again at any time.`,
    button: { label: 'See plans', url: '{{appUrl}}/pricing' },
  },
  {
    key: 'team_message',
    group: 'Account',
    name: 'Message from the team',
    trigger: 'An administrator writes to one person from their account page.',
    variables: [NAME, { key: 'title', label: 'Title', sample: 'About your lesson' }, { key: 'message', label: 'Message', sample: 'We fixed the problem you told us about.' }, APP],
    subject: '{{title}}',
    heading: '{{title}}',
    body: `Hi {{firstName}},

{{message}}`,
    button: { label: 'Open LessonCloud', url: '{{appUrl}}/workspace/notifications' },
  },
  {
    key: 'feedback_reply',
    group: 'Account',
    name: 'Reply to feedback',
    trigger: 'Someone on the admin team replies to feedback a person sent.',
    variables: [NAME, { key: 'reply', label: 'Reply', sample: 'Thank you for telling us. This is fixed now.' }, { key: 'feedback', label: 'What they wrote', sample: 'The quiz button did nothing when I pressed it.' }, APP],
    subject: 'A reply to your feedback',
    heading: 'A reply to your feedback',
    body: `Hi {{firstName}},

{{reply}}

You wrote:

{{feedback}}`,
    button: { label: 'Open LessonCloud', url: '{{appUrl}}/workspace/notifications' },
  },
  // ------------------------------------------------------------------ pioneers
  {
    key: 'pioneer_applied',
    group: 'Pioneers',
    name: 'Application received',
    trigger: 'Someone applies to the Pioneers programme.',
    variables: [NAME, APP],
    subject: 'We got your Pioneer application',
    heading: 'Application received',
    body: `Hi {{firstName}},

Thanks for applying to LessonCloud Pioneers. Our team reviews every application by hand, and we'll email you as soon as there's a decision.`,
    button: { label: 'View your application', url: '{{appUrl}}/workspace/pioneers' },
  },
  {
    key: 'pioneer_approved',
    group: 'Pioneers',
    name: 'Welcome, Pioneer',
    trigger: 'An admin approves a Pioneer application.',
    variables: [NAME, { key: 'pioneerNumber', label: 'Pioneer number', sample: '#001' }, CREDITS, APP],
    subject: 'Welcome to the Pioneer Circle, Pioneer {{pioneerNumber}}',
    heading: 'You’re a LessonCloud Pioneer',
    body: `Hi {{firstName}},

You're officially **Pioneer {{pioneerNumber}}** — one of the teachers leading the change in how classrooms learn.

What's waiting for you:
- {{credits}} welcome credits, already in your account
- 60 days of Plus on us
- The Pioneer Circle, and the chance to host Academy workshops`,
    button: { label: 'Enter the Pioneer Circle', url: '{{appUrl}}/workspace/pioneers' },
  },
  {
    key: 'pioneer_declined',
    group: 'Pioneers',
    name: 'Application not approved',
    trigger: 'An admin declines a Pioneer application.',
    variables: [NAME, { key: 'reason', label: 'Note from the team', sample: 'Please publish one more lesson first.' }, APP],
    subject: 'About your Pioneer application',
    heading: 'Not this time',
    body: `Hi {{firstName}},

Thank you for applying to LessonCloud Pioneers. We can't approve your application right now.

{{reason}}

You're welcome to apply again later.`,
    button: { label: 'Keep building lessons', url: '{{appUrl}}/workspace' },
  },
  {
    key: 'pioneer_inactive',
    group: 'Pioneers',
    name: 'We miss you',
    trigger: 'A Pioneer has been inactive for 30 days (daily job).',
    variables: [NAME, APP],
    subject: 'We miss you in the Pioneer Circle',
    heading: 'We miss you',
    body: `Hi {{firstName}},

It's been a month since we saw you. Pioneers who stay away for three more weeks leave the Circle — make a lesson or join a workshop to stay in.`,
    button: { label: 'Make a lesson', url: '{{appUrl}}/workspace' },
  },
  {
    key: 'pioneer_removed',
    group: 'Pioneers',
    name: 'Pioneer membership ended',
    trigger: 'A Pioneer is removed, by an admin or after inactivity.',
    variables: [NAME, APP],
    subject: 'Your Pioneer membership has ended',
    heading: 'Your membership has ended',
    body: `Hi {{firstName}},

Your place in the Pioneer Circle has ended. Your lessons and credits stay as they are, and you can apply again whenever you're ready.`,
    button: { label: 'Open LessonCloud', url: '{{appUrl}}/workspace' },
  },
  {
    key: 'passport_reward',
    group: 'Pioneers',
    name: 'Passport complete',
    trigger: 'A Pioneer completes their Pioneer Passport.',
    variables: [NAME, CREDITS, APP],
    subject: 'Your Pioneer Passport is complete',
    heading: 'Passport complete',
    body: `Hi {{firstName}},

You've completed your Pioneer Passport. As a thank-you, {{credits}} credits are now in your account.`,
    button: { label: 'Open the Pioneer Circle', url: '{{appUrl}}/workspace/pioneers' },
  },
  // ------------------------------------------------------------------ academy
  {
    key: 'workshop_created',
    group: 'Academy',
    name: 'Workshop created',
    trigger: 'A Pioneer creates an Academy workshop.',
    variables: [NAME, WORKSHOP, WORKSHOP_CODE, WHERE, WHEN, { key: 'joinUrl', label: 'Joining link', sample: 'https://academy.lessoncloud.app/workshops?code=C7XT89&join=1' }, { key: 'meetingUrl', label: 'Meeting link', sample: 'https://meet.google.com/abc-defg-hij' }, WORKSHOP_URL],
    subject: 'Your workshop code: {{workshopCode}}',
    heading: 'Your workshop is ready',
    body: `Hi {{firstName}},

**{{workshopName}}** ({{place}}, {{dates}}) is ready. Your workshop code:

[code]

Share the code, or this joining link — it signs attendees in and joins them in one step:

{{joinUrl}}

Meeting link: {{meetingUrl}}`,
    highlight: '{{workshopCode}}',
    button: { label: 'Manage the workshop', url: '{{workshopUrl}}' },
  },
  {
    key: 'workshop_joined',
    group: 'Academy',
    name: 'Joined a workshop',
    trigger: 'Someone joins a workshop with its code or link.',
    variables: [NAME, WORKSHOP, HOST, WHERE, WHEN, { key: 'meetingUrl', label: 'Meeting link', sample: 'https://meet.google.com/abc-defg-hij' }, WORKSHOP_URL],
    subject: 'You’re in: {{workshopName}}',
    heading: 'You’ve joined the workshop',
    body: `Hi {{firstName}},

You're registered for **{{workshopName}}** with {{hostName}} — {{place}}, {{dates}}.

Meeting link: {{meetingUrl}}

Day 1 is open now. Your host releases Day 2 when the group is ready.`,
    button: { label: 'Start Day 1', url: '{{workshopUrl}}' },
  },
  {
    key: 'workshop_day2',
    group: 'Academy',
    name: 'Day 2 released',
    trigger: 'A host releases Day 2 of their workshop.',
    variables: [NAME, WORKSHOP, HOST, WORKSHOP_URL],
    subject: 'Day 2 of {{workshopName}} is open',
    heading: 'Day 2 is open',
    body: `Hi {{firstName}},

{{hostName}} has opened Day 2 of **{{workshopName}}**. Finish it to earn your certificate.`,
    button: { label: 'Start Day 2', url: '{{workshopUrl}}' },
  },
  {
    key: 'workshop_certificate',
    group: 'Academy',
    name: 'Certificate of completion',
    trigger: 'Someone completes a workshop and receives a certificate.',
    variables: [NAME, WORKSHOP, { key: 'certificateUrl', label: 'Certificate link', sample: 'https://academy.lessoncloud.app/certificate/1' }],
    subject: 'Your certificate for {{workshopName}}',
    heading: 'Congratulations, {{firstName}}!',
    body: `You've completed **{{workshopName}}**. Your certificate of completion is ready to view, download and share.`,
    button: { label: 'View your certificate', url: '{{certificateUrl}}' },
    note: 'The certificate shows completion of this LessonCloud Academy workshop. It isn’t a formal accreditation.',
  },
  {
    key: 'workshop_cancelled',
    group: 'Academy',
    name: 'Workshop cancelled',
    trigger: 'An administrator cancels a workshop. Goes to the host and everyone who joined and has no certificate yet.',
    variables: [NAME, WORKSHOP, { key: 'cancelReason', label: 'Reason', sample: 'The venue is closed that week.' }, ACADEMY],
    subject: '{{workshopName}} is cancelled',
    heading: 'The workshop is cancelled',
    body: `Hi {{firstName}},

**{{workshopName}}** won't take place as planned.

{{cancelReason}}

If you have questions, reply to this email.`,
    button: { label: 'See your workshops', url: '{{academyUrl}}/workshops' },
  },
  {
    key: 'workshop_reward',
    group: 'Academy',
    name: 'Host reward',
    trigger: 'The first attendee completes a Pioneer’s workshop.',
    variables: [NAME, WORKSHOP, CREDITS, ACADEMY],
    subject: 'You earned {{credits}} credits for hosting',
    heading: 'Thanks for hosting',
    body: `Hi {{firstName}},

An attendee has completed **{{workshopName}}**, so {{credits}} hosting credits are now in your account.`,
    button: { label: 'See your workshops', url: '{{academyUrl}}/workshops#host' },
  },
  // --------------------------------------------------------- guardian consent
  {
    key: 'guardian_request',
    group: 'Account',
    name: 'Parent or guardian: consent request',
    trigger: 'A student aged 13 to 17 signs up and gives a parent’s or guardian’s email.',
    variables: [STUDENT, CONSENT_URL],
    subject: '{{studentName}} needs your permission to use LessonCloud',
    heading: 'Your permission is needed',
    body: `Hello,

**{{studentName}}** signed up for LessonCloud, a website for studying lessons, 3D models and simulations, and gave us your email as their parent or guardian.

They are under 18, so they can’t use their account until you agree. The page below explains what we collect, and lets you say yes or no. The link works for 30 days.

**Don’t know this person?** Choose No on the page, or ignore this email. The account stays closed.`,
    button: { label: 'Review the request', url: '{{consentUrl}}' },
    note: 'Questions? Just reply to this email.',
    required: true,
  },
  {
    key: 'guardian_receipt',
    group: 'Account',
    name: 'Parent or guardian: consent recorded',
    trigger: 'A parent or guardian agrees to a student using LessonCloud.',
    variables: [NAME, STUDENT, CONSENT_URL],
    subject: 'You gave permission for {{studentName}} to use LessonCloud',
    heading: 'Your permission is recorded',
    body: `Hi {{firstName}},

You agreed that **{{studentName}}** can use LessonCloud. Please keep this email: the link below lets you withdraw your permission at any time.

To see, correct or delete their data, reply to this email.`,
    button: { label: 'Manage your permission', url: '{{consentUrl}}' },
    required: true,
  },
  {
    key: 'guardian_approved',
    group: 'Account',
    name: 'Student: account is open',
    trigger: 'A student’s parent or guardian agrees, so the account opens.',
    variables: [NAME, APP],
    subject: 'Your LessonCloud account is ready',
    heading: 'You’re all set',
    body: `Hi {{firstName}},

Your parent or guardian agreed, so your LessonCloud account is open. Study a lesson, explore a 3D model or ask Leo a question.`,
    button: { label: 'Open LessonCloud', url: '{{appUrl}}/workspace' },
  },
  // ------------------------------------------------------------------ privacy
  {
    key: 'privacy_closing',
    group: 'Account',
    name: 'Account closing is scheduled',
    trigger: 'An administrator schedules the deletion of an account its owner asked to close.',
    variables: [NAME, { key: 'closingDate', label: 'Closing date', sample: '14 January 2027' }],
    subject: 'Your LessonCloud account will close on {{closingDate}}',
    heading: 'Your account will close on {{closingDate}}',
    body: `Hi {{firstName}},

You asked us to close your LessonCloud account. On **{{closingDate}}** we’ll close it, take your public lessons off Discover, and delete or anonymise your personal data, except records we must keep by law. This can’t be undone afterwards.

You can keep using your account until then. If you want a copy of your data first, reply to this email.

**Changed your mind, or didn’t ask for this?** Reply to this email before {{closingDate}} and we’ll stop it.`,
    required: true,
  },
  {
    key: 'privacy_kept_open',
    group: 'Account',
    name: 'Account closing was cancelled',
    trigger: 'An administrator cancels a scheduled account deletion.',
    variables: [NAME],
    subject: 'Your LessonCloud account stays open',
    heading: 'Your account stays open',
    body: `Hi {{firstName}},

We cancelled the closing of your LessonCloud account. Nothing was deleted, and you can carry on as before.

If you still want to close it, reply to this email.`,
    required: true,
  },
  {
    key: 'privacy_closed',
    group: 'Account',
    name: 'Account closed',
    trigger: 'The daily job closes an account after its waiting time. The last email the person gets.',
    variables: [NAME],
    subject: 'Your LessonCloud account is closed',
    heading: 'Your account is closed',
    body: `Hi {{firstName}},

As you asked, we closed your LessonCloud account and deleted or anonymised your personal data, except records we must keep by law. Copies in our backups are overwritten over time.

If you have a question about this, reply to this email. Thank you for teaching with LessonCloud.`,
    required: true,
  },
  // --------------------------------------------------------------------- team
  {
    key: 'team_alert',
    group: 'Team',
    name: 'Alert for administrators',
    trigger: 'AI stops working, the daily job or the backup fails or is missed, maintenance mode is turned on, a privacy request is due, someone reports public content or asks for a paid plan, or admin sign-ins are blocked. Goes to every administrator.',
    variables: [NAME, { key: 'alertTitle', label: 'What happened', sample: 'The AI worker has stopped' }, { key: 'alertMessage', label: 'What to check', sample: 'Check that the AI workers are running on the database PC.' }, { key: 'alertUrl', label: 'Admin portal link', sample: 'https://admin.lessoncloud.app/system' }],
    subject: 'LessonCloud alert: {{alertTitle}}',
    heading: '{{alertTitle}}',
    body: `Hi {{firstName}},

{{alertMessage}}`,
    button: { label: 'Open the admin portal', url: '{{alertUrl}}' },
    note: 'You won’t get this alert again for a few hours, even if the problem continues.',
  },
  {
    key: 'admin_approval',
    group: 'Team',
    name: 'Second approval',
    trigger: 'An administrator asks for a change that needs a second approval (goes to the other administrators), or the request is decided (goes to the person who asked).',
    variables: [NAME, { key: 'approvalTitle', label: 'What happened', sample: 'A change needs your approval' }, { key: 'approvalMessage', label: 'Details', sample: 'Asha Rao asked for an announcement to everyone. It happens only if you approve it within 7 days.' }, { key: 'approvalUrl', label: 'Approvals link', sample: 'https://admin.lessoncloud.app/approvals' }],
    subject: '{{approvalTitle}}',
    heading: '{{approvalTitle}}',
    body: `Hi {{firstName}},

{{approvalMessage}}`,
    button: { label: 'Open Approvals', url: '{{approvalUrl}}' },
  },
];

export const EMAIL_GROUPS: readonly EmailGroup[] = ['Account', 'Lessons', 'Pioneers', 'Academy', 'Team'];

/** Whether the email is sent, after an admin's switch. */
export function emailEnabled(def: EmailTemplateDef, override?: EmailTemplateOverride | null): boolean {
  if (def.required) return true;
  if (override?.enabled === true || override?.enabled === false) return override.enabled;
  return !def.offByDefault;
}

export function emailTemplate(key: string): EmailTemplateDef | undefined {
  return EMAIL_TEMPLATES.find((t) => t.key === key);
}

/** The sample values, for previews. */
export function sampleValues(def: EmailTemplateDef): Record<string, string> {
  return Object.fromEntries(def.variables.map((v) => [v.key, v.sample]));
}

// ------------------------------------------------------------------ rendering

function theme(def: EmailTemplateDef) {
  const { key, group } = def;
  if (key === 'welcome') return ['Getting started', 'welcome', '#edf4ff'] as const;
  if (key === 'team_alert' || key === 'workshop_cancelled') return [group === 'Team' ? 'Admin alert' : 'Academy update', 'team', '#fff1e7'] as const;
  if (key === 'team_message' || key === 'feedback_reply') return ['From our team', 'team', '#eef2ff'] as const;
  if (group === 'Team') return ['Admin review', 'team', '#eef2ff'] as const;
  if (group === 'Pioneers') return ['LessonCloud Pioneers', 'pioneers', '#fff4df'] as const;
  if (group === 'Academy') return [key === 'workshop_certificate' ? 'Workshop completion' : 'LessonCloud Academy',
    key === 'workshop_certificate' ? 'academy' : 'lessons', key === 'workshop_certificate' ? '#fff5df' : '#edf4ff'] as const;
  if (/^(plan_|credits_|refill_|ai_task_)/.test(key)) return ['Plans & credits', 'credits', '#eaf6f7'] as const;
  if (group === 'Lessons') return ['Teaching materials', 'lessons', '#edf4ff'] as const;
  if (key.startsWith('guardian')) return ['Family permissions', 'security', '#eff1ff'] as const;
  return [key.startsWith('privacy') ? 'Account privacy' : 'Account security', 'security', '#eff1ff'] as const;
}

function mailHeading(def: EmailTemplateDef, heading: string) {
  const title = `<h1 class="headline" style="${titleStyle};overflow-wrap:anywhere">${escapeHtml(heading)}</h1>`;
  if (def.banner) return `<tr><td align="center" bgcolor="#211e52">
    <img src="${ASSETS}${def.banner.path}" width="560" height="${def.banner.height}" alt="${escapeHtml(def.banner.alt)}" style="display:block;width:100%;height:auto;border:0;color:white;font:700 24px/32px ${FONT}"></td></tr>
    <tr><td class="pad" style="padding:32px 36px 0">${title}</td></tr>`;
  const [label, image, tint] = theme(def);
  return `<tr><td bgcolor="${tint}" class="pad" style="padding:20px 36px">
    <table ${table} width="100%" style="table-layout:fixed"><tr>
      <td valign="middle" style="padding:12px 8px 12px 0"><p style="${eyebrow}">${escapeHtml(label)}</p>${title}</td>
      <td valign="middle" class="illustration" width="112"><img src="${ASSETS}/email/v1/${image}.png" width="112" height="112" alt="" style="display:block;border:0"></td>
    </tr></table>
  </td></tr>`;
}

function fill(text: string, values: Record<string, string>): string {
  return text.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, key: string) => values[key] ?? '');
}

/** Lines left empty by a missing value ("Meeting link: ") are dropped. */
function dropEmptyLabels(text: string, raw: string, values: Record<string, string>): string {
  const lines = raw.split('\n');
  const keep = lines.filter((line) => {
    const keys = [...line.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map((m) => m[1]!);
    return !keys.length || keys.some((k) => (values[k] ?? '').trim());
  });
  return keep.length === lines.length ? text : fill(keep.join('\n'), values);
}

function inline(text: string): string {
  return escapeHtml(text)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/(https?:\/\/[^\s<]+)/g, `<a href="$1" style="color:${BRAND};word-break:break-all">$1</a>`);
}

function bodyHtml(text: string, steps = false): string {
  if (!text.trim()) return '';
  return text
    .trim()
    .split(/\n\s*\n/)
    .map((block) => {
      const lines = block.split('\n');
      const items = lines.filter((l) => /^\s*-\s+/.test(l));
      if (items.length && items.length === lines.length - (lines[0] && !/^\s*-\s+/.test(lines[0]) ? 1 : 0)) {
        const lead = /^\s*-\s+/.test(lines[0]!) ? '' : `<p style="margin:0 0 8px">${inline(lines[0]!)}</p>`;
        if (steps) return `${lead}<table ${table} width="100%" style="margin-bottom:6px;table-layout:fixed">${items.map((item,n) =>
          `<tr><td width="44" valign="top">${numberMark(n+1)}</td>
            <td style="${copyStyle};padding:1px 0 12px">${inline(item.replace(/^\s*-\s+/, ''))}</td></tr>`).join('')}</table>`;
        return `${lead}<ul style="margin:0 0 16px;padding-left:20px">${items
          .map((l) => `<li style="margin:0 0 6px">${inline(l.replace(/^\s*-\s+/, ''))}</li>`)
          .join('')}</ul>`;
      }
      return `<p style="margin:0 0 16px">${lines.map(inline).join('<br>')}</p>`;
    })
    .join('');
}

const plain = (text: string) => text.replace(/\*\*(.+?)\*\*/g, '$1').trim();

export function renderEmail(
  def: EmailTemplateDef,
  values: Record<string, string>,
  options: { override?: EmailTemplateOverride | null; origin?: string } = {},
): RenderedEmail {
  const o = options.override ?? {};
  const origin = (options.origin || 'https://lessoncloud.app').replace(/\/$/, '');
  const pick = (edited: string | null | undefined, fallback: string) => (edited && edited.trim() ? edited : fallback);
  const subjectT = pick(o.subject, def.subject);
  const headingT = pick(o.heading, def.heading);
  const bodyT = pick(o.body, def.body);
  const noteT = o.note === undefined || o.note === null ? (def.note ?? '') : o.note;
  const buttonLabel = def.button ? pick(o.buttonLabel, def.button.label) : '';

  const subject = fill(subjectT, values).replace(/\s+/g, ' ').trim();
  const heading = fill(headingT, values);
  const body = dropEmptyLabels(fill(bodyT, values), bodyT, values);
  const note = fill(noteT, values);
  const highlight = def.highlight ? fill(def.highlight, values) : '';
  const [beforeCode, afterCode] = body.split(/(?:^|\n)\s*\[code\]\s*(?:\n|$)/);
  const placed = afterCode !== undefined;
  const buttonUrl = def.button ? fill(def.button.url, values) : '';
  const label = buttonLabel ? fill(buttonLabel, values) : '';
  const button = emailButton(label, buttonUrl);
  const codeBox = highlight ? `<table ${table} width="100%" style="margin:6px 0 22px;table-layout:fixed">
    <tr><td align="center" bgcolor="#f5f7ff" style="border:1px solid #c8d3fb;border-radius:12px;padding:19px 8px">
    <p style="${eyebrow};margin-bottom:6px">${def.key === 'workshop_created' ? 'Workshop code' : 'Verification code'}</p>
    <div class="digits" dir="ltr" style="color:#252477;font:700 36px/44px Consolas,Menlo,monospace;letter-spacing:9px;overflow-wrap:anywhere">${escapeHtml(highlight)}</div>
    </td></tr></table>` : '';
  const preheader = plain(body.replace(/\[code\]/, '')).split('\n').find(line => line.trim() && !/^hi\b/i.test(line.trim())) ?? heading;
  const html = emailLayout({
    origin, subject, preheader,
    rows: `${mailHeading(def, heading)}
      <tr><td class="pad" style="padding:28px 36px ${note.trim() ? 6 : 20}px;${copyStyle}">
        ${bodyHtml(beforeCode ?? '', def.key === 'welcome')}
        ${codeBox}
        ${placed ? bodyHtml(afterCode!) : ''}
        ${button ? `<div style="padding:8px 0 16px">${button}</div>` : ''}
      </td></tr>
      ${note.trim() ? `<tr><td class="pad" style="padding:0 36px 28px">
        <p style="margin:0;padding-top:18px;border-top:1px solid ${LINE};font:400 14px/22px ${FONT};color:${DIM};overflow-wrap:anywhere">${inline(note)}</p>
      </td></tr>` : ''}`,
  });

  const text = [
    plain(heading),
    '',
    placed ? plain(body.replace(/\[code\]/, highlight)) : plain(body),
    !placed && highlight ? `\n${highlight}\n` : '',
    label && buttonUrl ? `${label}: ${buttonUrl}` : '',
    note.trim() ? `\n${plain(note)}` : '',
    '\n—\nLessonCloud · support@lessoncloud.app',
  ]
    .filter((line, i, all) => line !== '' || all[i - 1] !== '')
    .join('\n');

  return { subject, html, text };
}

/** First name from a full name, or a friendly fallback. */
export const firstNameOf = (fullName: string | null | undefined) =>
  (fullName ?? '').trim().split(/\s+/)[0] || 'there';
