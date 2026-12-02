import { describe, expect, it } from 'vitest';
import { betaflightRate, maxRate, type RateProfile } from './rates';

const DEFAULT: RateProfile = { rcRate: 1.0, superRate: 0.7, expo: 0 };

describe('betaflightRate', () => {
  it('retorna zero com o stick centralizado', () => {
    expect(betaflightRate(0, DEFAULT)).toBe(0);
  });

  it('com rates padrão do Betaflight atinge ~667 graus/s no stick cheio', () => {
    expect(betaflightRate(1, DEFAULT)).toBeCloseTo(200 / 0.3, 1);
  });

  it('é simétrica (função ímpar)', () => {
    for (const s of [0.1, 0.35, 0.8, 1]) {
      expect(betaflightRate(-s, DEFAULT)).toBeCloseTo(-betaflightRate(s, DEFAULT), 6);
    }
  });

  it('expo reduz a sensibilidade no meio do stick sem mudar o máximo', () => {
    const withExpo = { ...DEFAULT, expo: 0.5 };
    expect(betaflightRate(0.5, withExpo)).toBeLessThan(betaflightRate(0.5, DEFAULT));
    expect(betaflightRate(1, withExpo)).toBeCloseTo(betaflightRate(1, DEFAULT), 6);
  });

  it('aplica o boost do Betaflight para rcRate acima de 2', () => {
    const p = { rcRate: 2.5, superRate: 0, expo: 0 };
    expect(betaflightRate(1, p)).toBeCloseTo(200 * (2.5 + 0.5 * 14.54), 3);
  });

  it('limita o fator de super rate para não dividir por zero', () => {
    const p = { rcRate: 1, superRate: 1, expo: 0 };
    expect(Number.isFinite(betaflightRate(1, p))).toBe(true);
    expect(betaflightRate(1, p)).toBeCloseTo(200 / 0.01, 3);
  });

  it('satura entradas fora de [-1, 1]', () => {
    expect(betaflightRate(1.5, DEFAULT)).toBeCloseTo(betaflightRate(1, DEFAULT), 6);
  });
});

describe('maxRate', () => {
  it('é a rate com o stick cheio', () => {
    expect(maxRate(DEFAULT)).toBeCloseTo(betaflightRate(1, DEFAULT), 6);
  });
});
