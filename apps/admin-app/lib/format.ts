export const count = (n: number) => n.toLocaleString('en-US');

export const plural = (n: number, one: string, many = `${one}s`) => `${count(n)} ${n === 1 ? one : many}`;

export function ago(iso: string | null, now = Date.now()): string {
  if (!iso) return 'Never';
  const seconds = Math.round((now - Date.parse(iso)) / 1000);
  if (seconds < 45) return 'Just now';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} hr ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days} ${days === 1 ? 'day' : 'days'} ago`;
  return dateOnly(iso);
}

export const dateOnly = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

/** Always UTC and labelled, so two administrators in different places read the same time. */
export const dateTime = (iso: string) =>
  `${dateOnly(iso)}, ${new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' })} UTC`;

export function bytes(n: number): string {
  if (n < 1024) return `${n} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let value = n / 1024,
    unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${value.toFixed(value < 10 ? 1 : 0)} ${units[unit]}`;
}

export function duration(seconds: number | null): string {
  if (seconds === null) return '—';
  if (seconds < 60) return `${Math.round(seconds)} sec`;
  if (seconds < 3600) return `${Math.round(seconds / 60)} min`;
  if (seconds < 172_800) return `${Math.round(seconds / 3600)} hr`;
  return `${Math.round(seconds / 86_400)} days`;
}

const ACTIONS: Record<string, string> = {
  'platform.bootstrap': 'First administrator created',
  'platform.signin.succeeded': 'Signed in',
  'platform.signin.failed': 'Failed sign-in',
  'platform.signout': 'Signed out',
  'platform.mfa.enrolled': 'Finished admin setup',
  'platform.mfa.recovery_used': 'Signed in with a recovery code',
  'platform.mfa.recovery_regenerated': 'Replaced their recovery codes',
  'platform.mfa.reset': 'Reset an authenticator',
  'platform.passkey.added': 'Added a passkey',
  'platform.passkey.removed': 'Removed a passkey',
  'platform.access.granted': 'Gave admin access',
  'platform.access.revoked': 'Removed admin access',
  'platform.access.reviewed': 'Reviewed who has admin access',
  'platform.session.revoked': 'Ended admin sessions',
  'platform.user.deactivated': 'Suspended an account',
  'platform.user.activated': 'Restored an account',
  'platform.user.signed_out': 'Signed a person out everywhere',
  'platform.user.role_changed': 'Changed a workspace role',
  'platform.user.plan_changed': 'Changed a plan',
  'platform.user.plan_renewed': 'Renewed a plan or changed its end date',
  'platform.user.plan_ended': 'Plan ended, moved to Free',
  'platform.plan_request.closed': 'Closed a plan request',
  'platform.user.credits_added': 'Added credits',
  'platform.user.credits_removed': 'Removed credits',
  'platform.user.messaged': 'Sent a person a message',
  'platform.tenant.created': 'Created an institution',
  'platform.tenant.suspended': 'Suspended a workspace',
  'platform.tenant.restored': 'Restored a workspace',
  'platform.tenant.invited': 'Invited someone to a workspace',
  'platform.lesson.taken_down': 'Took down a public lesson',
  'platform.lesson.publish_allowed': 'Allowed a lesson to be public again',
  'platform.simulation.taken_down': 'Took down a shared simulation or 3D model',
  'platform.simulation.publish_allowed': 'Allowed a simulation or 3D model to be shared again',
  'platform.report.dismissed': 'Closed reports without removing anything',
  'platform.pioneer.approved': 'Approved a Pioneer',
  'platform.pioneer.declined': 'Declined a Pioneer application',
  'platform.pioneer.removed': 'Removed a Pioneer',
  'platform.workshop.edited': 'Edited a workshop',
  'platform.workshop.joining_opened': 'Opened joining for a workshop',
  'platform.workshop.joining_closed': 'Closed joining for a workshop',
  'platform.workshop.day2_released': 'Released Day 2 of a workshop',
  'platform.workshop.host_changed': 'Changed a workshop’s host',
  'platform.workshop.cancelled': 'Cancelled a workshop',
  'platform.workshop.reinstated': 'Reinstated a workshop',
  'platform.certificate.name_corrected': 'Corrected the name on a certificate',
  'platform.certificate.withdrawn': 'Withdrew a certificate',
  'platform.certificate.restored': 'Restored a certificate',
  'platform.host.stopped': 'Stopped someone hosting workshops',
  'platform.host.allowed': 'Allowed someone to host workshops again',
  'platform.pioneers.exported': 'Exported teaching profiles',
  'platform.privacy.logged': 'Logged a privacy request',
  'platform.privacy.scheduled': 'Scheduled an account to close',
  'platform.privacy.cancelled': 'Cancelled an account closing',
  'platform.privacy.closed': 'Closed a privacy request',
  'platform.privacy.exported': 'Exported a person’s data',
  'platform.privacy.erased': 'Closed an account and erased its data',
  'platform.consent.given': 'Consent given for a student',
  'platform.consent.refused': 'Parent or guardian refused consent',
  'platform.consent.withdrawn': 'Consent withdrawn for a student',
  'platform.campaign.created': 'Created campaign link',
  'platform.service.maintenance_started': 'Turned on maintenance mode',
  'platform.service.maintenance_ended': 'Turned off maintenance mode',
  'platform.service.feature_paused': 'Paused a feature',
  'platform.service.feature_resumed': 'Turned a feature back on',
  'platform.job.retried': 'Retried a job',
  'platform.job.cancelled': 'Cancelled a job',
  'platform.jobs.stale_closed': 'Closed stale jobs',
  'platform.contact.resolved': 'Resolved contact enquiry',
  'platform.feedback.resolved': 'Resolved feedback',
  'platform.feedback.assigned': 'Set the owner or priority of feedback',
  'platform.feedback.replied': 'Replied to feedback',
  'platform.feedback.noted': 'Added an internal note to feedback',
  'platform.approval.requested': 'Asked for a second approval',
  'platform.approval.approved': 'Approved another administrator’s change',
  'platform.approval.declined': 'Declined another administrator’s change',
  'platform.approval.cancelled': 'Withdrew an approval request',
  'platform.announcement.sent': 'Sent an announcement',
  'platform.announcement.scheduled': 'Scheduled an announcement',
  'platform.announcement.unscheduled': 'Cancelled a scheduled announcement',
  'platform.announcement.withdrawn': 'Withdrew an announcement',
  'platform.newsletter.scheduled': 'Changed newsletter delivery time',
  'platform.newsletter.started': 'Asked Leo to write a newsletter',
  'platform.newsletter.edited': 'Edited a newsletter',
  'platform.newsletter.approved': 'Approved a newsletter',
  'platform.newsletter.unapproved': 'Took back approval of a newsletter',
  'platform.newsletter.cancelled': 'Cancelled a newsletter',
  'platform.newsletter.send_now': 'Started sending a newsletter',
  'platform.newsletter.sent': 'A newsletter was sent',
  'platform.email_template.saved': 'Changed an email',
  'platform.email_template.reset': 'Reset an email to its default',
  'platform.prompt.saved': 'Saved an AI prompt version',
  'platform.prompt.activated': 'Changed the AI prompt in use',
  'platform.alert.sent': 'Alert emailed to administrators',
  'platform.daily_job.completed': 'Daily job finished',
  'platform.audit.exported': 'Exported the audit log',
  'platform.accounts.exported': 'Exported accounts',
  'platform.user.viewed': 'Opened an account',
  'platform.workspace.viewed': 'Opened a workspace',
  'platform.feedback.viewed': 'Opened feedback',
};
export const PLATFORM_ACTIONS = Object.keys(ACTIONS);
/** Looking, not changing: listed apart, so changes stay easy to find. */
export const VIEW_ACTIONS = ['platform.user.viewed', 'platform.workspace.viewed', 'platform.feedback.viewed'];

/** `auth.login_failed` → "Auth: login failed", unless there is a written label. */
export function actionLabel(action: string): string {
  const label = ACTIONS[action];
  if (label) return label;
  const [area = '', ...rest] = action.split('.');
  const words = (text: string) => text.replace(/[_-]/g, ' ');
  const head = words(area).replace(/^./, (c) => c.toUpperCase());
  return rest.length ? `${head} ${words(rest.join(' '))}` : head;
}
