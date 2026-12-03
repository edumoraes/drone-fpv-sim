import { AdditiveBlending, BoxGeometry, Group, Mesh, MeshBasicMaterial, type Object3D } from 'three';
import { gateQuaternion, type Gate } from './course';

const BAR = 0.12;

/** Moldura luminosa que pisca na abertura do próximo gate do circuito (verde) ou da largada (branca). */
export class GateMarker {
  readonly group = new Group();
  private readonly material = new MeshBasicMaterial({ color: 0x3cff7a, transparent: true, depthWrite: false, fog: false, blending: AdditiveBlending });
  private readonly bars: Mesh[];
  private gate: Gate | null = null;

  constructor(parent: Object3D) {
    const geo = new BoxGeometry(1, 1, 1);
    this.bars = Array.from({ length: 4 }, () => new Mesh(geo, this.material));
    this.group.add(...this.bars);
    this.group.visible = false;
    parent.add(this.group);
  }

  show(gate: Gate | null, start: boolean): void {
    this.material.color.set(start ? 0xffffff : 0x3cff7a);
    if (gate === this.gate) return;
    this.gate = gate;
    this.group.visible = !!gate;
    if (!gate) return;
    const { width: w, height: h } = gate;
    const [top, bottom, left, right] = this.bars;
    top.scale.set(w, BAR, BAR);
    top.position.set(0, h / 2 - BAR / 2, 0);
    bottom.scale.set(w, BAR, BAR);
    bottom.position.set(0, -h / 2 + BAR / 2, 0);
    left.scale.set(BAR, h, BAR);
    left.position.set(-w / 2 + BAR / 2, 0, 0);
    right.scale.set(BAR, h, BAR);
    right.position.set(w / 2 - BAR / 2, 0, 0);
    this.group.position.set(...gate.position);
    gateQuaternion(gate, this.group.quaternion);
  }

  update(time: number): void {
    this.material.opacity = 0.45 + 0.35 * Math.sin(time * 6);
  }
}
