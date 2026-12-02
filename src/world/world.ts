import {
  BackSide,
  BoxGeometry,
  BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DirectionalLight,
  Fog,
  Group,
  HemisphereLight,
  IcosahedronGeometry,
  InstancedMesh,
  Material,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  Quaternion,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CollisionWorld } from '../physics/collision';
import { createTextures, seededRandom } from './textures';

type V3 = [number, number, number];
/** Abertura numa parede: intervalo [u0, u1] ao longo da parede e [y0, y1] na altura (coordenadas do mundo). */
interface Opening {
  u0: number;
  u1: number;
  y0: number;
  y1: number;
}

const TILE = 4;
const IDENTITY = new Quaternion();

/** UV em coordenadas do mundo, para a textura continuar entre peças vizinhas. */
function worldUV(g: BufferGeometry, tile: number): void {
  const pos = g.attributes.position;
  const nor = g.attributes.normal;
  const uv = g.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const nx = Math.abs(nor.getX(i));
    const ny = Math.abs(nor.getY(i));
    const [x, y, z] = [pos.getX(i), pos.getY(i), pos.getZ(i)];
    if (nx > 0.5) uv.setXY(i, z / tile, y / tile);
    else if (ny > 0.5) uv.setXY(i, x / tile, z / tile);
    else uv.setXY(i, x / tile, y / tile);
  }
}

/** Junta a geometria estática por material (poucas draw calls) e registra os colisores. */
class Builder {
  readonly collision = new CollisionWorld();
  private readonly parts = new Map<Material, BufferGeometry[]>();

  box(min: V3, max: V3, mat: Material, collide = true): void {
    const size = [max[0] - min[0], max[1] - min[1], max[2] - min[2]];
    if (size.some((s) => s <= 1e-6)) return;
    const g = new BoxGeometry(size[0], size[1], size[2]);
    g.translate((min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2);
    worldUV(g, TILE);
    this.add(mat, g);
    if (collide) this.collision.addBox(new Vector3(...min), new Vector3(...max));
  }

  /** Cilindro vertical (pode ser cônico); o colisor usa o maior raio. */
  cylinder(x: number, z: number, rBottom: number, rTop: number, y0: number, y1: number, mat: Material, collide = true, segments = 32): void {
    const h = y1 - y0;
    const g = new CylinderGeometry(rTop, rBottom, h, segments);
    const uv = g.attributes.uv;
    const circumference = Math.PI * (rTop + rBottom);
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * circumference) / TILE, (uv.getY(i) * h) / TILE);
    g.translate(x, y0 + h / 2, z);
    this.add(mat, g);
    if (collide) this.collision.addCylinder(x, z, Math.max(rBottom, rTop), y0, y1);
  }

  /** Parede reta ao longo de X ou Z, de [u0, u1] e [y0, y1], com aberturas retangulares (janelas, portas, rombos). */
  wall(axis: 'x' | 'z', fixed: number, u0: number, u1: number, y0: number, y1: number, t: number, openings: Opening[], mat: Material): void {
    const cuts = [...new Set([u0, u1, ...openings.flatMap((o) => [o.u0, o.u1])])]
      .filter((u) => u >= u0 && u <= u1)
      .sort((a, b) => a - b);
    for (let i = 0; i < cuts.length - 1; i++) {
      const [a, b] = [cuts[i], cuts[i + 1]];
      const mid = (a + b) / 2;
      const holes = openings.filter((o) => o.u0 <= mid && o.u1 >= mid).sort((p, q) => p.y0 - q.y0);
      let y = y0;
      const piece = (ya: number, yb: number) =>
        axis === 'x'
          ? this.box([a, ya, fixed - t / 2], [b, yb, fixed + t / 2], mat)
          : this.box([fixed - t / 2, ya, a], [fixed + t / 2, yb, b], mat);
      for (const h of holes) {
        if (h.y0 > y) piece(y, h.y0);
        y = Math.max(y, h.y1);
      }
      if (y < y1) piece(y, y1);
    }
  }

  /** Laje horizontal com um buraco retangular opcional [hx0, hx1, hz0, hz1]. */
  slab(x0: number, x1: number, z0: number, z1: number, y0: number, y1: number, mat: Material, hole?: [number, number, number, number]): void {
    if (!hole) return this.box([x0, y0, z0], [x1, y1, z1], mat);
    const [hx0, hx1, hz0, hz1] = hole;
    this.box([x0, y0, z0], [x1, y1, hz0], mat);
    this.box([x0, y0, hz1], [x1, y1, z1], mat);
    this.box([x0, y0, hz0], [hx0, y1, hz1], mat);
    this.box([hx1, y0, hz0], [x1, y1, hz1], mat);
  }

  add(mat: Material, g: BufferGeometry): void {
    const list = this.parts.get(mat) ?? [];
    list.push(g);
    this.parts.set(mat, list);
  }

  build(group: Group): void {
    for (const [mat, geos] of this.parts) {
      const mesh = new Mesh(mergeGeometries(geos, false)!, mat);
      mesh.castShadow = mesh.receiveShadow = true;
      group.add(mesh);
      geos.forEach((g) => g.dispose());
    }
  }
}

/** Janelas centralizadas em vãos de `bay` metros, em cada andar. */
function windowGrid(u0: number, u1: number, floors: number, floorH: number, bay = 5, width = 3, sill = 1.2, height = 2.6): Opening[] {
  const out: Opening[] = [];
  const n = Math.floor((u1 - u0) / bay);
  const start = u0 + (u1 - u0 - n * bay) / 2;
  for (let f = 0; f < floors; f++) {
    for (let k = 0; k < n; k++) {
      const c = start + bay / 2 + k * bay;
      out.push({ u0: c - width / 2, u1: c + width / 2, y0: f * floorH + sill, y1: f * floorH + sill + height });
    }
  }
  return out;
}

const overlaps = (a: Opening, b: Opening) => a.u0 < b.u1 && a.u1 > b.u0 && a.y0 < b.y1 && a.y1 > b.y0;
/** Junta aberturas extras às janelas, removendo janelas que elas cobririam. */
const withBreaches = (windows: Opening[], breaches: Opening[]) => [...windows.filter((w) => !breaches.some((b) => overlaps(w, b))), ...breaches];

export interface BuiltWorld {
  collision: CollisionWorld;
  spawn: { position: Vector3; heading: number };
  /** Onde o "piloto" fica (câmera de linha de visada). */
  pilot: Vector3;
}

export function buildWorld(scene: Scene, anisotropy: number): BuiltWorld {
  const tex = createTextures(anisotropy);
  tex.brick.repeat.set(2, 2);
  const std = (o: ConstructorParameters<typeof MeshStandardMaterial>[0]) => new MeshStandardMaterial({ roughness: 0.95, metalness: 0, ...o });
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

  const root = new Group();
  scene.add(root);
  const b = new Builder();

  addSkyAndLights(scene);
  addGround(root, tex);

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

  // --- Gates laranja marcando uma linha pelo pico ---
  const gate = (x: number, z: number, facing: 'x' | 'z', y0 = 0) => {
    const [w, h, p] = [3, 2.6, 0.25];
    const along = (a: number, b2: number, ya: number, yb: number) =>
      facing === 'z' ? b.box([x + a, ya, z - p / 2], [x + b2, yb, z + p / 2], M.gate) : b.box([x - p / 2, ya, z + a], [x + p / 2, yb, z + b2], M.gate);
    along(-w / 2 - p, -w / 2, y0, y0 + h + p);
    along(w / 2, w / 2 + p, y0, y0 + h + p);
    along(-w / 2, w / 2, y0 + h, y0 + h + p);
  };
  gate(0, 12, 'z');
  gate(28, -20, 'z');
  gate(6.5, -84, 'z');
  gate(-50, 2, 'z');
  gate(70, -20, 'x');

  // Plataforma de decolagem.
  const pad = new Mesh(new PlaneGeometry(2.4, 2.4).rotateX(-Math.PI / 2), std({ color: 0x333333, polygonOffset: true, polygonOffsetFactor: -2 }));
  pad.position.set(0, 0.01, 30);
  pad.receiveShadow = true;
  root.add(pad);

  addVegetation(root, b);
  b.build(root);

  return {
    collision: b.collision,
    spawn: { position: new Vector3(0, b.collision.groundHeight + 0.13, 30), heading: 0 },
    pilot: new Vector3(3, 1.7, 36),
  };
}

function addSkyAndLights(scene: Scene): void {
  const horizon = new Color(0xd3e1ec);
  scene.background = horizon;
  scene.fog = new Fog(horizon, 220, 1100);

  const sky = new Mesh(
    new SphereGeometry(1800, 32, 16),
    new ShaderMaterial({
      side: BackSide,
      depthWrite: false,
      fog: false,
      uniforms: { top: { value: new Color(0x6c9fd6) }, bottom: { value: horizon } },
      vertexShader: 'varying vec3 vPos; void main(){ vPos = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader:
        'uniform vec3 top; uniform vec3 bottom; varying vec3 vPos; void main(){ float h = clamp(normalize(vPos).y * 1.8, 0.0, 1.0); gl_FragColor = vec4(mix(bottom, top, pow(h, 0.8)), 1.0); }',
    }),
  );
  sky.renderOrder = -1;
  sky.frustumCulled = false;
  scene.add(sky);
  scene.userData.sky = sky;

  scene.add(new HemisphereLight(0xdfeaf5, 0x5a5a40, 1.4));
  const sun = new DirectionalLight(0xfff3e0, 2.6);
  sun.position.set(120, 160, 60);
  sun.target.position.set(-10, 0, -40);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  const s = sun.shadow.camera;
  s.left = -170;
  s.right = 170;
  s.top = 170;
  s.bottom = -170;
  s.near = 10;
  s.far = 500;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.6;
  scene.add(sun, sun.target);
}

function addGround(root: Group, tex: ReturnType<typeof createTextures>): void {
  const ground = new Mesh(new PlaneGeometry(2400, 2400).rotateX(-Math.PI / 2), new MeshStandardMaterial({ map: tex.grass, roughness: 1 }));
  worldUV(ground.geometry, 6);
  ground.receiveShadow = true;
  root.add(ground);

  const decal = (x0: number, x1: number, z0: number, z1: number, mat: MeshStandardMaterial, tile: number, order: number) => {
    const g = new PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2);
    g.translate((x0 + x1) / 2, 0.02 * order, (z0 + z1) / 2);
    worldUV(g, tile);
    const m = new Mesh(g, mat);
    m.receiveShadow = true;
    root.add(m);
  };
  const flat = (map: typeof tex.concrete, color: number, offset: number) =>
    new MeshStandardMaterial({ map, color, roughness: 1, polygonOffset: true, polygonOffsetFactor: offset, polygonOffsetUnits: offset });
  decal(-95, 75, -125, -5, flat(tex.concrete, 0x9c988f, -1), 6, 1);
  decal(-4, 4, -5, 36, flat(tex.dirt, 0xffffff, -1), 5, 1);
  decal(12, 44, -16, 12, flat(tex.dirt, 0xffffff, -1), 5, 1);
}

function addVegetation(root: Group, b: Builder): void {
  const rnd = seededRandom(42);
  const blocked = [
    [-100, -135, 80, 0],
    [-10, -10, 10, 50],
    [10, -20, 65, 30],
    [-55, 25, -35, 45],
  ];
  const free = (x: number, z: number) => !blocked.some(([x0, z0, x1, z1]) => x > x0 - 4 && x < x1 + 4 && z > z0 - 4 && z < z1 + 4);

  const trees: { x: number; z: number; trunk: number; crown: number; r: number }[] = [];
  while (trees.length < 320) {
    const x = (rnd() - 0.5) * 640;
    const z = (rnd() - 0.5) * 640 - 40;
    if (!free(x, z) || Math.hypot(x, z) < 25) continue;
    trees.push({ x, z, trunk: 1.5 + rnd() * 2.5, crown: 5 + rnd() * 7, r: 1.8 + rnd() * 1.8 });
  }

  const trunkMesh = new InstancedMesh(new CylinderGeometry(0.18, 0.28, 1, 6).translate(0, 0.5, 0), new MeshStandardMaterial({ color: 0x4a3626, roughness: 1 }), trees.length);
  const crownMesh = new InstancedMesh(new ConeGeometry(1, 1, 8).translate(0, 0.5, 0), new MeshStandardMaterial({ color: 0x2f5a2a, roughness: 1 }), trees.length);
  const o = new Object3D();
  const color = new Color();
  trees.forEach((t, i) => {
    o.position.set(t.x, 0, t.z);
    o.rotation.y = rnd() * Math.PI;
    o.scale.set(1, t.trunk + 0.5, 1);
    o.updateMatrix();
    trunkMesh.setMatrixAt(i, o.matrix);
    o.position.y = t.trunk;
    o.scale.set(t.r, t.crown, t.r);
    o.updateMatrix();
    crownMesh.setMatrixAt(i, o.matrix);
    crownMesh.setColorAt(i, color.setHSL(0.27 + rnd() * 0.06, 0.35 + rnd() * 0.2, 0.2 + rnd() * 0.1));
    b.collision.addCylinder(t.x, t.z, 0.3, 0, t.trunk);
    b.collision.addCylinder(t.x, t.z, t.r * 0.6, t.trunk, t.trunk + t.crown * 0.85);
  });
  for (const m of [trunkMesh, crownMesh]) {
    m.castShadow = m.receiveShadow = true;
    root.add(m);
  }

  // Arbustos e pedras (sem colisão): referência de velocidade perto do chão.
  const bushCount = 900;
  const bushes = new InstancedMesh(new IcosahedronGeometry(1, 1), new MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: true }), bushCount);
  const m = new Matrix4();
  for (let i = 0; i < bushCount; i++) {
    let x = 0;
    let z = 0;
    do {
      x = (rnd() - 0.5) * 500;
      z = (rnd() - 0.5) * 500 - 30;
    } while (!free(x, z) && rnd() < 0.85);
    const s = 0.3 + rnd() * 0.8;
    const rock = rnd() < 0.3;
    m.compose(new Vector3(x, s * 0.15, z), IDENTITY, new Vector3(s * (1 + rnd() * 0.6), s * (rock ? 0.5 : 0.8), s * (1 + rnd() * 0.6)));
    bushes.setMatrixAt(i, m);
    bushes.setColorAt(i, rock ? color.setHSL(0.1, 0.04, 0.38 + rnd() * 0.12) : color.setHSL(0.24 + rnd() * 0.08, 0.45, 0.16 + rnd() * 0.08));
  }
  bushes.receiveShadow = true;
  root.add(bushes);
}
