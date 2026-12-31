import { FEATURES, MAINTENANCE_MESSAGE, type Feature } from '@lessoncloud/db/platform-switches';
import { ActionButton, REASON } from '@/components/actions';
import { Badge, Notice, PageHead, Section } from '@/components/ui';
import { ago, dateTime } from '@/lib/format';
import { secured } from '@/server/auth';
import { serviceState } from '@/server/service';
import { endMaintenance, pauseFeature, resumeFeature, startMaintenance } from '@/server/service-actions';

export const metadata = { title: 'Service controls' };

export default async function Page() {
  const [, s] = await secured('service.manage', serviceState);
  const m = s.maintenance;
  return (
    <>
      <PageHead title="Service controls" note="Close LessonCloud for maintenance, or pause one part of it. Changes reach everyone within a minute, without a deployment." />
      <div className="grid gap-5">
        {!s.ready && <Notice tone="warn">These controls are off until migration 21 is run. Everything in LessonCloud is on.</Notice>}
        <Section title="Maintenance mode" aside={m ? <Badge tone="bad">On</Badge> : <Badge tone="good">Off</Badge>}>
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="grid max-w-2xl gap-2">
              {m ? (
                <>
                  <p className="font-semibold text-bad">LessonCloud is closed to everyone. Turned on {ago(m.at).toLowerCase()}{m.by && ` by ${m.by}`}.</p>
                  <p>People see: “{m.message ?? MAINTENANCE_MESSAGE}”</p>
                  <p className="text-ink-dim">{m.expectedEnd ? `They are told to expect it back by ${dateTime(m.expectedEnd)}. It doesn’t end by itself.` : 'They aren’t told when it will be back.'}</p>
                </>
              ) : (
                <p className="text-ink-dim">
                  Shows everyone a maintenance page and stops all saving, sign-in and AI requests. Open pages keep their unsaved work and come back by themselves. Lesson builds
                  already running can still save for about 5 minutes, and AI workers keep going, so wait before you change the database. This portal stays open.
                </p>
              )}
            </div>
            {m ? (
              <ActionButton label="Turn off" tone="primary" title="Open LessonCloud again?" text="Everyone can use it again within a minute." confirm="Turn off maintenance" action={endMaintenance} />
            ) : (
              <ActionButton
                label="Turn on" tone="danger" title="Close LessonCloud for maintenance?" text="Nobody can use LessonCloud until an administrator turns this off. All administrators are emailed." confirm="Turn on maintenance" action={startMaintenance} disabled={!s.ready}
                fields={[
                  { name: 'message', label: 'Message to people', type: 'textarea', optional: true, maxLength: 300, hint: `If empty: “${MAINTENANCE_MESSAGE}”` },
                  { name: 'minutes', label: 'Expected to take', type: 'select', optional: true, value: '', options: [{ value: '', label: 'Don’t say' }, { value: '15', label: '15 minutes' }, { value: '30', label: '30 minutes' }, { value: '60', label: '1 hour' }, { value: '120', label: '2 hours' }, { value: '240', label: '4 hours' }, { value: '480', label: '8 hours' }] },
                  REASON,
                ]}
              />
            )}
          </div>
        </Section>
        <Section title="Features">
          <ul className="-my-3 divide-y divide-line">
            {(Object.entries(FEATURES) as [Feature, (typeof FEATURES)[Feature]][]).map(([key, f]) => {
              const off = s.paused.get(key);
              return (
                <li key={key} className="flex flex-wrap items-start justify-between gap-4 py-4">
                  <div className="min-w-0 max-w-2xl flex-1 basis-64">
                    <p className="flex flex-wrap items-center gap-2 font-semibold">{f.label} {off ? <Badge tone="bad">Paused</Badge> : <Badge tone="good">On</Badge>}</p>
                    <p className="mt-1 text-ink-dim">{off ? `Paused ${ago(off.at).toLowerCase()}${off.by ? ` by ${off.by}` : ''}. People see: “${off.message ?? f.message}”` : `Pausing stops: ${f.stops}`}</p>
                  </div>
                  {off ? (
                    <ActionButton label="Turn on" name={`Turn on ${f.label}`} tone="primary" title={`Turn on ${f.label}?`} text="People can use it again within a minute." confirm="Turn on" action={resumeFeature} input={{ feature: key }} />
                  ) : (
                    <ActionButton
                      label="Pause" name={`Pause ${f.label}`} title={`Pause ${f.label}?`} text={f.stops} confirm="Pause" tone="danger" action={pauseFeature} input={{ feature: key }} disabled={!s.ready}
                      fields={[{ name: 'message', label: 'Message to people', type: 'textarea', optional: true, maxLength: 300, hint: `If empty: “${f.message}”` }, REASON]}
                    />
                  )}
                </li>
              );
            })}
          </ul>
        </Section>
      </div>
    </>
  );
}
