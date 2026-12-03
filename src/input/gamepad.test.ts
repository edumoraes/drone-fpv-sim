import { describe, expect, it } from 'vitest';
import {
  applyDeadband,
  detectMovedAxis,
  GAMEPAD_PRESETS,
  LINEAR_CURVE,
  NO_AXIS,
  PadReader,
  stickCurve,
  sticksFromPad,
  switchOn,
  throttleCurve,
  type GamepadMapping,
  type PadSnapshot,
} from './gamepad';
import { DEFAULT_FLIGHT } from '../physics/drone';
import { betaflightRate } from '../physics/rates';

function pad(axes: number[], pressed: number[] = [], buttonCount = 18): PadSnapshot {
  return {
    axes,
    buttons: Array.from({ length: buttonCount }, (_, i) => ({ pressed: pressed.includes(i), value: pressed.includes(i) ? 1 : 0 })),
  };
}

/** Os testes de mapeamento (qual eixo vira qual canal) usam resposta linear; as curvas têm testes próprios. */
const linear = (m: GamepadMapping): GamepadMapping => ({ ...m, curve: { ...LINEAR_CURVE } });
const GP = linear(GAMEPAD_PRESETS.gamepad);
const RADIO = GAMEPAD_PRESETS.radio;

describe('applyDeadband', () => {
  it('zera valores dentro da zona morta', () => {
    expect(applyDeadband(0.04, 0.05)).toBe(0);
    expect(applyDeadband(-0.04, 0.05)).toBe(0);
  });

  it('reescala fora da zona morta mantendo os extremos e a continuidade', () => {
    expect(applyDeadband(1, 0.1)).toBeCloseTo(1, 9);
    expect(applyDeadband(-1, 0.1)).toBeCloseTo(-1, 9);
    expect(applyDeadband(0.1001, 0.1)).toBeCloseTo(0, 3);
    expect(applyDeadband(0.55, 0.1)).toBeCloseTo(0.5, 9);
  });
});

describe('sticksFromPad - gamepad padrão (Mode 2)', () => {
  it('stick esquerdo vertical controla o acelerador em toda a faixa', () => {
    expect(sticksFromPad(pad([0, -1, 0, 0]), GP).throttle).toBe(1);
    expect(sticksFromPad(pad([0, 1, 0, 0]), GP).throttle).toBe(0);
    expect(sticksFromPad(pad([0, 0, 0, 0]), GP).throttle).toBe(0.5);
  });

  it('stick direito: cima = pitch para frente, direita = roll direita', () => {
    const s = sticksFromPad(pad([0, 0, 1, -1]), GP);
    expect(s.roll).toBeCloseTo(1, 9);
    expect(s.pitch).toBeCloseTo(1, 9);
  });

  it('stick esquerdo só acelera: mexer para os lados não gira o drone', () => {
    for (const preset of ['gamepad', 'dualshock4'] as const) {
      expect(sticksFromPad(pad([-1, 0, 0, 0]), GAMEPAD_PRESETS[preset]).yaw).toBe(0);
      expect(sticksFromPad(pad([0.6, -0.8, 0, 0]), GAMEPAD_PRESETS[preset]).yaw).toBe(0);
    }
    expect(sticksFromPad(pad([-1, 0, 0, 0, 0, 0]), GAMEPAD_PRESETS.dualshock4Raw).yaw).toBe(0);
  });

  it('canal sem eixo fica no centro', () => {
    const m = { ...GP, roll: { axis: NO_AXIS, invert: false } };
    expect(sticksFromPad(pad([1, 1, 1, 1]), m).roll).toBe(0);
  });

  it('eixo inexistente vale zero', () => {
    expect(sticksFromPad(pad([]), GP).roll).toBe(0);
  });
});

describe('sticksFromPad - rádio RC (AETR)', () => {
  it('lê roll, pitch, acelerador e yaw nos eixos 0..3', () => {
    const s = sticksFromPad(pad([0.5, -0.5, -1, 1]), RADIO);
    expect(s.roll).toBeGreaterThan(0.4);
    expect(s.pitch).toBeLessThan(-0.4);
    expect(s.throttle).toBe(0);
    expect(s.yaw).toBeCloseTo(1, 9);
  });
});

describe('switchOn', () => {
  it('botão pressionado', () => {
    expect(switchOn(pad([], [3]), { kind: 'button', index: 3 })).toBe(true);
    expect(switchOn(pad([], []), { kind: 'button', index: 3 })).toBe(false);
  });

  it('eixo usado como chave (acima de 0.5)', () => {
    expect(switchOn(pad([0, 0, 0, 0, 1]), { kind: 'axis', index: 4 })).toBe(true);
    expect(switchOn(pad([0, 0, 0, 0, -1]), { kind: 'axis', index: 4 })).toBe(false);
  });

  it('nenhum nunca está ligado', () => {
    expect(switchOn(pad([1], [0]), { kind: 'none', index: 0 })).toBe(false);
  });
});

describe('PadReader', () => {
  it('botão de armar alterna só na borda de subida', () => {
    const r = new PadReader(GP);
    expect(r.read(pad([0, 1, 0, 0], [0])).arm).toBe('toggle');
    expect(r.read(pad([0, 1, 0, 0], [0])).arm).toBeNull();
    expect(r.read(pad([0, 1, 0, 0], [])).arm).toBeNull();
    expect(r.read(pad([0, 1, 0, 0], [0])).arm).toBe('toggle');
  });

  it('chave de armar num eixo arma ao ligar e desarma ao desligar', () => {
    const r = new PadReader(RADIO);
    expect(r.read(pad([0, 0, -1, 0, -1])).arm).toBeNull();
    expect(r.read(pad([0, 0, -1, 0, 1])).arm).toBe('arm');
    expect(r.read(pad([0, 0, -1, 0, 1])).arm).toBeNull();
    expect(r.read(pad([0, 0, -1, 0, -1])).arm).toBe('disarm');
  });

  it('ações (reset, modo, câmera) disparam uma vez por aperto', () => {
    const r = new PadReader(GP);
    expect([...r.read(pad([0, 0, 0, 0], [1, 2, 3])).actions].sort()).toEqual(['camera', 'mode', 'reset']);
    expect(r.read(pad([0, 0, 0, 0], [1, 2, 3])).actions.size).toBe(0);
  });

  it('trocar o mapeamento é refletido na leitura', () => {
    const r = new PadReader(GP);
    const custom: GamepadMapping = { ...GP, roll: { axis: 0, invert: true } };
    r.mapping = custom;
    expect(r.read(pad([1, 0, 0, 0])).sticks.roll).toBeCloseTo(-1, 9);
  });
});

describe('detectMovedAxis', () => {
  it('acha o eixo que mais se moveu além do limiar', () => {
    expect(detectMovedAxis([0, 0, 0, 0], [0.1, 0, -0.9, 0.6])).toBe(2);
  });

  it('retorna null se nada se moveu o suficiente', () => {
    expect(detectMovedAxis([0, 0], [0.1, -0.2])).toBeNull();
  });
});

describe('predefinições do DualShock 4', () => {
  const DS4 = linear(GAMEPAD_PRESETS.dualshock4);
  const RAW = linear(GAMEPAD_PRESETS.dualshock4Raw);
  const actionsOf = (r: PadReader, pressed: number[], axes = [0, 1, 0, 0]) => {
    r.read(pad(axes, [], 18));
    return [...r.read(pad(axes, pressed, 18)).actions];
  };

  it('layout padrão (Chrome): acelerador no esquerdo, pitch e roll no direito', () => {
    const s = sticksFromPad(pad([0.5, -1, 1, -1]), DS4);
    expect(s.yaw).toBe(0);
    expect(s.throttle).toBe(1);
    expect(s.roll).toBeCloseTo(1, 9);
    expect(s.pitch).toBeCloseTo(1, 9);
  });

  it('layout padrão: ✕ arma, ○ recomeça, △ muda o modo, □ troca a câmera, Options abre o menu', () => {
    const r = new PadReader(DS4);
    expect(r.read(pad([0, 1, 0, 0], [0])).arm).toBe('toggle');
    expect(actionsOf(r, [1])).toEqual(['reset']);
    expect(actionsOf(r, [3])).toEqual(['mode']);
    expect(actionsOf(r, [2])).toEqual(['camera']);
    expect(actionsOf(r, [9])).toEqual(['menu']);
  });

  it('layout bruto (Linux sem remapeamento): L2 parado em -1 no eixo 2 não mexe nos sticks', () => {
    const s = sticksFromPad(pad([0, 0, -1, 0, 0, -1, 0, 0], [], 13), RAW);
    expect(s).toEqual({ throttle: 0.5, roll: 0, pitch: 0, yaw: 0 });
  });

  it('layout bruto: stick direito nos eixos 3 (roll) e 4 (pitch)', () => {
    const s = sticksFromPad(pad([0, 0, -1, 1, -1, -1, 0, 0], [], 13), RAW);
    expect(s.roll).toBeCloseTo(1, 9);
    expect(s.pitch).toBeCloseTo(1, 9);
  });

  it('layout bruto: △ é o botão 2 (modo) e □ o botão 3 (câmera)', () => {
    const r = new PadReader(RAW);
    const axes = [0, 1, -1, 0, 0, -1, 0, 0];
    expect(actionsOf(r, [2], axes)).toEqual(['mode']);
    expect(actionsOf(r, [3], axes)).toEqual(['camera']);
    expect(actionsOf(r, [9], axes)).toEqual(['menu']);
  });
});

describe('ação de menu', () => {
  it('gamepad: Start (9) abre o menu uma vez por aperto', () => {
    const r = new PadReader(GP);
    expect([...r.read(pad([0, 0, 0, 0], [9])).actions]).toEqual(['menu']);
    expect(r.read(pad([0, 0, 0, 0], [9])).actions.size).toBe(0);
  });

  it('rádio: nenhum botão de menu por padrão', () => {
    expect(RADIO.menu.kind).toBe('none');
  });
});

describe('ação de trocar de cenário', () => {
  it('gamepad: Back (8) abre a escolha de cenário uma vez por aperto', () => {
    const r = new PadReader(GP);
    expect([...r.read(pad([0, 0, 0, 0], [8])).actions]).toEqual(['scenario']);
    expect(r.read(pad([0, 0, 0, 0], [8])).actions.size).toBe(0);
  });

  it('DualShock 4: Share (8) nos dois layouts', () => {
    for (const preset of ['dualshock4', 'dualshock4Raw'] as const) {
      const r = new PadReader(linear(GAMEPAD_PRESETS[preset]));
      expect([...r.read(pad([0, 1, -1, 0, 0, -1, 0, 0], [8])).actions]).toEqual(['scenario']);
    }
  });

  it('rádio: nenhum botão de cenário por padrão', () => {
    expect(RADIO.scenario.kind).toBe('none');
  });
});

describe('stickCurve (roll/pitch/yaw)', () => {
  it('peso 1 e expo 0 é linear', () => {
    for (const x of [-1, -0.3, 0, 0.5, 1]) expect(stickCurve(x, { ...LINEAR_CURVE })).toBeCloseTo(x, 9);
  });

  it('o peso limita a deflexão máxima', () => {
    expect(stickCurve(1, { ...LINEAR_CURVE, weight: 0.7 })).toBeCloseTo(0.7, 9);
  });

  it('expo suaviza o centro sem mudar o máximo', () => {
    const c = { ...LINEAR_CURVE, expo: 0.5 };
    expect(stickCurve(0.3, c)).toBeLessThan(0.3);
    expect(stickCurve(1, c)).toBeCloseTo(1, 9);
  });

  it('é simétrica', () => {
    const c = { ...LINEAR_CURVE, weight: 0.8, expo: 0.4 };
    expect(stickCurve(-0.6, c)).toBeCloseTo(-stickCurve(0.6, c), 9);
  });
});

describe('throttleCurve (acelerador)', () => {
  it('meio 0.5 e expo 0 é linear', () => {
    for (const t of [0, 0.2, 0.5, 0.8, 1]) expect(throttleCurve(t, { ...LINEAR_CURVE })).toBeCloseTo(t, 9);
  });

  it('o meio do stick vira o valor configurado e os extremos continuam 0 e 1', () => {
    const c = { ...LINEAR_CURVE, throttleMid: 0.23, throttleExpo: 0.4 };
    expect(throttleCurve(0.5, c)).toBeCloseTo(0.23, 9);
    expect(throttleCurve(0, c)).toBe(0);
    expect(throttleCurve(1, c)).toBeCloseTo(1, 9);
  });

  it('expo achata a resposta em volta do meio', () => {
    const flat = { ...LINEAR_CURVE, throttleMid: 0.23, throttleExpo: 0.5 };
    const sharp = { ...flat, throttleExpo: 0 };
    expect(throttleCurve(0.6, flat) - 0.23).toBeLessThan(throttleCurve(0.6, sharp) - 0.23);
    expect(0.23 - throttleCurve(0.4, flat)).toBeLessThan(0.23 - throttleCurve(0.4, sharp));
  });

  it('é crescente em toda a faixa', () => {
    const c = { ...LINEAR_CURVE, throttleMid: 0.23, throttleExpo: 0.6 };
    let prev = -1;
    for (let t = 0; t <= 1.0001; t += 0.01) {
      const v = throttleCurve(t, c);
      expect(v).toBeGreaterThan(prev);
      prev = v;
    }
  });
});

describe('curvas das predefinições', () => {
  it('DualShock 4: stick esquerdo solto fica perto do hover (~23%), não em 50%', () => {
    const s = sticksFromPad(pad([0, 0, 0, 0]), GAMEPAD_PRESETS.dualshock4);
    expect(s.throttle).toBeGreaterThan(0.2);
    expect(s.throttle).toBeLessThan(0.26);
  });

  it('DualShock 4: meio stick de roll é bem mais suave que o linear', () => {
    const s = sticksFromPad(pad([0, 0, 0.5, 0]), GAMEPAD_PRESETS.dualshock4);
    expect(s.roll).toBeGreaterThan(0.15);
    expect(s.roll).toBeLessThan(0.35);
  });

  it('DualShock 4: stick todo chega à deflexão máxima, como no rádio (o flip precisa da rate toda)', () => {
    const s = sticksFromPad(pad([0, 0, 1, 0]), GAMEPAD_PRESETS.dualshock4);
    expect(s.roll).toBeCloseTo(1, 9);
  });

  it('DualShock 4 com os rates padrão: até 60% do stick só dirige, o stick todo faz flip', () => {
    const rollRate = (stick: number) =>
      betaflightRate(sticksFromPad(pad([0, 0, stick, 0]), GAMEPAD_PRESETS.dualshock4).roll, DEFAULT_FLIGHT.rates.roll);
    expect(rollRate(0.3)).toBeLessThan(40);
    expect(rollRate(0.6)).toBeLessThan(110);
    // Um roll de 360° em menos de 0,6 s, como no vídeo de referência.
    expect(rollRate(1)).toBeGreaterThan(600);
  });

  it('gamepad genérico usa a mesma curva suave do DualShock 4', () => {
    expect(GAMEPAD_PRESETS.gamepad.curve).toEqual(GAMEPAD_PRESETS.dualshock4.curve);
    expect(GAMEPAD_PRESETS.dualshock4Raw.curve).toEqual(GAMEPAD_PRESETS.dualshock4.curve);
  });

  it('rádio continua linear (o rádio tem as próprias curvas)', () => {
    expect(GAMEPAD_PRESETS.radio.curve).toEqual(LINEAR_CURVE);
  });
});
