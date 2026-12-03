import { Euler, Quaternion, Vector3 } from 'three';

/** Abertura de um gate do circuito: um retângulo que o drone tem de atravessar num sentido. */
export interface Gate {
  /** Centro da abertura (m). */
  position: [number, number, number];
  /** Rumo da passagem (rad, em torno de Y), como o do drone: 0 = atravessa indo para -Z, positivo para a esquerda. */
  heading: number;
  /** Inclinação (rad): 0 = gate em pé; π/2 = abertura deitada, atravessada de cima para baixo (dive). */
  tilt?: number;
  width: number;
  height: number;
}

export type CourseEvent = { kind: 'start' } | { kind: 'gate'; index: number } | { kind: 'lap'; time: number; best: boolean };

const _q = new Quaternion();
const _euler = new Euler(0, 0, 0, 'YXZ');
const _a = new Vector3();
const _b = new Vector3();
const _center = new Vector3();

/** Orientação do gate: no referencial dele a abertura fica no plano XY e a passagem é para -Z. */
export function gateQuaternion(gate: Gate, target = new Quaternion()): Quaternion {
  return target.setFromEuler(_euler.set(-(gate.tilt ?? 0), gate.heading, 0));
}

/**
 * Se o segmento from → to atravessa a abertura no sentido da passagem, devolve em que fração do segmento
 * (0..1) isso aconteceu; senão, null.
 */
export function crossesGate(gate: Gate, from: Vector3, to: Vector3): number | null {
  const inverse = gateQuaternion(gate, _q).invert();
  const center = _center.fromArray(gate.position);
  const a = _a.copy(from).sub(center).applyQuaternion(inverse);
  const b = _b.copy(to).sub(center).applyQuaternion(inverse);
  // Andar rente ao plano (diferença só de arredondamento) não é atravessar.
  if (!(a.z > 0 && b.z <= 0) || a.z - b.z < 1e-9) return null;
  const s = a.z / (a.z - b.z);
  const px = a.x + (b.x - a.x) * s;
  const py = a.y + (b.y - a.y) * s;
  return Math.abs(px) <= gate.width / 2 && Math.abs(py) <= gate.height / 2 ? s : null;
}

/**
 * Volta cronometrada: o gate 0 é a largada/chegada e os outros contam só na ordem. A volta começa ao passar
 * pela largada e fecha ao voltar a ela depois de todos os gates.
 */
export class CourseTracker {
  /** Índice do próximo gate a atravessar. */
  next = 0;
  lastLap: number | null = null;
  private lapStart: number | null = null;

  constructor(
    readonly gates: Gate[],
    public bestLap: number | null = null,
  ) {}

  /** Tempo da volta em andamento (s), ou null antes da largada. */
  currentLap(now: number): number | null {
    return this.lapStart === null ? null : now - this.lapStart;
  }

  get started(): boolean {
    return this.lapStart !== null;
  }

  /** Cancela a volta em andamento (o recorde fica). */
  reset(): void {
    this.next = 0;
    this.lapStart = null;
  }

  /** Um passo da física: o drone foi de `from` (instante t0) a `to` (instante t1). */
  update(from: Vector3, to: Vector3, t0: number, t1: number): CourseEvent[] {
    const events: CourseEvent[] = [];
    if (this.gates.length === 0) return events;
    const s = crossesGate(this.gates[this.next], from, to);
    if (s === null) return events;

    const t = t0 + (t1 - t0) * s;
    if (this.next > 0) {
      events.push({ kind: 'gate', index: this.next });
    } else if (this.lapStart === null) {
      events.push({ kind: 'start' });
      this.lapStart = t;
    } else {
      const time = t - this.lapStart;
      const best = this.bestLap === null || time < this.bestLap;
      if (best) this.bestLap = time;
      this.lastLap = time;
      this.lapStart = t;
      events.push({ kind: 'lap', time, best });
    }
    this.next = (this.next + 1) % this.gates.length;
    return events;
  }
}
