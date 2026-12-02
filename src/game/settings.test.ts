import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, loadSettings, serializeSettings } from './settings';

describe('loadSettings', () => {
  it('sem nada salvo, usa os padrões', () => {
    expect(loadSettings(null)).toEqual(DEFAULT_SETTINGS);
  });

  it('retorna uma cópia: mexer nela não altera os padrões', () => {
    const s = loadSettings(null);
    s.camera.angleDeg = 99;
    s.flight.rates.roll.rcRate = 9;
    expect(DEFAULT_SETTINGS.camera.angleDeg).not.toBe(99);
    expect(DEFAULT_SETTINGS.flight.rates.roll.rcRate).not.toBe(9);
  });

  it('JSON inválido cai nos padrões', () => {
    expect(loadSettings('{nope')).toEqual(DEFAULT_SETTINGS);
  });

  it('mescla configurações parciais com os padrões', () => {
    const s = loadSettings(JSON.stringify({ camera: { angleDeg: 40 }, flight: { rates: { yaw: { expo: 0.3 } } } }));
    expect(s.camera.angleDeg).toBe(40);
    expect(s.camera.fovDeg).toBe(DEFAULT_SETTINGS.camera.fovDeg);
    expect(s.flight.rates.yaw.expo).toBe(0.3);
    expect(s.flight.rates.yaw.rcRate).toBe(DEFAULT_SETTINGS.flight.rates.yaw.rcRate);
  });

  it('ignora valores com tipo errado e chaves desconhecidas', () => {
    const s = loadSettings(JSON.stringify({ camera: { angleDeg: 'abc' }, bogus: 1 }));
    expect(s.camera.angleDeg).toBe(DEFAULT_SETTINGS.camera.angleDeg);
    expect('bogus' in s).toBe(false);
  });

  it('faz ida e volta pela serialização', () => {
    const s = loadSettings(null);
    s.flight.mode = 'angle';
    s.input.mapping.roll.invert = true;
    expect(loadSettings(serializeSettings(s))).toEqual(s);
  });
});
