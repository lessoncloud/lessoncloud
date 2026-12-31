import { ActionButton } from '@/components/actions';
import { takeDownLesson } from '@/server/actions';
import { takeDownSimulation } from '@/server/report-actions';

const WHY = { name: 'reason', label: 'Reason', type: 'textarea' as const, minLength: 5, maxLength: 500, hint: 'The author sees this.' };

export function TakeDownLesson({ id, title }: { id: string; title: string }) {
  return (
    <ActionButton
      label="Take down" name={`Take down ${title}`} tone="danger" title="Take down this lesson?" confirm="Take down" action={takeDownLesson} input={{ id }} fields={[WHY]}
      text={<>“{title}” leaves the public library and its public link stops working. The author keeps a private copy but can’t publish it again unless you allow it. Credits refilled for it are taken back.</>}
    />
  );
}

export function TakeDownSimulation({ id, title }: { id: string; title: string }) {
  return (
    <ActionButton
      label="Take down" name={`Take down ${title}`} tone="danger" title="Take this down?" confirm="Take down" action={takeDownSimulation} input={{ id }} fields={[WHY]}
      text={<>“{title}” leaves the public galleries and its public link stops working. The author keeps it but can’t share it again unless you allow it. Public lessons that use it aren’t changed.</>}
    />
  );
}
