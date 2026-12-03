import { BoxGeometry, BufferGeometry, CylinderGeometry, Group, Material, Mesh, Vector3 } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CollisionWorld } from '../physics/collision';

export type V3 = [number, number, number];

/** Abertura numa parede: intervalo [u0, u1] ao longo da parede e [y0, y1] na altura (coordenadas do mundo). */
export interface Opening {
  u0: number;
  u1: number;
  y0: number;
  y1: number;
}

const TILE = 4;

/** UV em coordenadas do mundo, para a textura continuar entre peças vizinhas. */
export function worldUV(g: BufferGeometry, tile: number): void {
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

/** Triângulos de uma geometria (já nas coordenadas do mundo), 9 números cada, para a colisão de malha. */
export function triangles(g: BufferGeometry): number[] {
  const pos = g.attributes.position;
  const index = g.index;
  const count = index ? index.count : pos.count;
  const out: number[] = [];
  for (let i = 0; i < count; i++) {
    const v = index ? index.getX(i) : i;
    out.push(pos.getX(v), pos.getY(v), pos.getZ(v));
  }
  return out;
}

/** Junta a geometria estática por material (poucas draw calls) e registra os colisores. */
export class Builder {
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

  /** Geometria qualquer, já nas coordenadas do mundo; colide pela própria malha. */
  solid(g: BufferGeometry, mat: Material, collide = true): void {
    this.add(mat, g);
    if (collide) this.collision.addTriangles(triangles(g));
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
    this.parts.clear();
  }
}

/** Janelas centralizadas em vãos de `bay` metros, em cada andar. */
export function windowGrid(u0: number, u1: number, floors: number, floorH: number, bay = 5, width = 3, sill = 1.2, height = 2.6): Opening[] {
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
export const withBreaches = (windows: Opening[], breaches: Opening[]) => [...windows.filter((w) => !breaches.some((b) => overlaps(w, b))), ...breaches];
