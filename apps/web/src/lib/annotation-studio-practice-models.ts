import * as THREE from 'three';

export type PracticeModel = {
  id: string;
  title: string;
  subject: string;
  note: string;
  create: () => { scene: THREE.Group; animations: THREE.AnimationClip[] };
};

const material = (color: string, roughness = 0.62, transparent = false, opacity = 1) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness: 0.04, transparent, opacity });
function mesh(
  name: string,
  geometry: THREE.BufferGeometry,
  color: string,
  parent: THREE.Object3D,
  position: [number, number, number] = [0, 0, 0],
) {
  const item = new THREE.Mesh(geometry, material(color));
  item.name = name;
  item.position.set(...position);
  item.castShadow = true;
  item.receiveShadow = true;
  parent.add(item);
  return item;
}
function rod(
  name: string,
  from: THREE.Vector3,
  to: THREE.Vector3,
  radius: number,
  color: string,
  parent: THREE.Object3D,
) {
  const direction = to.clone().sub(from),
    item = mesh(
      name,
      new THREE.CylinderGeometry(radius, radius, direction.length(), 12),
      color,
      parent,
      from.clone().add(to).multiplyScalar(0.5).toArray() as [number, number, number],
    );
  item.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
  return item;
}
function root() {
  const group = new THREE.Group();
  group.name = 'Practice model';
  return group;
}
function globe(
  name: string,
  radius: number,
  color: string,
  parent: THREE.Object3D,
  position: [number, number, number] = [0, 0, 0],
) {
  return mesh(name, new THREE.SphereGeometry(radius, 48, 32), color, parent, position);
}
function createEngine() {
  const scene = root(),
    body = mesh(
      'Engine block',
      new THREE.BoxGeometry(1.6, 1.15, 1.1),
      '#a9b6c5',
      scene,
      [0, -0.25, 0],
    );
  mesh('Cylinder head', new THREE.BoxGeometry(1.42, 0.35, 0.9), '#64748b', scene, [0, 0.5, 0]);
  const piston = mesh(
    'Piston',
    new THREE.CylinderGeometry(0.36, 0.36, 0.23, 32),
    '#e8edf3',
    scene,
    [0, 0.05, 0],
  );
  mesh(
    'Piston rod',
    new THREE.CylinderGeometry(0.09, 0.09, 0.8, 16),
    '#8b95a3',
    scene,
    [0, -0.48, 0],
  );
  const crank = new THREE.Group();
  crank.name = 'Crankshaft';
  crank.position.set(0, -0.9, 0);
  scene.add(crank);
  mesh('Crank hub', new THREE.CylinderGeometry(0.13, 0.13, 0.95, 20), '#cf6235', crank);
  globe('Crank pin', 0.15, '#d7a47c', crank, [0.34, 0, 0]);
  mesh(
    'Inlet port',
    new THREE.CylinderGeometry(0.12, 0.12, 0.55, 16),
    '#4486bd',
    scene,
    [-0.64, 0.55, 0],
  );
  mesh(
    'Exhaust port',
    new THREE.CylinderGeometry(0.12, 0.12, 0.55, 16),
    '#dc793c',
    scene,
    [0.64, 0.55, 0],
  );
  const times = [0, 1, 2, 3, 4];
  const rotations = times.flatMap((time) => {
    const angle = (Math.PI * 2 * time) / 4;
    return [0, Math.sin(angle / 2), 0, Math.cos(angle / 2)];
  });
  const track = new THREE.QuaternionKeyframeTrack('Crankshaft.quaternion', times, rotations);
  void body;
  void piston;
  return { scene, animations: [new THREE.AnimationClip('Four-stroke cycle', 4, [track])] };
}
function createDna() {
  const scene = root();
  for (let i = 0; i < 28; i++) {
    const t = (i / 27) * Math.PI * 4,
      y = -1.65 + i * 0.122,
      a = new THREE.Vector3(Math.cos(t) * 0.63, y, Math.sin(t) * 0.63),
      b = new THREE.Vector3(-Math.cos(t) * 0.63, y, -Math.sin(t) * 0.63);
    globe(
      `Sugar phosphate A ${i + 1}`,
      0.075,
      '#3979c5',
      scene,
      a.toArray() as [number, number, number],
    );
    globe(
      `Sugar phosphate B ${i + 1}`,
      0.075,
      '#d76e43',
      scene,
      b.toArray() as [number, number, number],
    );
    rod(`Base pair ${i + 1}`, a, b, 0.028, i % 2 ? '#dfbe54' : '#6eb296', scene);
  }
  const pointsA: Array<THREE.Vector3> = [],
    pointsB: Array<THREE.Vector3> = [];
  for (let i = 0; i <= 140; i++) {
    const t = (i / 140) * Math.PI * 4,
      y = -1.7 + (i / 140) * 3.4;
    pointsA.push(new THREE.Vector3(Math.cos(t) * 0.63, y, Math.sin(t) * 0.63));
    pointsB.push(new THREE.Vector3(-Math.cos(t) * 0.63, y, -Math.sin(t) * 0.63));
  }
  for (const [name, points, color] of [
    ['Backbone A', pointsA, '#3979c5'],
    ['Backbone B', pointsB, '#d76e43'],
  ] as const) {
    const curve = new THREE.CatmullRomCurve3(points);
    mesh(name, new THREE.TubeGeometry(curve, 280, 0.045, 10, false), color, scene);
  }
  return { scene, animations: [] };
}
function createEarth() {
  const scene = root();
  globe('Crust', 1.45, '#d69d5f', scene);
  globe('Mantle', 1.31, '#da6847', scene);
  globe('Outer core', 0.84, '#f1ad4e', scene);
  globe('Inner core', 0.43, '#f2df85', scene);
  const cut = mesh(
    'Cutaway window',
    new THREE.SphereGeometry(1.46, 48, 32, 0, Math.PI * 1.32, 0.15, Math.PI * 0.72),
    '#9ebbd4',
    scene,
  );
  cut.material = material('#7fabc8', 0.75, true, 0.26);
  cut.material.side = THREE.DoubleSide;
  return { scene, animations: [] };
}
function createVolcano() {
  const scene = root();
  mesh('Volcano cone', new THREE.ConeGeometry(1.35, 2.2, 64, 1, true), '#927b68', scene, [0, 0, 0]);
  mesh('Magma chamber', new THREE.SphereGeometry(0.54, 32, 20), '#e56736', scene, [0, -0.88, 0]);
  mesh(
    'Central vent',
    new THREE.CylinderGeometry(0.16, 0.2, 1.6, 24),
    '#e65b35',
    scene,
    [0, 0.42, 0],
  );
  mesh('Crater', new THREE.TorusGeometry(0.3, 0.11, 12, 48), '#4b3d35', scene, [0, 1.05, 0]);
  mesh('Ground', new THREE.CylinderGeometry(1.7, 1.8, 0.18, 64), '#71836a', scene, [0, -1.18, 0]);
  return { scene, animations: [] };
}
function createSolar() {
  const scene = root();
  globe('Sun', 0.42, '#efaa39', scene);
  const colors = [
    '#aeb5bb',
    '#d79561',
    '#4d91bd',
    '#bf6944',
    '#d9aa66',
    '#ddb884',
    '#79b7ba',
    '#4576ae',
  ];
  const radii = [0.08, 0.12, 0.14, 0.1, 0.25, 0.21, 0.18, 0.17];
  for (let i = 0; i < 8; i++) {
    const orbit = 0.66 + i * 0.18,
      angle = i * 0.83;
    const ring = mesh(
      `Orbit ${i + 1}`,
      new THREE.TorusGeometry(orbit, 0.006, 6, 96),
      '#c8c1b5',
      scene,
    );
    ring.rotation.x = Math.PI / 2;
    globe(
      ['Mercury', 'Venus', 'Earth', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune'][i]!,
      radii[i]!,
      colors[i]!,
      scene,
      [Math.cos(angle) * orbit, 0, Math.sin(angle) * orbit],
    );
  }
  return { scene, animations: [] };
}
function createMolecule() {
  const scene = root(),
    center = new THREE.Vector3(0, 0, 0),
    d = 1.1;
  globe('Carbon atom', 0.36, '#566578', scene);
  const positions = [
    [1, 1, 1],
    [1, -1, -1],
    [-1, 1, -1],
    [-1, -1, 1],
  ].map(
    (v) =>
      new THREE.Vector3(
        (v[0]! * d) / Math.sqrt(3),
        (v[1]! * d) / Math.sqrt(3),
        (v[2]! * d) / Math.sqrt(3),
      ),
  );
  positions.forEach((p, i) => {
    rod(`C-H bond ${i + 1}`, center, p, 0.065, '#aeb6c2', scene);
    globe(`Hydrogen atom ${i + 1}`, 0.2, '#e87955', scene, p.toArray() as [number, number, number]);
  });
  return { scene, animations: [] };
}
function createSalt() {
  const scene = root();
  for (let x = -1; x <= 1; x++)
    for (let y = -1; y <= 1; y++)
      for (let z = -1; z <= 1; z++) {
        const positive = (x + y + z) % 2 === 0;
        globe(
          positive ? 'Sodium ion' : 'Chloride ion',
          positive ? 0.14 : 0.19,
          positive ? '#c77a48' : '#637fa6',
          scene,
          [x * 0.48, y * 0.48, z * 0.48],
        );
      }
  return { scene, animations: [] };
}
function createMagnet() {
  const scene = root();
  mesh('North pole', new THREE.BoxGeometry(0.86, 0.38, 0.48), '#d35e50', scene, [-0.44, 0, 0]);
  mesh('South pole', new THREE.BoxGeometry(0.86, 0.38, 0.48), '#4c81bf', scene, [0.44, 0, 0]);
  for (let z = -2; z <= 2; z++)
    for (let y = -1; y <= 1; y++) {
      const points = [];
      for (let i = 0; i <= 48; i++) {
        const t = (i / 48) * Math.PI;
        points.push(
          new THREE.Vector3(
            1.1 * Math.cos(t),
            y * 0.12 + (0.62 + Math.abs(z) * 0.1) * Math.sin(t),
            z * 0.18,
          ),
        );
      }
      const curve = new THREE.CatmullRomCurve3(points);
      mesh(
        `Magnetic field line ${z},${y}`,
        new THREE.TubeGeometry(curve, 64, 0.012, 5, false),
        '#7999bd',
        scene,
      );
    }
  return { scene, animations: [] };
}
function createPlatonic() {
  const scene = root(),
    entries: [string, THREE.BufferGeometry, string][] = [
      ['Tetrahedron', new THREE.TetrahedronGeometry(0.5), '#d8754e'],
      ['Cube', new THREE.BoxGeometry(0.78, 0.78, 0.78), '#608fbe'],
      ['Octahedron', new THREE.OctahedronGeometry(0.54), '#68a68d'],
      ['Dodecahedron', new THREE.DodecahedronGeometry(0.55), '#c4a454'],
      ['Icosahedron', new THREE.IcosahedronGeometry(0.55), '#927bb6'],
    ];
  entries.forEach(([name, geo, color], i) => {
    const x = (i - 2) * 1.05;
    mesh(name, geo, color, scene, [x, 0, 0]);
  });
  return { scene, animations: [] };
}
function createTerrain() {
  const scene = root(),
    geometry = new THREE.PlaneGeometry(3.5, 3.5, 72, 72),
    p = geometry.attributes.position!;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i);
    p.setZ(i, 0.34 * Math.sin(x * 2.4) * Math.cos(y * 2.1) + 0.18 * Math.sin(x * 4 + y * 2));
  }
  geometry.computeVertexNormals();
  const terrain = mesh('Terrain surface', geometry, '#78a278', scene);
  terrain.rotation.x = -Math.PI / 2;
  for (const level of [0.1, 0.25, 0.4, 0.55]) {
    const pts = [];
    for (let i = 0; i < 180; i++) {
      const a = (i / 180) * Math.PI * 2;
      pts.push(
        new THREE.Vector3(Math.cos(a) * (1.3 - level), 0.15 + level, Math.sin(a) * (1.3 - level)),
      );
    }
    const curve = new THREE.CatmullRomCurve3(pts, true);
    mesh(`Contour ${level}`, new THREE.TubeGeometry(curve, 180, 0.012, 5, true), '#e5d4a4', scene);
  }
  return { scene, animations: [] };
}
export const practiceModels: PracticeModel[] = [
  {
    id: 'engine-4stroke',
    title: 'Four-stroke engine',
    subject: 'Mechanical engineering',
    note: 'Cylinder, piston, ports and a rotating crank',
    create: createEngine,
  },
  {
    id: 'dna',
    title: 'DNA double helix',
    subject: 'Biology',
    note: 'Backbone, base pairs and helix shape',
    create: createDna,
  },
  {
    id: 'earth-layers',
    title: 'Layers of the Earth',
    subject: 'Earth sciences',
    note: 'Crust, mantle, outer core and inner core',
    create: createEarth,
  },
  {
    id: 'volcano',
    title: 'Volcano cross-section',
    subject: 'Earth sciences',
    note: 'Magma chamber, vent, crater and cone',
    create: createVolcano,
  },
  {
    id: 'solar-system',
    title: 'Solar system',
    subject: 'Astronomy',
    note: 'Eight planets arranged around the Sun',
    create: createSolar,
  },
  {
    id: 'methane',
    title: 'Methane molecule',
    subject: 'Chemistry',
    note: 'Tetrahedral carbon and hydrogen atoms',
    create: createMolecule,
  },
  {
    id: 'nacl',
    title: 'Salt crystal (NaCl)',
    subject: 'Chemistry',
    note: 'Alternating sodium and chloride ions',
    create: createSalt,
  },
  {
    id: 'bar-magnet',
    title: 'Bar magnet and field',
    subject: 'Physics',
    note: 'North and south poles with field lines',
    create: createMagnet,
  },
  {
    id: 'platonic',
    title: 'Platonic solids',
    subject: 'Mathematics',
    note: 'Five solids and their geometry',
    create: createPlatonic,
  },
  {
    id: 'terrain',
    title: 'Hills and valleys',
    subject: 'Earth sciences',
    note: 'Terrain surface and contour lines',
    create: createTerrain,
  },
];
