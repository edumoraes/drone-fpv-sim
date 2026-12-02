import {
  BoxGeometry,
  CircleGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  type Quaternion,
  type Vector3,
} from 'three';

const MOTOR_OFFSET = 0.078;

/** Quad 5" estilizado (escala real, em metros), com hélices girando conforme o empuxo. */
export class DroneModel {
  readonly group = new Group();
  private readonly props: Group[] = [];
  private readonly discs: MeshBasicMaterial;

  constructor() {
    const carbon = new MeshStandardMaterial({ color: 0x1b1b1d, roughness: 0.55, metalness: 0.2 });
    const metal = new MeshStandardMaterial({ color: 0x8a8d92, roughness: 0.35, metalness: 0.8 });
    const orange = new MeshStandardMaterial({ color: 0xff6a00, roughness: 0.6 });
    const battery = new MeshStandardMaterial({ color: 0x1f3a5a, roughness: 0.7 });
    this.discs = new MeshBasicMaterial({ color: 0xff8a33, transparent: true, opacity: 0.15, side: DoubleSide, depthWrite: false });

    const add = (geo: BoxGeometry | CylinderGeometry, mat: MeshStandardMaterial, x: number, y: number, z: number, parent: Group = this.group) => {
      const m = new Mesh(geo, mat);
      m.position.set(x, y, z);
      m.castShadow = true;
      parent.add(m);
      return m;
    };

    add(new BoxGeometry(0.045, 0.028, 0.11), carbon, 0, 0.006, 0);
    for (const angle of [Math.PI / 4, -Math.PI / 4]) {
      add(new BoxGeometry(0.022, 0.006, 0.25), carbon, 0, -0.008, 0).rotation.y = angle;
    }
    add(new BoxGeometry(0.034, 0.03, 0.075), battery, 0, 0.035, 0.005);
    add(new BoxGeometry(0.02, 0.02, 0.012), carbon, 0, 0.004, -0.058);
    add(new BoxGeometry(0.05, 0.036, 0.026), carbon, 0, 0.034, -0.045);
    add(new CylinderGeometry(0.0015, 0.0015, 0.06), metal, 0, 0.04, 0.06).rotation.x = -0.6;

    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const [x, z] = [sx * MOTOR_OFFSET, sz * MOTOR_OFFSET];
        add(new CylinderGeometry(0.014, 0.014, 0.018, 16), metal, x, 0.004, z);
        const prop = new Group();
        prop.position.set(x, 0.017, z);
        add(new BoxGeometry(0.126, 0.002, 0.012), orange, 0, 0, 0, prop);
        const disc = new Mesh(new CircleGeometry(0.064, 24), this.discs);
        disc.rotation.x = -Math.PI / 2;
        prop.add(disc);
        prop.userData.dir = sx * sz;
        this.props.push(prop);
        this.group.add(prop);
      }
    }
  }

  update(position: Vector3, orientation: Quaternion, thrustFraction: number, dt: number): void {
    this.group.position.copy(position);
    this.group.quaternion.copy(orientation);
    const spin = thrustFraction > 0 ? 40 + 400 * Math.sqrt(thrustFraction) : 0;
    for (const p of this.props) p.rotation.y += p.userData.dir * spin * dt;
    this.discs.opacity = thrustFraction > 0 ? 0.12 + 0.25 * Math.sqrt(thrustFraction) : 0;
  }
}
