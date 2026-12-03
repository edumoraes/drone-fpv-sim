import { addDecal, addGround, decalMaterial, type Sky } from '../environment';
import { Stage, type BuildContext, type BuiltWorld, type Scenario } from '../scenario';
import { seededRandom } from '../textures';

export const skate: Scenario = {
  id: 'skate',
  name: 'Pista de skate',
  summary: 'Praça de skate com pirâmide, estrutura de madeira para atravessar, half-pipe, bowl e um corredor estreito entre rampas.',
  trains: 'freestyle de proximidade: mergulhar no bowl, andar no half-pipe e passar em gaps apertados',
  level: 3,
  build,
};

/** Fim de tarde dourado. */
const GOLDEN: Sky = {
  top: 0x4f7fc0,
  horizon: 0xf0d2a8,
  fogNear: 160,
  fogFar: 800,
  hemi: { sky: 0xf2e6d4, ground: 0x5a5040, intensity: 1.25 },
  sun: { color: 0xffd6a0, intensity: 2.9, position: [-120, 70, 90], target: [0, 0, 0] },
  shadowExtent: 90,
};

/** Kit mini-skate: 1 unidade = 5 m (half-pipe e bowl com 4 m de altura). */
const K = 5;
const TREES = ['nature/tree_default_dark', 'nature/tree_oak_dark', 'nature/tree_fat', 'nature/tree_oak_fall', 'nature/tree_pineRoundA'];
const FAR = [
  'city-commercial/low-detail-building-a',
  'city-commercial/low-detail-building-c',
  'city-commercial/low-detail-building-e',
  'city-commercial/low-detail-building-g',
  'city-commercial/low-detail-building-wide-a',
  'city-commercial/low-detail-building-wide-b',
];

/**
 * Praça de skate. O circuito sai para o norte por cima da pirâmide e por dentro da estrutura de madeira, dobra
 * para oeste dentro do half-pipe, desce para o sul mergulhando no bowl e volta para leste pelo corredor entre
 * as costas de duas rampas até a largada.
 */
async function build(ctx: BuildContext): Promise<BuiltWorld> {
  const stage = new Stage(ctx, GOLDEN);
  const { root, props, tex } = stage;
  addGround(root, tex.grass, 6, 0xb6c98e);
  addDecal(root, -45, 45, -45, 45, decalMaterial(tex.concrete, 0xc4c0b6), 4);
  const white = stage.std({ color: 0xf0f0f0, emissive: 0x303030, roughness: 0.6 });

  // G0: largada, indo para o norte.
  stage.gate({ position: [0, 1.5, 28], heading: 0, width: 3, height: 2.5 }, white);

  // G1: por cima da pirâmide (a crista de 2,75 m atravessa a pista); corrimãos baixos dos dois lados.
  props.add('mini-skate/obstacle-middle', { x: 0, z: 10, rot: Math.PI / 2, scale: K });
  stage.checkpoint({ position: [0, 4.5, 10], heading: 0, width: 5, height: 3 });
  for (const x of [-5, 5]) for (const z of [20, 15, 5, 0]) props.add('mini-skate/rail-low', { x, z, scale: K });

  // G2: por dentro da estrutura de madeira (vão de 2,6 × 1,7 m).
  props.add('mini-skate/structure-wood', { x: 0, z: -12, scale: K });
  stage.checkpoint({ position: [0, 1.38, -12], heading: 0, width: 2.4, height: 1.5 });

  // G3: half-pipe leste-oeste, com plataformas no topo das paredes; o circuito entra pela ponta leste e anda dentro dele.
  for (let x = -35; x <= -15; x += K) {
    props.add('mini-skate/half-pipe', { x, z: -32, scale: K });
    props.add('mini-skate/half-pipe', { x, z: -22, rot: Math.PI, scale: K });
    props.add('mini-skate/floor-wood', { x, z: -27, scale: K });
    props.add('mini-skate/structure-platform', { x, z: -35.75, scale: K });
    props.add('mini-skate/structure-platform', { x, z: -18.25, scale: K });
  }
  stage.checkpoint({ position: [-25, 2.2, -27], heading: Math.PI / 2, width: 6, height: 3.5 });

  // G4: bowl de 20 × 20 m (paredes de 4 m), atravessado de norte a sul por baixo da borda.
  const [bx, bz] = [-30, 0];
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 4; j++) {
      const x = bx - 7.5 + i * K;
      const z = bz - 7.5 + j * K;
      const west = i === 0, east = i === 3, north = j === 0, south = j === 3;
      if ((west || east) && (north || south)) {
        const rot = north ? (west ? 0 : -Math.PI / 2) : west ? Math.PI / 2 : Math.PI;
        props.add('mini-skate/bowl-corner-inner', { x, z, rot, scale: K });
      } else if (north) props.add('mini-skate/bowl-side', { x, z, scale: K });
      else if (south) props.add('mini-skate/bowl-side', { x, z, rot: Math.PI, scale: K });
      else if (west) props.add('mini-skate/bowl-side', { x, z, rot: Math.PI / 2, scale: K });
      else if (east) props.add('mini-skate/bowl-side', { x, z, rot: -Math.PI / 2, scale: K });
    }
  }
  stage.checkpoint({ position: [bx, 1.8, bz], heading: Math.PI, width: 8, height: 2.6 });

  // G5: corredor de 3 m entre as costas (paredes de 4 m) de dois pares de quarter pipes, indo para leste; daí, à
  // esquerda para a largada.
  for (const x of [-15, -10]) {
    props.add('mini-skate/half-pipe', { x, z: 32, rot: Math.PI, scale: K });
    props.add('mini-skate/half-pipe', { x, z: 40, scale: K });
  }
  stage.checkpoint({ position: [-12.5, 2, 36], heading: -Math.PI / 2, width: 2.6, height: 3.2 });

  // Resto da praça: escada com corrimão, corrimão alto, quarter pipe, pallets, skates e skatistas.
  props.add('mini-skate/steps', { x: 22, z: 5, rot: Math.PI / 2, scale: K });
  props.add('mini-skate/rail-slope', { x: 22, z: 2.2, rot: Math.PI / 2, scale: K });
  props.add('mini-skate/rail-high', { x: 14, z: -4, rot: Math.PI / 2, scale: K });
  for (const z of [-20, -15, -10]) props.add('mini-skate/half-pipe', { x: 38, z, rot: -Math.PI / 2, scale: K });
  for (const [x, z, r] of [[18, 20, 0.3], [20, 22, 1.2], [-40, 22, 0.1]]) props.add('mini-skate/pallet', { x, z, rot: r, scale: K });
  for (const [x, z, r] of [[6, 22, 0.4], [-16, 6, 2.1], [12, -18, 1.1]]) props.add('mini-skate/skateboard', { x, z, rot: r, scale: 1.3, collide: false });
  const skaters = [
    [8, 24, -0.6, 'mini-skate/character-skate-boy'],
    [-17, 8, 2.4, 'mini-skate/character-skate-girl'],
    [26, -6, 1.6, 'mini-skate/character-skate-boy'],
    [-42, -14, 0.8, 'mini-skate/character-skate-girl'],
  ] as const;
  for (const [x, z, rot, id] of skaters) props.add(id, { x, z, rot, scale: 2.2 });

  // Em volta: alambrado, postes, árvores e prédios ao longe.
  const fence = (x0: number, z0: number, x1: number, z1: number) => {
    const n = Math.round(Math.hypot(x1 - x0, z1 - z0) / 8);
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      props.add('racing/fenceStraight', { x: x0 + (x1 - x0) * t, z: z0 + (z1 - z0) * t, rot: Math.atan2(-(z1 - z0), x1 - x0), scale: 8 });
    }
  };
  fence(-48, -48, 48, -48);
  fence(48, -48, 48, 48);
  fence(48, 48, -48, 48);
  fence(-48, 48, -48, -48);
  for (const [x, z] of [[-45, -45], [45, -45], [45, 45], [-45, 45]]) props.add('city-roads/light-curved', { x, z, rot: Math.atan2(x, z), scale: 10 });
  const rnd = seededRandom(5);
  for (let i = 0; i < 110; i++) {
    const a = rnd() * Math.PI * 2;
    const r = 58 + rnd() * 40;
    props.add(TREES[i % TREES.length], { x: Math.cos(a) * r, z: Math.sin(a) * r, rot: rnd() * 6, scale: 6 + rnd() * 4 });
  }
  for (let i = 0; i < 50; i++) {
    const a = (i / 50) * Math.PI * 2 + rnd() * 0.05;
    const r = 125 + rnd() * 30;
    props.add(FAR[i % FAR.length], { x: Math.cos(a) * r, z: Math.sin(a) * r, rot: -a + Math.PI / 2, scale: 10 * (1 + rnd() * 0.6) });
  }
  props.withoutShadow(...FAR, 'mini-skate/skateboard');

  return stage.finish({ x: 0, z: 36, heading: 0 }, [5, 1.7, 40]);
}
