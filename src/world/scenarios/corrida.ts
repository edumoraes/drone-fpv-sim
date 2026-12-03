import { addDecal, addGround, decalMaterial, type Sky } from '../environment';
import { gateFrame } from '../gates';
import { Stage, type BuildContext, type BuiltWorld, type Scenario } from '../scenario';
import { seededRandom } from '../textures';

export const corrida: Scenario = {
  id: 'corrida',
  name: 'Pista de corrida',
  summary: 'Circuito de corrida com arcos, gate duplo, dive gate numa torre e slalom, com arquibancadas, boxes e alambrado.',
  trains: 'linha de corrida, velocidade e constância volta a volta',
  level: 2,
  build,
};

/** Fim de tarde: sol mais baixo e quente, sombras compridas. */
const AFTERNOON: Sky = {
  top: 0x5b8fd0,
  horizon: 0xe6dccb,
  fogNear: 250,
  fogFar: 1200,
  hemi: { sky: 0xe8e4dc, ground: 0x5a5236, intensity: 1.3 },
  sun: { color: 0xffe2b8, intensity: 2.8, position: [160, 110, 90], target: [-20, 0, 0] },
  shadowExtent: 150,
};

const TREES = ['nature/tree_pineRoundA', 'nature/tree_pineRoundB', 'nature/tree_default_dark', 'nature/tree_oak_dark', 'nature/tree_fat_fall'];

/**
 * Circuito no sentido anti-horário, na metade oeste do campo: largada indo para o norte, arco, slalom de
 * banners, gate duplo (o de cima conta), curva para oeste, dive gate na torre, arco, e a volta pelo sul até a
 * largada. Arquibancadas e boxes ficam a leste, de frente para a pista.
 */
async function build(ctx: BuildContext): Promise<BuiltWorld> {
  const stage = new Stage(ctx, AFTERNOON);
  const { root, b, props, tex } = stage;
  addGround(root, tex.grass, 6, 0xc8dca8);
  addDecal(root, 30, 75, 70, 100, decalMaterial(tex.concrete, 0x8a8a86), 6);

  const blue = stage.std({ color: 0x1f6fff, emissive: 0x0b3aa8, emissiveIntensity: 0.4, roughness: 0.6 });
  const pink = stage.std({ color: 0xff2e88, emissive: 0xa0104a, emissiveIntensity: 0.4, roughness: 0.6 });
  const white = stage.std({ color: 0xf0f0f0, emissive: 0x303030, roughness: 0.6 });
  const metal = stage.std({ color: 0x8a9096, metalness: 0.4, roughness: 0.5 });
  const fpv = (x: number, z: number, heading: number, mat = blue, y = 1.35) => stage.gate({ position: [x, y, z], heading, width: 2.2, height: 2.2 }, mat);

  // G0: largada/chegada, com bandeiras quadriculadas dos lados.
  fpv(0, 40, 0, white);
  props.add('racing/flagCheckers', { x: -2.6, z: 40, scale: 5 });
  props.add('racing/flagCheckers', { x: 2.6, z: 40, rot: Math.PI, scale: 5 });

  // G1: arco largo.
  props.add('racing/overheadRoundColored', { x: 0, z: 10, scale: 9 });
  stage.checkpoint({ position: [0, 2.2, 10], heading: 0, width: 8, height: 4.2 });

  // Slalom de banners (marcam a costura, não contam no circuito).
  [-6, -18, -30].forEach((z, i) => props.add(i % 2 ? 'racing/bannerTowerGreen' : 'racing/bannerTowerRed', { x: 0, z, scale: 6 }));

  // G2: gate duplo empilhado; só o de cima conta.
  b.solid(gateFrame({ position: [0, 1.35, -48], heading: 0, width: 2.2, height: 2.2 }), pink);
  fpv(0, -48, 0, pink, 3.85);

  // G3: curva para oeste.
  fpv(-40, -66, Math.PI / 2);
  props.add('racing/bannerTowerRed', { x: -22, z: -78, scale: 6 });

  // G4: dive gate no topo de uma torre de andaime (10 m), atravessado indo para o sul.
  {
    const [x, z, top] = [-80, -40, 10];
    for (const dx of [-1.8, 1.8]) for (const dz of [-1.8, 1.8]) b.box([x + dx - 0.15, 0, z + dz - 0.15], [x + dx + 0.15, top, z + dz + 0.15], metal);
    for (const y of [2.5, 5, 7.5]) {
      for (const dz of [-1.8, 1.8]) b.box([x - 1.8, y, z + dz - 0.08], [x + 1.8, y + 0.16, z + dz + 0.08], metal);
      for (const dx of [-1.8, 1.8]) b.box([x + dx - 0.08, y, z - 1.8], [x + dx + 0.08, y + 0.16, z + 1.8], metal);
    }
    b.box([x - 2.3, top, z - 2.3], [x + 2.3, top + 0.4, z + 2.3], metal);
    stage.gate({ position: [x, top + 0.4 + 1.35, z], heading: Math.PI, width: 2.2, height: 2.2 }, pink, 0.2, top + 0.4);
  }

  // G5: arco retangular, ainda para o sul; G6 fecha a reta.
  props.add('racing/overheadLights', { x: -80, z: 5, rot: Math.PI, scale: 8 });
  stage.checkpoint({ position: [-80, 2, 5], heading: Math.PI, width: 7, height: 3.8 });
  fpv(-80, 35, Math.PI);
  props.add('racing/bannerTowerGreen', { x: -68, z: 62, scale: 6 });

  // G7: curva para leste pelo sul; daí, à esquerda para a largada.
  fpv(-40, 58, -Math.PI / 2, pink);

  // Público a leste: separação de barreiras, arquibancadas, boxes, tendas e postes de luz.
  for (let z = -60; z <= 60; z += 2) props.add(z % 4 ? 'racing/barrierRed' : 'racing/barrierWhite', { x: 30, z, rot: Math.PI / 2, scale: 8 });
  for (const z of [-45, -25, -5, 15, 35]) props.add('racing/grandStandCovered', { x: 42, z, rot: -Math.PI / 2, scale: 10 });
  for (const x of [36, 46, 56]) props.add('racing/pitsGarage', { x, z: 82, scale: 10 });
  props.add('racing/pitsOffice', { x: 66, z: 82, scale: 10 });
  props.add('racing/tentRoofDouble', { x: 50, z: 66, scale: 8 });
  props.add('racing/tentLong', { x: 20, z: 80, rot: Math.PI / 2, scale: 6 });
  props.add('racing/radarEquipment', { x: 26, z: 70, rot: -Math.PI / 2, scale: 5 });
  for (const [x, z] of [[-100, -85], [-100, 85], [25, -85], [25, 88], [-40, -90], [-40, 90]]) props.add('racing/lightPostLarge', { x, z, rot: Math.atan2(x, z), scale: 14 });
  // Cones abrindo o corredor da largada.
  for (let i = 0; i < 5; i++) for (const side of [-1, 1]) props.add('racing/pylon', { x: side * (3.5 + i * 0.4), z: 44 - i * 4, scale: 4, collide: false });

  // Alambrado em volta do campo e árvores do lado de fora.
  const fence = (x0: number, z0: number, x1: number, z1: number) => {
    const n = Math.round(Math.hypot(x1 - x0, z1 - z0) / 8);
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      props.add('racing/fenceStraight', { x: x0 + (x1 - x0) * t, z: z0 + (z1 - z0) * t, rot: Math.atan2(-(z1 - z0), x1 - x0), scale: 8 });
    }
  };
  fence(-112, -96, 80, -96);
  fence(80, -96, 80, 96);
  fence(80, 96, -112, 96);
  fence(-112, 96, -112, -96);
  const rnd = seededRandom(11);
  for (let i = 0; i < 150; i++) {
    const a = rnd() * Math.PI * 2;
    const r = 1.0 + rnd() * 0.6;
    const x = Math.cos(a) * 125 * r - 16;
    const z = Math.sin(a) * 125 * r;
    if (Math.abs(x + 16) < 102 && Math.abs(z) < 104) continue;
    props.add(TREES[i % TREES.length], { x, z, rot: rnd() * 6, scale: 7 + rnd() * 4 });
  }

  return stage.finish({ x: 0, z: 50, heading: 0 }, [8, 1.7, 52]);
}
