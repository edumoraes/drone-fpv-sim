import type { Sticks } from '../physics/drone';

export interface AxisMap {
  /** Índice do eixo no controle, ou NO_AXIS para o canal ficar sempre no centro. */
  axis: number;
  invert: boolean;
}

export const NO_AXIS = -1;

/** Algo que liga/desliga: um botão, ou um eixo usado como chave (ligado acima de 0.5). */
export interface SwitchMap {
  kind: 'none' | 'button' | 'axis';
  index: number;
}

/** Curvas de resposta do controle, como "weight"/"expo" nas entradas do EdgeTX. */
export interface StickCurve {
  /** Deflexão máxima de roll/pitch/yaw (0..1). */
  weight: number;
  /** Suaviza o centro de roll/pitch/yaw sem mudar o máximo (0..1). */
  expo: number;
  /** Acelerador com o stick no meio (0..1); 0.5 = linear. */
  throttleMid: number;
  /** Achata o acelerador em volta do meio (0..1). */
  throttleExpo: number;
}

export const LINEAR_CURVE: StickCurve = { weight: 1, expo: 0, throttleMid: 0.5, throttleExpo: 0 };

/**
 * Sticks curtos de gamepad pedem mais expo: até ~60% do curso o drone só muda de direção, e o fim do curso
 * vai até a rate toda, para o flip sair de um movimento brusco (como no rádio). O acelerador tem mola e
 * volta ao meio, então o meio vira o hover (~23% com empuxo/peso 7): soltando o stick o drone quase para no ar.
 */
const GAMEPAD_CURVE: StickCurve = { weight: 1, expo: 0.5, throttleMid: 0.23, throttleExpo: 0.4 };

export interface GamepadMapping {
  throttle: AxisMap;
  yaw: AxisMap;
  pitch: AxisMap;
  roll: AxisMap;
  /** Zona morta de roll/pitch/yaw (0..1). */
  deadband: number;
  curve: StickCurve;
  /** Botão alterna armado/desarmado; eixo (chave do rádio) arma enquanto estiver ligado. */
  arm: SwitchMap;
  reset: SwitchMap;
  mode: SwitchMap;
  camera: SwitchMap;
  /** Abre/fecha as configurações. */
  menu: SwitchMap;
  /** Abre a escolha de cenário. */
  scenario: SwitchMap;
}

export type ChannelName = 'throttle' | 'yaw' | 'pitch' | 'roll';
export type PadAction = 'reset' | 'mode' | 'camera' | 'menu' | 'scenario';
export type PresetName = 'gamepad' | 'dualshock4' | 'dualshock4Raw' | 'radio';

const button = (index: number): SwitchMap => ({ kind: 'button', index });
const NONE: SwitchMap = { kind: 'none', index: 0 };

/**
 * No gamepad o stick esquerdo só acelera: o eixo X dele não tem trava, e o polegar desviando ao acelerar
 * girava o drone sem querer. A curva sai do stick direito, com a curva coordenada do controlador de voo.
 */
const NO_YAW: AxisMap = { axis: NO_AXIS, invert: false };

export const GAMEPAD_PRESETS: Record<PresetName, GamepadMapping> = {
  /** Controle padrão (Xbox/PlayStation): acelerador no stick esquerdo com mola (meio = hover), pitch/roll no direito. */
  gamepad: {
    throttle: { axis: 1, invert: true },
    yaw: { ...NO_YAW },
    roll: { axis: 2, invert: false },
    pitch: { axis: 3, invert: true },
    deadband: 0.05,
    curve: { ...GAMEPAD_CURVE },
    arm: button(0),
    reset: button(1),
    mode: button(3),
    camera: button(2),
    menu: button(9),
    scenario: button(8),
  },
  /**
   * DualShock 4 no layout "standard" (Chrome/Chromium e Firefox com remapeamento):
   * ✕ arma, ○ recomeça, △ modo, □ câmera, Options abre o menu.
   */
  dualshock4: {
    throttle: { axis: 1, invert: true },
    yaw: { ...NO_YAW },
    roll: { axis: 2, invert: false },
    pitch: { axis: 3, invert: true },
    deadband: 0.06,
    curve: { ...GAMEPAD_CURVE },
    arm: button(0),
    reset: button(1),
    mode: button(3),
    camera: button(2),
    menu: button(9),
    scenario: button(8),
  },
  /**
   * DualShock 4 com o layout bruto do kernel Linux (navegador sem remapeamento): os gatilhos L2/R2
   * ocupam os eixos 2 e 5, o stick direito fica em 3/4, e △/□ vêm antes na ordem dos botões.
   */
  dualshock4Raw: {
    throttle: { axis: 1, invert: true },
    yaw: { ...NO_YAW },
    roll: { axis: 3, invert: false },
    pitch: { axis: 4, invert: true },
    deadband: 0.06,
    curve: { ...GAMEPAD_CURVE },
    arm: button(0),
    reset: button(1),
    mode: button(2),
    camera: button(3),
    menu: button(9),
    scenario: button(8),
  },
  /** Rádio EdgeTX/OpenTX como joystick USB, canais AETR + chave de armar no CH5. */
  radio: {
    roll: { axis: 0, invert: false },
    pitch: { axis: 1, invert: false },
    throttle: { axis: 2, invert: false },
    yaw: { axis: 3, invert: false },
    deadband: 0.01,
    curve: { ...LINEAR_CURVE },
    arm: { kind: 'axis', index: 4 },
    reset: NONE,
    mode: NONE,
    camera: NONE,
    menu: NONE,
    scenario: NONE,
  },
};

/** Subconjunto do Gamepad do navegador que usamos (facilita testar). */
export interface PadSnapshot {
  axes: readonly number[];
  buttons: readonly { pressed: boolean; value: number }[];
}

export function applyDeadband(v: number, deadband: number): number {
  const abs = Math.abs(v);
  if (abs <= deadband) return 0;
  return (Math.sign(v) * (Math.min(1, abs) - deadband)) / (1 - deadband);
}

const cubicExpo = (x: number, expo: number) => (1 - expo) * x + expo * x ** 3;

/** Roll/pitch/yaw (-1..1) depois da zona morta. */
export function stickCurve(x: number, c: StickCurve): number {
  return c.weight * cubicExpo(x, c.expo);
}

/** Acelerador (0..1): o meio do stick vira throttleMid, com expo em volta dele; 0 e 1 continuam nos extremos. */
export function throttleCurve(t: number, c: StickCurve): number {
  const v = cubicExpo(Math.min(1, Math.max(0, t)) * 2 - 1, c.throttleExpo);
  return v < 0 ? c.throttleMid * (1 + v) : c.throttleMid + (1 - c.throttleMid) * v;
}

function readChannel(pad: PadSnapshot, map: AxisMap): number {
  if (map.axis === NO_AXIS) return 0;
  const raw = pad.axes[map.axis] ?? 0;
  return Math.max(-1, Math.min(1, map.invert ? -raw : raw));
}

export function sticksFromPad(pad: PadSnapshot, m: GamepadMapping): Sticks {
  const attitude = (map: AxisMap) => stickCurve(applyDeadband(readChannel(pad, map), m.deadband), m.curve);
  return {
    throttle: throttleCurve((readChannel(pad, m.throttle) + 1) / 2, m.curve),
    roll: attitude(m.roll),
    pitch: attitude(m.pitch),
    yaw: attitude(m.yaw),
  };
}

export function switchOn(pad: PadSnapshot, s: SwitchMap): boolean {
  if (s.kind === 'button') return pad.buttons[s.index]?.pressed ?? false;
  if (s.kind === 'axis') return (pad.axes[s.index] ?? 0) > 0.5;
  return false;
}

/** Índice do eixo que mais mudou em relação à referência (para "mexa o stick para detectar"). */
export function detectMovedAxis(baseline: readonly number[], current: readonly number[], threshold = 0.4): number | null {
  let best: number | null = null;
  let bestDelta = threshold;
  current.forEach((v, i) => {
    const delta = Math.abs(v - (baseline[i] ?? 0));
    if (delta >= bestDelta) {
      best = i;
      bestDelta = delta;
    }
  });
  return best;
}

export interface PadReading {
  sticks: Sticks;
  /** 'toggle' (botão), 'arm'/'disarm' (chave em eixo) ou null. */
  arm: 'toggle' | 'arm' | 'disarm' | null;
  /** Ações cuja borda de subida aconteceu nesta leitura. */
  actions: Set<PadAction>;
}

/** Lê um gamepad com um mapeamento, detectando bordas dos botões/chaves entre leituras. */
export class PadReader {
  private prev = new Map<string, boolean>();

  constructor(public mapping: GamepadMapping) {}

  read(pad: PadSnapshot): PadReading {
    const m = this.mapping;
    const actions = new Set<PadAction>();
    for (const action of ['reset', 'mode', 'camera', 'menu', 'scenario'] as const) {
      if (this.edge(action, switchOn(pad, m[action])) === 'rise') actions.add(action);
    }

    const armEdge = this.edge('arm', switchOn(pad, m.arm));
    let arm: PadReading['arm'] = null;
    if (m.arm.kind === 'button' && armEdge === 'rise') arm = 'toggle';
    if (m.arm.kind === 'axis' && armEdge) arm = armEdge === 'rise' ? 'arm' : 'disarm';

    return { sticks: sticksFromPad(pad, m), arm, actions };
  }

  private edge(key: string, on: boolean): 'rise' | 'fall' | null {
    const was = this.prev.get(key) ?? false;
    this.prev.set(key, on);
    if (on === was) return null;
    return on ? 'rise' : 'fall';
  }
}
