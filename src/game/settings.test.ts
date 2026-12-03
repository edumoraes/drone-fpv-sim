import { describe, expect, it } from 'vitest';
import { GAMEPAD_PRESETS } from '../input/gamepad';
import { DEFAULT_SETTINGS, loadSettings, serializeSettings, SETTINGS_VERSION } from './settings';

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

  it('configurações salvas antes do botão de menu existir ganham o padrão', () => {
    const old = JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
    delete old.input.mapping.menu;
    expect(loadSettings(JSON.stringify(old)).input.mapping.menu).toEqual(DEFAULT_SETTINGS.input.mapping.menu);
  });

  it('configurações salvas antes do botão de cenário existir ganham o da predefinição', () => {
    const old = JSON.parse(JSON.stringify({ ...DEFAULT_SETTINGS, input: { ...DEFAULT_SETTINGS.input, preset: 'dualshock4', mapping: GAMEPAD_PRESETS.dualshock4 } }));
    delete old.input.mapping.scenario;
    expect(loadSettings(JSON.stringify(old)).input.mapping.scenario).toEqual(GAMEPAD_PRESETS.dualshock4.scenario);
  });

  it('mapeamento salvo sem curva ganha a curva da própria predefinição', () => {
    const radio = JSON.parse(JSON.stringify({ input: { preset: 'radio', mapping: GAMEPAD_PRESETS.radio } }));
    delete radio.input.mapping.curve;
    expect(loadSettings(JSON.stringify(radio)).input.mapping.curve).toEqual(GAMEPAD_PRESETS.radio.curve);

    const ds4 = JSON.parse(JSON.stringify({ input: { preset: 'dualshock4', mapping: GAMEPAD_PRESETS.dualshock4 } }));
    delete ds4.input.mapping.curve;
    expect(loadSettings(JSON.stringify(ds4)).input.mapping.curve).toEqual(GAMEPAD_PRESETS.dualshock4.curve);
  });

  it('mapeamento personalizado sem curva usa a curva padrão', () => {
    const custom = JSON.parse(JSON.stringify({ input: { preset: 'custom', mapping: GAMEPAD_PRESETS.radio } }));
    delete custom.input.mapping.curve;
    expect(loadSettings(JSON.stringify(custom)).input.mapping.curve).toEqual(DEFAULT_SETTINGS.input.mapping.curve);
  });

  it('a curva padrão antiga do gamepad (peso 85%, que limitava o flip) salva vira a curva nova', () => {
    const oldCurve = { weight: 0.85, expo: 0.45, throttleMid: 0.23, throttleExpo: 0.4 };
    for (const preset of ['gamepad', 'dualshock4', 'dualshock4Raw'] as const) {
      const saved = { input: { preset, mapping: { ...GAMEPAD_PRESETS[preset], curve: oldCurve } } };
      expect(loadSettings(JSON.stringify(saved)).input.mapping.curve).toEqual(GAMEPAD_PRESETS[preset].curve);
    }
  });

  it('configurações salvas sem versão (de antes das migrações) passam para a versão atual', () => {
    expect(loadSettings(JSON.stringify({ camera: { angleDeg: 40 } })).version).toBe(SETTINGS_VERSION);
  });

  it('câmera FPV padrão a 30°, no meio das faixas de freestyle (20–35° e 30–45°)', () => {
    expect(DEFAULT_SETTINGS.camera.angleDeg).toBe(30);
  });

  it('a câmera salva no padrão antigo (25°) passa para 30°; outro ângulo escolhido fica', () => {
    expect(loadSettings(JSON.stringify({ version: 2, camera: { angleDeg: 25 } })).camera.angleDeg).toBe(30);
    expect(loadSettings(JSON.stringify({ version: 2, camera: { angleDeg: 40 } })).camera.angleDeg).toBe(40);
    expect(loadSettings(JSON.stringify({ version: SETTINGS_VERSION, camera: { angleDeg: 25 } })).camera.angleDeg).toBe(25);
  });

  it('gamepad e DualShock 4 salvos com yaw no stick esquerdo passam a ter só o acelerador nele', () => {
    for (const preset of ['gamepad', 'dualshock4', 'dualshock4Raw'] as const) {
      const mapping = { ...GAMEPAD_PRESETS[preset], yaw: { axis: 0, invert: false } };
      const s = loadSettings(JSON.stringify({ version: 3, input: { preset, mapping } }));
      expect(s.input.mapping.yaw).toEqual(GAMEPAD_PRESETS[preset].yaw);
    }
  });

  it('rádio RC e mapeamento personalizado continuam com o yaw salvo', () => {
    const radio = loadSettings(JSON.stringify({ version: 3, input: { preset: 'radio', mapping: GAMEPAD_PRESETS.radio } }));
    expect(radio.input.mapping.yaw).toEqual({ axis: 3, invert: false });
    const mapping = { ...GAMEPAD_PRESETS.gamepad, yaw: { axis: 0, invert: false } };
    const custom = loadSettings(JSON.stringify({ version: 3, input: { preset: 'custom', mapping } }));
    expect(custom.input.mapping.yaw).toEqual({ axis: 0, invert: false });
  });

  it('versão salva inválida não quebra o carregamento', () => {
    for (const version of [0, -3, 1.5, 999]) {
      expect(loadSettings(JSON.stringify({ version, camera: { fovDeg: 100 } })).camera.fovDeg).toBe(100);
    }
  });

  it('as migrações rodam uma vez só: a curva antiga escolhida de novo pelo jogador fica', () => {
    const oldCurve = { weight: 0.85, expo: 0.45, throttleMid: 0.23, throttleExpo: 0.4 };
    const saved = { version: SETTINGS_VERSION, input: { preset: 'dualshock4', mapping: { ...GAMEPAD_PRESETS.dualshock4, curve: oldCurve } } };
    expect(loadSettings(JSON.stringify(saved)).input.mapping.curve).toEqual(oldCurve);
  });

  it('uma curva ajustada pelo jogador é mantida', () => {
    const mine = { weight: 0.85, expo: 0.6, throttleMid: 0.23, throttleExpo: 0.4 };
    const saved = { input: { preset: 'dualshock4', mapping: { ...GAMEPAD_PRESETS.dualshock4, curve: mine } } };
    expect(loadSettings(JSON.stringify(saved)).input.mapping.curve).toEqual(mine);
  });

  it('mantém a predefinição do DualShock 4 salva', () => {
    const s = loadSettings(JSON.stringify({ input: { preset: 'dualshock4' } }));
    expect(s.input.preset).toBe('dualshock4');
  });

  it('faz ida e volta pela serialização', () => {
    const s = loadSettings(null);
    s.flight.mode = 'angle';
    s.input.mapping.roll.invert = true;
    expect(loadSettings(serializeSettings(s))).toEqual(s);
  });
});
