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

/** Centro da esfera dentro do sólido: sai pela saída mais curta, [distância até a superfície, normal]. */
function shallowestExit(exits: [number, Vector3][], radius: number): Contact {
  const [distance, normal] = exits.reduce((best, e) => (e[0] < best[0] ? e : best));
  return { normal, depth: distance + radius };
}

/** Mundo estático de colisão: chão plano + caixas alinhadas aos eixos + cilindros verticais. */
export class CollisionWorld {
  groundHeight = 0;
  readonly colliders: Collider[] = [];

  addBox(min: Vector3, max: Vector3): void {
    this.colliders.push({ kind: 'box', min: min.clone(), max: max.clone() });
  }

  addCylinder(x: number, z: number, radius: number, yMin: number, yMax: number): void {
    this.colliders.push({ kind: 'cylinder', x, z, radius, yMin, yMax });
  }

  sphereContacts(center: Vector3, radius: number): Contact[] {
    const contacts: Contact[] = [];
    const groundDepth = this.groundHeight + radius - center.y;
    if (groundDepth > 0) contacts.push({ normal: new Vector3(0, 1, 0), depth: groundDepth });

    for (const c of this.colliders) {
      const contact = c.kind === 'box' ? sphereBox(center, radius, c) : sphereCylinder(center, radius, c);
      if (contact) contacts.push(contact);
    }
    return contacts;
  }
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
