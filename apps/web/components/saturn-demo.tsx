import { useEffect, useState } from 'react';

// Orthographic projection of circular rings and latitude bands, viewed from above the equator.
const bands = ['#ae735a','#e79662','#ffc984','#f6a36c','#ffe1a2','#ffd28a','#ec9969','#e78856','#ffe3ad','#ffeac2','#ffc58a','#fca56e','#d47553','#f69865','#fcc383','#ffda98','#e29c73','#ad6659'];
const stars = Array.from({ length: 95 }, (_, i) => (
  <circle key={i} cx={(i * 233) % 600} cy={(i * i * 17 + i * 19) % 440} r={i % 7 === 0 ? 1.6 : .85} opacity={.25 + (i % 6) / 9} />
));

export function SaturnDemo() {
  const [angle, setAngle] = useState(19);
  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    let frame = 0;
    let start = 0;

    function animate(now: number) {
      // One smooth sweep from nearly edge-on to an open view and back.
      setAngle(19 + 17 * Math.sin((now - start) * 2 * Math.PI / 18000));
      frame = requestAnimationFrame(animate);
    }

    function syncMotion() {
      cancelAnimationFrame(frame);
      if (reduced.matches) {
        setAngle(19);
      } else {
        start = performance.now();
        frame = requestAnimationFrame(animate);
      }
    }

    syncMotion();
    reduced.addEventListener('change', syncMotion);
    return () => {
      cancelAnimationFrame(frame);
      reduced.removeEventListener('change', syncMotion);
    };
  }, []);

  const tilt = angle * Math.PI / 180;
  const depth = Math.sin(tilt);
  return (
    <figure className="planet">
      <svg viewBox="0 0 600 440" role="img" aria-label="Illustration of Saturn and its rings seen from different angles">
        <defs>
          <radialGradient id="shade" cx=".27" cy=".2" r=".8">
            <stop stopColor="#fff7d1" stopOpacity=".67"/>
            <stop offset=".48" stopColor="#ff9940" stopOpacity="0"/>
            <stop offset=".83" stopColor="#35193d" stopOpacity=".68"/>
            <stop offset=".98" stopColor="#151332" stopOpacity=".94"/>
            <stop offset="1" stopColor="#916b96" stopOpacity=".65"/>
          </radialGradient>
          <linearGradient id="ice">
            <stop stopColor="#d4cbfc"/><stop offset=".35" stopColor="#fff0d5"/>
            <stop offset=".78" stopColor="#b6a2df"/><stop offset="1" stopColor="#f2b99b"/>
          </linearGradient>
          <g id="rings" fill="none" stroke="url(#ice)">
            {[[163,14,.25],[174,5,.56],[193,30,.86],[202,7,.4],[215,4,.9],[235,25,.6],[252,3,.95],[260,1,.9]].map(([r,w,o])=>(
              <circle key={r} r={r} strokeWidth={w} opacity={o}/>
            ))}
          </g>
          <clipPath id="back"><rect x="-270" y="-270" width="540" height="270"/></clipPath>
          <clipPath id="front"><rect x="-270" width="540" height="270"/></clipPath>
          <clipPath id="globe"><circle r="137"/></clipPath>
        </defs>
        <g fill="white">{stars}</g>
        <g transform="translate(300 222) rotate(-24)">
          <use href="#rings" transform={`scale(1 ${depth})`} clipPath="url(#back)"/>
          <g clipPath="url(#globe)">
            <circle r="137" fill="#c08472"/>
            {bands.map((color,i)=>{
              const y = -132 + i * 15;
              const radius = Math.sqrt(137 ** 2 - y ** 2);
              return <path key={i} fill={color} transform={`translate(0 ${y*Math.cos(tilt)})`}
                d={`M-${radius} 0 a${radius} ${radius*depth} 0 0 0 ${radius*2} 0 L200 ${y<0?-120:120} V300 H-200 V${y<0?-120:120}Z`}/>;
            })}
            <circle r="137" fill="url(#shade)"/>
          </g>
          <use href="#rings" transform={`scale(1 ${depth})`} clipPath="url(#front)"/>
        </g>
        <g stroke="#ffe0ae" fill="#ffe0ae">
          <circle cx="116" cy="99" r="3"/><path d="M116 89v20m-10-10h20"/>
          <path d="M519 311v16m-8-8h16"/>
        </g>
        <circle cx="474" cy="361" r="17" fill="#e2c7fa"/>
        <circle cx="474" cy="361" r="17" fill="url(#shade)"/>
      </svg>
    </figure>
  );
}
