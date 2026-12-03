import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { CourseTracker, crossesGate, type Gate } from './course';

const v = (x: number, y: number, z: number) => new Vector3(x, y, z);

/** Gate de 2 x 2 m em pé em (0, 2, 0), atravessado indo para -Z. */
const gate: Gate = { position: [0, 2, 0], heading: 0, width: 2, height: 2 };

describe('crossesGate', () => {
  it('detecta a passagem pelo meio e diz em que fração do passo ela aconteceu', () => {
    expect(crossesGate(gate, v(0, 2, 0.3), v(0, 2, -0.1))).toBeCloseTo(0.75, 6);
  });

  it('não conta a passagem na contramão', () => {
    expect(crossesGate(gate, v(0, 2, -0.3), v(0, 2, 0.1))).toBeNull();
  });

  it('não conta quem passa por fora da abertura', () => {
    expect(crossesGate(gate, v(1.2, 2, 0.3), v(1.2, 2, -0.1))).toBeNull();
    expect(crossesGate(gate, v(0, 3.3, 0.3), v(0, 3.3, -0.1))).toBeNull();
  });

  it('não conta quem só chega perto', () => {
    expect(crossesGate(gate, v(0, 2, 0.5), v(0, 2, 0.1))).toBeNull();
  });

  it('segue o rumo do gate: com 90° a passagem é indo para -X', () => {
    const turned: Gate = { ...gate, heading: Math.PI / 2 };
    expect(crossesGate(turned, v(0.2, 2, 0), v(-0.2, 2, 0))).toBeCloseTo(0.5, 6);
    expect(crossesGate(turned, v(-0.2, 2, 0), v(0.2, 2, 0))).toBeNull();
    // Indo para -Z o drone anda dentro do plano do gate: não atravessa.
    expect(crossesGate(turned, v(0, 2, 0.2), v(0, 2, -0.2))).toBeNull();
  });

  it('gate deitado (dive): atravessa de cima para baixo', () => {
    const dive: Gate = { position: [0, 10, 0], heading: 0, tilt: Math.PI / 2, width: 3, height: 3 };
    expect(crossesGate(dive, v(0.5, 10.2, 1), v(0.5, 9.8, 1))).toBeCloseTo(0.5, 6);
    expect(crossesGate(dive, v(0.5, 9.8, 1), v(0.5, 10.2, 1))).toBeNull();
    expect(crossesGate(dive, v(0.5, 10.2, 2), v(0.5, 9.8, 2))).toBeNull();
  });
});

describe('CourseTracker', () => {
  /** Três gates em fila, a cada 10 m no eixo -Z. */
  const gates: Gate[] = [0, -10, -20].map((z) => ({ position: [0, 2, z], heading: 0, width: 2, height: 2 }));
  /** Atravessa o gate i do circuito no instante t (o passo vai de t - 0.01 a t + 0.01, meio a meio). */
  const pass = (c: CourseTracker, i: number, t: number) => {
    const z = gates[i].position[2];
    return c.update(v(0, 2, z + 0.1), v(0, 2, z - 0.1), t - 0.01, t + 0.01);
  };

  it('começa esperando o gate de largada', () => {
    const c = new CourseTracker(gates);
    expect(c.next).toBe(0);
    expect(c.currentLap(5)).toBeNull();
  });

  it('a volta começa ao passar pela largada e só conta os gates na ordem', () => {
    const c = new CourseTracker(gates);
    expect(pass(c, 1, 1)).toEqual([]);
    expect(pass(c, 0, 2)).toEqual([{ kind: 'start' }]);
    expect(c.currentLap(3.5)).toBeCloseTo(1.5, 6);
    expect(pass(c, 2, 3)).toEqual([]);
    expect(pass(c, 1, 4)).toEqual([{ kind: 'gate', index: 1 }]);
    expect(c.next).toBe(2);
  });

  it('fecha a volta ao voltar à largada depois de todos os gates', () => {
    const c = new CourseTracker(gates);
    pass(c, 0, 2);
    pass(c, 1, 4);
    pass(c, 2, 6);
    expect(c.next).toBe(0);
    expect(pass(c, 0, 12.5)).toEqual([{ kind: 'lap', time: 10.5, best: true }]);
    expect(c.lastLap).toBeCloseTo(10.5, 6);
    expect(c.next).toBe(1);
    expect(c.currentLap(13)).toBeCloseTo(0.5, 6);
  });

  it('guarda a melhor volta e só avisa recorde quando bate a anterior', () => {
    const c = new CourseTracker(gates, 9);
    pass(c, 0, 0);
    pass(c, 1, 3);
    pass(c, 2, 6);
    expect(pass(c, 0, 10)).toEqual([{ kind: 'lap', time: 10, best: false }]);
    expect(c.bestLap).toBe(9);
    pass(c, 1, 12);
    pass(c, 2, 14);
    expect(pass(c, 0, 18)).toEqual([{ kind: 'lap', time: 8, best: true }]);
    expect(c.bestLap).toBe(8);
  });

  it('usa o instante exato da passagem, não o fim do passo', () => {
    const c = new CourseTracker(gates);
    const z = gates[0].position[2];
    c.update(v(0, 2, z + 0.3), v(0, 2, z - 0.1), 1, 2);
    expect(c.currentLap(2)).toBeCloseTo(0.25, 6);
  });

  it('recomeçar cancela a volta em andamento, mas mantém o recorde', () => {
    const c = new CourseTracker(gates, 7);
    pass(c, 0, 1);
    pass(c, 1, 2);
    c.reset();
    expect(c.next).toBe(0);
    expect(c.currentLap(3)).toBeNull();
    expect(c.bestLap).toBe(7);
  });

  it('circuito de um gate só: cada passagem depois da primeira fecha uma volta', () => {
    const c = new CourseTracker([gates[0]]);
    expect(pass(c, 0, 1)).toEqual([{ kind: 'start' }]);
    expect(pass(c, 0, 4)).toEqual([{ kind: 'lap', time: 3, best: true }]);
  });

  it('sem gates, nunca gera eventos', () => {
    const c = new CourseTracker([]);
    expect(c.update(v(0, 2, 1), v(0, 2, -1), 0, 1)).toEqual([]);
  });
});
