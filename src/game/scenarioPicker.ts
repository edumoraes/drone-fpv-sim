import type { Scenario } from '../world/scenario';
import { formatLap, type LapRecords } from './records';

export type ScenarioInfo = Pick<Scenario, 'id' | 'name' | 'summary' | 'trains' | 'level'>;

export type PickerCommand = { kind: 'move'; delta: number } | { kind: 'pick'; index: number } | { kind: 'confirm' } | { kind: 'close' };

const MOVES: Record<string, number> = { ArrowDown: 1, ArrowRight: 1, KeyS: 1, KeyD: 1, ArrowUp: -1, ArrowLeft: -1, KeyW: -1, KeyA: -1 };

/** O que uma tecla faz com a escolha de cenário aberta (null: nada). */
export function pickerCommand(code: string): PickerCommand | null {
  if (code in MOVES) return { kind: 'move', delta: MOVES[code] };
  const digit = /^(?:Digit|Numpad)([1-9])$/.exec(code);
  if (digit) return { kind: 'pick', index: Number(digit[1]) - 1 };
  if (code === 'Enter' || code === 'NumpadEnter' || code === 'Space') return { kind: 'confirm' };
  if (code === 'Escape' || code === 'KeyT') return { kind: 'close' };
  return null;
}

/** Anda `delta` itens numa lista de `count`, dando a volta nas pontas. */
export function moveSelection(index: number, delta: number, count: number): number {
  if (count <= 0) return 0;
  return (((index + delta) % count) + count) % count;
}

/**
 * Transforma um stick em passos de menu: um passo quando ele passa de 0,6 para um lado, e o próximo só depois
 * de voltar para perto do centro (abaixo de 0,3), para não disparar com o stick oscilando no limiar.
 */
export class StickStepper {
  private armed = true;

  update(value: number): -1 | 0 | 1 {
    if (Math.abs(value) < 0.3) this.armed = true;
    if (!this.armed || Math.abs(value) < 0.6) return 0;
    this.armed = false;
    return value > 0 ? 1 : -1;
  }
}

const LEVELS = ['Iniciante', 'Intermediário', 'Avançado'] as const;

export function levelLabel(level: Scenario['level']): string {
  return LEVELS[level - 1];
}

type Callbacks = {
  /** Cenário escolhido (pode ser o mesmo que já está carregado). */
  onPick: (id: string) => void;
};

function h<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  e.append(...children);
  return e;
}

/** Escolha de cenário: abre no começo e com T durante o voo. Teclado, mouse e (pelo jogo) gamepad. */
export class ScenarioPicker {
  isOpen = false;
  private index = 0;
  private readonly root: HTMLElement;
  private readonly list: HTMLOListElement;

  constructor(
    container: HTMLElement,
    private readonly scenarios: readonly ScenarioInfo[],
    private readonly cb: Callbacks,
  ) {
    this.list = h('ol', 'picker-list');
    const n = Math.min(9, scenarios.length);
    const foot = h('p', 'picker-foot');
    foot.innerHTML =
      `<kbd>↑</kbd> <kbd>↓</kbd> escolhe · <kbd>Enter</kbd> voa · <kbd>1</kbd>–<kbd>${n}</kbd> direto · ` +
      `<kbd>Esc</kbd> fecha · <kbd>H</kbd> comandos · durante o voo, <kbd>T</kbd> volta aqui<br>` +
      `No controle: stick ou direcional escolhe, <kbd>A</kbd>/<kbd>✕</kbd> voa, <kbd>B</kbd>/<kbd>○</kbd> fecha, <kbd>Back</kbd>/<kbd>Share</kbd> volta aqui`;
    const head = h('div', 'picker-head', h('h1', '', 'FPV Bando'), h('p', '', 'Escolha onde voar'));
    this.root = h('div', 'picker-backdrop', h('div', 'picker', head, this.list, foot));
    this.root.style.display = 'none';
    container.appendChild(this.root);
  }

  open(currentId: string, records: LapRecords): void {
    this.isOpen = true;
    this.index = Math.max(0, this.scenarios.findIndex((s) => s.id === currentId));
    this.render(currentId, records);
    this.root.style.display = '';
  }

  close(): void {
    this.isOpen = false;
    this.root.style.display = 'none';
  }

  command(cmd: PickerCommand): void {
    if (cmd.kind === 'move') this.select(moveSelection(this.index, cmd.delta, this.scenarios.length));
    else if (cmd.kind === 'pick') {
      if (cmd.index < this.scenarios.length) this.confirm(cmd.index);
    } else if (cmd.kind === 'confirm') this.confirm(this.index);
    else this.close();
  }

  private confirm(index: number): void {
    this.close();
    this.cb.onPick(this.scenarios[index].id);
  }

  private select(index: number): void {
    this.index = index;
    [...this.list.children].forEach((li, i) => li.classList.toggle('selected', i === index));
    this.list.children[index]?.scrollIntoView({ block: 'nearest' });
  }

  private render(currentId: string, records: LapRecords): void {
    this.list.replaceChildren(
      ...this.scenarios.map((s, i) => {
        const title = h('div', 'picker-title', h('b', '', s.name), h('span', `picker-level l${s.level}`, levelLabel(s.level)));
        if (s.id === currentId) title.append(h('span', 'picker-current', 'atual'));
        const best = records[s.id];
        const li = h(
          'li',
          '',
          h('span', 'picker-num', i < 9 ? String(i + 1) : ''),
          h('div', 'picker-body', title, h('p', '', s.summary), h('p', 'picker-trains', `Treina: ${s.trains}`)),
          h('span', 'picker-best', best === undefined ? 'sem volta' : `recorde\n${formatLap(best)}`),
        );
        li.onpointerenter = () => this.select(i);
        li.onclick = () => this.confirm(i);
        return li;
      }),
    );
    this.select(this.index);
  }
}
