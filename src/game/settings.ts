import { GAMEPAD_PRESETS, type GamepadMapping, type PresetName, type StickCurve } from '../input/gamepad';
import { DEFAULT_FLIGHT, DEFAULT_PARAMS, type FlightSettings } from '../physics/drone';

export type CameraView = 'fpv' | 'chase' | 'los';
export type InputSource = 'auto' | 'keyboard' | 'gamepad';

export interface Settings {
  /** Versão do formato salvo: configurações mais antigas passam pelas migrações que faltam. */
  version: number;
  flight: FlightSettings;
  drone: { thrustToWeight: number };
  camera: { view: CameraView; angleDeg: number; fovDeg: number };
  input: {
    source: InputSource;
    preset: PresetName | 'custom';
    mapping: GamepadMapping;
    keyboardSensitivity: number;
  };
  hud: { showSticks: boolean };
  /** Cenário escolhido por último. */
  world: { scenario: string };
}

/** Curva padrão do gamepad até a versão 1: o peso 85% limitava o flip a 420°/s. */
const GAMEPAD_CURVE_V1: StickCurve = { weight: 0.85, expo: 0.45, throttleMid: 0.23, throttleExpo: 0.4 };

const sameCurve = (a: StickCurve, b: StickCurve) =>
  a.weight === b.weight && a.expo === b.expo && a.throttleMid === b.throttleMid && a.throttleExpo === b.throttleExpo;

/**
 * MIGRATIONS[i] leva configurações salvas da versão i + 1 para a i + 2. Um valor salvo que era o padrão
 * antigo só está lá porque era o padrão (o jogo salva tudo ao abrir), então vira o padrão novo.
 */
const MIGRATIONS: ((s: Settings) => void)[] = [
  // 1 → 2: curva do gamepad com o stick todo chegando à rate máxima. Uma curva ajustada pelo jogador fica.
  (s) => {
    const { preset, mapping } = s.input;
    if (preset !== 'custom' && preset in GAMEPAD_PRESETS && sameCurve(mapping.curve, GAMEPAD_CURVE_V1)) {
      mapping.curve = { ...GAMEPAD_PRESETS[preset].curve };
    }
  },
  // 2 → 3: câmera FPV de 25° para 30°: o drone voa mais deitado e o acelerador empurra mais para a frente.
  (s) => {
    if (s.camera.angleDeg === 25) s.camera.angleDeg = 30;
  },
  // 3 → 4: no gamepad o stick esquerdo só acelera (sem yaw). O rádio e o mapeamento personalizado ficam.
  (s) => {
    const { preset, mapping } = s.input;
    if (preset === 'gamepad' || preset === 'dualshock4' || preset === 'dualshock4Raw') {
      mapping.yaw = { ...GAMEPAD_PRESETS[preset].yaw };
    }
  },
];

export const SETTINGS_VERSION = MIGRATIONS.length + 1;

/** Cenário de quem abre o jogo pela primeira vez. */
export const DEFAULT_SCENARIO = 'treino';

export const DEFAULT_SETTINGS: Settings = {
  version: SETTINGS_VERSION,
  flight: DEFAULT_FLIGHT,
  drone: { thrustToWeight: DEFAULT_PARAMS.thrustToWeight },
  camera: { view: 'fpv', angleDeg: 30, fovDeg: 115 },
  input: { source: 'auto', preset: 'gamepad', mapping: GAMEPAD_PRESETS.gamepad, keyboardSensitivity: 0.8 },
  hud: { showSticks: true },
  world: { scenario: DEFAULT_SCENARIO },
};

export const STORAGE_KEY = 'drone-fpv-sim:settings';

const isPlainObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Copia os padrões, aproveitando só os valores salvos que existem nos padrões e têm o mesmo tipo. */
function mergeWithDefaults<T>(defaults: T, saved: unknown): T {
  if (isPlainObject(defaults)) {
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(defaults)) {
      out[key] = mergeWithDefaults(value, isPlainObject(saved) ? saved[key] : undefined);
    }
    return out as T;
  }
  return (typeof saved === typeof defaults ? saved : defaults) as T;
}

export function loadSettings(raw: string | null): Settings {
  let saved: unknown;
  try {
    saved = raw ? JSON.parse(raw) : undefined;
  } catch {
    saved = undefined;
  }
  const settings = mergeWithDefaults(DEFAULT_SETTINGS, saved);

  // O que falta num mapeamento salvo vem da predefinição dele (ex.: o rádio continua com curva linear).
  const { preset } = settings.input;
  if (preset !== 'custom' && preset in GAMEPAD_PRESETS) {
    const input = isPlainObject(saved) ? saved.input : undefined;
    settings.input.mapping = mergeWithDefaults(GAMEPAD_PRESETS[preset], isPlainObject(input) ? input.mapping : undefined);
  }

  // Sem versão salva = versão 1 (de antes das migrações); sem nada salvo, já são os padrões atuais.
  const version = isPlainObject(saved) ? saved.version : SETTINGS_VERSION;
  const savedVersion = typeof version === 'number' && Number.isFinite(version) ? Math.max(1, Math.floor(version)) : 1;
  for (let v = savedVersion; v < SETTINGS_VERSION; v++) MIGRATIONS[v - 1](settings);
  settings.version = SETTINGS_VERSION;
  return settings;
}

export function serializeSettings(s: Settings): string {
  return JSON.stringify(s);
}
