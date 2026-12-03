import { Box3, BufferGeometry, Euler, Group, InstancedMesh, Material, Matrix4, Mesh, Quaternion, Vector3, type MeshStandardMaterial, type Object3D } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { CollisionWorld } from '../physics/collision';
import { triangles, type V3 } from './builder';

/** Pedaço de um modelo com um material só. */
export interface ModelPart {
  geometry: BufferGeometry;
  material: Material;
}

/**
 * Modelo pronto (GLB dos kits da Kenney, em public/models/<kit>/<nome>.glb), normalizado: centrado em X/Z,
 * com a base em y = 0, nas unidades do kit (1 = um "tile"; cada cenário escolhe a escala em metros).
 */
export interface Model {
  id: string;
  parts: ModelPart[];
  size: Vector3;
  /** Triângulos do modelo inteiro (coordenadas do modelo), 9 números cada. */
  triangles: Float32Array;
}

const MODELS_URL = `${import.meta.env.BASE_URL}models/`;

/** Marca geometrias, materiais e texturas que ficam no cache entre cenários (não são descartados na troca). */
export const SHARED = 'sharedModelResource';

/** Carrega os GLB uma vez só e guarda o resultado; trocar de cenário reaproveita o que já veio. */
export class ModelLibrary {
  private readonly cache = new Map<string, Promise<Model>>();
  private readonly loader = new GLTFLoader();

  load(id: string): Promise<Model> {
    let model = this.cache.get(id);
    if (!model) {
      model = this.loader.loadAsync(`${MODELS_URL}${id}.glb`).then((gltf) => toModel(id, gltf.scene));
      model.catch(() => this.cache.delete(id));
      this.cache.set(id, model);
    }
    return model;
  }

  async loadAll(ids: Iterable<string>): Promise<Map<string, Model>> {
    const unique = [...new Set(ids)];
    const models = await Promise.all(unique.map((id) => this.load(id)));
    return new Map(unique.map((id, i) => [id, models[i]]));
  }
}

/** Mantém só os atributos que todas as geometrias têm, para poder juntá-las. */
function commonAttributes(geos: BufferGeometry[]): void {
  for (const g of geos) if (!g.attributes.normal) g.computeVertexNormals();
  const names = Object.keys(geos[0].attributes).filter((n) => geos.every((g) => n in g.attributes));
  const indexed = geos.every((g) => g.index);
  geos.forEach((g, i) => {
    for (const n of Object.keys(g.attributes)) if (!names.includes(n)) g.deleteAttribute(n);
    if (!indexed && g.index) geos[i] = g.toNonIndexed();
  });
}

/**
 * Os kits sem textura (natureza, corrida, espaço) gravam as cores em sRGB no campo que o glTF diz ser linear:
 * no three.js ficam pálidas. Alguns ainda saem com metallicFactor 1, e metal sem mapa de ambiente fica preto.
 */
function fixKenneyMaterial(m: MeshStandardMaterial): void {
  if (!m.isMeshStandardMaterial) return;
  m.metalness = 0;
  if (!m.map) m.color.convertSRGBToLinear();
}

function toModel(id: string, root: Object3D): Model {
  root.updateMatrixWorld(true);
  const byMaterial = new Map<Material, BufferGeometry[]>();
  root.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh) return;
    const material = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    if (!material.userData[SHARED]) fixKenneyMaterial(material as MeshStandardMaterial);
    const g = mesh.geometry.clone().applyMatrix4(mesh.matrixWorld);
    g.morphAttributes = {};
    const list = byMaterial.get(material) ?? [];
    list.push(g);
    byMaterial.set(material, list);
  });

  const box = new Box3();
  for (const list of byMaterial.values()) {
    for (const g of list) {
      g.computeBoundingBox();
      box.union(g.boundingBox!);
    }
  }
  const center = box.getCenter(new Vector3());
  const parts: ModelPart[] = [];
  for (const [material, list] of byMaterial) {
    list.forEach((g) => g.translate(-center.x, -box.min.y, -center.z));
    commonAttributes(list);
    const merged = list.length > 1 ? mergeGeometries(list, false) : list[0];
    const geos = merged ? [merged] : list;
    for (const geometry of geos) {
      geometry.computeBoundingSphere();
      geometry.userData[SHARED] = true;
      material.userData[SHARED] = true;
      for (const value of Object.values(material)) if (value?.isTexture) value.userData[SHARED] = true;
      parts.push({ geometry, material });
    }
  }
  const tris = new Float32Array(parts.flatMap((p) => triangles(p.geometry)));
  return { id, parts, size: box.getSize(new Vector3()), triangles: tris };
}

export interface Placement {
  x: number;
  y?: number;
  z: number;
  /** Rotação em torno de Y (rad). */
  rot?: number;
  /** Rotações (rad) em X e Z, aplicadas antes do giro em Y: deitar um tubo, inclinar um tronco. */
  tiltX?: number;
  tiltZ?: number;
  /** Escala: unidades do kit → metros. */
  scale?: number | V3;
  /** Colide pela malha (padrão: sim). Decoração miúda (grama, flores) fica de fora. */
  collide?: boolean;
}

const _q = new Quaternion();
const _euler = new Euler(0, 0, 0, 'YXZ');
const _v = new Vector3();
const _s = new Vector3();

/**
 * Espalha modelos prontos pelo cenário. Cada modelo vira um InstancedMesh por material (uma draw call para
 * todas as cópias), e as cópias que colidem entram na colisão pela própria malha.
 */
export class Props {
  private readonly placed = new Map<string, { matrix: Matrix4; collide: boolean }[]>();
  private readonly noShadow = new Set<string>();

  add(id: string, p: Placement): this {
    const s = p.scale ?? 1;
    _s.set(...(typeof s === 'number' ? ([s, s, s] as V3) : s));
    _q.setFromEuler(_euler.set(p.tiltX ?? 0, p.rot ?? 0, p.tiltZ ?? 0));
    const matrix = new Matrix4().compose(_v.set(p.x, p.y ?? 0, p.z), _q, _s);
    const list = this.placed.get(id) ?? [];
    list.push({ matrix, collide: p.collide ?? true });
    this.placed.set(id, list);
    return this;
  }

  /** O modelo não projeta sombra (grama, flores, decalques: muitas cópias e sombra que ninguém vê). */
  withoutShadow(...ids: string[]): this {
    ids.forEach((id) => this.noShadow.add(id));
    return this;
  }

  /** Modelos usados até agora (para carregar antes de montar). */
  ids(): string[] {
    return [...this.placed.keys()];
  }

  build(root: Group, models: Map<string, Model>, collision: CollisionWorld): void {
    for (const [id, list] of this.placed) {
      const model = models.get(id);
      if (!model) throw new Error(`Modelo não carregado: ${id}`);
      for (const part of model.parts) {
        const mesh = new InstancedMesh(part.geometry, part.material, list.length);
        list.forEach((p, i) => mesh.setMatrixAt(i, p.matrix));
        mesh.computeBoundingSphere();
        mesh.castShadow = !this.noShadow.has(id);
        mesh.receiveShadow = true;
        root.add(mesh);
      }
      for (const p of list) if (p.collide) collision.addTriangles(transformed(model.triangles, p.matrix));
    }
  }
}

function transformed(tris: Float32Array, m: Matrix4): Float32Array {
  const out = new Float32Array(tris.length);
  const e = m.elements;
  for (let i = 0; i < tris.length; i += 3) {
    const [x, y, z] = [tris[i], tris[i + 1], tris[i + 2]];
    out[i] = e[0] * x + e[4] * y + e[8] * z + e[12];
    out[i + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
    out[i + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
  }
  return out;
}
