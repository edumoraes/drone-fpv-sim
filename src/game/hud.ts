import type { Sticks } from '../physics/drone';
import type { CameraView } from './settings';

export interface HudState {
  armed: boolean;
  crashed: boolean;
  mode: 'acro' | 'angle';
  throttle: number;
  speedKmh: number;
  altitude: number;
  flightTime: number;
  view: CameraView;
  sticks: Sticks;
  inputName: string;
  fps: number;
  message: string;
  showSticks: boolean;
}

const VIEW_LABEL: Record<CameraView, string> = { fpv: 'FPV', chase: 'CHASE', los: 'LOS' };

function el(parent: HTMLElement, className: string, tag = 'div'): HTMLElement {
  const e = document.createElement(tag);
  e.className = className;
  parent.appendChild(e);
  return e;
}

function setText(e: HTMLElement, text: string): void {
  if (e.textContent !== text) e.textContent = text;
}

/** OSD no estilo Betaflight + visualização dos sticks (como as mãos no rádio do vídeo). */
export class Hud {
  private readonly root: HTMLElement;
  private readonly mode: HTMLElement;
  private readonly timer: HTMLElement;
  private readonly info: HTMLElement;
  private readonly crosshair: HTMLElement;
  private readonly message: HTMLElement;
  private readonly throttle: HTMLElement;
  private readonly speed: HTMLElement;
  private readonly altitude: HTMLElement;
  private readonly input: HTMLElement;
  private readonly sticksBox: HTMLElement;
  private readonly leftDot: HTMLElement;
  private readonly rightDot: HTMLElement;

  constructor(container: HTMLElement) {
    this.root = el(container, 'hud');
    this.mode = el(this.root, 'osd osd-tl');
    this.timer = el(this.root, 'osd osd-tc');
    this.info = el(this.root, 'osd osd-tr');
    this.crosshair = el(this.root, 'crosshair');
    this.message = el(this.root, 'osd osd-msg');
    const bl = el(this.root, 'osd osd-bl');
    this.throttle = el(bl, 'osd-line');
    this.speed = el(bl, 'osd-line');
    this.altitude = el(bl, 'osd-line');
    this.input = el(this.root, 'osd osd-br');
    this.sticksBox = el(this.root, 'sticks');
    this.leftDot = el(el(this.sticksBox, 'stick'), 'stick-dot');
    this.rightDot = el(el(this.sticksBox, 'stick'), 'stick-dot');
  }

  update(s: HudState): void {
    setText(this.mode, `${s.mode.toUpperCase()}  ${s.armed ? 'ARMED' : s.crashed ? 'CRASH' : 'DISARMED'}`);
    this.mode.classList.toggle('warn', !s.armed);
    const t = Math.floor(s.flightTime);
    setText(this.timer, `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`);
    setText(this.info, `${VIEW_LABEL[s.view]}  ${Math.round(s.fps)} FPS`);
    this.crosshair.style.display = s.view === 'fpv' ? '' : 'none';
    setText(this.message, s.message);
    this.message.style.display = s.message ? '' : 'none';
    setText(this.throttle, `THR ${String(Math.round(s.throttle * 100)).padStart(3, ' ')}%`);
    setText(this.speed, `${String(Math.round(s.speedKmh)).padStart(3, ' ')} KM/H`);
    setText(this.altitude, `ALT ${s.altitude.toFixed(1)} M`);
    setText(this.input, s.inputName);

    this.sticksBox.style.display = s.showSticks ? '' : 'none';
    const pos = (dot: HTMLElement, x: number, y: number) => {
      dot.style.left = `${50 + x * 50}%`;
      dot.style.top = `${50 - y * 50}%`;
    };
    pos(this.leftDot, s.sticks.yaw, s.sticks.throttle * 2 - 1);
    pos(this.rightDot, s.sticks.roll, s.sticks.pitch);
  }
}
