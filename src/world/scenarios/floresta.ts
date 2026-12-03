import { Mesh, PlaneGeometry } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { worldUV } from '../builder';
import { addGround, decalMaterial, type Sky } from '../environment';
import { Stage, type BuildContext, type BuiltWorld, type Scenario } from '../scenario';
import { seededRandom } from '../textures';

export const floresta: Scenario = {
  id: 'floresta',
  name: 'Floresta',
  summary: 'Mata fechada com uma trilha em laço: bandeiras, troncos caídos para passar por baixo, anel de pedra, paredão com gruta e vãos estreitos.',
  trains: 'voo de proximidade entre árvores e mudanças rápidas de direção',
  level: 3,
  build,
};

/** Luz filtrada e névoa mais perto: a mata some no fundo. */
const FOREST: Sky = {
  top: 0x7ea6c9,
  horizon: 0xc6d4cb,
  fogNear: 60,
  fogFar: 380,
  hemi: { sky: 0xd8e6dc, ground: 0x3d4a2c, intensity: 1.2 },
  sun: { color: 0xfff0d6, intensity: 2.4, position: [90, 140, 50], target: [0, 0, 0] },
  shadowExtent: 160,
};

const TREES = [
  'nature/tree_pineTallA',
  'nature/tree_pineTallB',
  'nature/tree_pineTallC',
  'nature/tree_pineRoundA',
  'nature/tree_pineRoundC',
  'nature/tree_pineRoundE',
  'nature/tree_tall_dark',
  'nature/tree_default_dark',
  'nature/tree_cone_dark',
  'nature/tree_oak_dark',
];
const ROCKS = ['nature/rock_largeA', 'nature/rock_largeB', 'nature/rock_largeC', 'nature/rock_largeD', 'nature/rock_largeE'];
const UNDERGROWTH = ['nature/plant_bushLarge', 'nature/plant_bushDetailed', 'nature/grass_large', 'nature/mushroom_redGroup', 'nature/mushroom_tanGroup'];
const DEADWOOD = ['nature/log', 'nature/log_stack', 'nature/stump_old', 'nature/stump_round'];

/** A trilha, um laço fechado (o último ponto volta para o primeiro). */
const TRAIL: [number, number][] = [
  [0, 60],
  [-45, 42],
  [-82, 8],
  [-72, -42],
  [-32, -72],
  [18, -64],
  [60, -34],
  [72, 16],
  [42, 56],
];

type Spot = { x: number; z: number; heading: number; rx: number; rz: number };

/** Ponto do trecho i da trilha, na fração t, com o rumo do trecho e o vetor para a direita dele. */
function along(i: number, t: number): Spot {
  const [x0, z0] = TRAIL[i];
  const [x1, z1] = TRAIL[(i + 1) % TRAIL.length];
  const heading = Math.atan2(-(x1 - x0), -(z1 - z0));
  return { x: x0 + (x1 - x0) * t, z: z0 + (z1 - z0) * t, heading, rx: Math.cos(heading), rz: -Math.sin(heading) };
}

/** Distância do ponto ao segmento (ax, az)–(bx, bz). */
function segmentDistance(x: number, z: number, ax: number, az: number, bx: number, bz: number): number {
  const [dx, dz] = [bx - ax, bz - az];
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(x - ax - dx * t, z - az - dz * t);
}

const trailDistance = (x: number, z: number) =>
  Math.min(...TRAIL.map(([ax, az], i) => segmentDistance(x, z, ax, az, ...TRAIL[(i + 1) % TRAIL.length])));

async function build(ctx: BuildContext): Promise<BuiltWorld> {
  const stage = new Stage(ctx, FOREST);
  const { root, props, tex } = stage;
  addGround(root, tex.grass, 6, 0x9fb88a);

  // Chão de terra batida ao longo da trilha.
  const strips = TRAIL.map(([x0, z0], i) => {
    const [x1, z1] = TRAIL[(i + 1) % TRAIL.length];
    const g = new PlaneGeometry(4, Math.hypot(x1 - x0, z1 - z0) + 4).rotateX(-Math.PI / 2);
    g.rotateY(Math.atan2(-(x1 - x0), -(z1 - z0)));
    g.translate((x0 + x1) / 2, 0.02, (z0 + z1) / 2);
    worldUV(g, 5);
    return g;
  });
  const trail = new Mesh(mergeGeometries(strips, false)!, decalMaterial(tex.dirt, 0xd8cdb8));
  trail.receiveShadow = true;
  root.add(trail);
  strips.forEach((g) => g.dispose());

  // Lugares que as árvores aleatórias não podem ocupar: trilha, clareira da largada e o paredão.
  const blocked: ((x: number, z: number) => boolean)[] = [(x, z) => trailDistance(x, z) < 6, (x, z) => Math.hypot(x, z - 70) < 14];

  /** Bandeira de cada lado da trilha: o checkpoint é o vão entre elas. */
  const flagGate = (s: Spot, width = 5) => {
    for (const side of [-1, 1]) {
      props.add(side < 0 ? 'racing/flagRed' : 'racing/flagGreen', { x: s.x + s.rx * side * (width / 2 + 0.4), z: s.z + s.rz * side * (width / 2 + 0.4), rot: s.heading + Math.PI / 2, scale: 5 });
    }
    stage.checkpoint({ position: [s.x, 2.5, s.z], heading: s.heading, width, height: 4 });
  };

  /** Tronco atravessado na trilha, apoiado em duas pedras: passar por baixo (2,5 m de vão). */
  const logOver = (s: Spot) => {
    for (const side of [-1, 1]) props.add('nature/rock_tallB', { x: s.x + s.rx * side * 5, z: s.z + s.rz * side * 5, rot: s.heading, scale: 4 });
    props.add('nature/log_large', { x: s.x, y: 2.5, z: s.z, rot: s.heading, scale: [11, 4, 4] });
    stage.checkpoint({ position: [s.x, 1.3, s.z], heading: s.heading, width: 5, height: 2.2 });
  };

  /** Duas coisas iguais lado a lado, com o checkpoint no vão. */
  const gap = (s: Spot, id: string, half: number, scale: number, width: number, height: number) => {
    for (const side of [-1, 1]) props.add(id, { x: s.x + s.rx * side * half, z: s.z + s.rz * side * half, rot: s.heading + (side < 0 ? Math.PI : 0), scale });
    stage.checkpoint({ position: [s.x, height / 2 + 0.3, s.z], heading: s.heading, width, height });
  };

  // Circuito, na ordem da trilha.
  flagGate(along(0, 0.2));
  logOver(along(0, 0.7));
  flagGate(along(1, 0.6), 4);
  {
    // Anel de pedra (o furo fica entre 25% e 66% da altura).
    const s = along(2, 0.5);
    props.add('nature/statue_ring', { x: s.x, z: s.z, rot: s.heading, scale: 9 });
    stage.checkpoint({ position: [s.x, 4.06, s.z], heading: s.heading, width: 2.8, height: 3.2 });
  }
  {
    // Paredão de 50 m atravessando a trilha, com a gruta no meio: o circuito passa por dentro dela.
    const s = along(3, 0.5);
    props.add('nature/cliff_cave_rock', { x: s.x, z: s.z, rot: s.heading, scale: 10 });
    for (const k of [-2, -1, 1, 2]) {
      props.add(k % 2 ? 'nature/cliff_rock' : 'nature/cliff_large_rock', { x: s.x + s.rx * k * 10, z: s.z + s.rz * k * 10, rot: s.heading, scale: [10, 10 + Math.abs(k) * 2, 10] });
    }
    stage.checkpoint({ position: [s.x + s.rx * 0.08, 3.5, s.z + s.rz * 0.08], heading: s.heading, width: 5.5, height: 6 });
    blocked.push((x, z) => segmentDistance(x, z, s.x - s.rx * 26, s.z - s.rz * 26, s.x + s.rx * 26, s.z + s.rz * 26) < 6);
  }
  gap(along(4, 0.5), 'nature/tree_tall_dark', 3, 8, 2.2, 5);
  flagGate(along(5, 0.55), 4);
  gap(along(6, 0.5), 'nature/rock_tallA', 4.4, 6, 3.2, 4.5);
  logOver(along(7, 0.5));
  flagGate(along(8, 0.5));

  // A mata: árvores, pedras, madeira caída e vegetação rasteira fora da trilha.
  const rnd = seededRandom(23);
  const free = (x: number, z: number) => !blocked.some((f) => f(x, z));
  for (let placed = 0, tries = 0; placed < 850 && tries < 20000; tries++) {
    const x = (rnd() - 0.5) * 360;
    const z = (rnd() - 0.5) * 360;
    if (!free(x, z)) continue;
    // Mais denso perto da trilha: árvores longe dela entram com menos chance.
    if (trailDistance(x, z) > 40 && rnd() < 0.45) continue;
    props.add(TREES[placed % TREES.length], { x, z, rot: rnd() * Math.PI * 2, scale: 7 + rnd() * 5 });
    placed++;
  }
  for (let i = 0; i < 70; i++) {
    const x = (rnd() - 0.5) * 300;
    const z = (rnd() - 0.5) * 300;
    if (free(x, z)) props.add(ROCKS[i % ROCKS.length], { x, z, rot: rnd() * 6, scale: 4 + rnd() * 5 });
  }
  for (let i = 0; i < 90; i++) {
    const x = (rnd() - 0.5) * 300;
    const z = (rnd() - 0.5) * 300;
    if (free(x, z)) props.add(DEADWOOD[i % DEADWOOD.length], { x, z, rot: rnd() * 6, scale: 5 + rnd() * 3 });
  }
  for (let i = 0; i < 700; i++) {
    const x = (rnd() - 0.5) * 320;
    const z = (rnd() - 0.5) * 320;
    if (trailDistance(x, z) > 2.5) props.add(UNDERGROWTH[i % UNDERGROWTH.length], { x, z, rot: rnd() * 6, scale: 4 + rnd() * 4, collide: false });
  }
  props.withoutShadow(...UNDERGROWTH);

  // Nasce no começo da trilha, de frente para a primeira bandeira; o piloto fica 4 m à direita.
  const start = along(0, 0);
  return stage.finish({ x: start.x, z: start.z, heading: start.heading }, [start.x + start.rx * 4, 1.7, start.z + start.rz * 4]);
}
