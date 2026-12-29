/**
 * Home's Quickstarts: ready requests a teacher can start with one click. Which ones come first follows
 * the teaching profile, so a lecturer isn't offered Class 7 lessons, and the order changes on every
 * page load and sign-in. Each has a picture at `/quickstarts/<slug>.webp`, drawn once by
 * `scripts/draw-quickstarts.mts` from the descriptions there: a new template needs a description too.
 */
import { isHigherEd, type TeachingProfile } from './pioneers';

/** Classes 6–8, classes 9–12, and college or university. */
export type QuickstartLevel = 'middle' | 'upper' | 'higher';
export type Quickstart = {
  slug: string;
  title: string;
  level: QuickstartLevel;
  detail: string;
  subject: string;
  prompt: string;
};

export const QUICKSTART_TEMPLATES: Quickstart[] = [
  { slug: 'photosynthesis', title: 'Photosynthesis', level: 'middle', detail: 'Class 7 · 40 min', subject: 'Biology', prompt: 'Photosynthesis for Class 7, 40 minutes' },
  { slug: 'solar-system', title: 'The solar system', level: 'middle', detail: 'Class 6 · 30 min', subject: 'Physics', prompt: 'The solar system for Class 6, 30 minutes' },
  { slug: 'volcanoes', title: 'Volcanoes', level: 'middle', detail: 'Class 8 · 40 min', subject: 'Geography', prompt: 'Teach how volcanoes form and erupt to Class 8, 40 minutes' },
  { slug: 'water-cycle', title: 'The water cycle', level: 'middle', detail: 'Class 6 · 35 min', subject: 'Geography', prompt: 'The water cycle for Class 6, 35 minutes' },
  { slug: 'animal-cell', title: 'Plant and animal cells', level: 'middle', detail: 'Class 8 · 40 min', subject: 'Biology', prompt: 'Plant and animal cells compared, for Class 8, 40 minutes' },
  { slug: 'digestion', title: 'The digestive system', level: 'middle', detail: 'Class 7 · 40 min', subject: 'Biology', prompt: 'The human digestive system for Class 7, 40 minutes' },
  { slug: 'simple-machines', title: 'Levers and pulleys', level: 'middle', detail: 'Class 6 · 40 min', subject: 'Physics', prompt: 'Simple machines: levers, pulleys and inclined planes for Class 6, 40 minutes' },
  { slug: 'light-shadow', title: 'Light and reflection', level: 'middle', detail: 'Class 7 · 40 min', subject: 'Physics', prompt: 'Light, shadows and reflection in mirrors for Class 7, 40 minutes' },
  { slug: 'earth-layers', title: 'Inside the Earth', level: 'middle', detail: 'Class 7 · 35 min', subject: 'Geography', prompt: 'The layers of the Earth for Class 7, 35 minutes' },
  { slug: 'food-web', title: 'Food chains and webs', level: 'middle', detail: 'Class 7 · 40 min', subject: 'Biology', prompt: 'Food chains and food webs in a forest for Class 7, 40 minutes' },
  { slug: 'acids-bases', title: 'Acids and bases', level: 'middle', detail: 'Class 7 · 40 min', subject: 'Chemistry', prompt: 'Acids, bases and natural indicators for Class 7, 40 minutes' },
  { slug: 'fractions', title: 'Fractions you can see', level: 'middle', detail: 'Class 6 · 40 min', subject: 'Mathematics', prompt: 'Equivalent fractions with visual models for Class 6, 40 minutes' },
  { slug: 'indus-valley', title: 'The Indus Valley', level: 'middle', detail: 'Class 6 · 40 min', subject: 'History', prompt: 'The cities of the Indus Valley Civilisation for Class 6, 40 minutes' },
  { slug: 'circuit-sim', title: 'Simulate an electric circuit', level: 'middle', detail: 'Simulation · built with AI', subject: '3D Studio', prompt: 'Build a simulation of a simple electric circuit with a battery, a switch and a bulb whose brightness changes with voltage' },
  { slug: 'human-heart', title: 'The human heart', level: 'upper', detail: 'Grade 9 · 45 min', subject: 'Biology', prompt: 'The human heart and the path of blood for Grade 9, 45 minutes' },
  { slug: 'atoms-molecules', title: 'Atoms and molecules', level: 'upper', detail: 'Class 9 · 40 min', subject: 'Chemistry', prompt: 'Atoms and molecules for Class 9, 40 minutes' },
  { slug: 'newtons-laws', title: 'Newton\'s laws of motion', level: 'upper', detail: 'Class 9 · 45 min', subject: 'Physics', prompt: 'Newton\'s three laws of motion for Class 9, 45 minutes' },
  { slug: 'electromagnetism', title: 'Magnets from electricity', level: 'upper', detail: 'Class 10 · 45 min', subject: 'Physics', prompt: 'Magnetic effects of electric current for Class 10, 45 minutes' },
  { slug: 'periodic-table', title: 'Periodic trends', level: 'upper', detail: 'Class 11 · 45 min', subject: 'Chemistry', prompt: 'Periodic trends in atomic size and ionisation energy for Class 11, 45 minutes' },
  { slug: 'dna-structure', title: 'The structure of DNA', level: 'upper', detail: 'Class 12 · 45 min', subject: 'Biology', prompt: 'The structure of DNA for Class 12, 45 minutes' },
  { slug: 'chemical-bonding', title: 'Chemical bonding', level: 'upper', detail: 'Class 11 · 50 min', subject: 'Chemistry', prompt: 'Ionic, covalent and metallic bonding for Class 11, 50 minutes' },
  { slug: 'lenses', title: 'Lenses and the eye', level: 'upper', detail: 'Class 10 · 45 min', subject: 'Physics', prompt: 'Lenses, image formation and the human eye for Class 10, 45 minutes' },
  { slug: 'nervous-system', title: 'Neurons and reflexes', level: 'upper', detail: 'Class 10 · 45 min', subject: 'Biology', prompt: 'Neurons and the reflex arc for Class 10, 45 minutes' },
  { slug: 'plate-tectonics', title: 'Plate tectonics', level: 'upper', detail: 'Grade 9 · 45 min', subject: 'Geography', prompt: 'Plate tectonics and earthquakes for Grade 9, 45 minutes' },
  { slug: 'trigonometry', title: 'Heights and distances', level: 'upper', detail: 'Class 10 · 45 min', subject: 'Mathematics', prompt: 'Trigonometry for heights and distances for Class 10, 45 minutes' },
  { slug: 'conic-sections', title: 'Conic sections', level: 'upper', detail: 'Class 11 · 45 min', subject: 'Mathematics', prompt: 'Conic sections from slicing a cone for Class 11, 45 minutes' },
  { slug: 'french-revolution', title: 'The French Revolution', level: 'upper', detail: 'Class 9 · 45 min', subject: 'History', prompt: 'Causes and events of the French Revolution for Class 9, 45 minutes' },
  { slug: 'sorting', title: 'How sorting works', level: 'upper', detail: 'Class 11 · 45 min', subject: 'Computer science', prompt: 'Bubble sort and insertion sort with Python for Class 11, 45 minutes' },
  { slug: 'pendulum-sim', title: 'Simulate a pendulum', level: 'upper', detail: 'Simulation · built with AI', subject: '3D Studio', prompt: 'Build a simulation of a pendulum with a length slider, showing how the period changes' },
  { slug: 'gear-trains', title: 'Gear trains', level: 'higher', detail: '2nd-year engineering · 60 min', subject: 'Engineering', prompt: 'Gear trains for 2nd year mechanical engineering, 60 minutes' },
  { slug: 'cardiac-cycle', title: 'The cardiac cycle', level: 'higher', detail: '1st year MBBS · 60 min', subject: 'Medicine', prompt: 'The cardiac cycle and heart valves for 1st year MBBS students, 60 minutes' },
  { slug: 'dna-replication', title: 'DNA replication', level: 'higher', detail: 'B.Sc year 2 · 50 min', subject: 'Biology', prompt: 'DNA replication for 2nd year B.Sc biology, 50 minutes' },
  { slug: 'protein-structure', title: 'Protein structure', level: 'higher', detail: 'M.Sc biochemistry · 60 min', subject: 'Biochemistry', prompt: 'Protein structure from primary to quaternary for M.Sc biochemistry, 60 minutes' },
  { slug: 'brachial-plexus', title: 'The brachial plexus', level: 'higher', detail: '1st year MBBS · 60 min', subject: 'Medicine', prompt: 'Anatomy of the brachial plexus for 1st year MBBS, 60 minutes' },
  { slug: 'nephron', title: 'The nephron', level: 'higher', detail: '1st year MBBS · 60 min', subject: 'Medicine', prompt: 'Nephron physiology and urine formation for 1st year MBBS, 60 minutes' },
  { slug: 'beam-bending', title: 'Bending of beams', level: 'higher', detail: '2nd-year civil · 60 min', subject: 'Engineering', prompt: 'Shear force and bending moment in beams for 2nd year civil engineering, 60 minutes' },
  { slug: 'ic-engine', title: 'The four-stroke engine', level: 'higher', detail: 'Diploma · 60 min', subject: 'Engineering', prompt: 'The four-stroke petrol engine cycle for diploma mechanical students, 60 minutes' },
  { slug: 'carnot-cycle', title: 'The Carnot cycle', level: 'higher', detail: '2nd-year engineering · 60 min', subject: 'Physics', prompt: 'The Carnot cycle and the second law of thermodynamics for 2nd year engineering, 60 minutes' },
  { slug: 'op-amps', title: 'Operational amplifiers', level: 'higher', detail: '2nd-year electronics · 60 min', subject: 'Engineering', prompt: 'Operational amplifier circuits for 2nd year electronics engineering, 60 minutes' },
  { slug: 'data-structures', title: 'Binary search trees', level: 'higher', detail: 'B.Tech year 2 · 60 min', subject: 'Computer science', prompt: 'Binary search trees and their operations for 2nd year B.Tech computer science, 60 minutes' },
  { slug: 'neural-networks', title: 'How neural networks learn', level: 'higher', detail: 'B.Tech year 3 · 60 min', subject: 'Computer science', prompt: 'Neural networks and backpropagation for 3rd year B.Tech, 60 minutes' },
  { slug: 'quantum-tunnelling', title: 'Quantum tunnelling', level: 'higher', detail: 'B.Sc physics · 60 min', subject: 'Physics', prompt: 'Quantum tunnelling through a potential barrier for 3rd year B.Sc physics, 60 minutes' },
  { slug: 'sn1-sn2', title: 'SN1 and SN2 reactions', level: 'higher', detail: 'B.Sc chemistry · 60 min', subject: 'Chemistry', prompt: 'SN1 and SN2 reaction mechanisms for 2nd year B.Sc chemistry, 60 minutes' },
  { slug: 'crystal-structures', title: 'Crystal structures', level: 'higher', detail: 'B.Tech materials · 60 min', subject: 'Materials science', prompt: 'Crystal structures and Miller indices for 2nd year B.Tech materials science, 60 minutes' },
  { slug: 'immunology', title: 'Antibodies and immunity', level: 'higher', detail: 'M.Sc microbiology · 60 min', subject: 'Biology', prompt: 'Antibody structure and the adaptive immune response for M.Sc microbiology, 60 minutes' },
  { slug: 'supply-demand', title: 'Supply and demand', level: 'higher', detail: '1st year B.Com · 50 min', subject: 'Economics', prompt: 'Supply, demand and market equilibrium for 1st year B.Com, 50 minutes' },
  { slug: 'gothic-architecture', title: 'Gothic structures', level: 'higher', detail: 'B.Arch year 1 · 60 min', subject: 'Architecture', prompt: 'Gothic structures, vaults and flying buttresses for 1st year architecture, 60 minutes' },
  { slug: 'memory-brain', title: 'Memory and the brain', level: 'higher', detail: 'B.A. psychology · 50 min', subject: 'Psychology', prompt: 'Memory and the hippocampus for 2nd year psychology, 50 minutes' },
  { slug: 'soil-profile', title: 'Soil profiles', level: 'higher', detail: 'B.Sc agriculture · 50 min', subject: 'Agriculture', prompt: 'Soil profiles and horizons for 1st year B.Sc agriculture, 50 minutes' },
  { slug: 'damped-oscillator-sim', title: 'Simulate a damped oscillator', level: 'higher', detail: 'Simulation · built with AI', subject: '3D Studio', prompt: 'Build a simulation of a damped spring and mass with sliders for mass, stiffness and damping' },
];

/** The levels someone teaches, from their profile; null when it doesn't say. */
export function quickstartLevels(profile: Partial<TeachingProfile> | null | undefined): QuickstartLevel[] | null {
  const levels = new Set<QuickstartLevel>();
  for (const grade of profile?.grades ?? []) {
    if (grade === 'pre' || (/^\d+$/.test(grade) && Number(grade) <= 8)) levels.add('middle');
    else if (/^\d+$/.test(grade)) levels.add('upper');
    else levels.add('higher');
  }
  if (levels.size) return [...levels];
  if (isHigherEd(profile?.institution) || profile?.role === 'lecturer') return ['higher'];
  if (profile?.institution === 'school') return ['middle', 'upper'];
  return null;
}

/** Profile subjects and the template subjects they cover. */
const SUBJECT_MATCH: Record<string, string[]> = {
  science: ['Biology', 'Physics', 'Chemistry'],
  physics: ['Physics'],
  chemistry: ['Chemistry', 'Biochemistry', 'Materials science'],
  biology: ['Biology', 'Biochemistry'],
  maths: ['Mathematics'],
  geography: ['Geography'],
  history: ['History'],
  computers: ['Computer science'],
  evs: ['Biology', 'Geography'],
  engineering: ['Engineering', 'Materials science'],
  medicine: ['Medicine', 'Biochemistry'],
  commerce: ['Economics'],
  architecture: ['Architecture'],
  agriculture: ['Agriculture'],
  psychology: ['Psychology'],
};

let seed = Math.random();
/** A new order for the next person or sign-in; a page load starts with a new one anyway. */
export function reshuffleQuickstarts() {
  seed = Math.random();
}
export const quickstartSeed = () => seed;

/** The templates for these levels in this seed's order, with the person's own subjects first. */
export function orderQuickstarts(
  levels: QuickstartLevel[] | null,
  subjects: readonly string[] = [],
  from = seed,
): Quickstart[] {
  let state = Math.floor(from * 2 ** 32);
  const random = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
  const own = new Set(subjects.flatMap((subject) => SUBJECT_MATCH[subject] ?? []));
  return QUICKSTART_TEMPLATES.filter((item) => !levels || levels.includes(item.level))
    .map((item) => ({ item, rank: random() - (own.has(item.subject) ? 1 : 0) }))
    .sort((a, b) => a.rank - b.rank)
    .map(({ item }) => item);
}
