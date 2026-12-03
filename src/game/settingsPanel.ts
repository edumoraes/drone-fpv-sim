import { controllerLayout, controllerName, switchLabel, type ControllerLayout } from '../input/controllers';
import {
  detectMovedAxis,
  GAMEPAD_PRESETS,
  NO_AXIS,
  sticksFromPad,
  type ChannelName,
  type PadAction,
  type PresetName,
  type SwitchMap,
} from '../input/gamepad';
import { DEFAULT_PARAMS, hoverThrottleFor } from '../physics/drone';
import { maxRate } from '../physics/rates';
import { SCENARIOS } from '../world/scenarios';
import type { Settings } from './settings';

type Callbacks = {
  onChange: () => void;
  /** Cenário escolhido no painel (o jogo carrega e grava nas configurações quando ficar pronto). */
  onScenario: (id: string) => void;
  /** Controle que o jogo está usando (ou null). */
  getPad: () => Gamepad | null;
  onClose: () => void;
  onRestoreDefaults: () => void;
};

const CHANNELS: { key: ChannelName; label: string; hint: string }[] = [
  { key: 'throttle', label: 'Acelerador', hint: 'acelerador para CIMA' },
  { key: 'yaw', label: 'Yaw', hint: 'yaw para a DIREITA' },
  { key: 'pitch', label: 'Pitch', hint: 'pitch para FRENTE' },
  { key: 'roll', label: 'Roll', hint: 'roll para a DIREITA' },
];

/** Eixos que um canal pode usar: nenhum (fica no centro) ou um dos 16 primeiros do controle. */
const AXIS_OPTIONS: [string, string][] = [
  [String(NO_AXIS), 'Nenhum'],
  ...Array.from({ length: 16 }, (_, i): [string, string] => [String(i), `Eixo ${i}`]),
];

const ACTIONS: { key: 'arm' | PadAction; label: string }[] = [
  { key: 'arm', label: 'Armar' },
  { key: 'reset', label: 'Reiniciar' },
  { key: 'mode', label: 'Modo de voo' },
  { key: 'camera', label: 'Câmera' },
  { key: 'menu', label: 'Configurações' },
  { key: 'scenario', label: 'Trocar de cenário' },
];

const PRESET_OPTIONS: [PresetName | 'custom', string][] = [
  ['gamepad', 'Gamepad (Xbox e similares), Mode 2'],
  ['dualshock4', 'DualShock 4 (PS4), Mode 2'],
  ['dualshock4Raw', 'DualShock 4, layout bruto do Linux'],
  ['radio', 'Rádio RC USB (EdgeTX/OpenTX, AETR)'],
  ['custom', 'Personalizado'],
];

function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  e.append(...children);
  return e;
}

const LAYOUT_TEXT: Record<ControllerLayout, string> = {
  dualshock4: 'layout standard',
  dualshock4Raw: 'layout bruto do Linux',
  standard: 'layout standard',
  unknown: 'layout desconhecido',
};

/** Painel de configurações (Esc). Edita o objeto Settings em memória e avisa via onChange. */
export class SettingsPanel {
  readonly root: HTMLElement;
  isOpen = false;
  private body!: HTMLElement;
  private live: (() => void)[] = [];
  private detecting: { channel: ChannelName; baseline: number[]; until: number } | null = null;

  constructor(
    container: HTMLElement,
    private settings: Settings,
    private readonly cb: Callbacks,
  ) {
    this.root = h('div', { class: 'panel-backdrop' });
    this.root.style.display = 'none';
    container.appendChild(this.root);
    // Teclas digitadas nos campos não devem pilotar o drone; Esc fecha mesmo com o foco num campo.
    this.root.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.code === 'Escape') this.close();
    });
  }

  setSettings(s: Settings): void {
    this.settings = s;
    if (this.isOpen) this.render();
  }

  toggle(): void {
    if (this.isOpen) this.close();
    else this.show();
  }

  show(): void {
    this.isOpen = true;
    this.root.style.display = '';
    this.render();
  }

  close(): void {
    this.isOpen = false;
    this.detecting = null;
    (document.activeElement as HTMLElement | null)?.blur();
    this.root.style.display = 'none';
    this.cb.onClose();
  }

  /** Chamado a cada quadro com o painel aberto: barras ao vivo e detecção de eixo. */
  tick(now: number): void {
    if (!this.isOpen) return;
    this.live.forEach((fn) => fn());
    const d = this.detecting;
    if (!d) return;
    const pad = this.cb.getPad();
    const idx = pad ? detectMovedAxis(d.baseline, pad.axes, 0.5) : null;
    if (pad && idx !== null) {
      const map = this.settings.input.mapping[d.channel];
      map.axis = idx;
      map.invert = pad.axes[idx] - (d.baseline[idx] ?? 0) < 0;
      this.detecting = null;
      this.changed(true);
      this.render();
    } else if (now > d.until) {
      this.detecting = null;
      this.render();
    }
  }

  private changed(custom = false): void {
    if (custom) this.settings.input.preset = 'custom';
    this.cb.onChange();
  }

  private render(): void {
    const s = this.settings;
    this.live = [];
    const panel = h('div', { class: 'panel' });
    this.body = panel;
    this.root.replaceChildren(panel);

    const close = h('button', { class: 'btn primary' }, 'Voltar a voar (Esc)');
    close.onclick = () => this.close();
    panel.append(h('div', { class: 'panel-head' }, h('h2', {}, 'Configurações'), close));

    // --- Cenário ---
    const world = this.section('Cenário');
    world.append(
      this.row('Onde voar (T abre a lista)', this.select(SCENARIOS.map((sc): [string, string] => [sc.id, sc.name]), s.world.scenario, (v) => this.cb.onScenario(v))),
    );

    // --- Voo ---
    const flight = this.section('Voo');
    flight.append(
      this.row('Modo de voo', this.select([['acro', 'Acro (rate) — padrão FPV'], ['angle', 'Angle (auto-nivelado)']], s.flight.mode, (v) => {
        s.flight.mode = v;
        this.changed();
      })),
      this.row('Curva coordenada (o nariz segue a inclinação)', this.range(0, 1, 0.1, s.flight.coordinatedTurn, (v) => {
        s.flight.coordinatedTurn = v;
        this.changed();
      }, (v) => (v === 0 ? 'desligada' : `${Math.round(v * 100)}%`))),
      this.row('Crash em impactos fortes', this.checkbox(s.flight.crashes, (v) => {
        s.flight.crashes = v;
        this.changed();
      })),
      this.row('Empuxo/peso (TWR)', this.range(3, 12, 0.5, s.drone.thrustToWeight, (v) => {
        s.drone.thrustToWeight = v;
        this.changed();
      }, (v) => `${v.toFixed(1)}:1`)),
    );

    // --- Rates ---
    const rates = this.section('Rates (Betaflight)');
    const table = h('table', { class: 'grid' }, h('tr', {}, ...['Eixo', 'RC Rate', 'Super Rate', 'Expo', 'Máx'].map((t) => h('th', {}, t))));
    for (const axis of ['roll', 'pitch', 'yaw'] as const) {
      const p = s.flight.rates[axis];
      const max = h('td', { class: 'mono' });
      const updateMax = () => (max.textContent = `${Math.round(maxRate(p))}°/s`);
      updateMax();
      const num = (key: 'rcRate' | 'superRate' | 'expo', lo: number, hi: number) =>
        h('td', {}, this.number(p[key], lo, hi, 0.01, (v) => {
          p[key] = v;
          updateMax();
          this.changed();
        }));
      table.append(h('tr', {}, h('td', {}, axis.toUpperCase()), num('rcRate', 0.1, 2.55), num('superRate', 0, 0.95), num('expo', 0, 1), max));
    }
    rates.append(table);

    // --- Câmera ---
    const cam = this.section('Câmera');
    cam.append(
      this.row('Visão (C)', this.select([['fpv', 'FPV'], ['chase', 'Perseguição'], ['los', 'Linha de visada']], s.camera.view, (v) => {
        s.camera.view = v;
        this.changed();
      })),
      this.row('Ângulo da câmera FPV', this.range(0, 60, 1, s.camera.angleDeg, (v) => {
        s.camera.angleDeg = v;
        this.changed();
      }, (v) => `${v}°`)),
      this.row('FOV horizontal', this.range(70, 150, 1, s.camera.fovDeg, (v) => {
        s.camera.fovDeg = v;
        this.changed();
      }, (v) => `${v}°`)),
    );

    // --- Controle ---
    const ctl = this.section('Controle');
    const padInfo = h('div', { class: 'mono small' });
    this.live.push(() => {
      const pads = (navigator.getGamepads?.() ?? []).filter((p): p is Gamepad => !!p);
      const active = this.cb.getPad();
      const inUse = active ? `Em uso: ${controllerName(active)}, ${LAYOUT_TEXT[controllerLayout(active)]}\n` : '';
      const text = pads.length
        ? inUse + pads.map((p) => `#${p.index} ${p.id}\n  eixos: ${p.axes.map((v, i) => `${i}:${v.toFixed(2)}`).join(' ')}\n  botões: ${p.buttons.map((b, i) => (b.pressed ? i : null)).filter((i) => i !== null).join(',') || '-'}`).join('\n')
        : 'Nenhum controle detectado. Conecte o rádio/gamepad e aperte um botão ou mexa um stick.';
      if (padInfo.textContent !== text) padInfo.textContent = text;
    });
    ctl.append(
      this.row('Entrada', this.select([['auto', 'Automática (último usado)'], ['keyboard', 'Teclado'], ['gamepad', 'Rádio / gamepad']], s.input.source, (v) => {
        s.input.source = v;
        this.changed();
      })),
      padInfo,
      this.row('Predefinição', this.select(PRESET_OPTIONS, s.input.preset, (v) => {
        s.input.preset = v;
        if (v !== 'custom') s.input.mapping = structuredClone(GAMEPAD_PRESETS[v]);
        this.changed();
        this.render();
      })),
    );

    const chTable = h('table', { class: 'grid' }, h('tr', {}, ...['Canal', 'Eixo', 'Inverter', 'Valor', ''].map((t) => h('th', {}, t))));
    for (const ch of CHANNELS) {
      const map = s.input.mapping[ch.key];
      const bar = h('div', { class: ch.key === 'throttle' ? 'bar bar-throttle' : 'bar' }, h('div', { class: 'bar-fill' }));
      const fill = bar.firstElementChild as HTMLElement;
      this.live.push(() => {
        const pad = this.cb.getPad();
        const v = pad ? sticksFromPad(pad, s.input.mapping)[ch.key] : 0;
        if (ch.key === 'throttle') fill.style.width = `${v * 100}%`;
        else {
          fill.style.left = `${50 + Math.min(0, v) * 50}%`;
          fill.style.width = `${Math.abs(v) * 50}%`;
        }
      });
      const detect = h('button', { class: 'btn small' }, this.detecting?.channel === ch.key ? `Mova: ${ch.hint}…` : 'Detectar');
      detect.onclick = () => {
        const pad = this.cb.getPad();
        if (!pad) {
          detect.textContent = 'Sem controle';
          return;
        }
        this.detecting = { channel: ch.key, baseline: [...pad.axes], until: performance.now() + 6000 };
        detect.textContent = `Mova: ${ch.hint}…`;
      };
      chTable.append(
        h('tr', {},
          h('td', {}, ch.label),
          h('td', {}, this.select(AXIS_OPTIONS, String(map.axis), (v) => {
            map.axis = Number(v);
            this.changed(true);
          })),
          h('td', {}, this.checkbox(map.invert, (v) => {
            map.invert = v;
            this.changed(true);
          })),
          h('td', {}, bar),
          h('td', {}, detect),
        ),
      );
    }
    ctl.append(chTable);
    ctl.append(this.row('Zona morta (roll/pitch/yaw)', this.range(0, 0.2, 0.01, s.input.mapping.deadband, (v) => {
      s.input.mapping.deadband = v;
      this.changed(true);
    })));

    // Curvas: ajuste fino, não mudam qual eixo/botão faz o quê (por isso não viram "Personalizado").
    const curve = s.input.mapping.curve;
    const pct = (v: number) => `${Math.round(v * 100)}%`;
    const hover = hoverThrottleFor({ ...DEFAULT_PARAMS, thrustToWeight: s.drone.thrustToWeight });
    ctl.append(
      h('h4', {}, 'Curvas do controle (não afetam o teclado)'),
      this.row('Sensibilidade dos sticks (peso)', this.range(0.3, 1, 0.05, curve.weight, (v) => {
        curve.weight = v;
        this.changed();
      }, pct)),
      this.row('Suavização no centro (expo)', this.range(0, 0.9, 0.05, curve.expo, (v) => {
        curve.expo = v;
        this.changed();
      })),
      this.row(`Acelerador com o stick no meio (hover ≈ ${pct(hover)})`, this.range(0.1, 0.6, 0.01, curve.throttleMid, (v) => {
        curve.throttleMid = v;
        this.changed();
      }, pct)),
      this.row('Suavização do acelerador (expo)', this.range(0, 0.9, 0.05, curve.throttleExpo, (v) => {
        curve.throttleExpo = v;
        this.changed();
      })),
    );

    const actTable = h('table', { class: 'grid' }, h('tr', {}, ...['Ação', 'Tipo', 'Índice', 'No controle'].map((t) => h('th', {}, t))));
    for (const a of ACTIONS) {
      const sw: SwitchMap = s.input.mapping[a.key];
      const label = h('td', { class: 'mono' });
      this.live.push(() => {
        const pad = this.cb.getPad();
        const text = switchLabel(pad ? controllerLayout(pad) : 'unknown', sw) || '—';
        if (label.textContent !== text) label.textContent = text;
      });
      actTable.append(
        h('tr', {},
          h('td', {}, a.label),
          h('td', {}, this.select([['none', 'Nenhum'], ['button', 'Botão'], ['axis', a.key === 'arm' ? 'Chave (eixo, arma enquanto ligada)' : 'Chave (eixo)']], sw.kind, (v) => {
            sw.kind = v;
            this.changed(true);
          })),
          h('td', {}, this.number(sw.index, 0, 31, 1, (v) => {
            sw.index = v;
            this.changed(true);
          })),
          label,
        ),
      );
    }
    ctl.append(actTable);
    ctl.append(this.row('Sensibilidade do teclado', this.range(0.3, 1, 0.05, s.input.keyboardSensitivity, (v) => {
      s.input.keyboardSensitivity = v;
      this.changed();
    })));

    // --- HUD ---
    const hud = this.section('HUD');
    hud.append(this.row('Mostrar sticks na tela', this.checkbox(s.hud.showSticks, (v) => {
      s.hud.showSticks = v;
      this.changed();
    })));

    const restore = h('button', { class: 'btn' }, 'Restaurar padrões');
    restore.onclick = () => this.cb.onRestoreDefaults();
    panel.append(h('div', { class: 'panel-foot' }, restore));
  }

  private section(title: string): HTMLElement {
    const sec = h('section', {}, h('h3', {}, title));
    this.body.append(sec);
    return sec;
  }

  private row(label: string, control: HTMLElement): HTMLElement {
    return h('label', { class: 'row' }, h('span', {}, label), control);
  }

  private select<T extends string>(options: [T, string][], value: T, onChange: (v: T) => void): HTMLSelectElement {
    const sel = h('select', {}, ...options.map(([v, label]) => h('option', { value: v }, label)));
    sel.value = value;
    sel.onchange = () => onChange(sel.value as T);
    return sel;
  }

  private checkbox(value: boolean, onChange: (v: boolean) => void): HTMLInputElement {
    const c = h('input', { type: 'checkbox' });
    c.checked = value;
    c.onchange = () => onChange(c.checked);
    return c;
  }

  private number(value: number, min: number, max: number, step: number, onChange: (v: number) => void): HTMLInputElement {
    const n = h('input', { type: 'number', min: String(min), max: String(max), step: String(step) });
    n.value = String(value);
    n.onchange = () => {
      const v = Math.min(max, Math.max(min, Number(n.value)));
      if (Number.isFinite(v)) onChange(v);
      n.value = String(v);
    };
    return n;
  }

  private range(min: number, max: number, step: number, value: number, onInput: (v: number) => void, format = (v: number) => v.toFixed(2)): HTMLElement {
    const r = h('input', { type: 'range', min: String(min), max: String(max), step: String(step) });
    r.value = String(value);
    const out = h('span', { class: 'mono value' }, format(value));
    r.oninput = () => {
      out.textContent = format(Number(r.value));
      onInput(Number(r.value));
    };
    return h('span', { class: 'range' }, r, out);
  }
}
