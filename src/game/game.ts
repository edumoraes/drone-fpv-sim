import { ACESFilmicToneMapping, PCFShadowMap, Quaternion, Scene, Vector3, WebGLRenderer, type Object3D } from 'three';
import { PadReader, type PadAction } from '../input/gamepad';
import { KeyboardSticks } from '../input/keyboard';
import { DEFAULT_PARAMS, Drone, type Sticks } from '../physics/drone';
import { buildWorld, type BuiltWorld } from '../world/world';
import { CameraRig } from './cameraRig';
import { DroneModel } from './droneModel';
import { Hud } from './hud';
import { MotorSound } from './motorSound';
import { DEFAULT_SETTINGS, loadSettings, serializeSettings, STORAGE_KEY, type CameraView, type Settings } from './settings';
import { SettingsPanel } from './settingsPanel';

const PHYSICS_DT = 1 / 240;
const MAX_STEPS_PER_FRAME = 24;
const VIEWS: CameraView[] = ['fpv', 'chase', 'los'];
/** Botão "Start" do layout padrão de gamepad: abre/fecha as configurações. */
const START_BUTTON = 9;

export class Game {
  readonly drone: Drone;
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly world: BuiltWorld;
  private readonly rig: CameraRig;
  private readonly model = new DroneModel();
  private readonly keyboard = new KeyboardSticks();
  private readonly padReader: PadReader;
  private readonly hud: Hud;
  private readonly panel: SettingsPanel;
  private readonly help: HTMLElement;
  private readonly sound = new MotorSound();
  private settings: Settings;

  private sticks: Sticks = { throttle: 0, roll: 0, pitch: 0, yaw: 0 };
  private inputName = 'TECLADO';
  private lastKeyboardUse = 0;
  private lastPadUse = -1;
  private prevPadAxes: number[] = [];
  private startWasPressed = false;

  private accumulator = 0;
  private lastFrame = 0;
  private fps = 60;
  private flightTime = 0;
  private toast = '';
  private toastUntil = 0;
  private readonly prevPosition = new Vector3();
  private readonly prevOrientation = new Quaternion();
  private readonly renderPosition = new Vector3();
  private readonly renderOrientation = new Quaternion();

  constructor(private readonly container: HTMLElement) {
    this.settings = loadSettings(localStorage.getItem(STORAGE_KEY));

    this.renderer = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    container.appendChild(this.renderer.domElement);

    this.world = buildWorld(this.scene, this.renderer.capabilities.getMaxAnisotropy());
    this.scene.add(this.model.group);

    this.drone = new Drone({ ...DEFAULT_PARAMS }, this.settings.flight, this.world.collision);
    this.padReader = new PadReader(this.settings.input.mapping);
    const c = this.settings.camera;
    this.rig = new CameraRig(c.view, c.angleDeg, c.fovDeg, this.world.pilot);

    this.hud = new Hud(container);
    this.help = container.querySelector<HTMLElement>('#help')!;
    this.panel = new SettingsPanel(container, this.settings, {
      onChange: () => this.applySettings(),
      onClose: () => this.applySettings(),
      onRestoreDefaults: () => {
        this.settings = structuredClone(DEFAULT_SETTINGS);
        this.panel.setSettings(this.settings);
        this.applySettings();
      },
    });

    this.applySettings();
    this.resetDrone();
    this.bindEvents();
    this.resize();
  }

  start(): void {
    this.lastFrame = performance.now();
    this.renderer.setAnimationLoop((now) => this.frame(now));
  }

  private applySettings(): void {
    const s = this.settings;
    this.drone.flight = s.flight;
    this.drone.params = { ...DEFAULT_PARAMS, thrustToWeight: s.drone.thrustToWeight };
    this.padReader.mapping = s.input.mapping;
    this.keyboard.sensitivity = s.input.keyboardSensitivity;
    this.rig.view = s.camera.view;
    this.rig.angleDeg = s.camera.angleDeg;
    this.rig.fovDeg = s.camera.fovDeg;
    localStorage.setItem(STORAGE_KEY, serializeSettings(s));
  }

  private resetDrone(): void {
    const { position, heading } = this.world.spawn;
    this.drone.reset(position, heading);
    this.prevPosition.copy(this.drone.position);
    this.prevOrientation.copy(this.drone.orientation);
    this.keyboard.cutThrottle();
    this.flightTime = 0;
    this.rig.snap();
  }

  private toggleArm(): void {
    if (this.drone.armed) this.drone.disarm();
    else this.tryArm();
  }

  private tryArm(): void {
    if (this.drone.crashed) this.flash('Crash! Aperte R para recomeçar');
    else if (!this.drone.arm(this.sticks.throttle)) this.flash('Abaixe o acelerador para armar');
  }

  private toggleMode(): void {
    this.settings.flight.mode = this.settings.flight.mode === 'acro' ? 'angle' : 'acro';
    this.flash(`Modo ${this.settings.flight.mode.toUpperCase()}`);
    this.applySettings();
  }

  private cycleView(): void {
    const c = this.settings.camera;
    c.view = VIEWS[(VIEWS.indexOf(c.view) + 1) % VIEWS.length];
    this.rig.snap();
    this.applySettings();
  }

  private flash(text: string, ms = 2000): void {
    this.toast = text;
    this.toastUntil = performance.now() + ms;
  }

  private bindEvents(): void {
    window.addEventListener('resize', () => this.resize());
    window.addEventListener('blur', () => this.keyboard.releaseAll());
    window.addEventListener('pointerdown', () => this.sound.start());
    window.addEventListener('keyup', (e) => this.keyboard.release(e.code));
    window.addEventListener('keydown', (e) => {
      this.sound.start();
      if (e.code === 'Escape' || (e.code === 'KeyP' && !this.panel.isOpen)) {
        this.panel.toggle();
        this.keyboard.releaseAll();
        return;
      }
      if (this.panel.isOpen) return;
      this.help.classList.add('hidden');
      if (this.keyboard.press(e.code)) {
        e.preventDefault();
        this.lastKeyboardUse = performance.now();
      }
      if (e.repeat) return;
      const actions: Record<string, () => void> = {
        Space: () => this.toggleArm(),
        KeyR: () => this.resetDrone(),
        KeyM: () => this.toggleMode(),
        KeyC: () => this.cycleView(),
        KeyX: () => this.keyboard.cutThrottle(),
        KeyH: () => this.help.classList.toggle('hidden'),
        KeyN: () => {
          this.sound.enabled = !this.sound.enabled;
          this.flash(this.sound.enabled ? 'Som ligado' : 'Som desligado');
        },
        KeyF: () => (document.fullscreenElement ? document.exitFullscreen() : this.container.requestFullscreen()),
      };
      const action = actions[e.code];
      if (action) {
        e.preventDefault();
        if (e.code === 'Space') this.lastKeyboardUse = performance.now();
        action();
      }
    });
  }

  private resize(): void {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    this.renderer.setSize(w, h);
    this.rig.resize(w / h);
  }

  /** Lê o gamepad (se houver) e escolhe a entrada ativa: a última usada, ou a forçada nas configurações. */
  private readInput(now: number, dt: number): void {
    const source = this.settings.input.source;
    const keyboardSticks = this.keyboard.update(dt);
    const pad = source === 'keyboard' ? null : ((navigator.getGamepads?.() ?? []).find((p): p is Gamepad => !!p) ?? null);

    let padSticks: Sticks | null = null;
    if (pad) {
      const reading = this.padReader.read(pad);
      padSticks = reading.sticks;
      const moved = pad.axes.some((v, i) => Math.abs(v - (this.prevPadAxes[i] ?? v)) > 0.08) || pad.buttons.some((b) => b.pressed);
      if (moved) this.lastPadUse = now;
      this.prevPadAxes = [...pad.axes];

      if (!this.panel.isOpen) {
        if (reading.arm === 'toggle') this.toggleArm();
        else if (reading.arm === 'arm') this.tryArm();
        else if (reading.arm === 'disarm') this.drone.disarm();
        const handlers: Record<PadAction, () => void> = {
          reset: () => this.resetDrone(),
          mode: () => this.toggleMode(),
          camera: () => this.cycleView(),
        };
        reading.actions.forEach((a) => handlers[a]());
      }
      const start = pad.buttons[START_BUTTON]?.pressed ?? false;
      if (start && !this.startWasPressed && this.settings.input.preset === 'gamepad') this.panel.toggle();
      this.startWasPressed = start;
    }

    const usePad = padSticks && (source === 'gamepad' || this.lastPadUse > this.lastKeyboardUse);
    this.sticks = usePad ? padSticks! : keyboardSticks;
    this.inputName = usePad ? pad!.id.replace(/\s*\(.*$/, '').slice(0, 28).toUpperCase() || 'GAMEPAD' : 'TECLADO';
  }

  private frame(now: number): void {
    const dt = Math.min(0.1, (now - this.lastFrame) / 1000);
    this.lastFrame = now;
    if (dt > 0) this.fps += (1 / dt - this.fps) * 0.05;

    this.readInput(now, dt);
    this.panel.tick(now);

    if (!this.panel.isOpen) {
      this.accumulator += dt;
      let steps = 0;
      while (this.accumulator >= PHYSICS_DT && steps < MAX_STEPS_PER_FRAME) {
        this.prevPosition.copy(this.drone.position);
        this.prevOrientation.copy(this.drone.orientation);
        this.drone.step(this.sticks, PHYSICS_DT);
        this.accumulator -= PHYSICS_DT;
        steps++;
      }
      if (steps === MAX_STEPS_PER_FRAME) this.accumulator = 0;
      if (this.drone.armed) this.flightTime += dt;
    }

    const alpha = this.panel.isOpen ? 1 : this.accumulator / PHYSICS_DT;
    this.renderPosition.lerpVectors(this.prevPosition, this.drone.position, alpha);
    this.renderOrientation.slerpQuaternions(this.prevOrientation, this.drone.orientation, alpha);

    const thrustFraction = this.drone.thrust / this.drone.maxThrust;
    this.model.update(this.renderPosition, this.renderOrientation, thrustFraction, dt);
    this.model.group.visible = this.rig.view !== 'fpv';
    this.rig.update({ position: this.renderPosition, orientation: this.renderOrientation, heading: this.drone.heading() }, dt);
    (this.scene.userData.sky as Object3D).position.copy(this.rig.camera.position);
    this.sound.update(thrustFraction, this.drone.velocity.length(), this.drone.armed);

    this.hud.update({
      armed: this.drone.armed,
      crashed: this.drone.crashed,
      mode: this.settings.flight.mode,
      throttle: this.sticks.throttle,
      speedKmh: this.drone.velocity.length() * 3.6,
      altitude: Math.max(0, this.drone.position.y - this.drone.params.radius),
      flightTime: this.flightTime,
      view: this.rig.view,
      sticks: this.sticks,
      inputName: this.inputName,
      fps: this.fps,
      message: this.statusMessage(now),
      showSticks: this.settings.hud.showSticks,
    });

    this.renderer.render(this.scene, this.rig.camera);
  }

  private statusMessage(now: number): string {
    if (now < this.toastUntil) return this.toast;
    if (this.drone.crashed) return 'CRASH! R para recomeçar';
    if (!this.drone.armed) return this.sticks.throttle > 0.1 ? 'Abaixe o acelerador para armar' : 'DESARMADO: Espaço para armar';
    return '';
  }
}
