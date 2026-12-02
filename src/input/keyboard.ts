import type { Sticks } from '../physics/drone';

/** Teclas de voo (KeyboardEvent.code), no layout Mode 2. */
export const KEYBOARD_LAYOUT = {
  throttleUp: ['KeyW'],
  throttleDown: ['KeyS'],
  yawLeft: ['KeyA'],
  yawRight: ['KeyD'],
  pitchForward: ['ArrowUp', 'KeyI'],
  pitchBack: ['ArrowDown', 'KeyK'],
  rollLeft: ['ArrowLeft', 'KeyJ'],
  rollRight: ['ArrowRight', 'KeyL'],
} as const;

const FLIGHT_KEYS = new Set<string>(Object.values(KEYBOARD_LAYOUT).flat());

function moveToward(value: number, target: number, maxDelta: number): number {
  return Math.abs(target - value) <= maxDelta ? target : value + Math.sign(target - value) * maxDelta;
}

/**
 * Sticks virtuais para teclado: os eixos de atitude rampam até a sensibilidade e voltam ao centro
 * ao soltar (como um stick com mola); o acelerador sobe/desce e fica onde foi deixado.
 */
export class KeyboardSticks {
  /** Deflexão máxima de roll/pitch/yaw pelo teclado (0..1). */
  sensitivity = 0.8;
  /** Velocidade com que o stick vai até a deflexão (1/s). */
  rampRate = 4;
  /** Velocidade com que o stick volta ao centro (1/s). */
  returnRate = 8;
  /** Velocidade do acelerador (fração por segundo). */
  throttleRate = 0.7;

  readonly sticks: Sticks = { throttle: 0, roll: 0, pitch: 0, yaw: 0 };
  private readonly down = new Set<string>();

  /** Retorna true se a tecla é de voo (para o chamador poder dar preventDefault). */
  press(code: string): boolean {
    if (!FLIGHT_KEYS.has(code)) return false;
    this.down.add(code);
    return true;
  }

  release(code: string): void {
    this.down.delete(code);
  }

  releaseAll(): void {
    this.down.clear();
  }

  cutThrottle(): void {
    this.sticks.throttle = 0;
  }

  update(dt: number): Sticks {
    const L = KEYBOARD_LAYOUT;
    const s = this.sticks;
    s.throttle = Math.min(1, Math.max(0, s.throttle + this.axis(L.throttleDown, L.throttleUp) * this.throttleRate * dt));
    s.roll = this.ramp(s.roll, this.axis(L.rollLeft, L.rollRight), dt);
    s.pitch = this.ramp(s.pitch, this.axis(L.pitchBack, L.pitchForward), dt);
    s.yaw = this.ramp(s.yaw, this.axis(L.yawLeft, L.yawRight), dt);
    return s;
  }

  private axis(negative: readonly string[], positive: readonly string[]): number {
    const held = (keys: readonly string[]) => keys.some((k) => this.down.has(k));
    return (held(positive) ? 1 : 0) - (held(negative) ? 1 : 0);
  }

  private ramp(value: number, direction: number, dt: number): number {
    const target = direction * this.sensitivity;
    const rate = target === 0 ? this.returnRate : this.rampRate;
    return moveToward(value, target, rate * dt);
  }
}
