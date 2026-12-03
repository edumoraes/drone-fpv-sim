import { describe, expect, it } from 'vitest';
import { Euler, Quaternion, Vector3 } from 'three';
import { CollisionWorld } from './collision';
import { DEFAULT_FLIGHT, DEFAULT_PARAMS, Drone, type FlightSettings, type Sticks } from './drone';
import { maxRate } from './rates';

const DT = 1 / 240;
const CENTER: Sticks = { throttle: 0, roll: 0, pitch: 0, yaw: 0 };
const DEG = Math.PI / 180;

function skyWorld(): CollisionWorld {
  const w = new CollisionWorld();
  w.groundHeight = -1e6;
  return w;
}

function makeDrone(opts: { world?: CollisionWorld; flight?: Partial<FlightSettings>; y?: number } = {}): Drone {
  const d = new Drone(DEFAULT_PARAMS, { ...DEFAULT_FLIGHT, ...opts.flight }, opts.world ?? skyWorld());
  d.reset(new Vector3(0, opts.y ?? 100, 0), 0);
  return d;
}

function run(d: Drone, sticks: Partial<Sticks>, seconds: number): void {
  const s = { ...CENTER, ...sticks };
  for (let t = 0; t < seconds; t += DT) d.step(s, DT);
}

function armed(opts: Parameters<typeof makeDrone>[0] = {}): Drone {
  const d = makeDrone(opts);
  expect(d.arm(0)).toBe(true);
  return d;
}

const tilt = (d: Drone) => Math.acos(Math.min(1, d.up().y)) / DEG;

describe('Drone - armar', () => {
  it('não arma com acelerador alto', () => {
    const d = makeDrone();
    expect(d.arm(0.5)).toBe(false);
    expect(d.armed).toBe(false);
  });

  it('arma com acelerador baixo', () => {
    const d = makeDrone();
    expect(d.arm(0.02)).toBe(true);
    expect(d.armed).toBe(true);
  });
});

describe('Drone - empuxo e gravidade', () => {
  it('cai com a gravidade quando desarmado', () => {
    const d = makeDrone();
    run(d, {}, 0.5);
    expect(d.velocity.y).toBeLessThan(-4);
    expect(d.velocity.y).toBeGreaterThan(-4.91);
  });

  it('tem velocidade terminal em queda livre', () => {
    const d = makeDrone({ y: 5000 });
    run(d, {}, 15);
    const v1 = d.velocity.y;
    run(d, {}, 1);
    expect(Math.abs(d.velocity.y - v1)).toBeLessThan(0.05);
    expect(Math.abs(v1)).toBeGreaterThan(10);
    expect(Math.abs(v1)).toBeLessThan(30);
  });

  it('paira no acelerador de hover (aceleração vertical nula)', () => {
    const d = armed();
    run(d, { throttle: d.hoverThrottle() }, 0.5);
    const v0 = d.velocity.y;
    run(d, { throttle: d.hoverThrottle() }, 2);
    expect(Math.abs(d.velocity.y - v0)).toBeLessThan(0.05);
    expect(Math.abs(d.velocity.y)).toBeLessThan(0.5);
  });

  it('hover fica numa faixa realista para um 5" de freestyle', () => {
    const h = makeDrone().hoverThrottle();
    expect(h).toBeGreaterThan(0.15);
    expect(h).toBeLessThan(0.4);
  });

  it('sobe forte com acelerador cheio', () => {
    const d = armed();
    run(d, { throttle: 1 }, 0.5);
    expect(d.velocity.y).toBeGreaterThan(10);
  });

  it('o motor responde com atraso de primeira ordem', () => {
    const d = armed();
    const target = d.motorThrust(1);
    run(d, { throttle: 1 }, DEFAULT_PARAMS.motorTau);
    expect(d.thrust / target).toBeGreaterThan(0.55);
    expect(d.thrust / target).toBeLessThan(0.7);
  });

  it('perde empuxo quando o ar entra rápido pela hélice', () => {
    const d = armed();
    d.velocity.set(0, 40, 0);
    const fast = d.effectiveThrustFactor();
    d.velocity.set(0, 0, 0);
    expect(fast).toBeLessThan(d.effectiveThrustFactor());
    expect(fast).toBeGreaterThan(0);
  });

  it('atinge velocidade máxima plausível (25-50 m/s) mergulhado para frente', () => {
    const d = armed({ y: 5000 });
    d.orientation.setFromAxisAngle(new Vector3(1, 0, 0), -75 * DEG);
    run(d, { throttle: 1 }, 10);
    const horizontal = Math.hypot(d.velocity.x, d.velocity.z);
    expect(horizontal).toBeGreaterThan(25);
    expect(horizontal).toBeLessThan(50);
  });
});

describe('Drone - modo acro (rate)', () => {
  it('segue a rate do Betaflight no stick cheio', () => {
    const d = armed();
    run(d, { throttle: 0.3, roll: 1 }, 0.25);
    const expected = maxRate(DEFAULT_FLIGHT.rates.roll) * DEG;
    expect(Math.abs(d.angularVelocity.z)).toBeCloseTo(expected, 0);
  });

  it('roll para a direita abaixa o lado direito', () => {
    const d = armed();
    run(d, { throttle: 0.3, roll: 0.5 }, 0.15);
    expect(new Vector3(1, 0, 0).applyQuaternion(d.orientation).y).toBeLessThan(-0.2);
  });

  it('pitch para frente abaixa o nariz e leva o drone para frente (-Z)', () => {
    const d = armed();
    run(d, { throttle: 0.3, pitch: 0.5 }, 0.15);
    expect(d.forward().y).toBeLessThan(-0.2);
    run(d, { throttle: d.hoverThrottle() * 1.4 }, 1);
    expect(d.velocity.z).toBeLessThan(-1);
  });

  it('yaw para a direita gira o nariz para +X (sentido horário visto de cima)', () => {
    const d = armed();
    run(d, { throttle: 0.3, yaw: 0.5 }, 0.2);
    expect(d.forward().x).toBeGreaterThan(0.3);
  });

  it('sticks centralizados mantêm a atitude (não nivela sozinho)', () => {
    const d = armed();
    run(d, { throttle: 0.3, roll: 0.6 }, 0.15);
    run(d, { throttle: 0.3 }, 0.3);
    const before = d.orientation.clone();
    run(d, { throttle: 0.3 }, 1);
    expect(d.angularVelocity.length()).toBeLessThan(1e-3);
    expect(before.angleTo(d.orientation)).toBeLessThan(0.01);
    expect(tilt(d)).toBeGreaterThan(20);
  });

  it('desarmado, a rotação decai sozinha', () => {
    const d = makeDrone();
    d.angularVelocity.set(10, 0, 0);
    run(d, {}, 2);
    expect(d.angularVelocity.length()).toBeLessThan(1);
  });
});

describe('Drone - rumo (heading)', () => {
  const pose = (headingDeg: number, pitchDeg: number) => {
    const d = makeDrone();
    d.orientation
      .setFromAxisAngle(new Vector3(0, 1, 0), headingDeg * DEG)
      .multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), pitchDeg * DEG));
    return d.heading() / DEG;
  };

  it('segue o nariz em voo normal', () => {
    expect(pose(30, -20)).toBeCloseTo(30, 6);
  });

  it('continua certo com o nariz apontado para baixo (mergulho vertical)', () => {
    expect(pose(30, -90)).toBeCloseTo(30, 6);
  });

  it('continua certo com o nariz apontado para cima', () => {
    expect(pose(30, 90)).toBeCloseTo(30, 6);
  });
});

describe('Drone - curva coordenada (yaw automático ao inclinar)', () => {
  /** Drone em voo para a frente (rumo 0), nariz 30° para baixo, inclinado `bankDeg` (direita +), a `speed` m/s. */
  function cruising(bankDeg: number, speed: number, coordinatedTurn = 1): Drone {
    const d = armed({ y: 5000, flight: { coordinatedTurn } });
    d.orientation.setFromEuler(new Euler(-30 * DEG, 0, -bankDeg * DEG, 'YXZ'));
    d.velocity.set(0, 0, -speed);
    return d;
  }
  const turned = (d: Drone, seconds: number) => {
    run(d, { throttle: d.hoverThrottle() }, seconds);
    return d.heading() / DEG;
  };

  it('inclinado para a direita em voo, o nariz vira para a direita sem yaw no stick', () => {
    // Empuxo do hover empurrando de lado (sen 30° = 0,5) a 15 m/s: ~0,5·g/15 ≈ 17°/s.
    const heading = turned(cruising(30, 15), 0.5);
    expect(heading).toBeLessThan(-5);
    expect(heading).toBeGreaterThan(-15);
  });

  it('inclinado para a esquerda, vira para a esquerda', () => {
    expect(turned(cruising(-30, 15), 0.5)).toBeGreaterThan(5);
  });

  it('o nariz acompanha a trajetória da curva', () => {
    const d = cruising(40, 15);
    run(d, { throttle: 0.4 }, 1.5);
    const path = Math.atan2(-d.velocity.x, -d.velocity.z) / DEG;
    expect(d.heading() / DEG).toBeLessThan(-20);
    expect(Math.abs(d.heading() / DEG - path)).toBeLessThan(5);
  });

  it('com o acelerador cortado a trajetória não faz curva, e o nariz também não', () => {
    const d = cruising(30, 15);
    run(d, { throttle: 0 }, 0.5);
    expect(Math.abs(d.heading() / DEG)).toBeLessThan(1.5);
  });

  it('desligada, o nariz não vira', () => {
    expect(Math.abs(turned(cruising(30, 15, 0), 0.5))).toBeLessThan(0.5);
  });

  it('parado no ar, inclinar não gira o nariz', () => {
    expect(Math.abs(turned(cruising(30, 0), 0.5))).toBeLessThan(0.5);
  });

  it('voando para trás, não mistura yaw', () => {
    expect(Math.abs(turned(cruising(30, -10), 0.5))).toBeLessThan(0.5);
  });

  it('de cabeça para baixo (no meio de um flip), não mistura yaw', () => {
    expect(Math.abs(turned(cruising(160, 15), 0.3))).toBeLessThan(0.5);
  });

  it('gira em torno da vertical: a inclinação em relação ao horizonte se mantém', () => {
    const d = cruising(30, 15);
    const before = d.up().y;
    turned(d, 0.5);
    expect(Math.abs(d.up().y - before)).toBeLessThan(0.01);
  });

  it('o padrão vem ligado', () => {
    expect(DEFAULT_FLIGHT.coordinatedTurn).toBe(1);
  });
});

describe('Drone - modo angle (auto-nivelado)', () => {
  it('nivela sozinho com sticks centralizados', () => {
    const d = armed({ flight: { mode: 'angle' } });
    d.orientation.setFromAxisAngle(new Vector3(0, 0, 1), 40 * DEG);
    run(d, { throttle: d.hoverThrottle() }, 1.5);
    expect(tilt(d)).toBeLessThan(2);
  });

  it('o stick define a inclinação até o ângulo máximo', () => {
    const d = armed({ flight: { mode: 'angle' } });
    run(d, { throttle: 0.3, pitch: 1 }, 1.5);
    expect(tilt(d)).toBeCloseTo(DEFAULT_PARAMS.angleMaxDeg, 0);
    expect(d.forward().y).toBeLessThan(0);
  });

  it('mantém o rumo ao nivelar', () => {
    const d = armed({ flight: { mode: 'angle' } });
    d.orientation.setFromAxisAngle(new Vector3(0, 1, 0), 60 * DEG).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), 30 * DEG));
    run(d, { throttle: d.hoverThrottle() }, 1.5);
    const f = d.forward();
    expect(Math.atan2(-f.x, -f.z) / DEG).toBeCloseTo(60, 0);
  });
});

describe('Drone - colisões', () => {
  it('pousa e fica parado no chão', () => {
    const d = makeDrone({ world: new CollisionWorld(), y: 2 });
    run(d, {}, 3);
    expect(d.position.y).toBeCloseTo(DEFAULT_PARAMS.radius, 2);
    expect(d.velocity.length()).toBeLessThan(0.01);
    expect(d.onGround).toBe(true);
  });

  const wallWorld = () => {
    const w = skyWorld();
    w.addBox(new Vector3(-50, 50, -10.5), new Vector3(50, 150, -10));
    return w;
  };

  it('bate forte numa parede, não atravessa e cai (crash)', () => {
    const d = armed({ world: wallWorld() });
    d.velocity.set(0, 0, -25);
    run(d, { throttle: d.hoverThrottle() }, 1);
    expect(d.crashed).toBe(true);
    expect(d.armed).toBe(false);
    expect(d.position.z).toBeGreaterThan(-10);
  });

  it('um toque leve não derruba: quica e continua armado', () => {
    const d = armed({ world: wallWorld() });
    d.position.z = -8;
    d.velocity.set(0, 0, -2);
    run(d, { throttle: d.hoverThrottle() }, 2);
    expect(d.crashed).toBe(false);
    expect(d.armed).toBe(true);
    expect(d.position.z).toBeGreaterThan(-10);
    expect(d.velocity.z).toBeGreaterThanOrEqual(0);
  });

  it('com crash desativado, só quica', () => {
    const d = armed({ world: wallWorld(), flight: { crashes: false } });
    d.velocity.set(0, 0, -25);
    run(d, { throttle: d.hoverThrottle() }, 1);
    expect(d.crashed).toBe(false);
    expect(d.armed).toBe(true);
    expect(d.position.z).toBeGreaterThan(-10);
  });

  it('a 40 m/s não atravessa uma parede de malha sem espessura', () => {
    const w = skyWorld();
    // Parede de 100 x 100 m no plano z = -10, feita de dois triângulos.
    w.addTriangles([-50, 50, -10, 50, 50, -10, 50, 150, -10, -50, 50, -10, 50, 150, -10, -50, 150, -10]);
    // Com essas largadas, num passo de 1/240 s o centro sai de longe da parede para logo atrás dela.
    for (const start of [0, 0.05, 0.1, 0.105]) {
      const d = armed({ world: w, flight: { crashes: false } });
      d.position.z = start;
      d.velocity.set(0, 0, -40);
      run(d, { throttle: d.hoverThrottle() }, 0.5);
      expect(d.position.z).toBeGreaterThan(-10);
    }
  });

  it('reset limpa o crash e reposiciona', () => {
    const d = armed({ world: wallWorld() });
    d.velocity.set(0, 0, -25);
    run(d, {}, 1);
    d.reset(new Vector3(1, 2, 3), Math.PI / 2);
    expect(d.crashed).toBe(false);
    expect(d.velocity.length()).toBe(0);
    expect(d.position.toArray()).toEqual([1, 2, 3]);
    expect(d.forward().x).toBeCloseTo(-1, 6);
  });
});
