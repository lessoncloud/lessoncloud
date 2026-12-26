'use client';
import { useState } from 'react';
import { count } from '@/lib/format';

interface Series { label: string; color: string }
const H = 150;

/** Daily bars, stacked when there are two series. Every value is also in the table below it. */
export function BarChart({ title, days, series }: { title: string; days: { date: string; values: number[] }[]; series: Series[] }) {
  const [at, setAt] = useState<number | null>(null);
  const totals = days.map((day) => day.values.reduce((sum, value) => sum + value, 0));
  const peak = Math.max(...totals, 1);
  const unit = 10 ** Math.floor(Math.log10(peak));
  const step = Math.max(1, [0.5, 1, 2, 5].map((n) => n * unit).find((n) => peak / n <= 4) ?? unit * 5);
  const top = Math.ceil(peak / step) * step;
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
  const label = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  const day = at === null ? null : days[at]!;
  return (
    <figure>
      <figcaption className="sr-only">{title}</figcaption>
      {series.length > 1 && (
        <ul className="mb-3 flex gap-4 text-xs text-ink-dim">
          {series.map((s) => (
            <li key={s.label} className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: s.color }} /> {s.label}</li>
          ))}
        </ul>
      )}
      {!totals.some(Boolean) ? (
        <p className="grid place-items-center text-ink-dim" style={{ height: H }}>Nothing in this period.</p>
      ) : (
        <div className="grid grid-cols-[auto_1fr] gap-x-2" onPointerLeave={() => setAt(null)}>
          <div className="relative w-7 text-right text-xs tabular-nums text-ink-dim" style={{ height: H }} aria-hidden>
            {ticks.map((tick) => <span key={tick} className="absolute right-0 translate-y-1/2" style={{ bottom: `${(tick / top) * 100}%` }}>{count(tick)}</span>)}
          </div>
          <div className="relative" style={{ height: H }}>
            {ticks.map((tick) => <span key={tick} className="absolute inset-x-0 h-px bg-line" style={{ bottom: `${(tick / top) * 100}%` }} aria-hidden />)}
            <div className="absolute inset-0 flex">
              {days.map((d, index) => (
                <button
                  key={d.date}
                  type="button"
                  tabIndex={index === (at ?? days.length - 1) ? 0 : -1}
                  aria-label={`${label(d.date)}: ${series.map((s, i) => `${count(d.values[i]!)} ${s.label.toLowerCase()}`).join(', ')}`}
                  onPointerEnter={() => setAt(index)}
                  onFocus={() => setAt(index)}
                  onBlur={() => setAt(null)}
                  onKeyDown={(event) => {
                    const move = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0;
                    const next = event.currentTarget.parentElement?.children[index + move];
                    if (move && next instanceof HTMLElement) next.focus();
                  }}
                  className={`flex h-full min-w-0 flex-1 flex-col-reverse items-center gap-0.5 px-px ${at === index ? 'bg-ground' : ''}`}
                >
                  {d.values.map((value, i) =>
                    value ? (
                      <span
                        key={i}
                        className={`w-full max-w-5 shrink-0 ${d.values.slice(i + 1).some(Boolean) ? '' : 'rounded-t'}`}
                        style={{ height: `max(2px, calc(${(value / top) * 100}% - ${i ? 2 : 0}px))`, background: series[i]!.color }}
                      />
                    ) : null,
                  )}
                </button>
              ))}
            </div>
            {day && at !== null && (
              <div
                className="pointer-events-none absolute top-0 z-10 whitespace-nowrap rounded-control bg-night px-3 py-2 text-xs text-white shadow-float"
                style={at < days.length / 2 ? { left: `${((at + 1) / days.length) * 100}%` } : { right: `${((days.length - at) / days.length) * 100}%` }}
              >
                <p className="mb-0.5 text-[#c3c7d6]">{label(day.date)}</p>
                {series.map((s, i) => <p key={s.label}><strong>{count(day.values[i]!)}</strong> {s.label.toLowerCase()}</p>)}
              </div>
            )}
          </div>
          <span />
          <div className="mt-1.5 flex justify-between text-xs text-ink-dim" aria-hidden><span>{label(days[0]!.date)}</span><span>{label(days.at(-1)!.date)}</span></div>
        </div>
      )}
      <details className="mt-3 text-xs">
        <summary className="cursor-pointer text-ink-dim">Show as a table</summary>
        <div className="mt-2 max-h-48 overflow-y-auto">
          <table className="table">
            <thead><tr><th>Day (UTC)</th>{series.map((s) => <th key={s.label}>{s.label}</th>)}</tr></thead>
            <tbody>{[...days].reverse().map((d) => <tr key={d.date}><td className="!py-1.5">{label(d.date)}</td>{d.values.map((v, i) => <td key={i} className="!py-1.5 tabular-nums">{count(v)}</td>)}</tr>)}</tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}
