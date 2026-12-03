import { describe, expect, it } from 'vitest';
import { levelLabel, moveSelection, pickerCommand, StickStepper } from './scenarioPicker';

describe('pickerCommand (teclas na escolha de cenário)', () => {
  it('setas e W/S andam pela lista', () => {
    for (const code of ['ArrowDown', 'ArrowRight', 'KeyS', 'KeyD']) expect(pickerCommand(code)).toEqual({ kind: 'move', delta: 1 });
    for (const code of ['ArrowUp', 'ArrowLeft', 'KeyW', 'KeyA']) expect(pickerCommand(code)).toEqual({ kind: 'move', delta: -1 });
  });

  it('números escolhem direto, contando de 1', () => {
    expect(pickerCommand('Digit1')).toEqual({ kind: 'pick', index: 0 });
    expect(pickerCommand('Digit5')).toEqual({ kind: 'pick', index: 4 });
    expect(pickerCommand('Numpad3')).toEqual({ kind: 'pick', index: 2 });
    expect(pickerCommand('Digit0')).toBeNull();
  });

  it('Enter e Espaço confirmam; Esc e T fecham', () => {
    for (const code of ['Enter', 'NumpadEnter', 'Space']) expect(pickerCommand(code)).toEqual({ kind: 'confirm' });
    for (const code of ['Escape', 'KeyT']) expect(pickerCommand(code)).toEqual({ kind: 'close' });
  });

  it('o resto não faz nada', () => {
    expect(pickerCommand('KeyQ')).toBeNull();
    expect(pickerCommand('ShiftLeft')).toBeNull();
  });
});

describe('moveSelection', () => {
  it('anda e dá a volta nas pontas', () => {
    expect(moveSelection(1, 1, 5)).toBe(2);
    expect(moveSelection(4, 1, 5)).toBe(0);
    expect(moveSelection(0, -1, 5)).toBe(4);
  });

  it('lista vazia fica em 0', () => {
    expect(moveSelection(0, 1, 0)).toBe(0);
  });
});

describe('StickStepper (navegar com o stick)', () => {
  it('dá um passo ao passar do limiar e espera o stick voltar ao centro', () => {
    const s = new StickStepper();
    expect(s.update(0.3)).toBe(0);
    expect(s.update(0.8)).toBe(1);
    expect(s.update(1)).toBe(0);
    expect(s.update(0.5)).toBe(0);
    expect(s.update(0.1)).toBe(0);
    expect(s.update(-0.7)).toBe(-1);
    expect(s.update(-0.9)).toBe(0);
  });

  it('não volta a disparar enquanto o stick oscila perto do limiar', () => {
    const s = new StickStepper();
    expect(s.update(0.65)).toBe(1);
    expect(s.update(0.55)).toBe(0);
    expect(s.update(0.65)).toBe(0);
  });
});

describe('levelLabel', () => {
  it('nomeia os três níveis', () => {
    expect([1, 2, 3].map((l) => levelLabel(l as 1 | 2 | 3))).toEqual(['Iniciante', 'Intermediário', 'Avançado']);
  });
});
