import { ConeGeometry, Mesh, MeshStandardMaterial, PlaneGeometry } from 'three';
import { windowGrid, withBreaches } from '../builder';
import { addDecal, addGround, DAY, decalMaterial } from '../environment';
import type { Props } from '../models';
import { Stage, type BuildContext, type BuiltWorld, type Scenario } from '../scenario';
import { seededRandom } from '../textures';

export const bando: Scenario = {
  id: 'bando',
  name: 'Bando industrial',
  summary: 'Fábrica em ruínas, silos com frestas, chaminé, torre do elevador oca e caixa d’água.',
  trains: 'freestyle: mergulhos, gaps estreitos e voo por dentro de prédios',
  level: 3,
  build: buildBando,
};

/**
 * Bando industrial (inspirado no vídeo THE MEGA FPV LINE): fábrica em ruínas, silos com frestas, torre do
 * elevador oca, chaminé, caixa d'água, pátio com muros quebrados e contêineres.
 */
async function buildBando(ctx: BuildContext): Promise<BuiltWorld> {
  const stage = new Stage(ctx, DAY);
  const { root, b, tex } = stage;
  tex.brick.repeat.set(2, 2);
  const std = (o: Parameters<Stage['std']>[0]) => stage.std(o);
  const M = {
    concrete: std({ map: tex.concrete }),
    concreteDark: std({ map: tex.concrete, color: 0x8f8a80 }),
    silo: std({ map: tex.concrete, color: 0xe4e0d6 }),
    brick: std({ map: tex.brick }),
    metal: std({ color: 0x6a6f73, metalness: 0.5, roughness: 0.55 }),
    rust: std({ map: tex.corrugated, color: 0x8a4a2a, roughness: 0.85 }),
    white: std({ color: 0xe8e6e0 }),
    red: std({ color: 0xa82a22 }),
    gate: std({ color: 0xff6a00, emissive: 0xff4a00, emissiveIntensity: 0.35, roughness: 0.6 }),
    container: [0x2f5d8a, 0x9a2e25, 0x3d6b3a, 0xc77a1e].map((c) => std({ map: tex.corrugated, color: c, roughness: 0.7 })),
  };

  addGround(root, tex.grass);
  const decal = (x0: number, x1: number, z0: number, z1: number, mat: MeshStandardMaterial, tile: number) => addDecal(root, x0, x1, z0, z1, mat, tile);
  decal(-95, 75, -125, -5, decalMaterial(tex.concrete, 0x9c988f), 6);
  decal(-4, 4, -5, 36, decalMaterial(tex.dirt, 0xffffff), 5);
  decal(12, 44, -16, 12, decalMaterial(tex.dirt, 0xffffff), 5);

  // --- Fábrica em ruínas: 3 andares com janelas, rombos e buracos nas lajes ---
  {
    const [x0, x1, z0, z1, H, t] = [-75, -25, -45, -15, 5, 0.4];
    const top = 3 * H + 0.8;
    const south = withBreaches(windowGrid(x0, x1, 3, H), [
      { u0: -45, u1: -36, y0: 10.6, y1: top },
      { u0: -70, u1: -66, y0: 0, y1: 3.5 },
    ]);
    const north = withBreaches(windowGrid(x0, x1, 3, H), [{ u0: -62, u1: -50, y0: 5.8, y1: 9.2 }]);
    const east = withBreaches(windowGrid(z0 + t, z1 - t, 3, H), [{ u0: -33, u1: -27, y0: 0, y1: 4.2 }]);
    const west = withBreaches(windowGrid(z0 + t, z1 - t, 3, H), [{ u0: -40, u1: -31, y0: 5.6, y1: top }]);
    b.wall('x', z1 - t / 2, x0, x1, 0, top, t, south, M.concrete);
    b.wall('x', z0 + t / 2, x0, x1, 0, top, t, north, M.concrete);
    b.wall('z', x1 - t / 2, z0 + t, z1 - t, 0, top, t, east, M.concrete);
    b.wall('z', x0 + t / 2, z0 + t, z1 - t, 0, top, t, west, M.concrete);
    const ix0 = x0 + t;
    const ix1 = x1 - t;
    const iz0 = z0 + t;
    const iz1 = z1 - t;
    b.slab(ix0, ix1, iz0, iz1, H - 0.3, H, M.concreteDark, [-62, -53, -36, -27]);
    b.slab(ix0, ix1, iz0, iz1, 2 * H - 0.3, 2 * H, M.concreteDark, [-46, -37, -32, -23]);
    b.slab(ix0, ix1, iz0, iz1, 3 * H - 0.3, 3 * H, M.concreteDark, [-58, -38, -39, -24]);
    for (const x of [-67, -45, -33]) for (const z of [-37, -23]) b.box([x - 0.25, 0, z - 0.25], [x + 0.25, 3 * H - 0.3, z + 0.25], M.concrete);
    // Entulho no térreo.
    b.box([-72, 0, -43], [-69, 0.8, -40], M.concreteDark);
    b.box([-30, 0, -20], [-28.5, 0.5, -18], M.concreteDark);
  }

  // --- Bateria de silos com galeria no topo (as frestas de 2 m entre eles são o "gap") ---
  for (const x of [-26, -13, 0, 13, 26]) b.cylinder(x, -100, 5.5, 5.5, 0, 36, M.silo, true, 40);
  b.box([-33, 36, -104], [33, 41, -96], M.concrete);
  b.box([-33, 41, -103], [33, 41.6, -97], M.metal);

  // --- Torre do elevador: oca e sem teto, para mergulhar por dentro e sair pelas janelas ---
  {
    const [x0, x1, z0, z1, top, t] = [33, 42, -106, -94, 56, 0.5];
    const openings = (u0: number, u1: number) => {
      const c = (u0 + u1) / 2;
      return Array.from({ length: 7 }, (_, k) => ({ u0: c - 1.3, u1: c + 1.3, y0: 5 + k * 7, y1: 8 + k * 7 }));
    };
    b.wall('x', z1 - t / 2, x0, x1, 0, top, t, [...openings(x0, x1), { u0: 36, u1: 39, y0: 0, y1: 4 }], M.concrete);
    b.wall('x', z0 + t / 2, x0, x1, 0, top, t, openings(x0, x1), M.concrete);
    b.wall('z', x1 - t / 2, z0 + t, z1 - t, 0, top, t, openings(z0, z1), M.concrete);
    b.wall('z', x0 + t / 2, z0 + t, z1 - t, 0, top, t, openings(z0, z1).filter((o) => o.y0 > 42 || o.y1 < 36), M.concrete);
  }

  // --- Esteira elevada ligando a galeria dos silos a uma torre de tijolos ---
  b.box([-32, 28, -96], [-28, 31, -53], M.rust);
  b.box([-31, 0, -76], [-29, 28, -74], M.metal);
  b.box([-34, 0, -53], [-26, 34, -47], M.brick);

  // --- Chaminé alta (mergulhos) ---
  {
    const [x, z] = [50, -55];
    const r = (y: number) => 3.6 - (1.2 * y) / 72;
    b.cylinder(x, z, r(0), r(62), 0, 62, M.brick, false);
    b.cylinder(x, z, r(62), r(66), 62, 66, M.white, false);
    b.cylinder(x, z, r(66), r(70), 66, 70, M.red, false);
    b.cylinder(x, z, r(70) + 0.15, r(72) + 0.15, 70, 72, M.metal, false);
    b.collision.addCylinder(x, z, r(0), 0, 36);
    b.collision.addCylinder(x, z, r(36), 36, 72.2);
  }

  // --- Pátio com muros quebrados (como na miniatura do vídeo) ---
  {
    const [x0, x1, z0, z1, t] = [16, 40, -12, 8, 0.5];
    b.wall('x', z1 - t / 2, x0, x1, 0, 3.2, t, [{ u0: 25, u1: 29, y0: 0, y1: 3.2 }, { u0: 32, u1: 38, y0: 2.1, y1: 3.2 }], M.concrete);
    b.wall('x', z0 + t / 2, x0, x1, 0, 3.6, t, [{ u0: 26, u1: 30, y0: 0, y1: 3.6 }, { u0: 19, u1: 21.2, y0: 1.2, y1: 2.6 }], M.concrete);
    b.wall('z', x0 + t / 2, z0 + t, z1 - t, 0, 3.0, t, [{ u0: -4, u1: -1, y0: 0, y1: 3 }], M.concrete);
    b.wall('z', x1 - t / 2, z0 + t, z1 - t, 0, 3.4, t, [{ u0: 0, u1: 3, y0: 1.5, y1: 3.4 }, { u0: -8, u1: -6, y0: 1, y1: 2.2 }], M.concrete);
    // Casinha sem teto.
    const [hx0, hx1, hz0, hz1, ht] = [30, 36, -8, -3, 0.3];
    b.wall('x', hz0 + ht / 2, hx0, hx1, 0, 2.8, ht, [{ u0: 32, u1: 34, y0: 1, y1: 2 }], M.concreteDark);
    b.wall('x', hz1 - ht / 2, hx0, hx1, 0, 2.8, ht, [], M.concreteDark);
    b.wall('z', hx0 + ht / 2, hz0 + ht, hz1 - ht, 0, 2.8, ht, [{ u0: -6.5, u1: -4.8, y0: 0, y1: 2.2 }], M.concreteDark);
    b.wall('z', hx1 - ht / 2, hz0 + ht, hz1 - ht, 0, 2.8, ht, [], M.concreteDark);
  }

  // --- Caixa d'água: voar entre as pernas e por baixo do tanque ---
  {
    const [cx, cz] = [-45, 35];
    for (const dx of [-4, 4]) for (const dz of [-4, 4]) b.box([cx + dx - 0.3, 0, cz + dz - 0.3], [cx + dx + 0.3, 22, cz + dz + 0.3], M.metal);
    for (const y of [8, 15]) {
      for (const dz of [-4, 4]) b.box([cx - 3.7, y, cz + dz - 0.15], [cx + 3.7, y + 0.3, cz + dz + 0.15], M.metal);
      for (const dx of [-4, 4]) b.box([cx + dx - 0.15, y, cz - 3.7], [cx + dx + 0.15, y + 0.3, cz + 3.7], M.metal);
    }
    b.cylinder(cx, cz, 5.2, 5.2, 22, 29, M.rust, true, 32);
    const roof = new ConeGeometry(5.5, 2.5, 32);
    roof.translate(cx, 30.25, cz);
    b.add(M.metal, roof);
    b.collision.addCylinder(cx, cz, 3.5, 29, 31.5);
  }

  // --- Contêineres ---
  {
    const C = M.container;
    b.box([40, 0, 18], [52.2, 2.6, 20.44], C[0]);
    b.box([40, 2.6, 18], [52.2, 5.2, 20.44], C[1]);
    b.box([40, 0, 22.4], [52.2, 2.6, 24.84], C[2]);
    b.box([56, 0, 10], [58.44, 2.6, 22.2], C[3]);
    b.box([-15, 0, -30], [-12.56, 2.6, -17.8], C[1]);
    b.box([-15, 2.6, -28], [-12.56, 5.2, -15.8], C[0]);
  }

  // --- Gates laranja: a linha pelo pico, na ordem do circuito ---
  // Largada na frente da plataforma, o lado norte do pátio, a esquerda para leste, a fresta entre os silos
  // e a volta pela fábrica até a caixa d'água.
  const gate = (x: number, z: number, heading: number) => stage.gate({ position: [x, 1.3, z], heading, width: 3, height: 2.6 }, M.gate, 0.25);
  gate(0, 12, 0);
  gate(28, -20, 0);
  gate(70, -20, -Math.PI / 2);
  gate(6.5, -84, 0);
  gate(-50, 2, Math.PI);

  // Plataforma de decolagem.
  const pad = new Mesh(new PlaneGeometry(2.4, 2.4).rotateX(-Math.PI / 2), std({ color: 0x333333, polygonOffset: true, polygonOffsetFactor: -2 }));
  pad.position.set(0, 0.01, 30);
  pad.receiveShadow = true;
  root.add(pad);

  addVegetation(stage.props);
  return stage.finish({ x: 0, z: 30, heading: 0 }, [3, 1.7, 36]);
}

const TREES = [
  'nature/tree_default_dark',
  'nature/tree_oak_dark',
  'nature/tree_fat',
  'nature/tree_pineTallA',
  'nature/tree_detailed_dark',
  'nature/tree_pineRoundA',
  'nature/tree_oak_fall',
];
const SHRUBS = ['nature/plant_bushLarge', 'nature/plant_bush', 'nature/plant_bushDetailed', 'nature/grass_large'];
const STONES = ['nature/rock_smallA', 'nature/rock_smallC', 'nature/rock_smallFlatA', 'nature/rock_smallG'];

/** Mato em volta do bando: árvores (colidem pela malha), e arbustos e pedras soltos como referência de velocidade. */
function addVegetation(props: Props): void {
  const rnd = seededRandom(42);
  const blocked = [
    [-100, -135, 80, 0],
    [-10, -10, 10, 50],
    [10, -20, 65, 30],
    [-55, 25, -35, 45],
  ];
  const free = (x: number, z: number) => !blocked.some(([x0, z0, x1, z1]) => x > x0 - 4 && x < x1 + 4 && z > z0 - 4 && z < z1 + 4);

  for (let placed = 0; placed < 320; ) {
    const x = (rnd() - 0.5) * 640;
    const z = (rnd() - 0.5) * 640 - 40;
    if (!free(x, z) || Math.hypot(x, z) < 25) continue;
    props.add(TREES[placed % TREES.length], { x, z, rot: rnd() * Math.PI * 2, scale: 6 + rnd() * 5 });
    placed++;
  }

  for (let i = 0; i < 900; i++) {
    let x = 0;
    let z = 0;
    do {
      x = (rnd() - 0.5) * 500;
      z = (rnd() - 0.5) * 500 - 30;
    } while (!free(x, z) && rnd() < 0.85);
    const stone = rnd() < 0.3;
    const id = stone ? STONES[i % STONES.length] : SHRUBS[i % SHRUBS.length];
    props.add(id, { x, z, rot: rnd() * Math.PI * 2, scale: (stone ? 2 : 3) + rnd() * 3, collide: false });
  }
  props.withoutShadow(...SHRUBS, ...STONES);
}
