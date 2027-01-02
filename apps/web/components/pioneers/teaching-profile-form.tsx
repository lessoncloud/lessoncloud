'use client';
import { useQueryClient } from '@tanstack/react-query';
import { Check } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { apiFetch, ApiRequestError } from '../../lib/api';
import {
  BOARDS,
  CLASS_SIZES,
  COUNTRIES,
  DEVICES,
  HEARD_FROM,
  HIGHER_GRADES,
  INSTITUTIONS,
  INTERNET,
  LANGUAGES,
  PASSPORT_REWARD,
  ROLES,
  SCHOOL_GRADES,
  SUBJECTS,
  YEARS,
  basicsDone,
  isHigherEd,
  passportDone,
  type PioneerMe,
  type TeachingProfile,
} from '../../lib/pioneers';
import { useRegionalSettings } from '../../lib/regional-settings';
import styles from './pioneers.module.css';
import { InlineProblem } from '../ui/problem';

type Option = { value: string; label: string };

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className={styles.field}>
      <span className={styles.label}>{label}</span>
      {hint && <span className={styles.hint}>{hint}</span>}
      {children}
    </div>
  );
}

function Select({ value, options, onChange, placeholder = 'Choose…' }: { value?: string | null; options: Option[]; onChange: (v: string | null) => void; placeholder?: string }) {
  return (
    <select className={styles.input} value={value ?? ''} onChange={(e) => onChange(e.target.value || null)}>
      <option value="">{placeholder}</option>
      {options.map((o) => (
        <option key={o.value} value={o.value}>{o.label}</option>
      ))}
    </select>
  );
}

function Chips({ value = [], options, onChange }: { value?: string[]; options: Option[]; onChange: (v: string[]) => void }) {
  return (
    <div className={styles.chips} role="group">
      {options.map((o) => {
        const on = value.includes(o.value);
        return (
          <button
            key={o.value}
            type="button"
            className={styles.chip}
            aria-pressed={on}
            onClick={() => onChange(on ? value.filter((v) => v !== o.value) : [...value, o.value])}
          >
            {on && <Check size={13} aria-hidden />}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/**
 * The teaching profile (Pioneer Passport). `basicsOnly` shows just what's needed to apply; the full
 * form adds the classroom details that complete the Passport.
 */
export function TeachingProfileForm({ me, basicsOnly = false, onSaved }: { me: PioneerMe; basicsOnly?: boolean; onSaved?: (me: PioneerMe & { rewarded?: number }) => void }) {
  const client = useQueryClient();
  const { formatNumber } = useRegionalSettings();
  const [p, setP] = useState<TeachingProfile>(me.profile);
  const higher = isHigherEd(p.institution);
  const [state, setState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [error, setError] = useState('');
  const set = <K extends keyof TeachingProfile>(key: K, value: TeachingProfile[K]) => {
    setP((prev) => ({ ...prev, [key]: value }));
    setState('idle');
  };
  const basics = basicsDone(p),
    full = passportDone(p);

  async function save() {
    setState('saving');
    setError('');
    try {
      const next = await apiFetch<PioneerMe & { rewarded?: number }>('/pioneers/profile', { method: 'PUT', body: p });
      client.setQueryData(['pioneer'], next);
      if (next.rewarded) void client.invalidateQueries({ queryKey: ['credits'] });
      setState('saved');
      onSaved?.(next);
    } catch (cause) {
      setState('idle');
      setError(cause instanceof ApiRequestError ? cause.message : 'Your answers could not be saved. Try again.');
    }
  }

  return (
    <form
      className={styles.form}
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <div className={styles.grid2}>
        <Field label="I am a">
          <Select value={p.role} options={ROLES} onChange={(v) => set('role', v as TeachingProfile['role'])} />
        </Field>
        <Field label="I teach at a">
          <Select
            value={p.institution}
            options={INSTITUTIONS}
            onChange={(v) => set('institution', v as TeachingProfile['institution'])}
          />
        </Field>
        <Field label="Country">
          <Select value={p.country} options={COUNTRIES} onChange={(v) => set('country', v as TeachingProfile['country'])} />
        </Field>
        <Field label="City or town">
          <input className={styles.input} value={p.city ?? ''} maxLength={120} onChange={(e) => set('city', e.target.value)} />
        </Field>
        <Field label={higher ? 'College or university' : 'School, college or university'}>
          <input className={styles.input} value={p.school ?? ''} maxLength={200} onChange={(e) => set('school', e.target.value)} />
        </Field>
        <Field label={higher ? 'Syllabus or curriculum' : 'Board, curriculum or syllabus'}>
          <Select value={p.board} options={BOARDS} onChange={(v) => set('board', v as TeachingProfile['board'])} />
        </Field>
        {p.board === 'other' ? (
          <Field label="Which one?">
            <input className={styles.input} value={p.boardOther ?? ''} maxLength={120} onChange={(e) => set('boardOther', e.target.value)} />
          </Field>
        ) : (
          <Field label={higher ? 'Students in a class or lecture, on average' : 'Students in a class, on average'}>
            <Select value={p.classSize} options={CLASS_SIZES} onChange={(v) => set('classSize', v as TeachingProfile['classSize'])} />
          </Field>
        )}
        {p.board === 'other' && (
          <Field label={higher ? 'Students in a class or lecture, on average' : 'Students in a class, on average'}>
            <Select value={p.classSize} options={CLASS_SIZES} onChange={(v) => set('classSize', v as TeachingProfile['classSize'])} />
          </Field>
        )}
      </div>
      <Field label={higher ? 'Years I teach' : 'Classes or years I teach'}>
        {/* College and university levels first for lecturers, school classes first for everyone else. */}
        <Chips
          value={p.grades}
          options={higher ? [...HIGHER_GRADES, ...SCHOOL_GRADES] : [...SCHOOL_GRADES, ...HIGHER_GRADES]}
          onChange={(v) => set('grades', v as TeachingProfile['grades'])}
        />
      </Field>
      <Field label="Subjects I teach">
        <Chips value={p.subjects} options={SUBJECTS} onChange={(v) => set('subjects', v as TeachingProfile['subjects'])} />
      </Field>

      {!basicsOnly && (
        <fieldset className={styles.passportExtra}>
          <legend>
            {higher ? 'Your teaching' : 'Your classroom'}{' '}
            <span className={styles.hint}>
              {me.passportRewarded
                ? 'Thank you, your Passport is complete.'
                : `Answer these too and earn ${formatNumber(PASSPORT_REWARD)} credits.`}
            </span>
          </legend>
          <div className={styles.grid2}>
            <Field label="State or region">
              <input className={styles.input} value={p.region ?? ''} maxLength={120} onChange={(e) => set('region', e.target.value)} />
            </Field>
            <Field label="Years teaching">
              <Select value={p.yearsTeaching} options={YEARS} onChange={(v) => set('yearsTeaching', v as TeachingProfile['yearsTeaching'])} />
            </Field>
            <Field label="Sections or class groups I teach" hint="Optional">
              <input
                className={styles.input}
                type="number"
                min={0}
                max={60}
                value={p.sections ?? ''}
                onChange={(e) => set('sections', e.target.value === '' ? null : Math.min(60, Math.max(0, Number(e.target.value))))}
              />
            </Field>
            <Field label="Internet in class">
              <Select value={p.internet} options={INTERNET} onChange={(v) => set('internet', v as TeachingProfile['internet'])} />
            </Field>
            <Field label="How did you hear about LessonCloud?">
              <Select value={p.heardFrom} options={HEARD_FROM} onChange={(v) => set('heardFrom', v as TeachingProfile['heardFrom'])} />
            </Field>
          </div>
          <Field label="Languages I teach in">
            <Chips value={p.languages} options={LANGUAGES} onChange={(v) => set('languages', v as TeachingProfile['languages'])} />
          </Field>
          <Field label="What we have in class">
            <Chips value={p.devices} options={DEVICES} onChange={(v) => set('devices', v as TeachingProfile['devices'])} />
          </Field>
          <label className={styles.check}>
            <input type="checkbox" checked={!!p.researchOptIn} onChange={(e) => set('researchOptIn', e.target.checked)} />
            <span>
              LessonCloud may use my answers, without my name, to research how schools, colleges and universities teach. Change this any time.
            </span>
          </label>
        </fieldset>
      )}

      <p className={styles.privacy}>
        We use these answers to shape LessonCloud for classrooms and lecture halls like yours. They are never shown to other
        teachers or sold. The Pioneer Circle shows only your first name and city.
      </p>
      {error && <InlineProblem>{error}</InlineProblem>}
      <div className={styles.formActions}>
        <span className={styles.hint}>
          {basics ? (full ? 'Everything answered.' : 'Enough to apply.') : 'Answer the questions above to apply.'}
        </span>
        <button className={styles.primary} disabled={state === 'saving'}>
          {state === 'saving' ? 'Saving…' : state === 'saved' ? 'Saved' : 'Save answers'}
        </button>
      </div>
    </form>
  );
}
