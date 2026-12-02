import { GAMEPAD_PRESETS, OUTDATED_GAMEPAD_CURVES, type GamepadMapping, type PresetName, type StickCurve } from '../input/gamepad';
import { DEFAULT_FLIGHT, DEFAULT_PARAMS, type FlightSettings } from '../physics/drone';

export type CameraView = 'fpv' | 'chase' | 'los';
export type InputSource = 'auto' | 'keyboard' | 'gamepad';

export interface Settings {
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
}

export const DEFAULT_SETTINGS: Settings = {
  flight: DEFAULT_FLIGHT,
  drone: { thrustToWeight: DEFAULT_PARAMS.thrustToWeight },
  camera: { view: 'fpv', angleDeg: 25, fovDeg: 115 },
  input: { source: 'auto', preset: 'gamepad', mapping: GAMEPAD_PRESETS.gamepad, keyboardSensitivity: 0.8 },
  hud: { showSticks: true },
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
    // Uma curva padrão antiga salva só está lá porque era o padrão: troca pela atual. Ajustes do jogador ficam.
    if (OUTDATED_GAMEPAD_CURVES.some((c) => sameCurve(c, settings.input.mapping.curve))) {
      settings.input.mapping.curve = { ...GAMEPAD_PRESETS[preset].curve };
    }
  }
  return settings;
}

const sameCurve = (a: StickCurve, b: StickCurve) =>
  a.weight === b.weight && a.expo === b.expo && a.throttleMid === b.throttleMid && a.throttleExpo === b.throttleExpo;

export function serializeSettings(s: Settings): string {
  return JSON.stringify(s);
}
