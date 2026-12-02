import { describe, expect, it } from 'vitest';
import {
  applyDeadband,
  detectMovedAxis,
  GAMEPAD_PRESETS,
  PadReader,
  sticksFromPad,
  switchOn,
  type GamepadMapping,
  type PadSnapshot,
} from './gamepad';

function pad(axes: number[], pressed: number[] = [], buttonCount = 18): PadSnapshot {
  return {
    axes,
    buttons: Array.from({ length: buttonCount }, (_, i) => ({ pressed: pressed.includes(i), value: pressed.includes(i) ? 1 : 0 })),
  };
}

const GP = GAMEPAD_PRESETS.gamepad;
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

  it('stick esquerdo horizontal controla o yaw', () => {
    expect(sticksFromPad(pad([-1, 0, 0, 0]), GP).yaw).toBeCloseTo(-1, 9);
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
  const DS4 = GAMEPAD_PRESETS.dualshock4;
  const RAW = GAMEPAD_PRESETS.dualshock4Raw;
  const actionsOf = (r: PadReader, pressed: number[], axes = [0, 1, 0, 0]) => {
    r.read(pad(axes, [], 18));
    return [...r.read(pad(axes, pressed, 18)).actions];
  };

  it('layout padrão (Chrome): Mode 2 nos dois sticks', () => {
    const s = sticksFromPad(pad([0.5, -1, 1, -1]), DS4);
    expect(s.yaw).toBeGreaterThan(0.4);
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
