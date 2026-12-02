import { describe, expect, it } from 'vitest';
import { buttonLabel, controllerLayout, controllerName, pickPad, presetForNewPad, switchLabel } from './controllers';

// IDs como os navegadores reportam.
const DS4_CHROME = { id: 'Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)', mapping: 'standard' };
const DS4_V1_CHROME = { id: 'Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 05c4)', mapping: 'standard' };
const DS4_RAW = { id: '054c-05c4-Sony Computer Entertainment Wireless Controller', mapping: '' };
const DUALSENSE = { id: 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)', mapping: 'standard' };
const XBOX = { id: 'Xbox 360 Controller (XInput STANDARD GAMEPAD)', mapping: 'standard' };
const XBOX_FIREFOX = { id: '045e-028e-Microsoft X-Box 360 pad', mapping: 'standard' };
const RADIO = { id: 'OpenTX Radiomaster TX16S Joystick (Vendor: 1209 Product: 4f54)', mapping: '' };

describe('controllerLayout', () => {
  it('reconhece o DualShock 4 (v1 e v2) no layout standard', () => {
    expect(controllerLayout(DS4_CHROME)).toBe('dualshock4');
    expect(controllerLayout(DS4_V1_CHROME)).toBe('dualshock4');
  });

  it('reconhece o DualShock 4 sem remapeamento (layout bruto)', () => {
    expect(controllerLayout(DS4_RAW)).toBe('dualshock4Raw');
  });

  it('não confunde o DualSense (PS5) com o DualShock 4', () => {
    expect(controllerLayout(DUALSENSE)).toBe('standard');
  });

  it('outros controles: standard ou desconhecido', () => {
    expect(controllerLayout(XBOX)).toBe('standard');
    expect(controllerLayout(RADIO)).toBe('unknown');
  });
});

describe('controllerName', () => {
  it('nomeia o DualShock 4', () => {
    expect(controllerName(DS4_CHROME)).toBe('DualShock 4');
    expect(controllerName(DS4_RAW)).toBe('DualShock 4');
  });

  it('limpa os IDs do Chrome e do Firefox', () => {
    expect(controllerName(XBOX)).toBe('Xbox 360 Controller');
    expect(controllerName(XBOX_FIREFOX)).toBe('Microsoft X-Box 360 pad');
  });
});

describe('buttonLabel / switchLabel', () => {
  it('usa os símbolos do PlayStation no DualShock 4', () => {
    expect([0, 1, 2, 3, 9].map((i) => buttonLabel('dualshock4', i))).toEqual(['✕', '○', '□', '△', 'Options']);
  });

  it('no layout bruto △ e □ vêm trocados de posição', () => {
    expect([2, 3, 10].map((i) => buttonLabel('dualshock4Raw', i))).toEqual(['△', '□', 'PS']);
  });

  it('usa os nomes do Xbox no layout standard genérico', () => {
    expect([0, 3, 9].map((i) => buttonLabel('standard', i))).toEqual(['A', 'Y', 'Start']);
  });

  it('botão sem nome conhecido vira o número', () => {
    expect(buttonLabel('unknown', 5)).toBe('botão 5');
    expect(buttonLabel('dualshock4', 40)).toBe('botão 40');
  });

  it('descreve chaves em eixo e ações sem atalho', () => {
    expect(switchLabel('unknown', { kind: 'axis', index: 4 })).toBe('chave (eixo 4)');
    expect(switchLabel('dualshock4', { kind: 'button', index: 0 })).toBe('✕');
    expect(switchLabel('dualshock4', { kind: 'none', index: 0 })).toBe('');
  });
});

describe('presetForNewPad', () => {
  it('troca para a predefinição do DualShock 4 quando ele aparece', () => {
    expect(presetForNewPad(DS4_CHROME, 'gamepad')).toBe('dualshock4');
    expect(presetForNewPad(DS4_RAW, 'radio')).toBe('dualshock4Raw');
  });

  it('não faz nada se a predefinição já é a certa', () => {
    expect(presetForNewPad(DS4_CHROME, 'dualshock4')).toBeNull();
  });

  it('nunca sobrescreve um mapeamento personalizado', () => {
    expect(presetForNewPad(DS4_CHROME, 'custom')).toBeNull();
  });

  it('volta ao gamepad genérico com um controle standard', () => {
    expect(presetForNewPad(XBOX, 'dualshock4')).toBe('gamepad');
  });

  it('não mexe em controles desconhecidos (ex.: rádio)', () => {
    expect(presetForNewPad(RADIO, 'radio')).toBeNull();
  });
});

describe('pickPad', () => {
  const pad = (index: number, buttons: number, axes = 4) => ({
    index,
    axes: new Array(axes).fill(0),
    buttons: Array.from({ length: buttons }, () => ({ pressed: false, value: 0 })),
  });
  const motionSensors = pad(0, 0, 6);
  const ds4 = pad(1, 18);
  const other = pad(2, 17);

  it('ignora slots vazios e pseudo-controles sem botões (ex.: "Motion Sensors" do DS4)', () => {
    expect(pickPad([null, motionSensors, ds4], null)).toBe(ds4);
  });

  it('prefere o controle usado por último', () => {
    expect(pickPad([ds4, other], 2)).toBe(other);
  });

  it('se o preferido sumiu, usa o primeiro válido', () => {
    expect(pickPad([ds4, other], 3)).toBe(ds4);
  });

  it('sem controles, retorna null', () => {
    expect(pickPad([null, motionSensors], null)).toBeNull();
  });
});
