import {
  BackSide,
  Color,
  DirectionalLight,
  Fog,
  Group,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  ShaderMaterial,
  SphereGeometry,
  type Texture,
} from 'three';
import { worldUV } from './builder';

export interface Sky {
  top: number;
  horizon: number;
  fogNear: number;
  fogFar: number;
  /** Luz do céu e do chão (hemisférica). */
  hemi: { sky: number; ground: number; intensity: number };
  sun: { color: number; intensity: number; position: [number, number, number]; target?: [number, number, number] };
  /** Meia largura da área com sombra (m), em volta do alvo do sol. */
  shadowExtent?: number;
}

export const DAY: Sky = {
  top: 0x6c9fd6,
  horizon: 0xd3e1ec,
  fogNear: 220,
  fogFar: 1100,
  hemi: { sky: 0xdfeaf5, ground: 0x5a5a40, intensity: 1.4 },
  sun: { color: 0xfff3e0, intensity: 2.6, position: [120, 160, 60], target: [-10, 0, -40] },
};

export interface Atmosphere {
  /** Domo do céu: o jogo o leva junto com a câmera. */
  sky: Mesh;
  background: Color;
  fog: Fog;
}

/**
 * Céu em degradê, névoa e luzes. O domo e as luzes vão para dentro de `root`; a névoa e o fundo são da cena,
 * e o jogo os aplica quando o cenário entra.
 */
export function addSkyAndLights(root: Group, s: Sky): Atmosphere {
  const horizon = new Color(s.horizon);
  const fog = new Fog(horizon, s.fogNear, s.fogFar);

  const sky = new Mesh(
    new SphereGeometry(1800, 32, 16),
    new ShaderMaterial({
      side: BackSide,
      depthWrite: false,
      fog: false,
      uniforms: { top: { value: new Color(s.top) }, bottom: { value: horizon } },
      vertexShader: 'varying vec3 vPos; void main(){ vPos = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader:
        'uniform vec3 top; uniform vec3 bottom; varying vec3 vPos; void main(){ float h = clamp(normalize(vPos).y * 1.8, 0.0, 1.0); gl_FragColor = vec4(mix(bottom, top, pow(h, 0.8)), 1.0); }',
    }),
  );
  sky.renderOrder = -1;
  sky.frustumCulled = false;
  root.add(sky);

  root.add(new HemisphereLight(s.hemi.sky, s.hemi.ground, s.hemi.intensity));
  const sun = new DirectionalLight(s.sun.color, s.sun.intensity);
  sun.position.set(...s.sun.position);
  sun.target.position.set(...(s.sun.target ?? [0, 0, 0]));
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  const e = s.shadowExtent ?? 170;
  const cam = sun.shadow.camera;
  cam.left = -e;
  cam.right = e;
  cam.top = e;
  cam.bottom = -e;
  cam.near = 10;
  cam.far = 500;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.6;
  root.add(sun, sun.target);
  return { sky, background: horizon, fog };
}

/** Chão grande e plano com a textura repetida a cada `tile` metros. */
export function addGround(root: Group, map: Texture, tile = 6, color = 0xffffff): void {
  // Em pedaços de 50 m: com dois triângulos de 2,4 km, o erro da profundidade recortada perto da câmera passava
  // dos 2 cm que separam os decalques do chão, e o chão aparecia por cima deles em voo baixo.
  const ground = new Mesh(new PlaneGeometry(2400, 2400, 48, 48).rotateX(-Math.PI / 2), new MeshStandardMaterial({ map, color, roughness: 1 }));
  worldUV(ground.geometry, tile);
  ground.receiveShadow = true;
  root.add(ground);
}

/** Material para pintar o chão por cima (concreto, terra...), sem brigar com ele no z-buffer. */
export function decalMaterial(map: Texture, color: number, offset = -1): MeshStandardMaterial {
  return new MeshStandardMaterial({ map, color, roughness: 1, polygonOffset: true, polygonOffsetFactor: offset, polygonOffsetUnits: offset });
}

/** Retângulo [x0, x1] × [z0, z1] pintado no chão; `order` empilha decalques sobrepostos. */
export function addDecal(root: Group, x0: number, x1: number, z0: number, z1: number, mat: MeshStandardMaterial, tile: number, order = 1): void {
  const g = new PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2);
  g.translate((x0 + x1) / 2, 0.02 * order, (z0 + z1) / 2);
  worldUV(g, tile);
  const m = new Mesh(g, mat);
  m.receiveShadow = true;
  root.add(m);
}
