/** Presentational tables and inline styles are the baseline for desktop Outlook.
 * Images are decorative. The heading, codes, links and instructions remain live text. */
export const BRAND = '#4338ca';
export const INK = '#141d3b';
export const DIM = '#57637a';
export const LINE = '#e0e5ef';
export const ASSETS = 'https://lessoncloud.app';
export const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
export const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export const table = 'role="presentation" border="0" cellpadding="0" cellspacing="0"';
export const copyStyle = `font-family:${FONT};font-size:16px;line-height:26px;color:#34415b;overflow-wrap:anywhere;word-wrap:break-word`;
export const titleStyle = `margin:0;font:700 32px/1.18 ${FONT};letter-spacing:-1px;color:${INK}`;
export const eyebrow = `margin:0 0 10px;font:700 11px/16px ${FONT};letter-spacing:1.7px;text-transform:uppercase;color:${BRAND}`;

export function emailButton(label: string, url: string) {
  if (!label || !/^https?:\/\//i.test(url)) return '';
  return `<table ${table} style="max-width:100%"><tr>
    <td bgcolor="${BRAND}" style="border-radius:9px;mso-padding-alt:14px 24px">
      <a href="${escapeHtml(url)}" style="display:block;padding:14px 24px;font:700 15px/21px ${FONT};color:#fff;text-decoration:none;text-align:center;overflow-wrap:anywhere">${escapeHtml(label)}</a>
    </td></tr></table>`;
}

export function numberMark(n: number) {
  return `<span style="display:inline-block;width:30px;text-align:center;background:#eeefff;border-radius:15px;font:700 14px/30px ${FONT};color:${BRAND}">${n}</span>`;
}

type MailProps = {
  origin: string; subject: string; preheader: string;
  /** Only renderer-produced, escaped presentation rows go here. */
  rows: string; manage?: string;
};

export function emailLayout({ origin, subject, preheader, rows, manage }: MailProps) {
  const home = escapeHtml(origin.replace(/\/$/, ''));
  const footerLink = (url: string, label: string) =>
    `<a href="${url}" style="color:${DIM};text-decoration:underline">${label}</a>`;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="x-apple-disable-message-reformatting"><meta name="color-scheme" content="light">
<title>${escapeHtml(subject)}</title>
<style>
table{border-spacing:0;mso-table-lspace:0pt;mso-table-rspace:0pt}
a:focus{outline:2px solid #fb923c;outline-offset:3px}
@media only screen and (max-width:520px){
  .outside{padding:12px 8px!important}.pad{padding-left:21px!important;padding-right:21px!important}
  .headline{font-size:26px!important;letter-spacing:-.7px!important}
  .illustration{width:74px!important}.illustration img{width:74px!important;height:auto!important}
  .digits{font-size:29px!important;letter-spacing:6px!important}
  .idea-index{width:40px!important}
}
@media only screen and (max-width:359px){.illustration{display:none!important}}
</style></head>
<body style="margin:0;padding:0;background:#f0f3f9;font-family:${FONT};color:${INK};-webkit-text-size-adjust:100%">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all">${escapeHtml(preheader.trim().slice(0,150))}${'&#8204;&nbsp;'.repeat(36)}</div>
<table ${table} width="100%" bgcolor="#f0f3f9"><tr><td class="outside" align="center" style="padding:30px 14px">
<!--[if mso]><table role="presentation" width="600" align="center"><tr><td><![endif]-->
<table ${table} width="100%" align="center" bgcolor="#ffffff" style="max-width:600px;table-layout:fixed;border-radius:18px;overflow:hidden;box-shadow:0 4px 24px #1324500a">
<tr><td class="pad" style="padding:23px 36px;border-bottom:1px solid ${LINE}">
<a href="${home}" style="font:700 21px/32px ${FONT};letter-spacing:-.8px;text-decoration:none;color:${INK}"><img src="${ASSETS}/logo/icon-192.png" width="34" height="34" alt="" style="border:0;vertical-align:middle;border-radius:9px;margin-right:9px"><span style="vertical-align:middle">LessonCloud</span></a>
</td></tr>
${rows}
</table>
<table ${table} width="100%" align="center" style="max-width:600px"><tr><td align="center" style="padding:22px 10px 0;font:400 12px/21px ${FONT};color:${DIM}">
${manage ? `<p style="margin:0 0 12px">You subscribed to Plan Your Week.<br>${footerLink(escapeHtml(manage), 'Unsubscribe in your account')}</p>` : ''}
LessonCloud &nbsp;·&nbsp; Developed by MotionWave Studios<br>
${footerLink('mailto:support@lessoncloud.app','support@lessoncloud.app')} &nbsp;·&nbsp; ${footerLink(home + '/terms','Terms')} &nbsp;·&nbsp; ${footerLink(home + '/privacy','Privacy')}
</td></tr></table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr></table></body></html>`;
}
