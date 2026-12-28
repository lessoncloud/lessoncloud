import { useEffect, useState } from 'react';
import { Earth } from '../earth';
import { beats, recall, sortItems, type Answer, type Frame } from '@/lib/workshop';

function Timer() {
  const [seconds, setSeconds] = useState(600);
  const [end, setEnd] = useState(0);
  useEffect(() => {
    if (!end) return;
    const timer = setInterval(() => {
      const left = Math.max(0, Math.ceil((end - Date.now()) / 1000));
      setSeconds(left);
      if (!left) setEnd(0);
    }, 250);
    return () => clearInterval(timer);
  }, [end]);
  return (
    <div className="lab">
      <p className="font-mono text-5xl">
        {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}
      </p>
      <div className="buttons">
        <button
          className="action"
          disabled={!seconds}
          onClick={() => setEnd(end ? 0 : Date.now() + seconds * 1000)}
        >
          {end ? 'Pause' : 'Start'}
        </button>
        {[10, 5].map((m) => (
          <button
            key={m}
            className="action secondary"
            onClick={() => {
              setSeconds(m * 60);
              setEnd(0);
            }}
          >
            {m} min · {m === 10 ? 'Teach' : 'Feedback'}
          </button>
        ))}
      </div>
    </div>
  );
}

export function Activity({ frame, a, set }: { frame: Frame; a: Answer; set: (v: Answer) => void }) {
  function value(index: number, v: string) {
    const values = [...a.values];
    values[index] = v;
    set({ ...a, values });
  }
  const volts = Number(a.values[0] ?? 6),
    ohms = Number(a.values[1] ?? 10),
    closed = a.values[2] !== 'open';
  return (
    <>
      {frame.activity === 'earth' && (
        <div className="lab">
          <Earth />
        </div>
      )}
      {frame.activity === 'timer' && <Timer />}
      {frame.activity === 'sort' &&
        sortItems.map((item, i) => (
          <label key={item}>
            {item}
            <select value={a.values[i] ?? ''} onChange={(e) => value(i, e.target.value)}>
              <option value="">Choose the phase</option>
              {beats.map((b) => (
                <option key={b}>{b}</option>
              ))}
            </select>
          </label>
        ))}
      {frame.activity === 'plan' && (
        <div className="lab">
          <div className="minutes">
            {['Total', ...beats].map((item, i) => (
              <label key={item}>
                {item}
                <input
                  type="number"
                  min={1}
                  max={180}
                  value={a.values[i] ?? ''}
                  onChange={(e) => value(i, e.target.value)}
                />
              </label>
            ))}
          </div>
          <div className="bar">
            {a.values.slice(1).map((v, i) => (
              <span
                key={i}
                style={{
                  flex: Math.max(0, Number(v)),
                  background: ['#f59e0b', '#6366f1', '#14b8a6', '#a855f7'][i],
                }}
              />
            ))}
          </div>
          <p>
            {a.values.slice(1).reduce((sum, x) => sum + Number(x), 0)} of {a.values[0] || 0} minutes allocated
          </p>
        </div>
      )}
      {frame.activity === 'circuit' && (
        <div className="lab">
          <svg
            viewBox="0 0 440 145"
            role="img"
            aria-label="An ideal voltage source, switch and resistor in series"
          >
            <g stroke={closed ? '#5141d1' : '#818599'} fill="none" strokeWidth="4" strokeLinejoin="round">
              <path d="M38 63V25H165 M226 25H400V120H300L290 110 270 130 250 110 230 130 210 110 190 130 180 120H38V78 M17 63H59 M27 78H49" />
              <path d={closed ? 'M165 25H226' : 'M165 25L219 4'} />
            </g>
            <text x="225" y="83" textAnchor="middle" fill="#262253" fontSize="31" fontWeight="700">
              {(closed ? volts / ohms : 0).toFixed(2)} A
            </text>
          </svg>
          <label>
            Voltage · {volts} V
            <input type="range" min="1" max="12" value={volts} onChange={(e) => value(0, e.target.value)} />
          </label>
          <label>
            Resistance · {ohms} Ω
            <input
              type="range"
              min="5"
              max="60"
              step="5"
              value={ohms}
              onChange={(e) => value(1, e.target.value)}
            />
          </label>
          <button className="action secondary" onClick={() => value(2, closed ? 'open' : 'closed')}>
            {closed ? 'Open' : 'Close'} switch
          </button>
        </div>
      )}
      {frame.activity === 'recall' &&
        recall.map(([q, ...options], i) => (
          <fieldset key={q}>
            <legend>
              {i + 1}. {q}
            </legend>
            {options.map((x, j) => (
              <label className="pick" key={x}>
                <input
                  type="radio"
                  name={'q' + i}
                  checked={a.values[i] === String(j + 1)}
                  onChange={() => value(i, String(j + 1))}
                />
                {x}
              </label>
            ))}
          </fieldset>
        ))}
      {frame.choices?.map((x) => (
        <label className="pick" key={x}>
          <input type="radio" name="choice" checked={a.values[0] === x} onChange={() => value(0, x)} />
          {x}
        </label>
      ))}
      {frame.fields?.map((label, i) => {
        const props = {
          value: a.text[i] ?? '',
          onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
            const text = [...a.text];
            text[i] = e.target.value;
            set({ ...a, text });
          },
        };
        return (
          <label key={label}>
            {label}
            {label === 'Planned teaching date' ? (
              <input type="date" {...props} />
            ) : (
              <textarea rows={2} maxLength={1200} {...props} />
            )}
          </label>
        );
      })}
      {frame.checks?.map((x, i) => (
        <label className="pick" key={x}>
          <input
            type="checkbox"
            checked={!!a.checked[i]}
            onChange={(e) => {
              const checked = [...a.checked];
              checked[i] = e.target.checked;
              set({ ...a, checked });
            }}
          />
          {x}
        </label>
      ))}
    </>
  );
}
