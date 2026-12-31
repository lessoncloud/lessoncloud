import { ActionButton, REASON } from '@/components/actions';
import { plural } from '@/lib/format';
import type { Certificate, Workshop } from '@/server/academy';
import {
  cancelWorkshop, changeHost, correctName, editWorkshop, reinstateWorkshop, releaseDayTwo, restoreCertificate, setHosting, setJoining, withdrawCertificate,
} from '@/server/academy-actions';

/** Written out: REASON comes from a client component, so a copy of it made here would be empty. */
const WHY = { name: 'reason', label: 'Reason', type: 'textarea' as const, minLength: 5, maxLength: 500, hint: 'The host and attendees see this.' };
const FORMAT = [{ value: 'in_person', label: 'In person' }, { value: 'online', label: 'Online' }, { value: 'mixed', label: 'In person and online' }];

export function WorkshopActions({ workshop: w, hosts, unfinished }: { workshop: Workshop; hosts: { id: string; label: string }[]; unfinished: number }) {
  const input = { id: w.id };
  if (w.cancelled)
    return <ActionButton label="Reinstate" tone="primary" title="Put this workshop back on?" confirm="Reinstate" action={reinstateWorkshop} input={input} fields={[REASON]} text="People in it can carry on where they stopped. They aren’t told automatically, and joining stays closed until you open it." />;
  return (
    <>
      <ActionButton
        label="Edit" title="Edit workshop" confirm="Save" action={editWorkshop} input={input} text="The host and attendees see this straight away, but aren’t emailed."
        fields={[
          { name: 'title', label: 'Name', value: w.title, minLength: 3, maxLength: 100 },
          { name: 'institution', label: 'Institution', value: w.institution ?? '', minLength: 2, maxLength: 160 },
          { name: 'venue', label: 'Venue (optional)', value: w.venue ?? '', maxLength: 200, optional: true },
          { name: 'city', label: 'City', value: w.city ?? '', minLength: 2, maxLength: 100 },
          { name: 'country', label: 'Country', value: w.country ?? '', minLength: 2, maxLength: 80 },
          { name: 'from', label: 'First day', type: 'date', value: w.from ?? '' },
          { name: 'to', label: 'Last day', type: 'date', value: w.to ?? '' },
          { name: 'format', label: 'How it runs', type: 'select', options: FORMAT, value: w.format },
          { name: 'expected', label: 'Expected attendees (optional)', type: 'number', max: 5000, value: w.expected === null ? '' : String(w.expected), optional: true },
          { name: 'meeting', label: 'Meeting link (optional)', value: w.meeting ?? '', maxLength: 300, optional: true, hint: 'Only kept for online or mixed workshops.' },
        ]}
      />
      {w.open ? (
        <ActionButton label="Close joining" title="Stop new people joining?" confirm="Close joining" action={setJoining} input={{ ...input, open: false }} text="The code and joining link stop working. People already in the workshop carry on. The host can open it again." />
      ) : (
        <ActionButton label="Open joining" title="Let new people join?" confirm="Open joining" action={setJoining} input={{ ...input, open: true }} text="Anyone with the code or joining link can join." />
      )}
      {w.day === 1 && (
        <ActionButton label="Release Day 2" title="Release Day 2?" confirm="Release Day 2" action={releaseDayTwo} input={input} text={`Hosts normally do this. ${plural(unfinished, 'person gets', 'people get')} an email that Day 2 is open. It can’t be closed again.`} />
      )}
      {!w.rewarded && hosts.length > 0 && (
        <ActionButton label="Change host" title="Give this workshop to another host" confirm="Change host" action={changeHost} input={input}
          text="The new host manages it and earns the hosting reward. The old host no longer sees it."
          fields={[{ name: 'host', label: 'New host', type: 'select', options: hosts.map((h) => ({ value: h.id, label: h.label })) }, REASON]} />
      )}
      <ActionButton label="Cancel workshop" tone="danger" title="Cancel this workshop?" confirm="Cancel workshop" action={cancelWorkshop} input={input}
        text={`Nobody can join or continue it. The host and ${plural(unfinished, 'person', 'people')} without a certificate are notified and emailed. Certificates already given stay valid.`}
        fields={[WHY]} />
    </>
  );
}

export function CertificateActions({ certificate: c }: { certificate: Pick<Certificate, 'id' | 'recipient' | 'withdrawn'> }) {
  const input = { id: c.id };
  return (
    <div className="flex gap-2">
      <ActionButton small label="Correct name" name={`Correct the name on ${c.recipient}’s certificate`} title="Correct the name on this certificate" confirm="Save name" action={correctName} input={input}
        text="The certificate keeps its link and date. Changing the name on the account doesn’t change certificates." fields={[{ name: 'name', label: 'Name on the certificate', value: c.recipient, minLength: 2, maxLength: 120 }, REASON]} />
      {c.withdrawn ? (
        <ActionButton small label="Restore" name={`Restore ${c.recipient}’s certificate`} tone="primary" title="Make this certificate valid again?" confirm="Restore" action={restoreCertificate} input={input} fields={[REASON]} text="Its public page shows it as verified again." />
      ) : (
        <ActionButton small label="Withdraw" name={`Withdraw ${c.recipient}’s certificate`} tone="danger" title="Withdraw this certificate?" confirm="Withdraw" action={withdrawCertificate} input={input} fields={[REASON]}
          text="Anyone who opens its link sees that it’s no longer valid, without the reason. The person isn’t told automatically. Credits the host earned stay with them." />
      )}
    </div>
  );
}

export function HostAction({ host: h }: { host: { id: string; name: string; status: string } }) {
  if (h.status === 'stopped')
    return <ActionButton small label="Allow hosting" name={`Allow ${h.name} to host`} tone="primary" title={`Let ${h.name} host again?`} confirm="Allow" action={setHosting} input={{ id: h.id, allowed: true }} fields={[REASON]} text="They can create and manage workshops again if they are a Pioneer or an administrator." />;
  return (
    <ActionButton small label="Stop hosting" name={`Stop ${h.name} hosting`} tone="danger" title={`Stop ${h.name} hosting workshops?`} confirm="Stop hosting" action={setHosting} input={{ id: h.id, allowed: false }} fields={[REASON]}
      text="They can’t create or manage workshops. Attendees of workshops they already run can carry on, so give those to another host or cancel them. They stay a Pioneer and aren’t told automatically." />
  );
}
