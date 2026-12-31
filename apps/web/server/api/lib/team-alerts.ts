import { raiseAlert, type AlertKind } from '@lessoncloud/db/team-alerts';
import { processEmailEnv, sendTemplateEmail } from './emails';

/** Emails the administrators about a problem the web app met. Never throws. */
export const alertTeam = (kind: AlertKind, detail?: string) =>
  raiseAlert(kind, (to, values) => sendTemplateEmail(processEmailEnv(), 'team_alert', to, values), {
    detail,
    adminOrigin: process.env.ADMIN_APP_ORIGIN,
  });
