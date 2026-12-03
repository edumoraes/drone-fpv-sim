import { Vector3 } from 'three';

export interface BoxCollider {
  kind: 'box';
  min: Vector3;
  max: Vector3;
}

/** Cilindro vertical (eixo Y), fechado em yMin e yMax. */
export interface CylinderCollider {
  kind: 'cylinder';
  x: number;
  z: number;
  radius: number;
  yMin: number;
  yMax: number;
}

export type Collider = BoxCollider | CylinderCollider;

export interface Contact {
  /** Direção para fora da superfície (unitária). */
  normal: Vector3;
  /** Quanto a esfera penetrou na superfície. */
  depth: number;
}

const EPS = 1e-9;
/** Lado da célula da grade que indexa os triângulos das malhas (m). */
const CELL = 4;
/** Chave numérica de uma célula; cobre ±4 km em cada eixo. */
const cellKey = (ix: number, iy: number, iz: number) => ((ix + 1024) * 2048 + (iy + 1024)) * 2048 + (iz + 1024);
const cell = (v: number) => Math.max(-1024, Math.min(1023, Math.floor(v / CELL)));

/** Centro da esfera dentro do sólido: sai pela saída mais curta, [distância até a superfície, normal]. */
function shallowestExit(exits: [number, Vector3][], radius: number): Contact {
  const [distance, normal] = exits.reduce((best, e) => (e[0] < best[0] ? e : best));
  return { normal, depth: distance + radius };
}

/**
 * Mundo estático de colisão: chão plano + caixas alinhadas aos eixos + cilindros verticais + malhas de
 * triângulos (os modelos prontos, em qualquer rotação), indexadas numa grade para a consulta ficar barata.
 */
export class CollisionWorld {
  groundHeight = 0;
  readonly colliders: Collider[] = [];
  /** Triângulos das malhas: 9 números cada (três vértices, coordenadas do mundo). */
  private readonly triangles: number[] = [];
  private readonly grid = new Map<number, number[]>();
  /** Quantos triângulos já estão na grade (os novos entram na próxima consulta). */
  private indexed = 0;
  /** Última consulta que testou cada triângulo, para não testar duas vezes o que está em várias células. */
  private seen = new Uint32Array(0);
  private query = 0;

  addBox(min: Vector3, max: Vector3): void {
    this.colliders.push({ kind: 'box', min: min.clone(), max: max.clone() });
  }

  addCylinder(x: number, z: number, radius: number, yMin: number, yMax: number): void {
    this.colliders.push({ kind: 'cylinder', x, z, radius, yMin, yMax });
  }

  /** Acrescenta triângulos soltos: 9 números por triângulo, em coordenadas do mundo. */
  addTriangles(positions: ArrayLike<number>): void {
    for (let i = 0; i < positions.length - (positions.length % 9); i++) this.triangles.push(positions[i]);
  }

  get triangleCount(): number {
    return this.triangles.length / 9;
  }

  /**
   * Contatos da esfera com o mundo, já sem sobreposição: empurrar por todos eles tira a esfera de dentro uma
   * vez só. `previous` é o centro no passo anterior: com ele, a esfera rápida que atravessou uma superfície
   * fina volta para o lado de onde veio, em vez de ser empurrada para o outro.
   */
  sphereContacts(center: Vector3, radius: number, previous?: Vector3): Contact[] {
    const contacts: Contact[] = [];
    const groundDepth = this.groundHeight + radius - center.y;
    if (groundDepth > 0) contacts.push({ normal: new Vector3(0, 1, 0), depth: groundDepth });

    for (const c of this.colliders) {
      const contact = c.kind === 'box' ? sphereBox(center, radius, c) : sphereCylinder(center, radius, c);
      if (contact) contacts.push(contact);
    }
    if (this.triangles.length > 0) this.meshContacts(center, radius, previous ?? center, contacts);
    return withoutOverlap(contacts);
  }

  private meshContacts(center: Vector3, radius: number, previous: Vector3, out: Contact[]): void {
    this.indexNewTriangles();
    this.query = (this.query + 1) >>> 0 || 1;
    const t = this.triangles;
    const [x0, x1] = [cell(Math.min(center.x, previous.x) - radius), cell(Math.max(center.x, previous.x) + radius)];
    const [y0, y1] = [cell(Math.min(center.y, previous.y) - radius), cell(Math.max(center.y, previous.y) + radius)];
    const [z0, z1] = [cell(Math.min(center.z, previous.z) - radius), cell(Math.max(center.z, previous.z) + radius)];
    for (let ix = x0; ix <= x1; ix++) {
      for (let iy = y0; iy <= y1; iy++) {
        for (let iz = z0; iz <= z1; iz++) {
          const list = this.grid.get(cellKey(ix, iy, iz));
          if (!list) continue;
          for (const tri of list) {
            if (this.seen[tri] === this.query) continue;
            this.seen[tri] = this.query;
            const contact = sphereTriangle(center, radius, previous, t, tri * 9);
            if (contact) out.push(contact);
          }
        }
      }
    }
  }

  private indexNewTriangles(): void {
    const t = this.triangles;
    const count = t.length / 9;
    if (this.indexed === count) return;
    const seen = new Uint32Array(count);
    seen.set(this.seen);
    this.seen = seen;
    for (let tri = this.indexed; tri < count; tri++) {
      const o = tri * 9;
      const [x0, x1] = [cell(Math.min(t[o], t[o + 3], t[o + 6])), cell(Math.max(t[o], t[o + 3], t[o + 6]))];
      const [y0, y1] = [cell(Math.min(t[o + 1], t[o + 4], t[o + 7])), cell(Math.max(t[o + 1], t[o + 4], t[o + 7]))];
      const [z0, z1] = [cell(Math.min(t[o + 2], t[o + 5], t[o + 8])), cell(Math.max(t[o + 2], t[o + 5], t[o + 8]))];
      for (let ix = x0; ix <= x1; ix++) {
        for (let iy = y0; iy <= y1; iy++) {
          for (let iz = z0; iz <= z1; iz++) {
            const key = cellKey(ix, iy, iz);
            const list = this.grid.get(key);
            if (list) list.push(tri);
            else this.grid.set(key, [tri]);
          }
        }
      }
    }
    this.indexed = count;
  }
}

/**
 * Do contato mais fundo para o mais raso, desconta de cada um o quanto os anteriores já empurraram na direção
 * dele. Assim a emenda entre dois triângulos da mesma face, ou uma malha em cima do chão, não empurra em dobro.
 */
function withoutOverlap(contacts: Contact[]): Contact[] {
  if (contacts.length < 2) return contacts;
  contacts.sort((a, b) => b.depth - a.depth);
  const push = new Vector3();
  const out: Contact[] = [];
  for (const c of contacts) {
    const residual = c.depth - push.dot(c.normal);
    if (residual <= 1e-9) continue;
    c.depth = residual;
    push.addScaledVector(c.normal, residual);
    out.push(c);
  }
  return out;
}

/**
 * Esfera × triângulo (vértices em t[o..o+8]). Se o centro cruzou o plano do triângulo por dentro dele desde
 * `prev`, a esfera atravessou a superfície neste passo: o contato a devolve ao lado de onde veio.
 * Senão, o ponto do triângulo mais próximo do centro (Ericson, Real-Time Collision Detection, 5.1.5).
 */
function sphereTriangle(p: Vector3, r: number, prev: Vector3, t: number[], o: number): Contact | null {
  const [ax, ay, az] = [t[o], t[o + 1], t[o + 2]];
  const [abx, aby, abz] = [t[o + 3] - ax, t[o + 4] - ay, t[o + 5] - az];
  const [acx, acy, acz] = [t[o + 6] - ax, t[o + 7] - ay, t[o + 8] - az];

  // Normal do triângulo.
  let nx = aby * acz - abz * acy;
  let ny = abz * acx - abx * acz;
  let nz = abx * acy - aby * acx;
  const nLen = Math.hypot(nx, ny, nz);
  if (nLen < EPS) return null;
  nx /= nLen;
  ny /= nLen;
  nz /= nLen;

  // Atravessou o plano por dentro do triângulo?
  const s1 = (p.x - ax) * nx + (p.y - ay) * ny + (p.z - az) * nz;
  if (Math.abs(s1) > r && (prev === p || Math.abs(s1) > r + p.distanceTo(prev))) return null;
  const s0 = prev === p ? s1 : (prev.x - ax) * nx + (prev.y - ay) * ny + (prev.z - az) * nz;
  if (s0 * s1 < 0) {
    const k = s0 / (s0 - s1);
    const qx = prev.x + (p.x - prev.x) * k - ax;
    const qy = prev.y + (p.y - prev.y) * k - ay;
    const qz = prev.z + (p.z - prev.z) * k - az;
    if (insideTriangle(qx, qy, qz, abx, aby, abz, acx, acy, acz, nx, ny, nz)) {
      const side = Math.sign(s0);
      return { normal: new Vector3(nx * side, ny * side, nz * side), depth: r + Math.abs(s1) };
    }
  }
  if (Math.abs(s1) >= r) return null;

  const q = closestOnTriangle(p.x - ax, p.y - ay, p.z - az, abx, aby, abz, acx, acy, acz);
  const d = new Vector3(p.x - ax - q[0], p.y - ay - q[1], p.z - az - q[2]);
  const dist = d.length();
  if (dist >= r) return null;
  if (dist > EPS) return { normal: d.divideScalar(dist), depth: r - dist };
  // Centro exatamente na superfície: sai pelo lado de onde veio (ou pela frente do triângulo).
  const side = s0 < 0 ? -1 : 1;
  return { normal: new Vector3(nx * side, ny * side, nz * side), depth: r };
}

/** Ponto q (relativo ao vértice a) dentro do triângulo a, a + ab, a + ac de normal n? */
function insideTriangle(qx: number, qy: number, qz: number, abx: number, aby: number, abz: number, acx: number, acy: number, acz: number, nx: number, ny: number, nz: number): boolean {
  const side = (ex: number, ey: number, ez: number, px: number, py: number, pz: number) => (ey * pz - ez * py) * nx + (ez * px - ex * pz) * ny + (ex * py - ey * px) * nz;
  const [bcx, bcy, bcz] = [acx - abx, acy - aby, acz - abz];
  return side(abx, aby, abz, qx, qy, qz) >= 0 && side(bcx, bcy, bcz, qx - abx, qy - aby, qz - abz) >= 0 && side(-acx, -acy, -acz, qx - acx, qy - acy, qz - acz) >= 0;
}

/** Ponto do triângulo (0, ab, ac) mais próximo de ap, relativo ao vértice a. */
function closestOnTriangle(apx: number, apy: number, apz: number, abx: number, aby: number, abz: number, acx: number, acy: number, acz: number): [number, number, number] {
  const d1 = abx * apx + aby * apy + abz * apz;
  const d2 = acx * apx + acy * apy + acz * apz;
  if (d1 <= 0 && d2 <= 0) return [0, 0, 0];

  const [bpx, bpy, bpz] = [apx - abx, apy - aby, apz - abz];
  const d3 = abx * bpx + aby * bpy + abz * bpz;
  const d4 = acx * bpx + acy * bpy + acz * bpz;
  if (d3 >= 0 && d4 <= d3) return [abx, aby, abz];

  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) {
    const v = d1 / (d1 - d3);
    return [abx * v, aby * v, abz * v];
  }

  const [cpx, cpy, cpz] = [apx - acx, apy - acy, apz - acz];
  const d5 = abx * cpx + aby * cpy + abz * cpz;
  const d6 = acx * cpx + acy * cpy + acz * cpz;
  if (d6 >= 0 && d5 <= d6) return [acx, acy, acz];

  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) {
    const w = d2 / (d2 - d6);
    return [acx * w, acy * w, acz * w];
  }

  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
    const w = (d4 - d3) / (d4 - d3 + (d5 - d6));
    return [abx + (acx - abx) * w, aby + (acy - aby) * w, abz + (acz - abz) * w];
  }

  const denom = 1 / (va + vb + vc);
  const v = vb * denom;
  const w = vc * denom;
  return [abx * v + acx * w, aby * v + acy * w, abz * v + acz * w];
}

function sphereBox(p: Vector3, r: number, b: BoxCollider): Contact | null {
  const { min, max } = b;
  if (p.x < min.x - r || p.x > max.x + r || p.y < min.y - r || p.y > max.y + r || p.z < min.z - r || p.z > max.z + r) {
    return null;
  }
  const closest = p.clone().clamp(min, max);
  const d = p.clone().sub(closest);
  const dist = d.length();
  if (dist > EPS) {
    return dist < r ? { normal: d.divideScalar(dist), depth: r - dist } : null;
  }

  return shallowestExit(
    [
      [p.x - min.x, new Vector3(-1, 0, 0)],
      [max.x - p.x, new Vector3(1, 0, 0)],
      [p.y - min.y, new Vector3(0, -1, 0)],
      [max.y - p.y, new Vector3(0, 1, 0)],
      [p.z - min.z, new Vector3(0, 0, -1)],
      [max.z - p.z, new Vector3(0, 0, 1)],
    ],
    r,
  );
}

function sphereCylinder(p: Vector3, r: number, c: CylinderCollider): Contact | null {
  if (p.y < c.yMin - r || p.y > c.yMax + r) return null;
  const dx = p.x - c.x;
  const dz = p.z - c.z;
  const dh = Math.hypot(dx, dz);
  if (dh > c.radius + r) return null;

  const scale = dh > c.radius ? c.radius / dh : 1;
  const closest = new Vector3(c.x + dx * scale, Math.min(c.yMax, Math.max(c.yMin, p.y)), c.z + dz * scale);
  const d = p.clone().sub(closest);
  const dist = d.length();
  if (dist > EPS) {
    return dist < r ? { normal: d.divideScalar(dist), depth: r - dist } : null;
  }

  const radial = dh > EPS ? new Vector3(dx / dh, 0, dz / dh) : new Vector3(1, 0, 0);
  return shallowestExit(
    [
      [c.radius - dh, radial],
      [c.yMax - p.y, new Vector3(0, 1, 0)],
      [p.y - c.yMin, new Vector3(0, -1, 0)],
    ],
    r,
  );
}
