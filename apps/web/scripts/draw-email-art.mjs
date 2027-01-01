// Original vector spot illustrations. Rasterize at 3x for mail clients without SVG support.
// Keep published versions for old messages. Run from anywhere with Node.
import sharp from 'sharp';
import { mkdir, writeFile } from 'node:fs/promises';
const folder = new URL('../public/email/v1/', import.meta.url);
await mkdir(folder, { recursive: true });
const blue = 'url(#blue)', gold = 'url(#gold)';
const art = {
  security: `<g transform="rotate(9 80 80)">
    <path fill="${blue}" d="M80 23Q101 39 125 39V74Q125 112 80 136Q35 112 35 74V39Q59 39 80 23Z"/>
    <path fill="#fff" opacity=".19" d="M80 23V136Q35 112 35 74V39Q59 39 80 23Z"/>
    <path fill="none" stroke="white" stroke-width="10" stroke-linecap="round" stroke-linejoin="round" d="M58 76L74 92L103 59"/>
  </g>`,
  welcome: `<path d="M18 70L141 24L102 134L70 98L53 119L51 87Z" fill="${blue}"/>
    <path d="M18 70L141 24L51 87Z" fill="#699aff"/><path d="M51 87L141 24L70 98L53 119Z" fill="#192c8e"/>
    <path d="M141 24L60 92L53 119L51 87Z" fill="#d6eaff"/>
    <path d="M26 100L40 94M20 118L37 107" stroke="#fb8a35" stroke-width="4" stroke-linecap="round"/>`,
  lessons: `<g transform="rotate(-9 80 80)">
    <path fill="#1f327a" d="M23 60L77 43L137 60V109L82 131L23 109Z"/>
    <path fill="${blue}" d="M23 49Q54 39 80 58Q106 39 137 49V105Q107 100 80 124Q53 100 23 105Z"/>
    <path fill="#fff" d="M31 40Q56 35 80 53Q100 35 129 40V96Q101 95 80 114Q59 95 31 96Z"/>
    <path fill="#d8e6ff" d="M80 53Q100 35 129 40V96Q101 95 80 114Z"/>
    <path d="M41 57Q56 56 69 65M41 69Q56 68 69 77M41 81Q56 80 69 89M91 88Q103 80 119 80" stroke="#5473dd" stroke-width="3" fill="none" stroke-linecap="round"/>
    <path d="M98 43L111 39V73L105 68L98 76Z" fill="${gold}"/></g>`,
  academy: `<g transform="rotate(9 80 80)"><path d="M55 87L41 142L62 132L74 145L85 92L98 145L107 131L128 137L106 82Z" fill="${blue}"/>
    <circle cx="81" cy="65" r="45" fill="${gold}"/><circle cx="81" cy="65" r="38" fill="#ffe4a5" stroke="#fff3d3" stroke-width="2"/>
    <circle cx="81" cy="65" r="32" fill="#233a97"/>
    <path d="M81 41L88 56L105 59L93 71L96 88L81 80L66 88L69 71L57 59L74 56Z" fill="${gold}"/></g>`,
  pioneers: `<g transform="rotate(34 80 80)"><path d="M60 74Q29 87 36 127L64 109H96L124 127Q131 87 100 74Z" fill="${blue}"/>
    <path d="M62 112Q61 132 80 151Q98 131 98 112Z" fill="${gold}"/><path d="M73 112L80 135L89 112Z" fill="#fff6cf"/>
    <path d="M80 12Q41 47 61 112H99Q119 47 80 12" fill="#fafcff" stroke="#233a97" stroke-width="3"/>
    <path d="M80 14Q65 28 61 46H99Q95 28 80 14Z" fill="${gold}"/>
    <circle cx="80" cy="68" r="14" fill="${blue}" stroke="#bdcfff" stroke-width="4"/>
    <path d="M61 103H99L97 115H63Z" fill="#233a97"/></g>`,
  credits: `<g transform="rotate(-14 80 80)"><rect x="24" y="43" width="111" height="76" rx="12" fill="${blue}"/>
    <path fill="#19286e" d="M24 59H135V74H24Z"/><rect x="36" y="85" width="23" height="17" rx="4" fill="#ffda85"/></g>
    <circle cx="109" cy="101" r="31" fill="${gold}" stroke="#fff5d6" stroke-width="3"/>
    <path d="M109 79Q111 98 129 101Q111 104 109 123Q106 104 89 101Q106 98 109 79" fill="#fff6d8"/>`,
  team: `<g transform="rotate(12 80 80)"><circle cx="80" cy="118" r="14" fill="#19286e"/><circle cx="80" cy="34" r="11" fill="${gold}"/>
    <path d="M34 105Q46 93 46 70A34 34 0 0 1 114 70Q114 93 126 105Q130 114 120 114H40Q30 114 34 105" fill="${blue}"/>
    <path d="M59 73Q58 56 73 51" fill="none" stroke="#a8ceff" stroke-width="6" stroke-linecap="round"/>
    <circle cx="111" cy="43" r="17" fill="${gold}" stroke="#fff" stroke-width="4"/></g>`,
};
for (const [name, icon] of Object.entries(art)) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="480" viewBox="0 0 160 160">
    <defs><linearGradient id="blue" x2=".75" y2="1"><stop stop-color="#2d82fc"/><stop offset="1" stop-color="#3831bf"/></linearGradient>
    <linearGradient id="gold" x2=".4" y2="1"><stop stop-color="#ffd064"/><stop offset="1" stop-color="#f97316"/></linearGradient></defs>
    <circle cx="80" cy="80" r="62" fill="#9cbcff" opacity=".22"/>
    <ellipse cx="80" cy="80" rx="79" ry="32" transform="rotate(-28 80 80)" fill="none" stroke="#6c7cda" opacity=".5"/>
    ${icon}
    <path d="M28 22Q29 33 40 34Q29 35 28 46Q27 35 16 34Q27 33 28 22" fill="#f8812e"/>
    <circle cx="139" cy="97" r="4" fill="#fa892d"/><circle cx="23" cy="126" r="2.5" fill="#637ae8"/>
  </svg>`;
  await writeFile(new URL(name + '.png', folder), await sharp(Buffer.from(svg)).png({ palette: true, colours: 128 }).toBuffer());
}
