import type { ItemRarity } from '../../types';
import { triggerBellHit, triggerCathedralChord, triggerCrystalChime } from './noiseAndReverb';
import { EPS, randRange, type SynthRuntime } from './types';

export function synthPickup(rt: SynthRuntime, rarity: ItemRarity): void {
  const ctx = rt.readyCtx();
  if (!ctx) return;

  const now = ctx.currentTime;

  const patterns: Record<
    ItemRarity,
    { notes: number[]; step: number; decay: number; vol: number; pad?: number[] }
  > = {
    common: {
      notes: [587.33, 880.0],
      step: 0.075,
      decay: 0.34,
      vol: 0.14,
    },
    uncommon: {
      notes: [587.33, 698.46, 880.0],
      step: 0.07,
      decay: 0.44,
      vol: 0.15,
    },
    rare: {
      notes: [587.33, 698.46, 880.0, 1174.66],
      step: 0.068,
      decay: 0.58,
      vol: 0.16,
    },
    epic: {
      notes: [587.33, 880.0, 1046.5, 1318.51, 1396.91],
      step: 0.068,
      decay: 0.75,
      vol: 0.17,
      pad: [293.66, 440.0],
    },
    legendary: {
      notes: [587.33, 698.46, 880.0, 1046.5, 1318.51, 1760.0, 2349.32],
      step: 0.065,
      decay: 1.05,
      vol: 0.19,
      pad: [146.83, 293.66, 440.0, 659.25],
    },
  };

  const cfg = patterns[rarity] ?? patterns.common;

  for (let i = 0; i < cfg.notes.length; i++) {
    const t0 = now + i * cfg.step;
    triggerCrystalChime(
      rt,
      ctx,
      cfg.notes[i],
      t0,
      cfg.decay,
      cfg.vol,
      rarity === 'legendary' || rarity === 'epic' ? 0.65 : 0.45
    );
  }

  if (cfg.pad) {
    const padDur = rarity === 'legendary' ? 1.75 : 1.15;
    const padFilter = ctx.createBiquadFilter();
    const padGain = ctx.createGain();
    padFilter.type = 'lowpass';
    padFilter.frequency.setValueAtTime(1400, now);
    padFilter.frequency.exponentialRampToValueAtTime(480, now + padDur);
    padGain.gain.setValueAtTime(EPS, now);
    padGain.gain.linearRampToValueAtTime(0.11, now + 0.18);
    padGain.gain.exponentialRampToValueAtTime(EPS, now + padDur);
    padFilter.connect(padGain);
    const pr = rt.routeToBus(padGain, 0.75, 0.75);

    const oscs: OscillatorNode[] = [];
    for (let i = 0; i < cfg.pad.length; i++) {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(cfg.pad[i], now);
      osc.connect(padFilter);
      osc.start(now);
      osc.stop(now + padDur + 0.03);
      oscs.push(osc);
    }
    rt.bindGroupCleanup(oscs, [padFilter, padGain, ...pr]);
  }
}

export function synthChestOpen(rt: SynthRuntime): void {
  const ctx = rt.readyCtx();
  if (!ctx) return;

  const now = ctx.currentTime;

  const latch = ctx.createOscillator();
  const lg = ctx.createGain();
  latch.type = 'square';
  latch.frequency.setValueAtTime(1950, now);
  latch.frequency.exponentialRampToValueAtTime(620, now + 0.045);
  lg.gain.setValueAtTime(0.14, now);
  lg.gain.exponentialRampToValueAtTime(EPS, now + 0.055);
  latch.connect(lg);
  const lr = rt.routeToBus(lg, 1.0, 0.25);
  latch.start(now);
  latch.stop(now + 0.06);
  rt.bindCleanup(latch, [lg, ...lr]);

  const creak = ctx.createOscillator();
  const mod = ctx.createOscillator();
  const modGain = ctx.createGain();
  const woodFilter = ctx.createBiquadFilter();
  const creakGain = ctx.createGain();

  creak.type = 'sawtooth';
  mod.type = 'sine';
  creak.frequency.setValueAtTime(165, now + 0.06);
  creak.frequency.linearRampToValueAtTime(285, now + 0.24);
  creak.frequency.linearRampToValueAtTime(195, now + 0.44);
  mod.frequency.setValueAtTime(18, now + 0.06);
  modGain.gain.setValueAtTime(22, now + 0.06);

  woodFilter.type = 'bandpass';
  woodFilter.frequency.setValueAtTime(680, now + 0.06);
  woodFilter.Q.setValueAtTime(4.8, now + 0.06);

  creakGain.gain.setValueAtTime(EPS, now + 0.06);
  creakGain.gain.linearRampToValueAtTime(0.13, now + 0.14);
  creakGain.gain.linearRampToValueAtTime(0.09, now + 0.3);
  creakGain.gain.exponentialRampToValueAtTime(EPS, now + 0.46);

  mod.connect(modGain);
  modGain.connect(creak.frequency);
  creak.connect(woodFilter);
  woodFilter.connect(creakGain);
  const cr = rt.routeToBus(creakGain, 0.95, 0.32);

  creak.start(now + 0.06);
  mod.start(now + 0.06);
  creak.stop(now + 0.48);
  mod.stop(now + 0.48);
  rt.bindGroupCleanup([creak, mod], [modGain, woodFilter, creakGain, ...cr]);

  const discovery = [440.0, 587.33, 698.46, 880.0];
  for (let i = 0; i < discovery.length; i++) {
    triggerCrystalChime(rt, ctx, discovery[i], now + 0.3 + i * 0.085, 0.65, 0.13, 0.55);
  }
}

export function synthShrineKindle(rt: SynthRuntime): void {
  const ctx = rt.readyCtx();
  const { pinkNoiseBuffer, whiteNoiseBuffer } = rt.getBuffers();
  if (!ctx || !pinkNoiseBuffer) return;

  const now = ctx.currentTime;

  const ff = ctx.createBiquadFilter();
  const fg = ctx.createGain();
  ff.type = 'lowpass';
  ff.frequency.setValueAtTime(220, now);
  ff.frequency.exponentialRampToValueAtTime(2600, now + 0.24);
  ff.frequency.exponentialRampToValueAtTime(480, now + 1.25);
  ff.Q.setValueAtTime(1.6, now);
  fg.gain.setValueAtTime(EPS, now);
  fg.gain.linearRampToValueAtTime(0.32, now + 0.18);
  fg.gain.exponentialRampToValueAtTime(EPS, now + 1.3);
  const flame = rt.startNoise(ctx, pinkNoiseBuffer, now, 1.35);
  flame.connect(ff);
  ff.connect(fg);
  const fr = rt.routeToBus(fg, 0.95, 0.55);
  rt.bindCleanup(flame, [ff, fg, ...fr]);

  const thump = ctx.createOscillator();
  const tg = ctx.createGain();
  thump.type = 'sine';
  thump.frequency.setValueAtTime(110, now + 0.05);
  thump.frequency.exponentialRampToValueAtTime(36, now + 0.55);
  tg.gain.setValueAtTime(0.24, now + 0.05);
  tg.gain.exponentialRampToValueAtTime(EPS, now + 0.6);
  thump.connect(tg);
  const tr = rt.routeToBus(tg, 1.0, 0.3);
  thump.start(now + 0.05);
  thump.stop(now + 0.62);
  rt.bindCleanup(thump, [tg, ...tr]);

  for (let i = 0; i < 7; i++) {
    const t0 = now + 0.2 + i * 0.14 + randRange(0, 0.06);
    const hp = ctx.createBiquadFilter();
    const pg = ctx.createGain();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(randRange(2400, 4800), t0);
    pg.gain.setValueAtTime(randRange(0.05, 0.1), t0);
    pg.gain.exponentialRampToValueAtTime(EPS, t0 + 0.032);
    const pop = rt.startNoise(ctx, whiteNoiseBuffer ?? pinkNoiseBuffer, t0, 0.04);
    pop.connect(hp);
    hp.connect(pg);
    const pr = rt.routeToBus(pg, 0.9, 0.3);
    rt.bindCleanup(pop, [hp, pg, ...pr]);
  }

  const choirNotes = [146.83, 220.0, 293.66, 329.63, 349.23];
  const choirDur = 2.6;
  const f1 = ctx.createBiquadFilter();
  const f2 = ctx.createBiquadFilter();
  const choirMix = ctx.createGain();

  f1.type = 'bandpass';
  f1.frequency.setValueAtTime(460, now + 0.15);
  f1.Q.setValueAtTime(2.6, now + 0.15);

  f2.type = 'bandpass';
  f2.frequency.setValueAtTime(1020, now + 0.15);
  f2.Q.setValueAtTime(3.0, now + 0.15);

  choirMix.gain.setValueAtTime(EPS, now + 0.15);
  choirMix.gain.linearRampToValueAtTime(0.24, now + 0.85);
  choirMix.gain.exponentialRampToValueAtTime(EPS, now + choirDur);

  f1.connect(choirMix);
  f2.connect(choirMix);
  const chr = rt.routeToBus(choirMix, 0.65, 0.88);

  const choirOscs: OscillatorNode[] = [];
  for (let i = 0; i < choirNotes.length; i++) {
    for (let d = -1; d <= 1; d += 2) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(choirNotes[i] * (1 + d * 0.0045), now + 0.15);
      osc.connect(f1);
      osc.connect(f2);
      osc.start(now + 0.15);
      osc.stop(now + choirDur + 0.05);
      choirOscs.push(osc);
    }
  }
  rt.bindGroupCleanup(choirOscs, [f1, f2, choirMix, ...chr]);
}

export function synthLevelUp(rt: SynthRuntime): void {
  const ctx = rt.readyCtx();
  if (!ctx) return;

  const now = ctx.currentTime;

  triggerCathedralChord(rt, ctx, [73.42, 146.83, 174.61, 220.0], now, 0.62, 0.17, 720);
  triggerBellHit(rt, ctx, 293.66, now, 1.1, 0.11, 0.65);

  triggerCathedralChord(rt, ctx, [65.41, 130.81, 196.0, 261.63], now + 0.44, 0.48, 0.16, 860);
  triggerBellHit(rt, ctx, 329.63, now + 0.44, 0.9, 0.1, 0.65);

  triggerCathedralChord(
    rt,
    ctx,
    [73.42, 110.0, 146.83, 220.0, 293.66, 440.0],
    now + 0.86,
    1.95,
    0.22,
    1250
  );
  triggerBellHit(rt, ctx, 587.33, now + 0.86, 2.1, 0.16, 0.82);
  triggerBellHit(rt, ctx, 880.0, now + 1.02, 1.8, 0.12, 0.85);
}

export function synthSealBreak(rt: SynthRuntime): void {
  const ctx = rt.readyCtx();
  const { pinkNoiseBuffer, whiteNoiseBuffer } = rt.getBuffers();
  if (!ctx || !pinkNoiseBuffer) return;

  const now = ctx.currentTime;

  const cbp = ctx.createBiquadFilter();
  const cg = ctx.createGain();
  cbp.type = 'bandpass';
  cbp.frequency.setValueAtTime(1450, now);
  cbp.Q.setValueAtTime(1.1, now);
  cg.gain.setValueAtTime(0.36, now);
  cg.gain.exponentialRampToValueAtTime(EPS, now + 0.14);
  const crack = rt.startNoise(ctx, whiteNoiseBuffer ?? pinkNoiseBuffer, now, 0.16);
  crack.connect(cbp);
  cbp.connect(cg);
  const cr = rt.routeToBus(cg, 1.0, 0.65);
  rt.bindCleanup(crack, [cbp, cg, ...cr]);

  for (let i = 0; i < 8; i++) {
    const t0 = now + 0.04 + i * 0.095 + randRange(0, 0.04);
    const sf = ctx.createBiquadFilter();
    const sg = ctx.createGain();
    sf.type = 'bandpass';
    sf.frequency.setValueAtTime(randRange(480, 1650), t0);
    sf.Q.setValueAtTime(randRange(2.2, 4.8), t0);
    sg.gain.setValueAtTime(0.18 * (1 - i * 0.09), t0);
    sg.gain.exponentialRampToValueAtTime(EPS, t0 + randRange(0.06, 0.13));
    const stone = rt.startNoise(ctx, pinkNoiseBuffer, t0, 0.15);
    stone.connect(sf);
    sf.connect(sg);
    const sr = rt.routeToBus(sg, 0.95, 0.5);
    rt.bindCleanup(stone, [sf, sg, ...sr]);
  }

  const sub = ctx.createOscillator();
  const subGain = ctx.createGain();
  sub.type = 'sine';
  sub.frequency.setValueAtTime(92, now);
  sub.frequency.exponentialRampToValueAtTime(24, now + 1.65);
  subGain.gain.setValueAtTime(0.38, now);
  subGain.gain.exponentialRampToValueAtTime(EPS, now + 1.85);
  sub.connect(subGain);
  const subR = rt.routeToBus(subGain, 1.0, 0.55);
  sub.start(now);
  sub.stop(now + 1.9);
  rt.bindCleanup(sub, [subGain, ...subR]);

  triggerBellHit(rt, ctx, 146.83, now + 0.08, 2.6, 0.22, 0.9);
  triggerBellHit(rt, ctx, 220.0, now + 0.18, 2.3, 0.14, 0.9);
  triggerBellHit(rt, ctx, 311.13, now + 0.34, 2.1, 0.09, 0.92);
}
