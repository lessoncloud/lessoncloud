'use client';
import { createContext, useContext, useState, type ReactNode } from 'react';
import { plural } from '@/lib/format';
import { changeAccounts, type BulkOutcome } from '@/server/bulk-actions';
import type { Result } from '@/server/run';
import { ActionButton, REASON } from './actions';
import { Notice } from './ui';

interface Person { id: string; name: string }
interface Selection { people: Person[]; chosen: ReadonlySet<string>; set: (ids: string[]) => void }
const Context = createContext<Selection>({ people: [], chosen: new Set(), set: () => undefined });
const box = 'h-4 w-4 accent-[var(--brand)]';

export function PickAll() {
  const { people, chosen, set } = useContext(Context);
  const all = people.length > 0 && people.every((p) => chosen.has(p.id));
  return (
    <input
      type="checkbox" className={box} aria-label="Select everyone on this page" disabled={!people.length} checked={all}
      ref={(node) => { if (node) node.indeterminate = !all && chosen.size > 0; }}
      onChange={() => set(all ? [] : people.map((p) => p.id))}
    />
  );
}

export function Pick({ id, name }: Person) {
  const { people, chosen, set } = useContext(Context);
  if (!people.some((p) => p.id === id)) return null;
  return <input type="checkbox" className={box} aria-label={`Select ${name}`} checked={chosen.has(id)} onChange={() => set(chosen.has(id) ? [...chosen].filter((c) => c !== id) : [...chosen, id])} />;
}

/** Lets an administrator make one change to several of the accounts listed inside it. */
export function Bulk({ people, children }: { people: Person[]; children: ReactNode }) {
  const [ids, setIds] = useState<string[]>([]);
  const [problems, setProblems] = useState<BulkOutcome['problems']>([]);
  const picked = people.filter((p) => ids.includes(p.id));
  const who = plural(picked.length, 'account');
  const act = (change: string) => async (form: Record<string, unknown>): Promise<Result<unknown>> => {
    const result = await changeAccounts({ ...form, change, people: picked });
    if (result.ok) {
      setProblems(result.data?.problems ?? []);
      setIds([]);
    }
    return result;
  };
  return (
    <Context.Provider value={{ people, chosen: new Set(ids), set: setIds }}>
      {problems.length > 0 && (
        <div className="mb-4">
          <Notice>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="font-semibold">Not changed</p>
                <ul className="mt-1 grid gap-1">{problems.map((p, i) => <li key={i}>{p.name}: {p.why}</li>)}</ul>
              </div>
              <button type="button" className="btn btn-plain" onClick={() => setProblems([])}>Close</button>
            </div>
          </Notice>
        </div>
      )}
      {children}
      {/* Kept mounted, so an open dialog can finish after the selection is cleared. */}
      <div role="region" aria-label="Selected accounts" hidden={!picked.length} className="sticky bottom-4 z-20 mt-4 rounded-card border border-line bg-surface p-3 shadow-float">
        <div className="flex flex-wrap items-center gap-2">
          <p className="mr-auto px-1 font-semibold" aria-live="polite">{who} selected</p>
          <ActionButton small label="Message" title={`Message ${who}`} confirm="Send" action={act('message')} text="Each person gets it in their LessonCloud notifications and by email."
            fields={[{ name: 'title', label: 'Title', minLength: 3, maxLength: 120 }, { name: 'body', label: 'Message', type: 'textarea', minLength: 5, maxLength: 1000 }]} />
          <ActionButton small label="Add credits" title={`Add credits to ${who}`} confirm="Add credits" action={act('credits')} text="Each person gets this many credits, and is told."
            fields={[{ name: 'amount', label: 'Credits for each person', type: 'number', max: 100_000, hint: 'Up to 100,000 for the whole group at once.' }, REASON, { name: 'note', label: 'Message to them (optional)', type: 'textarea', maxLength: 300, optional: true }]} />
          <ActionButton small label="Sign out" title={`Sign out ${who}?`} confirm="Sign out" action={act('signout')} text="They’re signed out on every device and can sign in again." />
          <ActionButton small label="Restore" title={`Restore ${who}?`} confirm="Restore" action={act('restore')} fields={[REASON]} text="Suspended accounts can sign in again. Others aren’t changed." />
          <ActionButton small label="Suspend" title={`Suspend ${who}?`} confirm="Suspend" tone="danger" action={act('suspend')} fields={[REASON]} text="They’re signed out now and can’t sign in until restored." />
          <button type="button" className="btn btn-plain !min-h-8 !px-2.5 !text-xs" onClick={() => setIds([])}>Clear</button>
        </div>
      </div>
    </Context.Provider>
  );
}
