import type { Vec3Like } from '../../spatialAudio';
import { triggerBellHit, triggerCrystalChime } from './noiseAndReverb';
import { EPS, randRange, type SmashKind, type SynthRuntime } from './types';

export function synthUiClick(rt: SynthRuntime): void {
  const ctx = rt.readyCtx();
  if (!ctx) return;

  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(randRange(760, 860), now);
  osc.frequency.exponentialRampToValueAtTime(340, now + 0.032);
  g.gain.setValueAtTime(0.11, now);
  g.gain.exponentialRampToValueAtTime(EPS, now + 0.038);
  osc.connect(g);
  const r = rt.routeToBus(g, 1.0, 0.05);
  osc.start(now);
  osc.stop(now + 0.042);
  rt.bindCleanup(osc, [g, ...r]);
}

export function synthConsumable(rt: SynthRuntime, type: string): void {
  const ctx = rt.readyCtx();
  const { pinkNoiseBuffer, whiteNoiseBuffer } = rt.getBuffers();
  if (!ctx || !pinkNoiseBuffer) return;

  const now = ctx.currentTime;
  const key = (type || '').toLowerCase();

  if (key === 'heal' || key.includes('heal') || key.includes('flask') || key.includes('potion')) {
    for (let i = 0; i < 2; i++) {
      const t0 = now + i * 0.11;
      const gulp = ctx.createOscillator();
      const gg = ctx.createGain();
      gulp.type = 'sine';
      gulp.frequency.setValueAtTime(220, t0);
      gulp.frequency.exponentialRampToValueAtTime(490, t0 + 0.075);
      gg.gain.setValueAtTime(0.12, t0);
      gg.gain.exponentialRampToValueAtTime(EPS, t0 + 0.09);
      gulp.connect(gg);
      const r = rt.routeToBus(gg, 1.0, 0.18);
      gulp.start(t0);
      gulp.stop(t0 + 0.095);
      rt.bindCleanup(gulp, [gg, ...r]);
    }
    const notes = [293.66, 369.99, 440.0, 587.33];
    for (let i = 0; i < notes.length; i++) {
      triggerCrystalChime(rt, ctx, notes[i], now + 0.18 + i * 0.065, 0.55, 0.12, 0.5);
    }
    return;
  }

  if (key === 'stamina_regen' || key.includes('stamina') || key.includes('herb') || key.includes('moss')) {
    const sf = ctx.createBiquadFilter();
    const sg = ctx.createGain();
    sf.type = 'bandpass';
    sf.frequency.setValueAtTime(700, now);
    sf.frequency.exponentialRampToValueAtTime(2400, now + 0.22);
    sf.Q.setValueAtTime(1.8, now);
    sg.gain.setValueAtTime(EPS, now);
    sg.gain.linearRampToValueAtTime(0.14, now + 0.08);
    sg.gain.exponentialRampToValueAtTime(EPS, now + 0.26);
    const swish = rt.startNoise(ctx, pinkNoiseBuffer, now, 0.28);
    swish.connect(sf);
    sf.connect(sg);
    const r = rt.routeToBus(sg, 0.95, 0.3);
    rt.bindCleanup(swish, [sf, sg, ...r]);

    const notes = [440.0, 554.37, 659.25, 880.0];
    for (let i = 0; i < notes.length; i++) {
      triggerCrystalChime(rt, ctx, notes[i], now + 0.08 + i * 0.055, 0.42, 0.11, 0.42);
    }
    return;
  }

  if (key === 'weapon_ember' || key.includes('ember') || key.includes('fire')) {
    const ff = ctx.createBiquadFilter();
    const fg = ctx.createGain();
    ff.type = 'bandpass';
    ff.frequency.setValueAtTime(360, now);
    ff.frequency.exponentialRampToValueAtTime(2100, now + 0.16);
    ff.frequency.exponentialRampToValueAtTime(520, now + 0.65);
    ff.Q.setValueAtTime(1.2, now);
    fg.gain.setValueAtTime(EPS, now);
    fg.gain.linearRampToValueAtTime(0.26, now + 0.12);
    fg.gain.exponentialRampToValueAtTime(EPS, now + 0.7);
    const flame = rt.startNoise(ctx, pinkNoiseBuffer, now, 0.72);
    flame.connect(ff);
    ff.connect(fg);
    const fr = rt.routeToBus(fg, 1.0, 0.4);
    rt.bindCleanup(flame, [ff, fg, ...fr]);

    for (let i = 0; i < 5; i++) {
      const t0 = now + 0.1 + i * 0.085;
      const hp = ctx.createBiquadFilter();
      const cg = ctx.createGain();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(randRange(2600, 4400), t0);
      cg.gain.setValueAtTime(0.08, t0);
      cg.gain.exponentialRampToValueAtTime(EPS, t0 + 0.03);
      const crackle = rt.startNoise(ctx, whiteNoiseBuffer ?? pinkNoiseBuffer, t0, 0.04);
      crackle.connect(hp);
      hp.connect(cg);
      const cr = rt.routeToBus(cg, 0.9, 0.25);
      rt.bindCleanup(crackle, [hp, cg, ...cr]);
    }
    return;
  }

  if (key === 'weapon_frost' || key.includes('frost') || key.includes('ice')) {
    const cf = ctx.createBiquadFilter();
    const cg = ctx.createGain();
    cf.type = 'highpass';
    cf.frequency.setValueAtTime(2400, now);
    cg.gain.setValueAtTime(EPS, now);
    cg.gain.linearRampToValueAtTime(0.14, now + 0.08);
    cg.gain.exponentialRampToValueAtTime(EPS, now + 0.55);
    const chill = rt.startNoise(ctx, pinkNoiseBuffer, now, 0.58);
    chill.connect(cf);
    cf.connect(cg);
    const r = rt.routeToBus(cg, 0.9, 0.48);
    rt.bindCleanup(chill, [cf, cg, ...r]);

    const ice = [1567.98, 2093.0, 2637.02, 3135.96, 3951.07];
    for (let i = 0; i < ice.length; i++) {
      triggerCrystalChime(rt, ctx, ice[i], now + i * 0.055, 0.52, 0.09, 0.65);
    }
    return;
  }

  if (key === 'soul_xp' || key.includes('soul') || key.includes('xp')) {
    const notes = [329.63, 493.88, 659.25, 783.99, 987.77];
    for (let i = 0; i < notes.length; i++) {
      triggerCrystalChime(rt, ctx, notes[i], now + i * 0.07, 0.72, 0.13, 0.72);
    }
    return;
  }

  if (key === 'homeward' || key.includes('home') || key.includes('bone') || key.includes('warp')) {
    triggerBellHit(rt, ctx, 293.66, now, 1.6, 0.18, 0.85);
    const wf = ctx.createBiquadFilter();
    const wg = ctx.createGain();
    wf.type = 'bandpass';
    wf.frequency.setValueAtTime(280, now);
    wf.frequency.exponentialRampToValueAtTime(1600, now + 0.55);
    wf.frequency.exponentialRampToValueAtTime(220, now + 1.25);
    wf.Q.setValueAtTime(3.2, now);
    wg.gain.setValueAtTime(EPS, now);
    wg.gain.linearRampToValueAtTime(0.18, now + 0.45);
    wg.gain.exponentialRampToValueAtTime(EPS, now + 1.3);
    const warp = rt.startNoise(ctx, pinkNoiseBuffer, now, 1.35);
    warp.connect(wf);
    wf.connect(wg);
    const r = rt.routeToBus(wg, 0.85, 0.75);
    rt.bindCleanup(warp, [wf, wg, ...r]);
    return;
  }

  triggerCrystalChime(rt, ctx, 523.25, now, 0.4, 0.13, 0.45);
  triggerCrystalChime(rt, ctx, 783.99, now + 0.09, 0.52, 0.13, 0.5);
}

export function synthDeath(rt: SynthRuntime): void {
  const ctx = rt.readyCtx();
  if (!ctx) return;

  const now = ctx.currentTime;

  triggerBellHit(rt, ctx, 146.83, now, 3.2, 0.24, 0.92);
  triggerBellHit(rt, ctx, 103.83, now + 0.95, 3.0, 0.22, 0.94);

  const brassStart = [146.83, 174.61, 220.0, 293.66];
  const brassEnd = [138.59, 164.81, 207.65, 277.18];
  const dur = 3.4;

  const filter = ctx.createBiquadFilter();
  const out = ctx.createGain();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(680, now + 0.08);
  filter.frequency.exponentialRampToValueAtTime(160, now + dur);
  filter.Q.setValueAtTime(1.4, now);

  out.gain.setValueAtTime(EPS, now);
  out.gain.linearRampToValueAtTime(0.24, now + 0.45);
  out.gain.setValueAtTime(0.2, now + 1.4);
  out.gain.exponentialRampToValueAtTime(EPS, now + dur);

  filter.connect(out);
  const dr = rt.routeToBus(out, 0.78, 0.9);

  const oscs: OscillatorNode[] = [];
  for (let i = 0; i < brassStart.length; i++) {
    const osc = ctx.createOscillator();
    osc.type = i === 0 ? 'sawtooth' : 'triangle';
    osc.frequency.setValueAtTime(brassStart[i], now + 0.08);
    osc.frequency.setValueAtTime(brassStart[i], now + 0.95);
    osc.frequency.exponentialRampToValueAtTime(brassEnd[i], now + 2.5);
    osc.connect(filter);
    osc.start(now + 0.08);
    osc.stop(now + dur + 0.05);
    oscs.push(osc);
  }
  rt.bindGroupCleanup(oscs, [filter, out, ...dr]);

  const sub = ctx.createOscillator();
  const sg = ctx.createGain();
  sub.type = 'sine';
  sub.frequency.setValueAtTime(73.42, now);
  sub.frequency.exponentialRampToValueAtTime(36.71, now + 3.2);
  sg.gain.setValueAtTime(0.22, now);
  sg.gain.exponentialRampToValueAtTime(EPS, now + 3.3);
  sub.connect(sg);
  const sr = rt.routeToBus(sg, 1.0, 0.4);
  sub.start(now);
  sub.stop(now + 3.35);
  rt.bindCleanup(sub, [sg, ...sr]);
}

export function synthSmash(rt: SynthRuntime, kind: SmashKind, pos: Vec3Like | undefined): void {
  const ctx = rt.readyCtx();
  const { pinkNoiseBuffer, whiteNoiseBuffer, brownNoiseBuffer } = rt.getBuffers();
  if (!ctx || !pinkNoiseBuffer) return;

  const now = ctx.currentTime;

  switch (kind) {
    case 'urn': {
      // Ceramic shatter burst + high pottery shard tinkles
      const hp = ctx.createBiquadFilter();
      const g = ctx.createGain();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(1850, now);
      g.gain.setValueAtTime(0.28, now);
      g.gain.exponentialRampToValueAtTime(EPS, now + 0.12);
      const crack = rt.startNoise(ctx, whiteNoiseBuffer ?? pinkNoiseBuffer, now, 0.14);
      crack.connect(hp);
      hp.connect(g);
      const r = rt.routeSpatialOrBus(ctx, g, pos, 1.0, 0.34, 6, 42);
      rt.bindCleanup(crack, [hp, g, ...r]);

      for (let i = 0; i < 5; i++) {
        const t0 = now + 0.02 + i * 0.04 + randRange(0, 0.02);
        const osc = ctx.createOscillator();
        const og = ctx.createGain();
        osc.type = 'triangle';
        const f = randRange(2300, 4900);
        osc.frequency.setValueAtTime(f, t0);
        osc.frequency.exponentialRampToValueAtTime(f * 0.78, t0 + 0.055);
        og.gain.setValueAtTime(0.08 * (1 - i * 0.14), t0);
        og.gain.exponentialRampToValueAtTime(EPS, t0 + 0.06);
        osc.connect(og);
        const or = rt.routeSpatialOrBus(ctx, og, pos, 0.9, 0.38, 6, 42);
        osc.start(t0);
        osc.stop(t0 + 0.065);
        rt.bindCleanup(osc, [og, ...or]);
      }
      break;
    }

    case 'bones': {
      for (let i = 0; i < 6; i++) {
        const t0 = now + i * 0.042 + randRange(0, 0.02);
        const bone = ctx.createOscillator();
        const bp = ctx.createBiquadFilter();
        const g = ctx.createGain();
        bone.type = 'triangle';
        const f = randRange(540, 1480);
        bone.frequency.setValueAtTime(f, t0);
        bone.frequency.exponentialRampToValueAtTime(f * 0.48, t0 + 0.055);
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(f * 1.1, t0);
        bp.Q.setValueAtTime(3.6, t0);
        g.gain.setValueAtTime(0.13 * (1 - i * 0.11), t0);
        g.gain.exponentialRampToValueAtTime(EPS, t0 + 0.065);
        bone.connect(bp);
        bp.connect(g);
        const r = rt.routeSpatialOrBus(ctx, g, pos, 0.95, 0.28, 6, 42);
        bone.start(t0);
        bone.stop(t0 + 0.07);
        rt.bindCleanup(bone, [bp, g, ...r]);
      }
      break;
    }

    case 'barrel':
    case 'crate': {
      const hollow = kind === 'barrel';
      const thump = ctx.createOscillator();
      const tg = ctx.createGain();
      thump.type = 'sine';
      thump.frequency.setValueAtTime(hollow ? 130 : 165, now);
      thump.frequency.exponentialRampToValueAtTime(hollow ? 44 : 58, now + 0.14);
      tg.gain.setValueAtTime(hollow ? 0.28 : 0.22, now);
      tg.gain.exponentialRampToValueAtTime(EPS, now + 0.16);
      thump.connect(tg);
      const tr = rt.routeSpatialOrBus(ctx, tg, pos, 1.0, 0.2, 6, 42);
      thump.start(now);
      thump.stop(now + 0.18);
      rt.bindCleanup(thump, [tg, ...tr]);

      for (let i = 0; i < 4; i++) {
        const t0 = now + i * 0.045 + randRange(0, 0.018);
        const bp = ctx.createBiquadFilter();
        const ng = ctx.createGain();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(randRange(hollow ? 420 : 620, 1550), t0);
        bp.Q.setValueAtTime(2.6, t0);
        ng.gain.setValueAtTime(0.2 * (1 - i * 0.16), t0);
        ng.gain.exponentialRampToValueAtTime(EPS, t0 + 0.08);
        const snap = rt.startNoise(ctx, hollow && brownNoiseBuffer ? brownNoiseBuffer : pinkNoiseBuffer, t0, 0.09);
        snap.connect(bp);
        bp.connect(ng);
        const nr = rt.routeSpatialOrBus(ctx, ng, pos, 1.0, 0.22, 6, 42);
        rt.bindCleanup(snap, [bp, ng, ...nr]);
      }
      break;
    }
  }
}

export function synthForgeAnvil(rt: SynthRuntime, pos: Vec3Like | undefined): void {
  const ctx = rt.readyCtx();
  const { whiteNoiseBuffer } = rt.getBuffers();
  if (!ctx) return;

  const now = ctx.currentTime;
  const pitchVar = randRange(0.97, 1.03);
  const partials = [784, 1592, 2410, 3680];
  const durs = [1.15, 0.92, 0.68, 0.44];

  const bus = ctx.createGain();
  bus.gain.setValueAtTime(0.26, now);
  const br = rt.routeSpatialOrBus(ctx, bus, pos, 0.95, 0.52, 8, 58);

  const oscs: OscillatorNode[] = [];
  for (let i = 0; i < partials.length; i++) {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = i === 0 ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(partials[i] * pitchVar, now);
    g.gain.setValueAtTime(EPS, now);
    g.gain.linearRampToValueAtTime(0.55 / (i * 0.8 + 1), now + 0.004);
    g.gain.exponentialRampToValueAtTime(EPS, now + durs[i]);
    osc.connect(g);
    g.connect(bus);
    osc.start(now);
    osc.stop(now + durs[i] + 0.02);
    oscs.push(osc);
    rt.bindCleanup(osc, [g]);
  }
  rt.bindGroupCleanup(oscs, [bus, ...br]);

  if (whiteNoiseBuffer) {
    const hp = ctx.createBiquadFilter();
    const sg = ctx.createGain();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(2800, now);
    sg.gain.setValueAtTime(0.16, now);
    sg.gain.exponentialRampToValueAtTime(EPS, now + 0.09);
    const spark = rt.startNoise(ctx, whiteNoiseBuffer, now, 0.1);
    spark.connect(hp);
    hp.connect(sg);
    const sr = rt.routeSpatialOrBus(ctx, sg, pos, 0.9, 0.3, 8, 58);
    rt.bindCleanup(spark, [hp, sg, ...sr]);
  }
}

export function synthNpcWhisper(rt: SynthRuntime, pos: Vec3Like | undefined): void {
  const ctx = rt.readyCtx();
  const { pinkNoiseBuffer } = rt.getBuffers();
  if (!ctx || !pinkNoiseBuffer) return;

  const now = ctx.currentTime;
  const dur = 0.85;

  const f1 = ctx.createBiquadFilter();
  const g = ctx.createGain();
  f1.type = 'bandpass';
  f1.frequency.setValueAtTime(480, now);
  f1.frequency.linearRampToValueAtTime(840, now + 0.35);
  f1.frequency.exponentialRampToValueAtTime(420, now + dur);
  f1.Q.setValueAtTime(4.8, now);

  g.gain.setValueAtTime(EPS, now);
  g.gain.linearRampToValueAtTime(0.16, now + 0.18);
  g.gain.exponentialRampToValueAtTime(EPS, now + dur);

  const breath = rt.startNoise(ctx, pinkNoiseBuffer, now, dur + 0.04);
  breath.connect(f1);
  f1.connect(g);
  const r = rt.routeSpatialOrBus(ctx, g, pos, 0.85, 0.52, 5, 28);
  rt.bindCleanup(breath, [f1, g, ...r]);

  const murmur = ctx.createOscillator();
  const mf = ctx.createBiquadFilter();
  const mg = ctx.createGain();
  murmur.type = 'triangle';
  murmur.frequency.setValueAtTime(randRange(148, 178), now);
  murmur.frequency.linearRampToValueAtTime(132, now + dur);
  mf.type = 'bandpass';
  mf.frequency.setValueAtTime(520, now);
  mf.Q.setValueAtTime(3.0, now);
  mg.gain.setValueAtTime(EPS, now);
  mg.gain.linearRampToValueAtTime(0.065, now + 0.16);
  mg.gain.exponentialRampToValueAtTime(EPS, now + dur);
  murmur.connect(mf);
  mf.connect(mg);
  const mr = rt.routeSpatialOrBus(ctx, mg, pos, 0.78, 0.56, 5, 28);
  murmur.start(now);
  murmur.stop(now + dur + 0.03);
  rt.bindCleanup(murmur, [mf, mg, ...mr]);
}

export function synthThunder(
  rt: SynthRuntime,
  pos: Vec3Like | undefined,
  variant: number
): void {
  const ctx = rt.readyCtx();
  const { brownNoiseBuffer, whiteNoiseBuffer } = rt.getBuffers();
  if (!ctx || !brownNoiseBuffer) return;

  const now = ctx.currentTime;
  const dur = variant === 2 ? 2.9 : 2.3;

  // Initial jagged crack
  if (whiteNoiseBuffer) {
    const bp = ctx.createBiquadFilter();
    const cg = ctx.createGain();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(variant === 2 ? 1200 : 1650, now);
    bp.frequency.exponentialRampToValueAtTime(220, now + 0.28);
    bp.Q.setValueAtTime(0.9, now);
    cg.gain.setValueAtTime(0.32, now);
    cg.gain.exponentialRampToValueAtTime(EPS, now + 0.32);
    const crack = rt.startNoise(ctx, whiteNoiseBuffer, now, 0.34);
    crack.connect(bp);
    bp.connect(cg);
    const cr = rt.routeSpatialOrBus(ctx, cg, pos, 0.92, 0.62, 28, 180);
    rt.bindCleanup(crack, [bp, cg, ...cr]);
  }

  // Rolling storm rumble
  const lp = ctx.createBiquadFilter();
  const rg = ctx.createGain();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(variant === 2 ? 320 : 420, now + 0.04);
  lp.frequency.exponentialRampToValueAtTime(62, now + dur);
  rg.gain.setValueAtTime(EPS, now);
  rg.gain.linearRampToValueAtTime(0.36, now + 0.14);
  rg.gain.linearRampToValueAtTime(0.24, now + 0.9);
  rg.gain.exponentialRampToValueAtTime(EPS, now + dur);
  const roll = rt.startNoise(ctx, brownNoiseBuffer, now, dur + 0.05);
  roll.connect(lp);
  lp.connect(rg);
  const rr = rt.routeSpatialOrBus(ctx, rg, pos, 0.95, 0.68, 28, 180);
  rt.bindCleanup(roll, [lp, rg, ...rr]);
}
