import type { PresetName, SwitchMap } from './gamepad';

/**
 * Layout de botões/eixos do controle:
 * - dualshock4: DS4 no layout "standard" (Chrome/Chromium, Firefox com remapeamento);
 * - dualshock4Raw: DS4 com a ordem bruta do kernel Linux (navegador sem remapeamento);
 * - standard: outro controle no layout padrão (Xbox e similares);
 * - unknown: qualquer outra coisa (rádios RC, joysticks).
 */
export type ControllerLayout = 'dualshock4' | 'dualshock4Raw' | 'standard' | 'unknown';

/** O que o navegador informa sobre o controle (Gamepad.id / Gamepad.mapping). */
export interface PadIdentity {
  id: string;
  mapping: string;
}

/** Vendor da Sony (054c) + produtos do DS4 v1 (05c4), v2 (09cc) e do adaptador USB sem fio (0ba0). */
const DS4_ID = /054c\D+(05c4|09cc|0ba0)|dualshock/i;

const BUTTON_LABELS: Record<ControllerLayout, readonly string[]> = {
  dualshock4: ['✕', '○', '□', '△', 'L1', 'R1', 'L2', 'R2', 'Share', 'Options', 'L3', 'R3', '↑', '↓', '←', '→', 'PS', 'Touchpad'],
  dualshock4Raw: ['✕', '○', '△', '□', 'L1', 'R1', 'L2', 'R2', 'Share', 'Options', 'PS', 'L3', 'R3'],
  standard: ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'Back', 'Start', 'LS', 'RS', '↑', '↓', '←', '→', 'Guide'],
  unknown: [],
};

const PRESET_FOR_LAYOUT: Record<ControllerLayout, PresetName | null> = {
  dualshock4: 'dualshock4',
  dualshock4Raw: 'dualshock4Raw',
  standard: 'gamepad',
  unknown: null,
};

const isDualShock4 = (pad: PadIdentity) => DS4_ID.test(pad.id);

export function controllerLayout(pad: PadIdentity): ControllerLayout {
  const standard = pad.mapping === 'standard';
  if (isDualShock4(pad)) return standard ? 'dualshock4' : 'dualshock4Raw';
  return standard ? 'standard' : 'unknown';
}

/** Nome curto para mostrar na tela. */
export function controllerName(pad: PadIdentity): string {
  if (isDualShock4(pad)) return 'DualShock 4';
  const name = pad.id
    .replace(/\s*\(.*$/, '') // Chrome: "Nome (STANDARD GAMEPAD Vendor: ...)"
    .replace(/^[0-9a-f]{4}-[0-9a-f]{4}-/i, '') // Firefox: "vvvv-pppp-Nome"
    .trim();
  return name || 'Controle';
}

export function buttonLabel(layout: ControllerLayout, index: number): string {
  return BUTTON_LABELS[layout][index] ?? `botão ${index}`;
}

/** Como o jogador aciona uma ação: nome do botão, chave num eixo, ou vazio se não há atalho. */
export function switchLabel(layout: ControllerLayout, s: SwitchMap): string {
  if (s.kind === 'button') return buttonLabel(layout, s.index);
  if (s.kind === 'axis') return `chave (eixo ${s.index})`;
  return '';
}

/** Predefinição a aplicar quando um controle novo aparece. Nunca sobrescreve um mapeamento personalizado. */
export function presetForNewPad(pad: PadIdentity, current: PresetName | 'custom'): PresetName | null {
  if (current === 'custom') return null;
  const preset = PRESET_FOR_LAYOUT[controllerLayout(pad)];
  return preset && preset !== current ? preset : null;
}

interface PadLike {
  index: number;
  axes: readonly number[];
  buttons: readonly unknown[];
}

/**
 * Escolhe o controle ativo: o preferido (último em que se apertou um botão) ou o primeiro válido.
 * Ignora pseudo-controles sem botões, como o "Motion Sensors" que o DS4 cria no Linux.
 */
export function pickPad<T extends PadLike>(pads: readonly (T | null)[], preferredIndex: number | null): T | null {
  const usable = pads.filter((p): p is T => !!p && p.buttons.length > 0 && p.axes.length >= 2);
  return usable.find((p) => p.index === preferredIndex) ?? usable[0] ?? null;
}
