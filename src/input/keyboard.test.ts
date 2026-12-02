import { describe, expect, it } from 'vitest';
import { KeyboardSticks } from './keyboard';

const tick = (k: KeyboardSticks, seconds: number, dt = 1 / 60) => {
  for (let t = 0; t < seconds; t += dt) k.update(dt);
  return k.sticks;
};

describe('KeyboardSticks', () => {
  it('começa centralizado e com acelerador zerado', () => {
    const k = new KeyboardSticks();
    expect(k.sticks).toEqual({ throttle: 0, roll: 0, pitch: 0, yaw: 0 });
  });

  it('segurar uma tecla de atitude leva o stick suavemente até a sensibilidade', () => {
    const k = new KeyboardSticks();
    k.sensitivity = 0.8;
    k.press('ArrowRight');
    const early = tick(k, 0.05).roll;
    expect(early).toBeGreaterThan(0);
    expect(early).toBeLessThan(0.8);
    expect(tick(k, 1).roll).toBeCloseTo(0.8, 6);
  });

  it('soltar a tecla faz o stick voltar ao centro', () => {
    const k = new KeyboardSticks();
    k.press('ArrowUp');
    tick(k, 1);
    expect(k.sticks.pitch).toBeGreaterThan(0.5);
    k.release('ArrowUp');
    expect(tick(k, 1).pitch).toBe(0);
  });

  it('teclas opostas se anulam', () => {
    const k = new KeyboardSticks();
    k.press('KeyA');
    k.press('KeyD');
    expect(tick(k, 1).yaw).toBe(0);
  });

  it('mapeia direções: ← roll esquerda, ↓ pitch para trás, A yaw esquerda', () => {
    const k = new KeyboardSticks();
    k.press('ArrowLeft');
    k.press('ArrowDown');
    k.press('KeyA');
    const s = tick(k, 1);
    expect(s.roll).toBeLessThan(0);
    expect(s.pitch).toBeLessThan(0);
    expect(s.yaw).toBeLessThan(0);
  });

  it('o acelerador sobe com W, desce com S e fica onde foi deixado', () => {
    const k = new KeyboardSticks();
    k.press('KeyW');
    tick(k, 0.5);
    k.release('KeyW');
    const held = k.sticks.throttle;
    expect(held).toBeGreaterThan(0.2);
    expect(tick(k, 1).throttle).toBe(held);
    k.press('KeyS');
    expect(tick(k, 0.2).throttle).toBeLessThan(held);
  });

  it('o acelerador fica limitado a [0, 1]', () => {
    const k = new KeyboardSticks();
    k.press('KeyW');
    expect(tick(k, 5).throttle).toBe(1);
    k.release('KeyW');
    k.press('KeyS');
    expect(tick(k, 5).throttle).toBe(0);
  });

  it('cutThrottle zera o acelerador na hora', () => {
    const k = new KeyboardSticks();
    k.press('KeyW');
    tick(k, 1);
    k.cutThrottle();
    expect(k.sticks.throttle).toBe(0);
  });

  it('press informa se a tecla é de controle de voo', () => {
    const k = new KeyboardSticks();
    expect(k.press('KeyW')).toBe(true);
    expect(k.press('KeyQ')).toBe(false);
  });

  it('releaseAll solta tudo (ex.: janela perdeu o foco)', () => {
    const k = new KeyboardSticks();
    k.press('ArrowRight');
    tick(k, 1);
    k.releaseAll();
    expect(tick(k, 1).roll).toBe(0);
  });
});
