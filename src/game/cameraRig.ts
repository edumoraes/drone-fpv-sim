import { MathUtils, PerspectiveCamera, Quaternion, Vector3 } from 'three';
import type { CameraView } from './settings';

const DEG = Math.PI / 180;
const X_AXIS = new Vector3(1, 0, 0);
const FPV_OFFSET = new Vector3(0, 0.01, -0.06);

const _tilt = new Quaternion();
const _v = new Vector3();

export interface CameraTarget {
  position: Vector3;
  orientation: Quaternion;
  /** Rumo do drone (rad), usado pela câmera de perseguição. */
  heading: number;
}

/** Câmeras: FPV (presa ao drone, inclinada para cima), perseguição (3ª pessoa) e linha de visada (piloto no chão). */
export class CameraRig {
  readonly camera = new PerspectiveCamera(80, 1, 0.03, 2500);
  private readonly chasePos = new Vector3();
  private chaseHeading = 0;
  private chaseReady = false;

  constructor(
    public view: CameraView,
    public angleDeg: number,
    public fovDeg: number,
    public pilot: Vector3,
  ) {}

  resize(aspect: number): void {
    this.camera.aspect = aspect;
  }

  snap(): void {
    this.chaseReady = false;
  }

  update(t: CameraTarget, dt: number): void {
    const cam = this.camera;
    if (this.view === 'fpv') {
      cam.position.copy(FPV_OFFSET).applyQuaternion(t.orientation).add(t.position);
      cam.quaternion.copy(t.orientation).multiply(_tilt.setFromAxisAngle(X_AXIS, this.angleDeg * DEG));
      // FOV configurado é horizontal, como nas câmeras FPV.
      cam.fov = (2 * Math.atan(Math.tan((this.fovDeg * DEG) / 2) / cam.aspect)) / DEG;
    } else if (this.view === 'chase') {
      if (!this.chaseReady) this.chaseHeading = t.heading;
      let diff = t.heading - this.chaseHeading;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      this.chaseHeading += diff * (1 - Math.exp(-dt * 4));
      const desired = _v.set(Math.sin(this.chaseHeading) * 2.4, 0.9, Math.cos(this.chaseHeading) * 2.4).add(t.position);
      if (this.chaseReady) this.chasePos.lerp(desired, 1 - Math.exp(-dt * 8));
      else this.chasePos.copy(desired);
      this.chaseReady = true;
      cam.position.copy(this.chasePos);
      cam.position.y = Math.max(cam.position.y, 0.3);
      cam.lookAt(t.position.x, t.position.y + 0.25, t.position.z);
      cam.fov = 70;
    } else {
      cam.position.copy(this.pilot);
      cam.lookAt(t.position);
      // Zoom suave para o drone não virar um pixel à distância.
      const dist = cam.position.distanceTo(t.position);
      cam.fov = MathUtils.clamp((2 * Math.atan(10 / Math.max(dist, 0.1))) / DEG, 14, 65);
    }
    cam.updateProjectionMatrix();
  }
}
