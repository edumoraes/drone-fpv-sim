import { addDecal, addGround, decalMaterial, type Sky } from '../environment';
import { Stage, type BuildContext, type BuiltWorld, type Scenario } from '../scenario';
import { seededRandom } from '../textures';

export const cidade: Scenario = {
  id: 'cidade',
  name: 'Cidade',
  summary: 'Centro com prédios e arranha-céus, viaduto, pórticos de sinalização, obra na pista e carros, num circuito pelas ruas.',
  trains: 'curvas de esquina, passar por baixo e por cima de estruturas e voar baixo entre obstáculos',
  level: 2,
  build,
};

/** Céu um pouco nublado; o sol alto deixa as ruas com pouca sombra. */
const CITY: Sky = {
  top: 0x6f94bf,
  horizon: 0xd9dde0,
  fogNear: 180,
  fogFar: 700,
  hemi: { sky: 0xe4e8ee, ground: 0x55585a, intensity: 1.4 },
  sun: { color: 0xfff4e0, intensity: 2.6, position: [70, 160, 110], target: [0, 0, 0] },
  shadowExtent: 140,
};

/** Kits da cidade: 1 unidade = uma quadra de rua de 10 m. */
const TILE = 10;
/** Carros do kit de carros, de 1,5 × 2,6 unidades: 1,6 dá carros de 2,4 × 4,2 m. */
const CAR = 1.6;
/** Ruas em grade, de 40 em 40 m, nos dois sentidos. */
const ROADS = [-80, -40, 0, 40, 80];
const SPAN = 90;

/** Prédios de até 1,4 unidade de lado: cabem num lote de 15 m. */
const COMMERCIAL = [
  'city-commercial/building-a',
  'city-commercial/building-b',
  'city-commercial/building-c',
  'city-commercial/building-d',
  'city-commercial/building-f',
  'city-commercial/building-g',
  'city-commercial/building-h',
  'city-commercial/building-i',
  'city-commercial/building-l',
  'city-commercial/building-m',
];
const TOWERS = [
  'city-commercial/building-skyscraper-a',
  'city-commercial/building-skyscraper-b',
  'city-commercial/building-skyscraper-c',
  'city-commercial/building-skyscraper-d',
  'city-commercial/building-skyscraper-e',
];
const FAR = [
  'city-commercial/low-detail-building-a',
  'city-commercial/low-detail-building-b',
  'city-commercial/low-detail-building-c',
  'city-commercial/low-detail-building-d',
  'city-commercial/low-detail-building-e',
  'city-commercial/low-detail-building-f',
  'city-commercial/low-detail-building-g',
  'city-commercial/low-detail-building-h',
  'city-commercial/low-detail-building-i',
  'city-commercial/low-detail-building-j',
  'city-commercial/low-detail-building-wide-a',
  'city-commercial/low-detail-building-wide-b',
];
const CARS = [
  'car/sedan',
  'car/taxi',
  'car/van',
  'car/suv',
  'car/hatchback-sports',
  'car/police',
  'car/delivery',
  'car/truck',
];

/**
 * Grade de 4 × 4 quarteirões (prédios comerciais, arranha-céus no centro e um parque) cortada por um viaduto
 * leste-oeste. O circuito sobe a rua x = 0 para o norte (pórtico, baixo do viaduto, obra), dobra para oeste, desce
 * pela rua x = -80 passando por cima do viaduto e volta pelo sul até a largada.
 */
async function build(ctx: BuildContext): Promise<BuiltWorld> {
  const stage = new Stage(ctx, CITY);
  const { root, props, tex } = stage;
  const rnd = seededRandom(31);
  addGround(root, tex.concrete, 6, 0x8e9194);

  const white = stage.std({ color: 0xf0f0f0, emissive: 0x303030, roughness: 0.6 });
  const orange = stage.std({ color: 0xff6a00, emissive: 0xff4a00, emissiveIntensity: 0.35, roughness: 0.6 });

  // Ruas: cruzamentos onde as linhas se encontram, retas no resto (as peças são achatadas para ficar rente ao chão).
  const flat: [number, number, number] = [TILE, 5, TILE];
  for (const r of ROADS) {
    for (let t = -SPAN; t <= SPAN; t += TILE) {
      if (ROADS.includes(t)) {
        if (r <= t) continue;
        props.add('city-roads/road-crossroad', { x: r, z: t, scale: flat });
        props.add('city-roads/road-crossroad', { x: t, z: r, scale: flat });
        continue;
      }
      props.add('city-roads/road-straight', { x: r, z: t, scale: flat });
      props.add('city-roads/road-straight', { x: t, z: r, rot: Math.PI / 2, scale: flat });
    }
  }
  for (const r of ROADS) props.add('city-roads/road-crossroad', { x: r, z: r, scale: flat });

  // Quarteirões: calçada de concreto e quatro lotes de 15 m, com a fachada virada para a rua mais perto.
  const blocks = ROADS.slice(0, -1).map((r) => r + 20);
  const sidewalk = decalMaterial(tex.concrete, 0xc9c6bd);
  for (const bx of blocks) {
    for (const bz of blocks) {
      if (bx === 60 && bz === -60) {
        park(bx, bz);
        continue;
      }
      addDecal(root, bx - 15, bx + 15, bz - 15, bz + 15, sidewalk, 4);
      const downtown = Math.abs(bx) === 20 && Math.abs(bz) === 20;
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const rot = rnd() < 0.5 ? (sz > 0 ? 0 : Math.PI) : sx > 0 ? Math.PI / 2 : -Math.PI / 2;
          const id = downtown && rnd() < 0.75 ? TOWERS[Math.floor(rnd() * TOWERS.length)] : COMMERCIAL[Math.floor(rnd() * COMMERCIAL.length)];
          props.add(id, { x: bx + sx * 7.5, z: bz + sz * 7.5, rot, scale: TILE });
        }
      }
    }
  }

  function park(bx: number, bz: number) {
    addDecal(root, bx - 15, bx + 15, bz - 15, bz + 15, decalMaterial(tex.grass, 0xb8d39a), 4);
    for (let i = 0; i < 14; i++) {
      props.add(i % 3 ? 'city-suburban/tree-large' : 'city-suburban/tree-small', { x: bx + (rnd() - 0.5) * 26, z: bz + (rnd() - 0.5) * 26, rot: rnd() * 6, scale: TILE });
    }
    for (const [dx, dz] of [[-8, 0], [8, 0], [0, -8], [0, 8]]) props.add('city-suburban/planter', { x: bx + dx, z: bz + dz, rot: dx ? Math.PI / 2 : 0, scale: TILE });
  }

  // Skyline em volta (prédios simples, fora da grade).
  for (let i = 0; i < 90; i++) {
    const a = (i / 90) * Math.PI * 2 + rnd() * 0.03;
    const r = 112 + rnd() * 40;
    props.add(FAR[i % FAR.length], { x: Math.cos(a) * r, z: Math.sin(a) * r, rot: -a + Math.PI / 2, scale: TILE * (1 + rnd() * 0.6) });
  }

  // Postes nas calçadas, de 20 em 20 m, com o braço sobre a rua.
  for (const r of ROADS) {
    for (let t = -70; t <= 70; t += 20) {
      if (Math.abs(r) === 80 && Math.abs(t) > 60) continue;
      const side = (t / 20) % 2 ? 1 : -1;
      props.add('city-roads/light-curved', { x: r + side * 5.4, z: t, rot: side > 0 ? Math.PI / 2 : -Math.PI / 2, scale: TILE });
      props.add('city-roads/light-curved', { x: t, z: r + side * 5.4, rot: side > 0 ? 0 : Math.PI, scale: TILE });
    }
  }

  // Viaduto leste-oeste sobre a rua z = 0: tabuleiros sobre pilares nos cantos (vão livre de 8 m × 5 m).
  for (let x = -SPAN; x <= SPAN; x += TILE) props.add('city-roads/road-bridge', { x, z: 0, rot: Math.PI / 2, scale: TILE });
  const deck = 0.52 * TILE;

  // Carros estacionados nas ruas fora do circuito, encostados no meio-fio.
  for (let i = 0; i < 80; i++) {
    const r = ROADS[Math.floor(rnd() * ROADS.length)];
    const t = -70 + Math.floor(rnd() * 15) * 10;
    if (ROADS.includes(t)) continue; // nada de carro parado no cruzamento
    const side = rnd() < 0.5 ? -3.2 : 3.2;
    const alongZ = rnd() < 0.5;
    const [x, z] = alongZ ? [r + side, t] : [t, r + side];
    const onCourse = (alongZ && (r === 0 || r === -80)) || (!alongZ && (r === -40 || r === 80));
    if (onCourse || Math.abs(alongZ ? z : x) < 8) continue;
    props.add(CARS[i % CARS.length], { x, z, rot: (alongZ ? 0 : Math.PI / 2) + (side < 0 ? Math.PI : 0), scale: CAR });
  }

  // Circuito.
  // G0: largada na rua x = 0, indo para o norte.
  stage.gate({ position: [0, 1.5, 66], heading: 0, width: 3, height: 2.5 }, white);
  // G1: por baixo do pórtico de sinalização.
  props.add('city-roads/sign-highway', { x: 0, z: 22, rot: Math.PI / 2, scale: TILE });
  stage.checkpoint({ position: [0, 2.3, 22], heading: 0, width: 8, height: 4.2 });
  // G2: por baixo do viaduto.
  stage.checkpoint({ position: [0, 2.4, 0], heading: 0, width: 7.4, height: 4.4 });
  // G3: obra na pista, zigue-zague entre barreiras e cones até um gate.
  for (const [x0, x1, z] of [[-5, 1, -12], [-1, 5, -22]]) {
    for (let x = x0 + 1; x < x1; x += 2.2) props.add('city-roads/construction-barrier', { x, z, rot: Math.PI / 2, scale: TILE });
    props.add('city-roads/construction-light', { x: x0 + 0.5, z: z + 1, scale: TILE });
  }
  for (let z = -8; z >= -28; z -= 4) for (const x of [-4.4, 4.4]) props.add('city-roads/construction-cone', { x, z, scale: TILE, collide: false });
  stage.gate({ position: [0, 1.5, -32], heading: 0, width: 2.5, height: 2.5 }, orange);
  // G4: esquina, à esquerda para oeste.
  stage.gate({ position: [-20, 1.5, -40], heading: Math.PI / 2, width: 3, height: 2.5 }, orange);
  // G5: segundo pórtico.
  props.add('city-roads/sign-highway-detailed', { x: -60, z: -40, scale: TILE });
  stage.checkpoint({ position: [-60, 2.3, -40], heading: Math.PI / 2, width: 8, height: 4.2 });
  // G6: esquina à esquerda, para o sul, e por cima do viaduto, num gate em cima do tabuleiro.
  stage.gate({ position: [-80, deck + 1.4, 0], heading: Math.PI, width: 3, height: 2.5 }, orange, 0.2, deck);
  // G7: reta para o sul.
  stage.gate({ position: [-80, 1.5, 50], heading: Math.PI, width: 3, height: 2.5 }, orange);
  // G8: esquina à esquerda, para leste, e o vão entre dois caminhões parados.
  for (const z of [77, 83]) props.add('car/truck-flat', { x: -55, z, rot: Math.PI / 2, scale: CAR });
  stage.checkpoint({ position: [-55, 1.2, 80], heading: -Math.PI / 2, width: 3.2, height: 2 });
  // Daí, esquina à esquerda para o norte, e a largada de novo.

  props.withoutShadow('city-roads/road-straight', 'city-roads/road-crossroad', 'city-roads/construction-cone', ...FAR);
  return stage.finish({ x: 0, z: 78, heading: 0 }, [6, 1.7, 84]);
}
