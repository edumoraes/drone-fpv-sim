import { BoxGeometry, BufferGeometry, Matrix4, Vector3 } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { gateQuaternion, type Gate } from '../game/course';

const _m = new Matrix4();
const ONE = new Vector3(1, 1, 1);

function box(w: number, h: number, d: number, x: number, y: number, z: number): BufferGeometry {
  return new BoxGeometry(w, h, d).translate(x, y, z);
}

/**
 * Moldura acolchoada de um gate de corrida em volta da abertura (coordenadas do mundo). Em pé, os postes descem
 * até o piso (`floor`, o chão ou o topo de uma torre) e só há travessa embaixo se a abertura estiver no alto;
 * deitado (dive), quatro pernas o seguram.
 */
export function gateFrame(gate: Gate, bar = 0.2, floor = 0): BufferGeometry {
  const { width: w, height: h } = gate;
  const [, cy] = gate.position;
  const tilt = gate.tilt ?? 0;
  const ow = w / 2 + bar / 2;
  const oh = h / 2 + bar / 2;
  const local: BufferGeometry[] = [];
  const standing = Math.abs(tilt) < 1e-6;
  const bottom = standing ? floor - cy : -oh - bar / 2;
  for (const x of [-ow, ow]) local.push(box(bar, oh + bar / 2 - bottom, bar, x, (oh + bar / 2 + bottom) / 2, 0));
  local.push(box(w + 2 * bar, bar, bar, 0, oh, 0));
  if (!standing || cy - h / 2 - floor > 0.3) local.push(box(w, bar, bar, 0, -oh, 0));

  const matrix = _m.compose(new Vector3(...gate.position), gateQuaternion(gate), ONE);
  const parts = local.map((g) => g.applyMatrix4(matrix));
  if (!standing) {
    // Pernas verticais dos quatro cantos até o chão.
    for (const [x, y] of [[-ow, -oh], [ow, -oh], [-ow, oh], [ow, oh]]) {
      const c = new Vector3(x, y, 0).applyMatrix4(matrix);
      if (c.y - floor > bar) parts.push(box(bar * 0.6, c.y - floor, bar * 0.6, c.x, (c.y + floor) / 2, c.z));
    }
  }
  const merged = mergeGeometries(parts, false)!;
  parts.forEach((g) => g.dispose());
  return merged;
}
