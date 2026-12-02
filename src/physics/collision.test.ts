import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { CollisionWorld } from './collision';

const v = (x: number, y: number, z: number) => new Vector3(x, y, z);

describe('CollisionWorld - chão', () => {
  it('não gera contato acima do chão', () => {
    const w = new CollisionWorld();
    expect(w.sphereContacts(v(0, 1, 0), 0.2)).toHaveLength(0);
  });

  it('empurra a esfera para cima quando ela atravessa o chão', () => {
    const w = new CollisionWorld();
    const [c] = w.sphereContacts(v(0, 0.05, 0), 0.2);
    expect(c.normal.toArray()).toEqual([0, 1, 0]);
    expect(c.depth).toBeCloseTo(0.15, 6);
  });
});

describe('CollisionWorld - caixas', () => {
  const world = () => {
    const w = new CollisionWorld();
    w.groundHeight = -1000;
    w.addBox(v(-1, 0, -1), v(1, 2, 1));
    return w;
  };

  it('ignora esferas distantes', () => {
    expect(world().sphereContacts(v(5, 1, 0), 0.2)).toHaveLength(0);
  });

  it('gera normal da face quando encosta de lado', () => {
    const [c] = world().sphereContacts(v(1.1, 1, 0), 0.2);
    expect(c.normal.x).toBeCloseTo(1, 6);
    expect(c.depth).toBeCloseTo(0.1, 6);
  });

  it('gera normal na quina', () => {
    const [c] = world().sphereContacts(v(1.1, 2.1, 0), 0.2);
    expect(c.normal.x).toBeCloseTo(Math.SQRT1_2, 6);
    expect(c.normal.y).toBeCloseTo(Math.SQRT1_2, 6);
  });

  it('com o centro dentro da caixa, empurra pela face mais próxima', () => {
    const [c] = world().sphereContacts(v(0, 1.9, 0), 0.2);
    expect(c.normal.y).toBeCloseTo(1, 6);
    expect(c.depth).toBeCloseTo(0.3, 6);
  });
});

describe('CollisionWorld - cilindros verticais', () => {
  const world = () => {
    const w = new CollisionWorld();
    w.groundHeight = -1000;
    w.addCylinder(0, 0, 2, 0, 10);
    return w;
  };

  it('gera normal radial na lateral', () => {
    const [c] = world().sphereContacts(v(0, 5, 2.1), 0.2);
    expect(c.normal.z).toBeCloseTo(1, 6);
    expect(c.depth).toBeCloseTo(0.1, 6);
  });

  it('gera normal para cima no topo', () => {
    const [c] = world().sphereContacts(v(0.5, 10.1, 0), 0.2);
    expect(c.normal.y).toBeCloseTo(1, 6);
    expect(c.depth).toBeCloseTo(0.1, 6);
  });

  it('com o centro dentro do cilindro, empurra para fora pela saída mais curta', () => {
    const [c] = world().sphereContacts(v(1.9, 5, 0), 0.2);
    expect(c.normal.x).toBeCloseTo(1, 6);
    expect(c.depth).toBeCloseTo(0.3, 6);
  });

  it('não colide acima do topo', () => {
    expect(world().sphereContacts(v(0, 10.5, 0), 0.2)).toHaveLength(0);
  });
});
