// All sources are local Web Audio voices. A single gesture starts the mix on iOS.
export class StreetSound {
  ctx?: AudioContext;
  private bus?: GainNode;
  private noise?: AudioBuffer;
  private beat = 0;
  private pulse = 0;
  muted = false;
  start() {
    if (!window.AudioContext) return;
    if (!this.ctx) {
      const c = (this.ctx = new AudioContext());
      const comp = c.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.ratio.value = 5;
      comp.connect(c.destination);
      const bus = (this.bus = c.createGain());
      bus.connect(comp);
      this.noise = c.createBuffer(1, c.sampleRate * 3, c.sampleRate);
      const data = this.noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      for (const [hz, gain, rate] of [
        [330, 0.105, 0.88],
        [2700, 0.008, 1.35],
        [90, 0.16, 0.72],
      ]) {
        const src = c.createBufferSource(),
          filter = c.createBiquadFilter(),
          env = c.createGain();
        src.buffer = this.noise;
        src.loop = true;
        src.playbackRate.value = rate;
        filter.type = "lowpass";
        filter.frequency.value = hz;
        env.gain.value = gain;
        src.connect(filter).connect(env).connect(bus);
        src.start();
      }
    }
    void this.ctx.resume().catch(() => {});
    this.volume();
  }
  volume() {
    if (this.ctx)
      this.bus!.gain.setTargetAtTime(
        this.muted ? 0 : 0.84,
        this.ctx.currentTime,
        0.02,
      );
  }
  pause() {
    void this.ctx?.suspend().catch(() => {});
  }
  private voice(
    hz: number,
    end: number,
    length: number,
    level: number,
    pan = 0,
    delay = 0,
    noise = false,
  ) {
    const c = this.ctx;
    if (!c || this.muted || level < 0.0005) return;
    const t = c.currentTime + delay;
    const source = noise ? c.createBufferSource() : c.createOscillator();
    const env = c.createGain(),
      p = c.createStereoPanner();
    let freq: AudioParam;
    if (source instanceof AudioBufferSourceNode) {
      source.buffer = this.noise!;
      const filter = c.createBiquadFilter();
      filter.type = "lowpass";
      filter.Q.value = 0.8;
      source.connect(filter).connect(env);
      freq = filter.frequency;
      source.start(t, Math.random() * 0.5);
    } else {
      source.type = "sine";
      source.connect(env);
      freq = source.frequency;
      source.start(t);
    }
    freq.setValueAtTime(hz, t);
    freq.exponentialRampToValueAtTime(end, t + length * 0.78);
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(level, t + 0.004);
    env.gain.exponentialRampToValueAtTime(0.0001, t + length);
    p.pan.value = pan;
    env.connect(p).connect(this.bus!);
    source.stop(t + length + 0.01);
  }
  step(speed: number, volume: number, pan: number) {
    const v = volume * (0.5 + speed * 0.19);
    this.voice(230, 64, 0.145, v * 0.12, pan);
    this.voice(
      1500 + Math.random() * 900,
      350,
      0.13,
      v * 0.095,
      pan,
      0.003,
      true,
    );
    this.voice(3200, 800, 0.105, v * 0.027, pan, 0.067, true);
  }
  cloth(pan = 0) {
    this.voice(500, 3400, 0.34, 0.068, pan, 0, true);
    this.voice(6400, 1400, 0.102, 0.115, pan, 0.19, true);
    this.voice(1600, 720, 0.055, 0.052, pan, 0.23);
  }
  crack(pan: number, v: number) {
    this.voice(8900, 320, 0.37, v * 0.92, pan, 0, true);
    this.voice(186, 40, 0.41, v * 0.88, pan);
    this.voice(2100, 120, 0.6, v * 0.47, pan, 0.018, true);
    for (const [delay, g] of [
      [0.085, 0.26],
      [0.185, 0.15],
      [0.32, 0.085],
      [0.5, 0.034],
    ]) {
      this.voice(2500, 190, 0.52, v * g, -pan * 0.45, delay, true);
    }
  }
  thud(pan: number) {
    this.voice(137, 39, 0.42, 0.6, pan);
    this.voice(1450, 120, 0.44, 0.29, pan, 0, true);
  }
  tick(dt: number, heat: number, car: number, pan: number) {
    if (!this.ctx || this.muted) return;
    this.beat -= dt;
    if (this.beat <= 0) {
      this.beat += 0.36;
      const i = this.pulse++ % 16;
      if (heat > 0.35 && i % 2 === 0) {
        this.voice(101, 48, 0.28, 0.22 * heat);
        this.voice(85, 42, 0.22, 0.16 * heat, 0, 0.155);
      }
      const g = car * (1 - heat * 0.86);
      if ([0, 3, 6, 8, 11, 14].includes(i)) {
        const note = [
          55, 55, 55, 65.41, 49, 49, 49, 49, 55, 55, 55, 82.4, 49, 49, 73.42,
          49,
        ][i];
        this.voice(note * 1.03, note, 0.69, 0.19 * g, pan);
        this.voice(note * 2, note * 2, 0.54, 0.055 * g, pan);
        this.voice(193, 45, 0.24, 0.14 * g, pan);
      }
      if (i % 4 === 2) this.voice(3500, 460, 0.16, 0.07 * g, pan, 0, true);
      if (i % 2) this.voice(8200, 3700, 0.07, 0.024 * g, pan, 0, true);
      if (i % 8 === 0 && Math.random() < 0.45) {
        this.voice(1900, 2950, 0.17, 0.015, -0.8);
        this.voice(2600, 1860, 0.19, 0.01, -0.76, 0.14);
      }
    }
  }
}
