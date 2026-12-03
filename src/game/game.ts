import { ACESFilmicToneMapping, PCFShadowMap, Quaternion, Scene, Vector3, WebGLRenderer } from 'three';
import { controllerLayout, controllerName, pickPad, presetForNewPad, switchLabel, type ControllerLayout } from '../input/controllers';
import { GAMEPAD_PRESETS, PadReader, type PadAction, type PadReading } from '../input/gamepad';
import { KeyboardSticks } from '../input/keyboard';
import { CollisionWorld } from '../physics/collision';
import { DEFAULT_PARAMS, Drone, type Sticks } from '../physics/drone';
import { ModelLibrary } from '../world/models';
import { disposeWorld, type BuiltWorld } from '../world/scenario';
import { scenarioById, SCENARIOS } from '../world/scenarios';
import { CameraRig } from './cameraRig';
import { CourseTracker, type CourseEvent } from './course';
import { DroneModel } from './droneModel';
import { GateMarker } from './gateMarker';
import { Hud } from './hud';
import { MotorSound } from './motorSound';
import { formatLap, parseRecords, RECORDS_KEY, type LapRecords } from './records';
import { pickerCommand, ScenarioPicker, StickStepper } from './scenarioPicker';
import { DEFAULT_SETTINGS, loadSettings, serializeSettings, STORAGE_KEY, type CameraView, type Settings } from './settings';
import { SettingsPanel } from './settingsPanel';

const PHYSICS_DT = 1 / 240;
const MAX_STEPS_PER_FRAME = 24;
const VIEWS: CameraView[] = ['fpv', 'chase', 'los'];

export class Game {
  readonly drone: Drone;
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly library = new ModelLibrary();
  /** Cenário em uso (null até o primeiro carregar). */
  private world: BuiltWorld | null = null;
  private scenarioId = '';
  /** Último cenário pedido (o que está carregando, ou o atual). */
  private requestedId = '';
  /** Nome do cenário carregando, para a mensagem na tela. */
  private loadingName: string | null = null;
  private loadToken = 0;
  private course = new CourseTracker([]);
  private readonly marker: GateMarker;
  private records: LapRecords;
  /** Tempo da simulação (s): a física anda em passos fixos e o cronômetro da volta usa este relógio. */
  private simTime = 0;
  private readonly rig: CameraRig;
  private readonly model = new DroneModel();
  private readonly keyboard = new KeyboardSticks();
  private readonly padReader: PadReader;
  private readonly hud: Hud;
  private readonly panel: SettingsPanel;
  private readonly picker: ScenarioPicker;
  private readonly pickerStick = new StickStepper();
  private readonly help: HTMLElement;
  private readonly sound = new MotorSound();
  private settings: Settings;

  private sticks: Sticks = { throttle: 0, roll: 0, pitch: 0, yaw: 0 };
  private inputName = 'TECLADO';
  private lastKeyboardUse = 0;
  private lastPadUse = -1;
  private prevPadAxes: number[] = [];
  /** Controle escolhido (mesmo se a entrada fixada for o teclado, para o painel poder configurá-lo). */
  private activePad: Gamepad | null = null;
  /** Índice do último controle em que se apertou um botão. */
  private preferredPad: number | null = null;
  private padId = '';
  private padName = '';
  private padLayout: ControllerLayout = 'unknown';
  private usingPad = false;
  private wasCrashed = false;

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

    this.scene.add(this.model.group);
    this.marker = new GateMarker(this.scene);
    this.records = parseRecords(localStorage.getItem(RECORDS_KEY));

    this.drone = new Drone({ ...DEFAULT_PARAMS }, this.settings.flight, new CollisionWorld());
    this.padReader = new PadReader(this.settings.input.mapping);
    const c = this.settings.camera;
    this.rig = new CameraRig(c.view, c.angleDeg, c.fovDeg, new Vector3(3, 1.7, 6));

    this.hud = new Hud(container);
    this.help = container.querySelector<HTMLElement>('#help')!;
    this.panel = new SettingsPanel(container, this.settings, {
      onChange: () => this.applySettings(),
      onClose: () => this.applySettings(),
      onScenario: (id) => this.pickScenario(id),
      getPad: () => this.activePad,
      onRestoreDefaults: () => {
        this.settings = structuredClone(DEFAULT_SETTINGS);
        this.panel.setSettings(this.settings);
        this.applySettings();
      },
    });

    this.picker = new ScenarioPicker(container, SCENARIOS, { onPick: (id) => this.pickScenario(id) });

    this.applySettings();
    this.resetDrone();
    this.bindEvents();
    this.resize();
    void this.loadScenario(this.settings.world.scenario);
    this.openPicker();
  }

  /**
   * Monta o cenário (os modelos vêm da rede na primeira vez) e troca pelo atual quando fica pronto. Se outro
   * for pedido no meio do caminho, só o último entra.
   */
  async loadScenario(id: string): Promise<void> {
    const scenario = scenarioById(id);
    const token = ++this.loadToken;
    this.requestedId = scenario.id;
    this.loadingName = scenario.name;
    let world: BuiltWorld;
    try {
      world = await scenario.build({ anisotropy: this.renderer.capabilities.getMaxAnisotropy(), library: this.library });
    } catch (error) {
      console.error(error);
      if (token === this.loadToken) {
        this.loadingName = null;
        this.requestedId = this.scenarioId;
        this.flash(`Não deu para carregar ${scenario.name}`, 4000);
      }
      return;
    }
    if (token !== this.loadToken) return disposeWorld(world);

    if (this.world) {
      this.scene.remove(this.world.root);
      disposeWorld(this.world);
    }
    this.world = world;
    this.scenarioId = scenario.id;
    this.scene.add(world.root);
    this.scene.background = world.atmosphere.background;
    this.scene.fog = world.atmosphere.fog;
    this.drone.world = world.collision;
    this.rig.pilot = world.pilot;
    this.course = new CourseTracker(world.course, this.records[scenario.id] ?? null);
    this.loadingName = null;
    this.settings.world.scenario = scenario.id;
    this.applySettings();
    this.resetDrone();
    this.flash(scenario.name);
  }

  /** Escolha de cenário: o mesmo que já está (ou vai estar) na tela só fecha a lista. */
  private pickScenario(id: string): void {
    if (id !== this.requestedId) void this.loadScenario(id);
  }

  private openPicker(): void {
    this.keyboard.releaseAll();
    this.picker.open(this.requestedId, this.records);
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
    const { position, heading } = this.world?.spawn ?? { position: new Vector3(0, DEFAULT_PARAMS.radius, 0), heading: 0 };
    this.drone.reset(position, heading);
    this.course.reset();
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
    if (this.drone.crashed) this.flash(`Crash! ${this.controlLabel('reset')} para recomeçar`);
    else if (this.drone.arm(this.sticks.throttle)) this.toastUntil = 0;
    else this.flash(this.armHint());
  }

  /** Tecla ou botão que faz a ação, na entrada em uso (✕ no DualShock 4, A no Xbox, Espaço no teclado...). */
  private controlLabel(action: 'arm' | 'reset'): string {
    const key = action === 'arm' ? 'Espaço' : 'R';
    if (!this.usingPad) return key;
    return switchLabel(this.padLayout, this.settings.input.mapping[action]) || key;
  }

  private armHint(): string {
    return this.usingPad ? `Acelerador embaixo + ${this.controlLabel('arm')} para armar` : 'Abaixe o acelerador (S) para armar';
  }

  /** Controle novo: adota a predefinição dele (exceto se o mapeamento for personalizado) e avisa na tela. */
  private onControllerFound(pad: Gamepad): void {
    this.padId = pad.id;
    this.padName = controllerName(pad);
    this.padLayout = controllerLayout(pad);
    const preset = presetForNewPad(pad, this.settings.input.preset);
    if (preset) {
      this.settings.input.preset = preset;
      this.settings.input.mapping = structuredClone(GAMEPAD_PRESETS[preset]);
      this.applySettings();
      this.panel.setSettings(this.settings);
    }
    this.flash(`${this.padName} conectado`);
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
      if (this.picker.isOpen) {
        this.onPickerKey(e);
        return;
      }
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
        KeyT: () => this.openPicker(),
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

  /** Com a escolha de cenário aberta, H mostra os comandos por cima e qualquer tecla os esconde de novo. */
  private onPickerKey(e: KeyboardEvent): void {
    if (e.code === 'KeyH') {
      this.help.classList.toggle('hidden');
      return;
    }
    if (!this.help.classList.contains('hidden')) {
      this.help.classList.add('hidden');
      return;
    }
    const cmd = pickerCommand(e.code);
    if (!cmd) return;
    e.preventDefault();
    this.picker.command(cmd);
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
    const pads = navigator.getGamepads?.() ?? [];
    const pressed = pads.find((p) => p?.buttons.some((b) => b.pressed));
    if (pressed) this.preferredPad = pressed.index;
    this.activePad = pickPad(pads, this.preferredPad);
    if (this.activePad && this.activePad.id !== this.padId) this.onControllerFound(this.activePad);

    const pad = source === 'keyboard' ? null : this.activePad;
    const reading = pad ? this.padReader.read(pad) : null;
    if (pad) {
      const moved = pad.axes.some((v, i) => Math.abs(v - (this.prevPadAxes[i] ?? v)) > 0.08) || pad.buttons.some((b) => b.pressed);
      if (moved) this.lastPadUse = now;
      this.prevPadAxes = [...pad.axes];
    }

    // Sticks e entrada ativa antes das ações: armar precisa ver o acelerador deste quadro.
    this.usingPad = !!reading && (source === 'gamepad' || this.lastPadUse > this.lastKeyboardUse);
    this.sticks = reading && this.usingPad ? reading.sticks : keyboardSticks;
    this.inputName = this.usingPad ? this.padName.slice(0, 28).toUpperCase() : 'TECLADO';
    if (reading) this.handlePadActions(reading);
  }

  private handlePadActions(reading: PadReading): void {
    if (this.picker.isOpen) {
      this.onPickerPad(reading);
      return;
    }
    if (reading.actions.has('menu')) {
      this.panel.toggle();
      return;
    }
    if (this.panel.isOpen) return;
    if (reading.arm === 'toggle') this.toggleArm();
    else if (reading.arm === 'arm') this.tryArm();
    else if (reading.arm === 'disarm') this.drone.disarm();
    const handlers: Record<Exclude<PadAction, 'menu'>, () => void> = {
      reset: () => this.resetDrone(),
      mode: () => this.toggleMode(),
      camera: () => this.cycleView(),
      scenario: () => this.openPicker(),
    };
    for (const action of reading.actions) if (action !== 'menu') handlers[action]();
  }

  /** Controle com a lista de cenários aberta: stick ou direcional escolhe, armar confirma, recomeçar fecha. */
  private onPickerPad(reading: PadReading): void {
    const { pitch, roll } = reading.sticks;
    let nav = Math.abs(pitch) > Math.abs(roll) ? -pitch : roll;
    const pad = this.activePad;
    if (pad?.mapping === 'standard') {
      if (pad.buttons[12]?.pressed) nav = -1;
      if (pad.buttons[13]?.pressed) nav = 1;
    }
    const step = this.pickerStick.update(nav);
    if (step) this.picker.command({ kind: 'move', delta: step });
    if (reading.arm === 'toggle' || reading.arm === 'arm') this.picker.command({ kind: 'confirm' });
    else if (['scenario', 'reset', 'menu'].some((a) => reading.actions.has(a as PadAction))) this.picker.command({ kind: 'close' });
  }

  private frame(now: number): void {
    const dt = Math.min(0.1, (now - this.lastFrame) / 1000);
    this.lastFrame = now;
    if (dt > 0) this.fps += (1 / dt - this.fps) * 0.05;

    this.readInput(now, dt);
    this.panel.tick(now);

    const paused = this.panel.isOpen || this.picker.isOpen;
    if (!paused && this.world && !this.loadingName) {
      this.accumulator += dt;
      let steps = 0;
      while (this.accumulator >= PHYSICS_DT && steps < MAX_STEPS_PER_FRAME) {
        this.prevPosition.copy(this.drone.position);
        this.prevOrientation.copy(this.drone.orientation);
        this.drone.step(this.sticks, PHYSICS_DT);
        if (this.drone.armed) this.onCourseEvents(this.course.update(this.prevPosition, this.drone.position, this.simTime, this.simTime + PHYSICS_DT));
        this.simTime += PHYSICS_DT;
        this.accumulator -= PHYSICS_DT;
        steps++;
      }
      if (steps === MAX_STEPS_PER_FRAME) this.accumulator = 0;
      if (this.drone.armed) this.flightTime += dt;
    }
    if (this.drone.crashed && !this.wasCrashed) this.rumble(1, 0.6, 350);
    this.wasCrashed = this.drone.crashed;

    const alpha = paused ? 1 : this.accumulator / PHYSICS_DT;
    this.renderPosition.lerpVectors(this.prevPosition, this.drone.position, alpha);
    this.renderOrientation.slerpQuaternions(this.prevOrientation, this.drone.orientation, alpha);

    const thrustFraction = this.drone.thrust / this.drone.maxThrust;
    this.model.update(this.renderPosition, this.renderOrientation, thrustFraction, dt);
    this.model.group.visible = this.rig.view !== 'fpv';
    this.rig.update({ position: this.renderPosition, orientation: this.renderOrientation, heading: this.drone.heading() }, dt);
    this.world?.atmosphere.sky.position.copy(this.rig.camera.position);
    const nextGate = this.course.gates[this.course.next] ?? null;
    this.marker.show(this.drone.crashed ? null : nextGate, this.course.next === 0);
    this.marker.update(now / 1000);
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
      course: {
        next: this.course.next,
        count: this.course.gates.length,
        started: this.course.started,
        current: this.course.currentLap(this.simTime),
        best: this.course.bestLap,
      },
    });

    this.renderer.render(this.scene, this.rig.camera);
  }

  /** Vibra o controle em uso (DualShock 4, Xbox...), se o navegador suportar. */
  private rumble(strong: number, weak: number, ms: number): void {
    if (!this.usingPad) return;
    this.activePad?.vibrationActuator
      ?.playEffect('dual-rumble', { startDelay: 0, duration: ms, strongMagnitude: strong, weakMagnitude: weak })
      .catch(() => {});
  }

  private onCourseEvents(events: CourseEvent[]): void {
    for (const e of events) {
      if (e.kind === 'start') this.flash('Valendo!', 1200);
      if (e.kind === 'lap') {
        this.flash(`Volta ${formatLap(e.time)}${e.best ? '  RECORDE!' : ''}`, 3000);
        if (e.best) {
          this.records[this.scenarioId] = e.time;
          localStorage.setItem(RECORDS_KEY, JSON.stringify(this.records));
        }
      }
    }
  }

  private statusMessage(now: number): string {
    if (this.loadingName) return `Carregando ${this.loadingName}…`;
    if (now < this.toastUntil) return this.toast;
    if (this.drone.crashed) return `CRASH! ${this.controlLabel('reset')} para recomeçar`;
    if (!this.drone.armed) return this.sticks.throttle > 0.1 ? this.armHint() : `DESARMADO: ${this.controlLabel('arm')} para armar`;
    return '';
  }
}
