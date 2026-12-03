import { Euler, Quaternion, Vector3 } from 'three';
import type { CollisionWorld } from './collision';
import { betaflightRate, type RateProfile } from './rates';

export const GRAVITY = 9.81;
const DEG = Math.PI / 180;
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/**
 * Comandos do rádio. Convenção (Mode 2):
 * throttle 0..1; roll +1 = direita; pitch +1 = stick para frente (nariz para baixo); yaw +1 = direita.
 */
export interface Sticks {
  throttle: number;
  roll: number;
  pitch: number;
  yaw: number;
}

export type FlightMode = 'acro' | 'angle';

export interface FlightSettings {
  mode: FlightMode;
  rates: { roll: RateProfile; pitch: RateProfile; yaw: RateProfile };
  /** Se false, impactos só quicam e o drone nunca cai. */
  crashes: boolean;
  /**
   * Curva coordenada (0..1), como o "Coordinated Turn" do DJI FPV: em voo, inclinar soma o yaw com que a
   * trajetória faz a curva, e o nariz acompanha a curva só com o stick direito. 0 desliga.
   */
  coordinatedTurn: number;
}

export interface DroneParams {
  /** kg */
  mass: number;
  /** Empuxo máximo / peso. */
  thrustToWeight: number;
  /** Curva empuxo x comando do motor (empuxo ∝ comando^expoente). */
  thrustExponent: number;
  /** Comando mínimo dos motores quando armado (idle / airmode). */
  motorIdle: number;
  /** Constante de tempo dos motores (s). */
  motorTau: number;
  /** Constante de tempo do rate controller (s): quão rápido a rotação segue o stick. */
  rateTau: number;
  /** Arrasto linear N/(m/s). */
  dragLinear: number;
  /** Arrasto quadrático no referencial do drone N/(m/s)²: x = lateral, y = topo (hélices), z = frente. */
  dragQuadratic: { x: number; y: number; z: number };
  /** Velocidade de entrada de ar na hélice em que o empuxo vai a zero (m/s). */
  propPitchSpeed: number;
  /** Amortecimento da rotação quando desarmado (1/s). */
  angularDamping: number;
  /** Raio da esfera de colisão (m). */
  radius: number;
  restitution: number;
  friction: number;
  /** Velocidade de impacto (m/s, componente normal) que derruba o drone. */
  crashSpeed: number;
  /** Modo angle: inclinação máxima (graus), ganho P (1/s) e rate máxima de correção (rad/s). */
  angleMaxDeg: number;
  angleGain: number;
  angleMaxRate: number;
}

/** Quad 5" de freestyle típico. */
export const DEFAULT_PARAMS: DroneParams = {
  mass: 0.65,
  thrustToWeight: 7,
  thrustExponent: 1.5,
  motorIdle: 0.055,
  motorTau: 0.025,
  rateTau: 0.03,
  dragLinear: 0.02,
  dragQuadratic: { x: 0.012, y: 0.02, z: 0.01 },
  propPitchSpeed: 80,
  angularDamping: 1.5,
  radius: 0.13,
  restitution: 0.3,
  friction: 0.6,
  crashSpeed: 7,
  angleMaxDeg: 55,
  angleGain: 8,
  angleMaxRate: 12,
};

/** Acelerador que equilibra o peso com o drone parado e nivelado. */
export function hoverThrottleFor(p: DroneParams): number {
  const command = (1 / p.thrustToWeight) ** (1 / p.thrustExponent);
  return clamp01((command - p.motorIdle) / (1 - p.motorIdle));
}

const BF_DEFAULT_RATES: RateProfile = { rcRate: 1.0, superRate: 0.7, expo: 0 };

export const DEFAULT_FLIGHT: FlightSettings = {
  mode: 'acro',
  rates: { roll: { ...BF_DEFAULT_RATES }, pitch: { ...BF_DEFAULT_RATES }, yaw: { ...BF_DEFAULT_RATES } },
  crashes: true,
  coordinatedTurn: 1,
};

/** Curva coordenada: entra entre 2 e 6 m/s para a frente e some com o topo do drone a mais de ~73° da vertical. */
const TURN_MIN_SPEED = 2;
const TURN_FULL_SPEED = 6;
const TURN_FULL_UPRIGHT = 0.3;

const UP = new Vector3(0, 1, 0);
const FORWARD = new Vector3(0, 0, -1);
const RIGHT = new Vector3(1, 0, 0);

// Temporários reutilizados para não alocar a cada passo (a física roda a 240 Hz).
const _q = new Quaternion();
const _qi = new Quaternion();
const _up = new Vector3();
const _dir = new Vector3();
const _force = new Vector3();
const _drag = new Vector3();
const _velocityBefore = new Vector3();
const _tangent = new Vector3();
const _previous = new Vector3();
const _axis = new Vector3();
const _setpoint = new Vector3();
const _euler = new Euler(0, 0, 0, 'YXZ');
const _worldUp = new Vector3();
const _qInv = new Quaternion();

/**
 * Quadricóptero como corpo rígido: empuxo no eixo Y do corpo, gravidade, arrasto anisotrópico,
 * perda de empuxo com a velocidade de entrada de ar e um rate controller (acro) ou auto-nivelamento (angle).
 * Eixos do corpo: +X direita, +Y topo, -Z frente. Velocidade angular no referencial do corpo.
 */
export class Drone {
  readonly position = new Vector3();
  readonly velocity = new Vector3();
  readonly orientation = new Quaternion();
  /** rad/s, referencial do corpo. */
  readonly angularVelocity = new Vector3();
  /** Empuxo atual dos motores (N), antes da perda por velocidade. */
  thrust = 0;
  armed = false;
  crashed = false;
  onGround = false;
  /** Velocidade normal do último impacto (m/s). */
  lastImpact = 0;

  constructor(
    public params: DroneParams,
    public flight: FlightSettings,
    public world: CollisionWorld,
  ) {}

  get maxThrust(): number {
    return this.params.thrustToWeight * this.params.mass * GRAVITY;
  }

  /** Empuxo de regime para um dado acelerador. */
  motorThrust(throttle: number): number {
    const p = this.params;
    const command = p.motorIdle + (1 - p.motorIdle) * clamp01(throttle);
    return this.maxThrust * command ** p.thrustExponent;
  }

  /** Acelerador que equilibra o peso com o drone parado e nivelado. */
  hoverThrottle(): number {
    return hoverThrottleFor(this.params);
  }

  up(target = new Vector3()): Vector3 {
    return target.copy(UP).applyQuaternion(this.orientation);
  }

  forward(target = new Vector3()): Vector3 {
    return target.copy(FORWARD).applyQuaternion(this.orientation);
  }

  right(target = new Vector3()): Vector3 {
    return target.copy(RIGHT).applyQuaternion(this.orientation);
  }

  /** Fração do empuxo que sobra com o ar entrando pela hélice (subindo rápido / mergulho com empuxo). */
  effectiveThrustFactor(): number {
    const inflow = Math.max(0, this.velocity.dot(this.up(_up)));
    return Math.max(0, 1 - inflow / this.params.propPitchSpeed);
  }

  /** Rumo (rad) em torno do eixo Y: 0 = olhando para -Z, positivo para a esquerda. */
  heading(): number {
    const f = this.forward(_dir);
    if (Math.hypot(f.x, f.z) < 0.2) {
      // Nariz quase vertical: o topo do drone aponta para a frente (nariz para baixo) ou para trás.
      const u = this.up(_up);
      if (f.y > 0) u.negate();
      return Math.atan2(-u.x, -u.z);
    }
    return Math.atan2(-f.x, -f.z);
  }

  reset(position: Vector3, heading: number): void {
    this.position.copy(position);
    this.velocity.set(0, 0, 0);
    this.orientation.setFromAxisAngle(UP, heading);
    this.angularVelocity.set(0, 0, 0);
    this.thrust = 0;
    this.armed = false;
    this.crashed = false;
    this.onGround = false;
    this.lastImpact = 0;
  }

  /** Arma os motores (como no Betaflight, só com acelerador baixo). */
  arm(throttle: number): boolean {
    if (this.crashed || throttle > 0.1) return false;
    this.armed = true;
    this.thrust = this.motorThrust(0);
    return true;
  }

  disarm(): void {
    this.armed = false;
  }

  step(sticks: Sticks, dt: number): void {
    const p = this.params;
    const controlled = this.armed && !this.crashed;

    // Motores: primeira ordem até o empuxo comandado.
    const target = controlled ? this.motorThrust(sticks.throttle) : 0;
    this.thrust += (target - this.thrust) * (1 - Math.exp(-dt / p.motorTau));

    // Atitude: o flight controller faz a rotação seguir o setpoint; desarmado, só amortece.
    if (controlled) {
      this.angularVelocity.lerp(this.rateSetpoint(sticks, _setpoint), 1 - Math.exp(-dt / p.rateTau));
    } else {
      this.angularVelocity.multiplyScalar(Math.exp(-(this.onGround ? 10 : p.angularDamping) * dt));
    }

    const w = this.angularVelocity;
    const angle = w.length() * dt;
    if (angle > 0) {
      this.orientation.multiply(_q.setFromAxisAngle(_axis.copy(w).normalize(), angle)).normalize();
    }

    // Forças (mundo).
    const thrust = this.thrust * this.effectiveThrustFactor();
    const force = this.up(_force).multiplyScalar(thrust);
    force.y -= p.mass * GRAVITY;

    // Arrasto quadrático calculado no referencial do corpo (cada eixo tem sua área), depois volta ao mundo.
    const vb = _drag.copy(this.velocity).applyQuaternion(_qi.copy(this.orientation).invert());
    const c = p.dragQuadratic;
    vb.set(-c.x * vb.x * Math.abs(vb.x), -c.y * vb.y * Math.abs(vb.y), -c.z * vb.z * Math.abs(vb.z));
    force.add(vb.applyQuaternion(this.orientation));
    force.addScaledVector(this.velocity, -p.dragLinear);

    // Euler semi-implícito.
    _previous.copy(this.position);
    this.velocity.addScaledVector(force, dt / p.mass);
    this.position.addScaledVector(this.velocity, dt);

    this.resolveCollisions(_previous);
  }

  private rateSetpoint(s: Sticks, out: Vector3): Vector3 {
    this.stickSetpoint(s, out);
    const turnRate = this.coordinatedTurnRate();
    // A curva gira em torno da vertical do mundo, para não mexer na inclinação nem no pitch em relação ao horizonte.
    if (turnRate !== 0) out.addScaledVector(_worldUp.copy(UP).applyQuaternion(_qInv.copy(this.orientation).invert()), turnRate);
    return out;
  }

  /**
   * Yaw da curva coordenada (rad/s em torno da vertical do mundo, positivo para a esquerda): a aceleração lateral
   * do empuxo dividida pela velocidade, que é a taxa com que a trajetória faz a curva. Sem empuxo não há curva.
   * Some parado, voando para trás e de cabeça para baixo (no meio de flips).
   */
  coordinatedTurnRate(): number {
    const k = this.flight.coordinatedTurn;
    // Copia os componentes: heading() e effectiveThrustFactor() reaproveitam o temporário _up.
    const { x: upX, y: upY, z: upZ } = this.up(_up);
    if (k <= 0 || upY <= 0) return 0;

    const h = this.heading();
    const speed = -this.velocity.x * Math.sin(h) - this.velocity.z * Math.cos(h);
    const speedFade = clamp01((speed - TURN_MIN_SPEED) / (TURN_FULL_SPEED - TURN_MIN_SPEED));
    if (speedFade === 0) return 0;

    // Componente do empuxo para a direita do rumo (horizontal).
    const sideways = upX * Math.cos(h) - upZ * Math.sin(h);
    const lateralAccel = ((this.thrust * this.effectiveThrustFactor()) / this.params.mass) * sideways;
    const uprightFade = clamp01(upY / TURN_FULL_UPRIGHT);
    return (-k * speedFade * uprightFade * lateralAccel) / Math.max(speed, TURN_FULL_SPEED);
  }

  private stickSetpoint(s: Sticks, out: Vector3): Vector3 {
    const r = this.flight.rates;
    const yaw = -betaflightRate(s.yaw, r.yaw) * DEG;
    if (this.flight.mode === 'acro') {
      return out.set(-betaflightRate(s.pitch, r.pitch) * DEG, yaw, -betaflightRate(s.roll, r.roll) * DEG);
    }

    // Angle: atitude alvo = rumo atual + inclinação proporcional ao stick; corrige com um P sobre o erro.
    const p = this.params;
    const max = p.angleMaxDeg * DEG;
    _euler.set(-s.pitch * max, this.heading(), -s.roll * max);
    const err = _q.setFromEuler(_euler).premultiply(_qi.copy(this.orientation).invert());
    if (err.w < 0) err.set(-err.x, -err.y, -err.z, -err.w);
    const sinHalf = Math.hypot(err.x, err.y, err.z);
    const k = sinHalf > 1e-9 ? (2 * Math.atan2(sinHalf, err.w)) / sinHalf : 2;
    const lim = (v: number) => Math.max(-p.angleMaxRate, Math.min(p.angleMaxRate, v));
    return out.set(lim(p.angleGain * k * err.x), yaw, lim(p.angleGain * k * err.z));
  }

  /** `previous`: posição antes deste passo, para não atravessar superfícies finas em alta velocidade. */
  private resolveCollisions(previous: Vector3): void {
    const p = this.params;
    const contacts = this.world.sphereContacts(this.position, p.radius, previous);
    this.onGround = false;
    if (contacts.length === 0) return;

    const velocityBefore = _velocityBefore.copy(this.velocity);
    let impact = 0;
    let impactNormal: Vector3 | null = null;

    for (const { normal, depth } of contacts) {
      this.position.addScaledVector(normal, depth);
      if (normal.y > 0.7) this.onGround = true;
      const vn = this.velocity.dot(normal);
      if (vn >= 0) continue;

      const speed = -vn;
      if (speed > impact) {
        impact = speed;
        impactNormal = normal;
      }
      const e = speed > 1 ? p.restitution : 0;
      const impulse = (1 + e) * speed;
      this.velocity.addScaledVector(normal, impulse);

      // Atrito de Coulomb: a perda tangencial é proporcional ao impulso normal.
      const vt = _tangent.copy(this.velocity).addScaledVector(normal, -this.velocity.dot(normal));
      const vtLen = vt.length();
      const loss = p.friction * impulse;
      this.velocity.addScaledVector(vt, vtLen <= loss ? -1 : -loss / vtLen);
    }

    if (impact > 0) this.lastImpact = impact;
    if (impactNormal && impact > p.crashSpeed && this.armed && this.flight.crashes) {
      this.crashed = true;
      this.armed = false;
      // O impacto faz o drone girar em torno de normal × velocidade.
      _axis.crossVectors(impactNormal, velocityBefore);
      if (_axis.lengthSq() < 1e-6) _axis.copy(RIGHT);
      _axis.normalize().applyQuaternion(_qi.copy(this.orientation).invert());
      this.angularVelocity.addScaledVector(_axis, Math.min(30, impact * 1.2));
    }
  }
}
