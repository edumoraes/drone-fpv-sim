import { Group, Mesh, PlaneGeometry, Texture } from 'three';
import { describe, expect, it } from 'vitest';
import { addGround } from './environment';

describe('addGround', () => {
  it('divide o chão em pedaços de até 50 m: triângulos enormes perdem precisão de profundidade perto da câmera e cobrem os decalques', () => {
    const root = new Group();
    addGround(root, new Texture());
    const g = (root.children[0] as Mesh).geometry as PlaneGeometry;
    expect(g.parameters.width / g.parameters.widthSegments).toBeLessThanOrEqual(50);
    expect(g.parameters.height / g.parameters.heightSegments).toBeLessThanOrEqual(50);
  });
});
