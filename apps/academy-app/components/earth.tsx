'use client';

import { useState } from 'react';

const layers = [
  ['Crust', 'The thin, rocky surface we live on.', '#0f766e'],
  ['Mantle', 'Hot, solid rock flows slowly beneath the crust.', '#c2410c'],
  ['Outer core', 'Moving liquid metal generates Earth’s magnetic field.', '#ad381f'],
  ['Inner core', 'Intense pressure keeps this hot metal solid.', '#945600'],
] as const;

export function Earth() {
  const [selected, select] = useState(0);
  return (
    <figure className="earth">
      <svg viewBox="0 0 440 310" role="img" aria-label="Cutaway of Earth showing the rocky crust and mantle around a two-part metal core. Layers are not to scale.">
        <defs>
          {[
            ['ocean', '#96e7ff', '#4475ed', '#282387'],
            ['land', '#acffce', '#35c7ae', '#17678e'],
            ['rock', '#ffc177', '#ff8244', '#bf3924'],
            ['metal', '#ffb450', '#f44723', '#9f1e26'],
            ['sun', '#ffffea', '#ffdf63', '#ff942b'],
          ].map(([id, light, mid, dark]) => (
            <radialGradient key={id} id={id} cx=".29" cy=".22" r=".8">
              <stop stopColor={light}/><stop offset=".63" stopColor={mid}/><stop offset="1" stopColor={dark}/>
            </radialGradient>
          ))}
          <clipPath id="sphere"><circle r="126"/></clipPath>
          <filter id="blur"><feGaussianBlur stdDeviation="6"/></filter>
        </defs>
        <ellipse cx="220" cy="293" rx="99" ry="7" fill="#5040ac" opacity=".21" filter="url(#blur)"/>
        <g transform="translate(220 148)">
          <ellipse rx="199" ry="58" transform="rotate(-20)" fill="none" stroke="#aaa4ed" strokeDasharray="5 5"/>
          <circle r="126" fill="url(#ocean)"/>
          <g clipPath="url(#sphere)">
            <path fill="url(#land)" d="M-123-60L-95-105 -22-131 0-117 -19-100 -32-102 -42-88 -36-80 -17-84 -6-70 -28-59 -34-45 -49-38 -56-21 -64-30 -76-27 -71-14 -49 4 -34 0 -8 11 0 23 21 32 9 53 0 55 -5 73 -26 92 -26 110 -37 104 -41 76 -39 47 -54 29 -51 11 -76-6 -94-37 -92-59 -110-66Z M-6-128L43-125 26-93 4-81 -5-103 5-115Z M45-74L78-98 136-60 133 86 67 107 53 68 38 38 14 31 6 13 22-15 49-23 32-37 51-56Z"/>
            <path d="M-117-32Q-70-45-54-36M-87-72Q-58-88-33-88M-100 46Q-74 55-61 52M-8 86L9 78" stroke="white" opacity=".46" strokeWidth="5" strokeLinecap="round" fill="none"/>
          </g>
          <path d="M20-124A126 126 0 0 1 20 124L-10 0Z" fill="#252466"/>
          <path d="M24-118A120 120 0 0 1 24 118L-9 0Z" fill="url(#rock)"/>
          <path d="M12-70A71 71 0 0 1 12 70L-9 0Z" fill="url(#metal)" stroke="#ffce69" strokeWidth="2"/>
          <circle r="32" fill="url(#sun)"/>
          {[[ -98,-74],[80,-51],[50,26],[0,0]].map(([x,y],i)=>(
            <g key={i} transform={`translate(${x} ${y})`} opacity={selected===i?1:.45}>
              <circle r={selected===i?10:4} fill="none" stroke="white" strokeWidth="2"/>
              <circle r="4" fill="white"/>
            </g>
          ))}
          <circle cx="-169" cy="83" r="7" fill="#f97316"/>
          <circle cx="168" cy="-84" r="5" fill="#6456e7"/>
        </g>
      </svg>
      <div role="group" aria-label="Explore Earth’s layers" className="flex flex-wrap justify-center gap-1">
        {layers.map(([name,,color],i)=>(
          <button type="button" key={name} aria-pressed={selected===i} onClick={()=>select(i)}>
            <span style={{background:color}}/>{name}
          </button>
        ))}
      </div>
      <figcaption aria-live="polite" className="mt-3 min-h-10 text-center text-sm text-ink-dim">{layers[selected]?.[1]}</figcaption>
    </figure>
  );
}
