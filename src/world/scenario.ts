import { Group, MeshStandardMaterial, Vector3, type DirectionalLight, type InstancedMesh, type Material, type Mesh, type Texture } from 'three';
import type { Gate } from '../game/course';
import type { CollisionWorld } from '../physics/collision';
import { DEFAULT_PARAMS } from '../physics/drone';
import { Builder } from './builder';
import { addSkyAndLights, type Atmosphere, type Sky } from './environment';
import { gateFrame } from './gates';
import { Props, SHARED, type ModelLibrary } from './models';
import { createTextures, type WorldTextures } from './textures';

export interface Scenario {
  id: string;
  name: string;
  /** Uma frase sobre o lugar. */
  summary: string;
  /** O que o cenário treina. */
  trains: string;
  /** 1 = iniciante, 3 = avançado. */
  level: 1 | 2 | 3;
  build(ctx: BuildContext): Promise<BuiltWorld>;
}

export interface BuiltWorld {
  root: Group;
  collision: CollisionWorld;
  atmosphere: Atmosphere;
  spawn: { position: Vector3; heading: number };
  /** Onde o "piloto" fica (câmera de linha de visada). */
  pilot: Vector3;
  /** Gates do circuito, na ordem; o primeiro é a largada. */
  course: Gate[];
}

export interface BuildContext {
  anisotropy: number;
  library: ModelLibrary;
}

export type MaterialOptions = ConstructorParameters<typeof MeshStandardMaterial>[0];

/** Monta um cenário: peças procedurais (Builder), modelos prontos (Props), céu, luzes e circuito. */
export class Stage {
  readonly root = new Group();
  readonly b = new Builder();
  readonly props = new Props();
  readonly tex: WorldTextures;
  readonly course: Gate[] = [];
  readonly atmosphere: Atmosphere;

  constructor(
    private readonly ctx: BuildContext,
    sky: Sky,
  ) {
    this.tex = createTextures(ctx.anisotropy);
    this.atmosphere = addSkyAndLights(this.root, sky);
  }

  /** Material fosco (concreto, tinta, plástico). */
  std(o: MaterialOptions): MeshStandardMaterial {
    return new MeshStandardMaterial({ roughness: 0.95, metalness: 0, ...o });
  }

  /** Gate do circuito com moldura acolchoada, que colide. `floor`: onde os postes se apoiam. */
  gate(g: Gate, mat: Material, bar = 0.2, floor = 0): Gate {
    this.b.solid(gateFrame(g, bar, floor), mat);
    this.course.push(g);
    return g;
  }

  /** Gate do circuito sem moldura: a abertura é de um modelo (arco, anel, túnel, vão entre árvores...). */
  checkpoint(g: Gate): Gate {
    this.course.push(g);
    return g;
  }

  /** Carrega os modelos usados, monta tudo e entrega o mundo. `y` é a altura da superfície onde o drone nasce. */
  async finish(spawn: { x: number; y?: number; z: number; heading: number }, pilot: [number, number, number]): Promise<BuiltWorld> {
    const models = await this.ctx.library.loadAll(this.props.ids());
    this.props.build(this.root, models, this.b.collision);
    this.b.build(this.root);
    return {
      root: this.root,
      collision: this.b.collision,
      atmosphere: this.atmosphere,
      spawn: { position: new Vector3(spawn.x, (spawn.y ?? 0) + DEFAULT_PARAMS.radius, spawn.z), heading: spawn.heading },
      pilot: new Vector3(...pilot),
      course: this.course,
    };
  }
}

/** Libera da GPU o que o cenário criou; o que está no cache de modelos fica para o próximo. */
export function disposeWorld(world: BuiltWorld): void {
  world.root.traverse((o) => {
    const mesh = o as Mesh;
    if (mesh.isMesh) {
      if (!mesh.geometry.userData[SHARED]) mesh.geometry.dispose();
      for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
        if (m.userData[SHARED]) continue;
        for (const value of Object.values(m)) if ((value as Texture | null)?.isTexture) (value as Texture).dispose();
        m.dispose();
      }
      if ((mesh as InstancedMesh).isInstancedMesh) (mesh as InstancedMesh).dispose();
    }
    if ((o as DirectionalLight).isDirectionalLight) (o as DirectionalLight).dispose();
  });
}
