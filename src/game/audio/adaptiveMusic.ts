/** Procedural Adaptive PS1/PS2 Dark-Gothic Soundtrack Engine (ELDERMIRE: NIGHT OF ASH). */

import {
  CHOIR_FORMANTS,
  MUSIC_THEMES,
  MUSIC_THEME_IDS,
  midiToHz,
  resolveThemeFromState,
  type DrumStep,
  type MusicGameState,
  type MusicThemeDef,
  type MusicThemeId,
} from './musicThemes';

export type { MusicGameState, MusicThemeId } from './musicThemes';
export { resolveThemeFromState } from './musicThemes';

export interface AdaptiveMusicOptions {
  context?: AudioContext;
  destination?: AudioNode;
  volume?: number;
  crossfadeSec?: number;
}

type N = AudioNode;
type Bus = { gain: GainNode; filter: BiquadFilterNode };
type Cur = { next: number; bar: number; step: number; active: boolean; fadeUntil: number };

const EPS = 1e-4, WARM_HZ = 4200, PAUSED_HZ = 1350, PAUSED_DUCK = 0.32;
const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

const ramp = (p: AudioParam, val: number, now: number, tau: number): void => {
  p.cancelScheduledValues(now);
  p.setTargetAtTime(val, now, tau);
};

const sweep = (p: AudioParam, a: number, b: number, t: number, d: number): void => {
  p.setValueAtTime(Math.max(EPS, a), t);
  p.exponentialRampToValueAtTime(Math.max(EPS, b), t + Math.max(0.005, d));
};

export class AdaptiveMusicEngine {
  private ctx?: AudioContext;
  private ownsCtx = false;
  private dest?: N;
  private disposed = false;

  private master?: GainNode;
  private lp?: BiquadFilterNode;
  private vibLfo?: OscillatorNode;
  private vibOut?: GainNode;
  private rev: N[] = [];
  private noise?: AudioBuffer;
  private buses: Partial<Record<MusicThemeId, Bus>> = {};

  private volume = 0.55;
  private muted = false;
  private fadeSec = 1.8;
  private running = false;
  private timer?: ReturnType<typeof setInterval>;
  private target: MusicThemeId = 'hearth';
  private state: MusicGameState = {
    inSafeZone: true, inCombat: false, bossActive: false, bloodMoon: false, paused: false,
  };
  private cur = {} as Record<MusicThemeId, Cur>;

  constructor(ctxOrOpts?: AudioContext | AdaptiveMusicOptions, destination?: N) {
    this.reset(0, 'hearth');
    if (ctxOrOpts && 'createGain' in ctxOrOpts) {
      this.ctx = ctxOrOpts; this.dest = destination;
    } else if (ctxOrOpts) {
      this.ctx = ctxOrOpts.context;
      this.dest = ctxOrOpts.destination ?? destination;
      this.volume = clamp(ctxOrOpts.volume ?? 0.55, 0, 1);
      this.fadeSec = clamp(ctxOrOpts.crossfadeSec ?? 1.8, 0.15, 6);
    }
  }

  attachContext(ctx: AudioContext, destination?: N): void {
    if (this.disposed || (this.ctx === ctx && this.dest === destination && this.master)) return;
    this.dropGraph();
    this.ctx = ctx; this.ownsCtx = false; this.dest = destination;
    if (this.running) this.activate(ctx, 0.12);
  }

  start(): void {
    if (this.disposed) return;
    if (!this.alive() && typeof window !== 'undefined') {
      const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (Ctor) { this.ctx = new Ctor(); this.ownsCtx = true; }
    }
    const ctx = this.alive();
    if (!ctx) return;
    if (ctx.state === 'suspended') void ctx.resume().catch(() => {});
    if (this.running) return;
    this.running = true;
    this.activate(ctx, 0.18);
    this.timer = setInterval(() => this.tick(), 25);
    this.tick();
  }

  stop(): void {
    if (!this.running) return;
    this.running = false;
    if (this.timer !== undefined) { clearInterval(this.timer); this.timer = undefined; }
    this.syncMaster(0.08);
    for (const id of MUSIC_THEME_IDS) this.cur[id].active = false;
  }

  dispose(): void {
    if (this.disposed) return;
    this.stop();
    this.disposed = true;
    this.dropGraph();
    const ctx = this.alive();
    if (this.ownsCtx && ctx) void ctx.close().catch(() => {});
    this.ctx = this.dest = undefined; this.ownsCtx = false;
  }

  setVolume(v: number): void { this.volume = clamp(Number.isFinite(v) ? v : 0.55, 0, 1); this.syncMaster(0.06); }
  getVolume(): number { return this.volume; }
  setMuted(m: boolean): void { if (Boolean(m) !== this.muted) { this.muted = Boolean(m); this.syncMaster(0.06); } }
  isMuted(): boolean { return this.muted; }
  isRunning(): boolean { return this.running; }
  getActiveTheme(): MusicThemeId { return this.target; }

  setState(partial: Partial<MusicGameState>): void {
    const wasPaused = this.state.paused;
    this.state = { ...this.state, ...partial };
    const next = resolveThemeFromState(this.state);
    if (next !== this.target) this.setTheme(next, false);
    if (this.state.paused !== wasPaused) this.syncMaster(0.22);
  }

  setTheme(theme: MusicThemeId, immediate = false): void {
    if (!MUSIC_THEMES[theme] || (theme === this.target && !immediate)) return;
    const prev = this.target, now = this.alive()?.currentTime ?? 0;
    this.target = theme;
    if (immediate) {
      this.reset(now + 0.04, theme);
    } else {
      if (this.cur[prev].active) this.cur[prev].fadeUntil = now + this.fadeSec + 0.4;
      const c = this.cur[theme];
      this.cur[theme] = c.active ? { ...c, fadeUntil: Infinity } : { next: now + 0.04, bar: 0, step: 0, active: true, fadeUntil: Infinity };
    }
    this.syncBuses(immediate);
  }

  update(_dt: number, state?: Partial<MusicGameState>): void {
    if (this.disposed) return;
    if (state) this.setState(state);
    if (this.running) this.tick();
  }

  private alive() { return this.ctx && this.ctx.state !== 'closed' ? this.ctx : undefined; }

  private activate(ctx: AudioContext, tau: number) {
    this.buildGraph();
    this.reset(ctx.currentTime + 0.05, this.target);
    this.syncBuses(true);
    this.syncMaster(tau);
  }

  private reset(t: number, active: MusicThemeId) {
    for (const id of MUSIC_THEME_IDS) {
      const on = id === active;
      this.cur[id] = { next: t, bar: 0, step: 0, active: on, fadeUntil: on ? Infinity : 0 };
    }
  }

  private gn(val: number, dest?: N) {
    const g = this.ctx!.createGain(); g.gain.value = val;
    if (dest) g.connect(dest);
    return g;
  }

  private flt(type: BiquadFilterType, freq: number, q: number, dest?: N) {
    const f = this.ctx!.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    if (dest) f.connect(dest);
    return f;
  }

  private env(t: number, atk: number, dur: number, rel: number, peak: number, dest: N, sus = 0.9) {
    const g = this.ctx!.createGain(), p = Math.max(EPS, peak);
    g.gain.setValueAtTime(EPS, t);
    g.gain.linearRampToValueAtTime(p, t + atk);
    if (dur > atk + 0.04) g.gain.setValueAtTime(Math.max(EPS, p * sus), t + dur - 0.06);
    g.gain.exponentialRampToValueAtTime(EPS, Math.max(t + atk + 0.01, t + dur + rel));
    g.connect(dest); return g;
  }

  private osc(type: OscillatorType, freq: number, det: number, t: number, end: number, dest: N) {
    const o = this.ctx!.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t);
    if (det) o.detune.setValueAtTime(det, t);
    o.connect(dest); o.start(t); o.stop(end); return o;
  }

  private vib(cents: number, t: number, dur: number, oscs: OscillatorNode[]) {
    if (!this.ctx || !this.vibOut || !oscs.length) return;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(cents, t + Math.min(0.35, dur * 0.25));
    g.gain.setValueAtTime(0, t + dur + 0.05);
    this.vibOut.connect(g);
    for (const o of oscs) g.connect(o.detune);
    oscs[0].onended = () => { try { this.vibOut?.disconnect(g); g.disconnect(); } catch {} };
  }

  private buildGraph() {
    const ctx = this.alive();
    if (this.master || !ctx) return;

    this.master = this.gn(0, this.dest ?? ctx.destination);
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 3.5; comp.connect(this.master);
    this.lp = this.flt('lowpass', WARM_HZ, 0.55, comp);

    const wet = this.gn(0.42, this.lp), mrg = ctx.createChannelMerger(2); mrg.connect(wet);
    const revIn = this.gn(0.9), hp = this.flt('highpass', 135, 0.7); revIn.connect(hp);
    const mkDel = (s: number) => { const d = ctx.createDelay(1); d.delayTime.value = s; hp.connect(d); return d; };
    const dL = mkDel(0.265), dR = mkDel(0.375);
    const fL = this.flt('lowpass', 2150, 0.7), fR = this.flt('lowpass', 1950, 0.7);
    dL.connect(fL); dR.connect(fR);
    fL.connect(this.gn(0.44, dR)); fR.connect(this.gn(0.42, dL));
    fL.connect(mrg, 0, 0); fR.connect(mrg, 0, 1);
    this.rev = [dL, dR, fL, fR, revIn];

    for (const id of MUSIC_THEME_IDS) {
      const m = MUSIC_THEMES[id].mix, gain = this.gn(id === this.target ? 1 : 0, this.lp);
      gain.connect(this.gn(m.reverbSend, revIn));
      this.buses[id] = { gain, filter: this.flt('lowpass', m.filterCutoffHz, 0.6, gain) };
    }

    this.vibOut = this.gn(1);
    this.vibLfo = ctx.createOscillator(); this.vibLfo.frequency.value = 5.1;
    this.vibLfo.connect(this.vibOut); this.vibLfo.start();

    const len = Math.floor(ctx.sampleRate * 0.6);
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const ch = this.noise.getChannelData(0);
    for (let i = 0, lp = 0; i < len; i++) ch[i] = clamp((lp = lp * 0.82 + (Math.random() * 2 - 1) * 0.45) * 1.5, -1, 1);
  }

  private dropGraph() {
    if (!this.master) return;
    try { this.vibLfo?.stop(); } catch {}
    for (const n of [...this.rev, this.vibLfo, this.vibOut, this.lp, this.master]) { try { n?.disconnect(); } catch {} }
    this.rev = []; this.buses = {};
    this.vibLfo = this.vibOut = this.lp = this.master = this.noise = undefined;
  }

  private syncMaster(tau: number) {
    const ctx = this.alive();
    if (!ctx || !this.master || !this.lp) return;
    const now = ctx.currentTime, duck = this.state.paused ? PAUSED_DUCK : 1;
    ramp(this.master.gain, this.running && !this.muted ? this.volume * 0.72 * duck : 0, now, tau);
    ramp(this.lp.frequency, this.state.paused ? PAUSED_HZ : WARM_HZ, now, tau);
  }

  private syncBuses(immediate: boolean) {
    const ctx = this.alive();
    if (!ctx) return;
    const now = ctx.currentTime, tau = Math.max(0.1, this.fadeSec / 3.2);
    for (const id of MUSIC_THEME_IDS) {
      const p = this.buses[id]?.gain.gain; if (!p) continue;
      const g = id === this.target ? 1 : 0;
      if (immediate) { p.cancelScheduledValues(now); p.setValueAtTime(g, now); } else ramp(p, g, now, tau);
    }
  }

  private tick() {
    if (!this.running || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime, horizon = now + 0.14;
    for (const id of MUSIC_THEME_IDS) {
      const c = this.cur[id], b = this.buses[id];
      if (!c.active || !b) continue;
      if (id !== this.target && now >= c.fadeUntil) { c.active = false; continue; }
      if (c.next < now - 0.25) c.next = now + 0.03;
      const th = MUSIC_THEMES[id], stepSec = 60 / (th.bpm * th.stepsPerBeat);
      while (c.next < horizon) {
        this.step(th, b.filter, c.bar, c.step, c.next, stepSec);
        c.next += stepSec;
        if (++c.step >= th.stepsPerBar) { c.step = 0; c.bar = (c.bar + 1) % th.bars.length; }
      }
    }
  }

  private step(th: MusicThemeDef, dest: N, barIdx: number, s: number, t: number, sSec: number) {
    const { bass, voicing: v, arp, ostinato: ost, bell } = th.bars[barIdx % th.bars.length];
    const bSec = sSec * th.stepsPerBar, m = th.mix, hyb = m.padStyle === 'hybrid';
    if (s === 0) {
      if (m.droneGain) this.cello(dest, bass, t, bSec * 1.06, m.droneGain);
      if (m.padGain && v.length) {
        if (m.padStyle !== 'organ') this.choir(dest, v, t, bSec * 1.05, m.padGain * (hyb ? 0.8 : 1), m.choirFormant);
        if (m.padStyle !== 'choir') this.organ(dest, hyb ? v.slice(0, 3) : v, t, bSec * 0.94, m.padGain * (hyb ? 0.42 : 1));
      }
    }
    if (th.id === 'combat' && s === 8 && m.padGain) this.organ(dest, v.slice(0, 3), t, bSec * 0.46, m.padGain * 0.75);
    if (arp[s] != null && m.pluckGain) this.pluck(dest, arp[s]!, t, m.pluckGain * (s % th.stepsPerBeat ? 0.82 : 1) * (0.94 + Math.random() * 0.12), m.pluckStyle);
    if (ost?.[s] != null && m.ostinatoGain) this.ostinato(dest, ost[s]!, t, sSec * 1.15, m.ostinatoGain * (s % 8 ? 0.84 : 1.05));
    if (bell?.[s] != null && m.bellGain) this.bell(dest, bell[s]!, t, th.id === 'boss' ? 3.2 : 4.2, m.bellGain);
    const hit = m.drumGain ? (barIdx % 4 === 3 && th.drumFillPattern ? th.drumFillPattern : th.drumPattern)[s] : null;
    if (hit) this.drum(dest, hit, bass, t, m.drumGain);
  }

  private cello(dest: N, midi: number, t: number, dur: number, lvl: number) {
    const f = midiToHz(midi), rel = 0.38, end = t + dur + rel + 0.04;
    const lp = this.flt('lowpass', 240, 1.4, this.env(t, Math.min(0.32, dur * 0.22), dur, rel, lvl * 0.46, dest, 0.92));
    lp.frequency.setValueAtTime(240, t);
    lp.frequency.linearRampToValueAtTime(520, t + Math.min(0.65, dur * 0.35));
    lp.frequency.exponentialRampToValueAtTime(300, t + dur);
    this.vib(9, t, dur + rel, [this.osc('sawtooth', f, -4, t, end, lp), this.osc('triangle', f, 4, t, end, lp)]);
  }

  private organ(dest: N, notes: readonly number[], t: number, dur: number, lvl: number) {
    const rel = 0.55, end = t + dur + rel + 0.04;
    const lp = this.flt('lowpass', 1480, 0.9, this.env(t, Math.min(0.14, dur * 0.15), dur, rel, (lvl * 0.45) / Math.sqrt(notes.length), dest, 0.92));
    const rank = this.gn(0.24, lp);
    this.vib(5.5, t, dur + rel, notes.map((n, i) => {
      const f = midiToHz(n); this.osc('sawtooth', f * 2, 0, t, end, rank);
      return this.osc('triangle', f, (i & 1 ? 1 : -1) * 3.5, t, end, lp);
    }));
  }

  private pluck(dest: N, midi: number, t: number, lvl: number, style: 'harp' | 'lute' | 'harpsichord') {
    const f = midiToHz(midi), hc = style === 'harpsichord', dec = style === 'harp' ? 1.35 : style === 'lute' ? 0.85 : 0.36;
    const end = t + dec + 0.04, rest = hc ? 780 : 440, peak = Math.max(rest + 100, Math.min(hc ? 3800 : 2600, f * (hc ? 7 : 5.2)));
    const lp = this.flt('lowpass', peak, hc ? 2.2 : 1.1, this.env(t, 0.008, 0, dec, lvl * (hc ? 0.32 : 0.38), dest));
    sweep(lp.frequency, peak, rest, t, dec * 0.65);
    this.osc(hc ? 'sawtooth' : 'triangle', f, hc ? -8 : -5.5, t, end, lp);
    this.osc('sawtooth', hc ? f * 2 : f, hc ? 8 : 5.5, t, end, this.gn(hc ? 0.34 : 0.26, lp));
  }

  private ostinato(dest: N, midi: number, t: number, dur: number, lvl: number) {
    const f = midiToHz(midi), end = t + dur + 0.08;
    const lp = this.flt('lowpass', 1650, 1.8, this.env(t, 0.014, 0, dur + 0.05, lvl * 0.36, dest));
    sweep(lp.frequency, 1650, 380, t, dur);
    this.osc('sawtooth', f, -6, t, end, lp); this.osc('sawtooth', f, 6, t, end, lp);
  }

  private bell(dest: N, midi: number, t: number, dur: number, lvl: number) {
    const f0 = midiToHz(midi), end = t + dur + 0.05, lp = this.flt('lowpass', 3200, 0.7, dest);
    const car = this.osc('sine', f0, 0, t, end, this.env(t, 0.006, 0, dur, lvl * 0.35, lp));
    const mg = this.gn(f0 * 2.1); mg.connect(car.frequency);
    sweep(mg.gain, f0 * 2.1, Math.max(1, f0 * 0.08), t, dur * 0.32);
    this.osc('sine', f0 * 2.756, 0, t, end, mg);
    this.osc('sine', f0 * 1.189, 0, t, end, this.env(t, 0.01, 0, dur * 0.72, lvl * 0.14, lp));
  }

  private drum(dest: N, step: DrumStep, bass: number, t: number, lvl: number) {
    const vel = clamp(step.vel, 0.05, 1) * lvl, h = step.hit;
    const timp = h === 'timpani', tom = h === 'tom', rim = h === 'rim';
    const base = rim ? 185 : timp ? clamp(midiToHz(step.pitchMidi ?? bass), 46, 110) : tom ? clamp(midiToHz(step.pitchMidi ?? 43), 75, 150) : 45;
    const hi = rim ? 310 : timp ? base * 1.55 : tom ? base * 1.9 : 118, dec = rim ? 0.045 : timp ? 0.62 : tom ? 0.28 : 0.34;
    const env = this.env(t, 0.004, 0, dec, vel * (rim ? 0.24 : timp ? 0.68 : 0.62), dest);
    sweep(this.osc(rim ? 'triangle' : 'sine', hi, 0, t, t + dec + 0.03, env).frequency, hi, base, t, rim ? 0.03 : timp ? 0.065 : tom ? 0.07 : 0.085);
    if (!this.noise) return;
    const s = this.ctx!.createBufferSource(); s.buffer = this.noise;
    s.connect(this.env(t, 0.003, 0, 0.055, vel * 0.35, this.flt(rim ? 'bandpass' : 'lowpass', rim ? 1050 : tom ? 720 : timp ? 460 : 380, rim ? 3.2 : 0.8, dest)));
    s.start(t); s.stop(t + 0.075);
  }

  private choir(dest: N, notes: readonly number[], t: number, dur: number, lvl: number, fmt: keyof typeof CHOIR_FORMANTS) {
    const [f1, q1, f2, q2] = CHOIR_FORMANTS[fmt], rel = 0.85, end = t + dur + rel + 0.05;
    const env = this.env(t, Math.min(0.65, dur * 0.3), dur, rel, lvl * 1.05, dest, 0.92);
    const sum = this.gn(1 / Math.sqrt(notes.length));
    sum.connect(this.flt('bandpass', f1, q1, env));
    sum.connect(this.flt('bandpass', f2, q2, this.gn(0.72, env)));
    this.vib(10, t, dur + rel, notes.flatMap((n) => {
      const f = midiToHz(n); return [this.osc('sawtooth', f, -9, t, end, sum), this.osc('sawtooth', f, 9, t, end, sum)];
    }));
  }
}
