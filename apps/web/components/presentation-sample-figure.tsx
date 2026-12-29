import type { PresentationTemplateId } from '@lessoncloud/types';

const captions: Record<PresentationTemplateId, string> = {
  freeform: 'Trace the tail and the paired fins.',
  'look-closely': 'A section through Earth, from the surface to the centre.',
  'predict-first': 'Gear A turns clockwise. Follow each point of contact.',
  'side-by-side': 'Leaf cell and animal cell, simplified for comparison.',
  'take-a-side': 'A proposed reservoir upstream of a dam near a village.',
  'teach-back': 'Trace light from the front of the eye to the retina.',
  'find-the-rule': 'The cone and cylinder have equal radii and heights.',
  'zoom-in': 'Equal numbers of water molecules in ice and liquid water.',
  'read-the-evidence': 'Pool with steps at both ends and a drain. Schematic plan.',
};

function drawing(id: PresentationTemplateId) {
  switch (id) {
    case 'freeform':
      return <>
        <path d="M120 130Q220 0 394 130Q245 263 120 130L40 195L58 131L40 65Z" fill="#8cd8d4" />
        <path d="M153 104L227 32L268 69M221 133L160 178Q210 185 244 144M303 87Q257 135 303 173" fill="#4ea4bf" />
        <circle cx="337" cy="115" r="8" fill="currentColor"/>
      </>;
    case 'look-closely':
      return [108,101,58,23].map((r,i) =>
        <circle key={r} cx="220" cy="130" r={r} fill={['#437a80','#df8054','#ffbf55','#fff4bd'][i]} />);
    case 'predict-first':
      return ['A','B','C','D'].map((name,i) => (
        <g key={name} transform={`translate(${70+i*100} 125) rotate(${i%2*15})`}>
          <circle r="44" fill={i ? '#d3e3ff' : '#ffd565'} />
          <circle r="48" fill="none" strokeWidth="12" strokeDasharray="12.57 12.57"/>
          <circle r="9" fill="#fff"/>
          <text y="87" transform={`rotate(${-i%2*15})`}>{name}</text>
        </g>
      ));
    case 'side-by-side':
      return <>
        <rect x="23" y="46" width="174" height="168" rx="14" fill="#d8eedb" strokeWidth="7"/>
        <rect x="39" y="62" width="142" height="136" rx="10" fill="#f6fff9"/>
        <rect x="51" y="72" width="87" height="87" rx="20" fill="#c0e7ef"/>
        <ellipse cx="327" cy="130" rx="89" ry="75" fill="#ffdfcb"/>
        {[154,321].map(x=><circle key={x} cx={x} cy={x===154?166:130} r="22" fill="#a8a2e5"/>)}
        {[86,120].map(y=><ellipse key={y} cx="160" cy={y} rx="12" ry="7" fill="#68b689"/>)}
      </>;
    case 'take-a-side':
      return <>
        <path d="M15 181L116 39L211 146L333 62L425 182V215H15Z" fill="#c8e4cb"/>
        <path d="M15 125H245V180H425V215H15" fill="#8acced"/>
        <path d="M234 105H251L278 215H234Z" fill="#9ca7b9"/>
        {[303,358].map(x=><path key={x} transform={`translate(${x} 133)`} d="M0 40V0L20 -18L40 0V40Z" fill="#fff2d1"/>)}
      </>;
    case 'teach-back':
      return <>
        <path d="M300 121L408 148V178L292 161" fill="#f4bf6b"/>
        <circle cx="215" cy="130" r="105" fill="#ffead9"/>
        <path d="M285 65Q336 130 285 195" stroke="#d36952" strokeWidth="9" fill="none"/>
        <ellipse cx="161" cy="130" rx="16" ry="53" fill="#97d7eb"/>
        <path d="M17 95H160L308 130L160 165H17" stroke="#3967ce" fill="none"/>
      </>;
    case 'find-the-rule':
      return [113,327].map((x,i)=><g key={x} transform={`translate(${x} 0)`}>
        <path d={i ? 'M-74 54V205H74V54Z' : 'M-74 205L0 54L74 205Z'} fill={i?'#b9daff':'#ffcba1'}/>
        {!!i && <ellipse cy="54" rx="74" ry="20" fill="#e5f3ff"/>}
        <ellipse cy="205" rx="74" ry="20" fill="white" fillOpacity=".6"/>
        <path d="M0 54V205H74" fill="none" strokeDasharray="5 6"/>
        <text x="-14" y="150">h</text><text x="41" y="199">r</text>
      </g>);
    case 'zoom-in':
      return <>
        {[[56,84],[110,52],[164,84],[164,150],[110,182],[56,150],[288,108],[325,87],[366,108],[351,151],[309,158],[323,124]].map(([x,y],i)=>
          <circle key={i} cx={x} cy={y} r="15" fill="#8dc9ef"/>)}
        <text x="110" y="237">Ice</text><text x="327" y="237">Liquid water</text>
      </>;
    case 'read-the-evidence':
      return <>
        <rect x="43" y="38" width="354" height="184" fill="#f3dcb6"/>
        <rect x="66" y="59" width="308" height="142" fill="#a7d5da"/>
        {[0,1,2,3,4].map(i=><path key={i} d={`M${67+i*11} 95v70 M${373-i*11} 95v70`}/>)}
        <path d="M250 202V247H415" strokeWidth="10" fill="none"/>
      </>;
  }
}

export function SampleFigure({ id }: { id: PresentationTemplateId }) {
  return <figure className="teaching-figure">
    <svg viewBox="0 0 440 265" role="img" aria-label={captions[id]} stroke="currentColor"
      strokeWidth="2.5" strokeLinejoin="round" textAnchor="middle">{drawing(id)}</svg>
    <figcaption>{captions[id]}</figcaption>
  </figure>;
}
