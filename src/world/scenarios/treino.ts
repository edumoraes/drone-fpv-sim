import { addDecal, addGround, DAY, decalMaterial } from '../environment';
import { Stage, type BuildContext, type BuiltWorld, type Scenario } from '../scenario';
import { seededRandom } from '../textures';

export const treino: Scenario = {
  id: 'treino',
  name: 'Campo de treino',
  summary: 'Campo aberto com estações numeradas: plataformas de pouso, slalom de bandeiras, dive na torre, túnel, anéis e paredes com janelas.',
  trains: 'pairar, pousar, curvas fechadas e passar por aberturas cada vez menores',
  level: 1,
  build,
};

const NUMBERS = ['prototype/number-1', 'prototype/number-2', 'prototype/number-3', 'prototype/number-4', 'prototype/number-5', 'prototype/number-6'];
const TREES = ['nature/tree_default_dark', 'nature/tree_oak_dark', 'nature/tree_fat', 'nature/tree_detailed_dark', 'nature/tree_pineRoundA', 'nature/tree_pineDefaultA', 'nature/tree_oak_fall'];

/**
 * Campo de treino, com o circuito passando pelas estações na ordem:
 * 1 plataformas de pouso (fora do circuito), 2 slalom, 3 dive na torre, 4 túnel, 5 anéis, 6 paredes com janelas.
 */
async function build(ctx: BuildContext): Promise<BuiltWorld> {
  const stage = new Stage(ctx, DAY);
  const { root, props, tex } = stage;
  addGround(root, tex.grass);
  const dirt = decalMaterial(tex.dirt, 0xffffff);
  addDecal(root, -48, 8, 50, 70, dirt, 5);
  addDecal(root, -6, 6, -40, 50, dirt, 5);

  const orange = stage.std({ color: 0xff6a00, emissive: 0xff4a00, emissiveIntensity: 0.35, roughness: 0.6 });
  const white = stage.std({ color: 0xf0f0f0, emissive: 0x303030, roughness: 0.6 });
  const station = (n: number, x: number, z: number, rot = 0) => props.add(NUMBERS[n - 1], { x, z, rot, scale: 6 });

  // Largada: o drone nasce na plataforma e o gate branco fica logo à frente.
  stage.gate({ position: [0, 1.5, 42], heading: 0, width: 3, height: 2.5 }, white);

  // 1. Plataformas de pouso em quatro alturas (fora do circuito): treino de pairar e pousar.
  station(1, -12, 50, 0.4);
  [0, 1.5, 3.5, 5.5].forEach((h, i) => {
    const x = -18 - i * 8;
    if (h > 0) props.add('prototype/column', { x, z: 60, scale: [5, h, 5] });
    props.add('prototype/floor-thick', { x, y: h, z: 60, scale: [3, 2.5, 3] });
    props.add('prototype/indicator-special-area', { x, y: h + 0.51, z: 60, scale: 2.6, collide: false });
    props.add('racing/pylon', { x: x + 2.2, z: 63, scale: 5 });
  });
  props.add('racing/tentClosed', { x: 10, z: 66, rot: Math.PI, scale: 5 });

  // 2. Slalom: bandeiras em fila para costurar, terminando num gate.
  station(2, -4, 34);
  [30, 20, 10, 0, -10, -20].forEach((z, i) => props.add(i % 2 ? 'racing/flagGreen' : 'racing/flagRed', { x: 0, z, rot: Math.PI / 2, scale: 5 }));
  stage.gate({ position: [0, 1.5, -32], heading: 0, width: 2.5, height: 2.5 }, orange);

  // 3. Torre com um gate no topo: passar por cima e mergulhar atrás dela.
  station(3, -6, -52);
  props.add('space/supports_high', { x: 0, z: -58, scale: 5 });
  props.add('space/supports_high', { x: 0, y: 5, z: -58, scale: 5 });
  props.add('prototype/floor-thick', { x: 0, y: 10, z: -58, scale: [5, 2.5, 5] });
  stage.gate({ position: [0, 12.05, -58], heading: 0, width: 2.5, height: 2.5 }, orange, 0.2, 10.5);

  // 4. Túnel de 18 m: três tubos deitados ao longo de X, atravessados indo para +X.
  station(4, 10, -82, -Math.PI / 2);
  for (const x of [21, 27, 33]) props.add('prototype/shape-hollow-cylinder', { x, y: 3, z: -75, tiltZ: Math.PI / 2, scale: 6 });
  stage.checkpoint({ position: [32, 3, -75], heading: -Math.PI / 2, width: 2.8, height: 2.8 });

  // 5. Anéis em alturas diferentes, indo para +Z (o furo tem 40% da escala e o centro a 90% da altura).
  station(5, 57, -58, Math.PI);
  [5, 6, 7].forEach((s, i) => {
    const z = -50 + i * 20;
    props.add('space/pipe_ringHigh', { x: 50, z, scale: s });
    stage.checkpoint({ position: [50, 0.904 * s, z], heading: Math.PI, width: 0.34 * s, height: 0.33 * s });
  });

  // 6. Paredes com janelas cada vez menores, indo para -X; depois, curva à direita para a largada.
  station(6, 52, 68, Math.PI / 2);
  const walls: [string, number, number, number, number][] = [
    ['prototype/wall-window-cutout-large', 45, 3.2, 3.2, 3.02],
    ['prototype/wall-window-cutout-medium', 33, 2.1, 3.2, 3.02],
    ['prototype/wall-window-cutout-small', 21, 1.05, 2.0, 3.0],
  ];
  for (const [id, x, w, h, cy] of walls) {
    props.add(id, { x, z: 60, scale: 6 });
    stage.checkpoint({ position: [x, cy, 60], heading: Math.PI / 2, width: w, height: h });
  }

  // Árvores em volta do campo e moitas soltas (sem colisão).
  const rnd = seededRandom(7);
  for (let i = 0; i < 140; i++) {
    const a = rnd() * Math.PI * 2;
    const r = 105 + rnd() * 70;
    props.add(TREES[i % TREES.length], { x: Math.cos(a) * r, z: Math.sin(a) * r - 10, rot: rnd() * Math.PI * 2, scale: 6 + rnd() * 4 });
  }
  for (let i = 0; i < 60; i++) {
    const x = (rnd() - 0.5) * 180;
    const z = (rnd() - 0.5) * 180 - 10;
    if (Math.abs(x) < 70 && Math.abs(z + 10) < 85) continue;
    props.add('nature/plant_bushLarge', { x, z, rot: rnd() * 6, scale: 5 + rnd() * 4, collide: false });
  }
  props.withoutShadow('nature/plant_bushLarge', 'prototype/indicator-special-area');

  return stage.finish({ x: 0, z: 55, heading: 0 }, [6, 1.7, 62]);
}
