/** Som de motor sintetizado: dois osciladores (zumbido dos motores) + ruído de vento proporcional à velocidade. */
export class MotorSound {
  enabled = true;
  private ctx?: AudioContext;
  private oscA?: OscillatorNode;
  private oscB?: OscillatorNode;
  private motorGain?: GainNode;
  private windGain?: GainNode;
  private filter?: BiquadFilterNode;

  /** Precisa ser chamado a partir de um gesto do usuário (política de autoplay). */
  start(): void {
    if (this.ctx) {
      void this.ctx.resume();
      return;
    }
    const ctx = new AudioContext();
    this.ctx = ctx;
    const master = ctx.createGain();
    master.gain.value = 0.35;
    master.connect(ctx.destination);

    this.filter = ctx.createBiquadFilter();
    this.filter.type = 'lowpass';
    this.filter.frequency.value = 1200;
    this.motorGain = ctx.createGain();
    this.motorGain.gain.value = 0;
    this.filter.connect(this.motorGain).connect(master);
    this.oscA = ctx.createOscillator();
    this.oscB = ctx.createOscillator();
    this.oscA.type = 'sawtooth';
    this.oscB.type = 'square';
    this.oscA.connect(this.filter);
    this.oscB.connect(this.filter);
    this.oscA.start();
    this.oscB.start();

    const noise = ctx.createBufferSource();
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    noise.buffer = buffer;
    noise.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 700;
    band.Q.value = 0.6;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    noise.connect(band).connect(this.windGain).connect(master);
    noise.start();
  }

  /** thrustFraction: empuxo / empuxo máximo (0..1); speed em m/s. */
  update(thrustFraction: number, speed: number, armed: boolean): void {
    if (!this.ctx || !this.oscA || !this.oscB || !this.motorGain || !this.windGain || !this.filter) return;
    const t = this.ctx.currentTime;
    const on = this.enabled ? 1 : 0;
    const f = 90 + 560 * Math.sqrt(thrustFraction);
    this.oscA.frequency.setTargetAtTime(f, t, 0.02);
    this.oscB.frequency.setTargetAtTime(f * 1.503, t, 0.02);
    this.filter.frequency.setTargetAtTime(600 + 2400 * thrustFraction, t, 0.05);
    this.motorGain.gain.setTargetAtTime(armed ? on * (0.08 + 0.22 * Math.sqrt(thrustFraction)) : 0, t, 0.05);
    this.windGain.gain.setTargetAtTime(on * Math.min(0.5, speed / 80), t, 0.1);
  }
}
