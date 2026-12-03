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

/** Quadrado vertical de 2 m (dois triângulos) no plano z = 0, de x -1..1 e y 0..2: uma parede sem espessura. */
const wallTriangles = [-1, 0, 0, 1, 0, 0, 1, 2, 0, -1, 0, 0, 1, 2, 0, -1, 2, 0];

describe('CollisionWorld - malha de triângulos', () => {
  const world = (tris = wallTriangles) => {
    const w = new CollisionWorld();
    w.groundHeight = -1000;
    w.addTriangles(tris);
    return w;
  };

  it('ignora esferas longe da malha', () => {
    expect(world().sphereContacts(v(0, 1, 0.5), 0.2)).toHaveLength(0);
    expect(world().sphereContacts(v(30, 1, 0), 0.2)).toHaveLength(0);
  });

  it('empurra para o lado em que a esfera está', () => {
    const [front] = world().sphereContacts(v(0.3, 1, 0.1), 0.2);
    expect(front.normal.z).toBeCloseTo(1, 6);
    expect(front.depth).toBeCloseTo(0.1, 6);
    const [back] = world().sphereContacts(v(0.3, 1, -0.15), 0.2);
    expect(back.normal.z).toBeCloseTo(-1, 6);
    expect(back.depth).toBeCloseTo(0.05, 6);
  });

  it('na borda, a normal aponta da borda para o centro', () => {
    const [c] = world().sphereContacts(v(1.1, 1, 0.1), 0.2);
    expect(c.normal.x).toBeCloseTo(Math.SQRT1_2, 6);
    expect(c.normal.z).toBeCloseTo(Math.SQRT1_2, 6);
    expect(c.depth).toBeCloseTo(0.2 - Math.hypot(0.1, 0.1), 6);
  });

  it('na emenda entre dois triângulos da mesma face, empurra uma vez só', () => {
    // A diagonal que divide o quadrado passa por (0, 1): a esfera está a 3,5 cm dela, sobre o outro triângulo.
    const contacts = world().sphereContacts(v(0.05, 1, 0.1), 0.2);
    const push = contacts.reduce((sum, c) => sum.addScaledVector(c.normal, c.depth), v(0, 0, 0));
    expect(push.x).toBeCloseTo(0, 6);
    expect(push.y).toBeCloseTo(0, 6);
    expect(push.z).toBeCloseTo(0.1, 6);
  });

  it('não empurra duas vezes quando a malha coincide com o chão', () => {
    const w = new CollisionWorld();
    w.addTriangles([-5, 0, -5, -5, 0, 5, 5, 0, 5]);
    const contacts = w.sphereContacts(v(-1, 0.1, 1), 0.2);
    const push = contacts.reduce((sum, c) => sum + c.depth * c.normal.y, 0);
    expect(push).toBeCloseTo(0.1, 6);
  });

  it('acha triângulos grandes, que ocupam várias células da grade', () => {
    const w = world([-100, 0, 0, 100, 0, 0, 0, 50, 0]);
    const [c] = w.sphereContacts(v(37, 10, 0.1), 0.2);
    expect(c.normal.z).toBeCloseTo(1, 6);
  });

  it('aceita triângulos adicionados depois de uma consulta', () => {
    const w = world();
    expect(w.sphereContacts(v(20, 1, 0.1), 0.2)).toHaveLength(0);
    w.addTriangles(wallTriangles.map((c, i) => (i % 3 === 0 ? c + 20 : c)));
    expect(w.sphereContacts(v(20, 1, 0.1), 0.2)).toHaveLength(1);
  });

  it('a 40 m/s não atravessa uma parede fina: volta para o lado de onde veio', () => {
    // Num passo de 1/240 s a esfera vai de 0.15 m na frente para 0.017 m atrás da parede.
    const [c] = world().sphereContacts(v(0, 1, -0.017), 0.13, v(0, 1, 0.15));
    expect(c.normal.z).toBeCloseTo(1, 6);
    expect(c.depth).toBeCloseTo(0.147, 6);
  });

  it('a posição anterior não muda nada quando a esfera passa ao lado da parede', () => {
    expect(world().sphereContacts(v(1.5, 1, -0.05), 0.13, v(1.5, 1, 0.1))).toHaveLength(0);
  });
});
