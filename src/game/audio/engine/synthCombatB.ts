import { EPS, randRange, type SynthRuntime } from './types';

export function synthBlock(rt: SynthRuntime): void {
  const ctx = rt.readyCtx();
  const { pinkNoiseBuffer } = rt.getBuffers();
  if (!ctx || !pinkNoiseBuffer) return;

  const now = ctx.currentTime;
  const pitchVar = randRange(0.92, 1.08);

  const partials = [295, 560, 1020, 1680];
  const bus = ctx.createGain();
  bus.gain.setValueAtTime(0.26, now);
  bus.gain.exponentialRampToValueAtTime(EPS, now + 0.22);
  const br = rt.routeToBus(bus, 1.0, 0.28);

  const oscs: OscillatorNode[] = [];
  for (let i = 0; i < partials.length; i++) {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = i < 2 ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(partials[i] * pitchVar, now);
    osc.frequency.exponentialRampToValueAtTime(partials[i] * 0.94 * pitchVar, now + 0.18);
    g.gain.setValueAtTime(0.5 / (i + 1), now);
    osc.connect(g);
    g.connect(bus);
    osc.start(now);
    osc.stop(now + 0.23);
    oscs.push(osc);
    rt.bindCleanup(osc, [g]);
  }
  rt.bindGroupCleanup(oscs, [bus, ...br]);

  const thump = ctx.createOscillator();
  const tg = ctx.createGain();
  thump.type = 'sine';
  thump.frequency.setValueAtTime(125 * pitchVar, now);
  thump.frequency.exponentialRampToValueAtTime(45, now + 0.09);
  tg.gain.setValueAtTime(0.22, now);
  tg.gain.exponentialRampToValueAtTime(EPS, now + 0.11);
  thump.connect(tg);
  const tr = rt.routeToBus(tg, 1.0, 0.14);
  thump.start(now);
  thump.stop(now + 0.12);
  rt.bindCleanup(thump, [tg, ...tr]);

  const bp = ctx.createBiquadFilter();
  const sg = ctx.createGain();
  bp.type = 'bandpass';
  bp.frequency.setValueAtTime(1350 * pitchVar, now);
  bp.Q.setValueAtTime(2.0, now);
  sg.gain.setValueAtTime(0.16, now);
  sg.gain.exponentialRampToValueAtTime(EPS, now + 0.075);
  const scrape = rt.startNoise(ctx, pinkNoiseBuffer, now, 0.085);
  scrape.connect(bp);
  bp.connect(sg);
  const sr = rt.routeToBus(sg, 1.0, 0.18);
  rt.bindCleanup(scrape, [bp, sg, ...sr]);
}

export function synthDodge(rt: SynthRuntime): void {
  const ctx = rt.readyCtx();
  const { pinkNoiseBuffer } = rt.getBuffers();
  if (!ctx || !pinkNoiseBuffer) return;

  const now = ctx.currentTime;

  const wf = ctx.createBiquadFilter();
  const wg = ctx.createGain();
  wf.type = 'bandpass';
  wf.frequency.setValueAtTime(480, now);
  wf.frequency.exponentialRampToValueAtTime(1450, now + 0.07);
  wf.frequency.exponentialRampToValueAtTime(320, now + 0.24);
  wf.Q.setValueAtTime(1.4, now);
  wg.gain.setValueAtTime(EPS, now);
  wg.gain.linearRampToValueAtTime(0.22, now + 0.055);
  wg.gain.exponentialRampToValueAtTime(EPS, now + 0.25);
  const whoosh = rt.startNoise(ctx, pinkNoiseBuffer, now, 0.27);
  whoosh.connect(wf);
  wf.connect(wg);
  const wr = rt.routeToBus(wg, 1.0, 0.16);
  rt.bindCleanup(whoosh, [wf, wg, ...wr]);

  const cf = ctx.createBiquadFilter();
  const cg = ctx.createGain();
  cf.type = 'highpass';
  cf.frequency.setValueAtTime(1900, now);
  cg.gain.setValueAtTime(EPS, now);
  cg.gain.linearRampToValueAtTime(0.08, now + 0.04);
  cg.gain.exponentialRampToValueAtTime(EPS, now + 0.16);
  const cape = rt.startNoise(ctx, pinkNoiseBuffer, now, 0.18);
  cape.connect(cf);
  cf.connect(cg);
  const cr = rt.routeToBus(cg, 0.9, 0.12);
  rt.bindCleanup(cape, [cf, cg, ...cr]);

  for (let i = 0; i < 4; i++) {
    const t0 = now + 0.02 + i * 0.036 + randRange(0, 0.012);
    const clink = ctx.createOscillator();
    const clg = ctx.createGain();
    clink.type = 'triangle';
    const f = randRange(3400, 5600);
    clink.frequency.setValueAtTime(f, t0);
    clink.frequency.exponentialRampToValueAtTime(f * 0.72, t0 + 0.032);
    clg.gain.setValueAtTime(0.032 * (1 - i * 0.14), t0);
    clg.gain.exponentialRampToValueAtTime(EPS, t0 + 0.035);
    clink.connect(clg);
    const r = rt.routeToBus(clg, 0.85, 0.16);
    clink.start(t0);
    clink.stop(t0 + 0.04);
    rt.bindCleanup(clink, [clg, ...r]);
  }
}

export function synthEnemyGrowl(rt: SynthRuntime, isBoss: boolean): void {
  const ctx = rt.readyCtx();
  const { pinkNoiseBuffer, gritClipCurve } = rt.getBuffers();
  if (!ctx || !pinkNoiseBuffer) return;

  const now = ctx.currentTime;
  const dur = isBoss ? randRange(0.85, 1.05) : randRange(0.42, 0.58);
  const baseHz = isBoss ? randRange(52, 66) : randRange(82, 112);

  const oscA = ctx.createOscillator();
  const oscB = ctx.createOscillator();
  const rattle = ctx.createOscillator();
  const rattleGain = ctx.createGain();
  const shaper = ctx.createWaveShaper();
  const formant = ctx.createBiquadFilter();
  const outGain = ctx.createGain();

  oscA.type = 'sawtooth';
  oscB.type = 'sawtooth';
  rattle.type = 'sine';

  oscA.frequency.setValueAtTime(baseHz, now);
  oscA.frequency.linearRampToValueAtTime(baseHz * 1.14, now + dur * 0.3);
  oscA.frequency.exponentialRampToValueAtTime(baseHz * 0.68, now + dur);

  oscB.frequency.setValueAtTime(baseHz * (isBoss ? 0.505 : 1.03), now);
  oscB.frequency.exponentialRampToValueAtTime(baseHz * (isBoss ? 0.38 : 0.7), now + dur);

  rattle.frequency.setValueAtTime(isBoss ? 22 : 32, now);
  rattleGain.gain.setValueAtTime(isBoss ? 24 : 18, now);

  shaper.curve = gritClipCurve;

  formant.type = 'bandpass';
  formant.frequency.setValueAtTime(isBoss ? 320 : 520, now);
  formant.frequency.exponentialRampToValueAtTime(isBoss ? 190 : 310, now + dur);
  formant.Q.setValueAtTime(isBoss ? 2.8 : 2.2, now);

  outGain.gain.setValueAtTime(EPS, now);
  outGain.gain.linearRampToValueAtTime(isBoss ? 0.28 : 0.17, now + dur * 0.18);
  outGain.gain.exponentialRampToValueAtTime(EPS, now + dur);

  rattle.connect(rattleGain);
  rattleGain.connect(oscA.frequency);
  oscA.connect(shaper);
  oscB.connect(shaper);
  shaper.connect(formant);
  formant.connect(outGain);
  const vr = rt.routeToBus(outGain, 0.9, isBoss ? 0.55 : 0.3);

  oscA.start(now);
  oscB.start(now);
  rattle.start(now);
  oscA.stop(now + dur + 0.03);
  oscB.stop(now + dur + 0.03);
  rattle.stop(now + dur + 0.03);
  rt.bindGroupCleanup([oscA, oscB, rattle], [rattleGain, shaper, formant, outGain, ...vr]);

  const hf = ctx.createBiquadFilter();
  const hg = ctx.createGain();
  hf.type = 'bandpass';
  hf.frequency.setValueAtTime(isBoss ? 680 : 1150, now);
  hf.Q.setValueAtTime(1.8, now);
  hg.gain.setValueAtTime(EPS, now);
  hg.gain.linearRampToValueAtTime(isBoss ? 0.14 : 0.08, now + dur * 0.2);
  hg.gain.exponentialRampToValueAtTime(EPS, now + dur);
  const hiss = rt.startNoise(ctx, pinkNoiseBuffer, now, dur + 0.03);
  hiss.connect(hf);
  hf.connect(hg);
  const hr = rt.routeToBus(hg, 0.9, isBoss ? 0.45 : 0.25);
  rt.bindCleanup(hiss, [hf, hg, ...hr]);
}

export function synthEnemyDeath(rt: SynthRuntime, isBoss: boolean): void {
  const ctx = rt.readyCtx();
  const { pinkNoiseBuffer, brownNoiseBuffer } = rt.getBuffers();
  if (!ctx || !pinkNoiseBuffer || !brownNoiseBuffer) return;

  const now = ctx.currentTime;

  if (!isBoss) {
    for (let i = 0; i < 5; i++) {
      const t0 = now + i * 0.055 + randRange(0, 0.025);
      const bone = ctx.createOscillator();
      const bp = ctx.createBiquadFilter();
      const g = ctx.createGain();
      bone.type = 'triangle';
      const f = randRange(520, 1380);
      bone.frequency.setValueAtTime(f, t0);
      bone.frequency.exponentialRampToValueAtTime(f * 0.45, t0 + 0.05);
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(f * 1.15, t0);
      bp.Q.setValueAtTime(3.4, t0);
      g.gain.setValueAtTime(0.11 * (1 - i * 0.12), t0);
      g.gain.exponentialRampToValueAtTime(EPS, t0 + 0.065);
      bone.connect(bp);
      bp.connect(g);
      const r = rt.routeToBus(g, 0.95, 0.32);
      bone.start(t0);
      bone.stop(t0 + 0.07);
      rt.bindCleanup(bone, [bp, g, ...r]);
    }

    const sighFilter = ctx.createBiquadFilter();
    const sighGain = ctx.createGain();
    sighFilter.type = 'bandpass';
    sighFilter.frequency.setValueAtTime(1100, now + 0.04);
    sighFilter.frequency.exponentialRampToValueAtTime(280, now + 0.82);
    sighFilter.Q.setValueAtTime(2.6, now);
    sighGain.gain.setValueAtTime(EPS, now);
    sighGain.gain.linearRampToValueAtTime(0.14, now + 0.14);
    sighGain.gain.exponentialRampToValueAtTime(EPS, now + 0.86);
    const sighSrc = rt.startNoise(ctx, pinkNoiseBuffer, now, 0.9);
    sighSrc.connect(sighFilter);
    sighFilter.connect(sighGain);
    const sr = rt.routeToBus(sighGain, 0.8, 0.55);
    rt.bindCleanup(sighSrc, [sighFilter, sighGain, ...sr]);

    const soulOsc = ctx.createOscillator();
    const soulGain = ctx.createGain();
    soulOsc.type = 'sine';
    soulOsc.frequency.setValueAtTime(466.16, now + 0.05);
    soulOsc.frequency.exponentialRampToValueAtTime(220, now + 0.78);
    soulGain.gain.setValueAtTime(EPS, now + 0.05);
    soulGain.gain.linearRampToValueAtTime(0.08, now + 0.16);
    soulGain.gain.exponentialRampToValueAtTime(EPS, now + 0.82);
    soulOsc.connect(soulGain);
    const or = rt.routeToBus(soulGain, 0.7, 0.65);
    soulOsc.start(now + 0.05);
    soulOsc.stop(now + 0.85);
    rt.bindCleanup(soulOsc, [soulGain, ...or]);
    return;
  }

  const sub = ctx.createOscillator();
  const subGain = ctx.createGain();
  sub.type = 'sine';
  sub.frequency.setValueAtTime(98, now);
  sub.frequency.exponentialRampToValueAtTime(24, now + 1.35);
  subGain.gain.setValueAtTime(0.38, now);
  subGain.gain.exponentialRampToValueAtTime(EPS, now + 1.5);
  sub.connect(subGain);
  const subR = rt.routeToBus(subGain, 1.0, 0.45);
  sub.start(now);
  sub.stop(now + 1.55);
  rt.bindCleanup(sub, [subGain, ...subR]);

  const rf = ctx.createBiquadFilter();
  const rg = ctx.createGain();
  rf.type = 'lowpass';
  rf.frequency.setValueAtTime(880, now);
  rf.frequency.exponentialRampToValueAtTime(140, now + 1.7);
  rg.gain.setValueAtTime(0.34, now);
  rg.gain.exponentialRampToValueAtTime(EPS, now + 1.85);
  const rumble = rt.startNoise(ctx, brownNoiseBuffer, now, 1.9);
  rumble.connect(rf);
  rf.connect(rg);
  const rumR = rt.routeToBus(rg, 1.0, 0.55);
  rt.bindCleanup(rumble, [rf, rg, ...rumR]);

  for (let i = 0; i < 6; i++) {
    const t0 = now + 0.06 + i * 0.12 + randRange(0, 0.05);
    const clang = ctx.createOscillator();
    const cg = ctx.createGain();
    clang.type = 'triangle';
    const f = randRange(320, 1180);
    clang.frequency.setValueAtTime(f, t0);
    clang.frequency.exponentialRampToValueAtTime(f * 0.7, t0 + 0.22);
    cg.gain.setValueAtTime(0.12 * (1 - i * 0.1), t0);
    cg.gain.exponentialRampToValueAtTime(EPS, t0 + 0.24);
    clang.connect(cg);
    const cr = rt.routeToBus(cg, 0.9, 0.55);
    clang.start(t0);
    clang.stop(t0 + 0.26);
    rt.bindCleanup(clang, [cg, ...cr]);
  }

  const soulNotes = [293.66, 349.23, 440.0, 587.33];
  const chordGain = ctx.createGain();
  chordGain.gain.setValueAtTime(EPS, now + 0.2);
  chordGain.gain.linearRampToValueAtTime(0.18, now + 0.75);
  chordGain.gain.exponentialRampToValueAtTime(EPS, now + 2.7);
  const chR = rt.routeToBus(chordGain, 0.65, 0.85);

  const chordOscs: OscillatorNode[] = [];
  for (let i = 0; i < soulNotes.length; i++) {
    const osc = ctx.createOscillator();
    osc.type = i % 2 === 0 ? 'sine' : 'triangle';
    osc.frequency.setValueAtTime(soulNotes[i], now + 0.2);
    osc.frequency.exponentialRampToValueAtTime(soulNotes[i] * 0.96, now + 2.7);
    osc.connect(chordGain);
    osc.start(now + 0.2);
    osc.stop(now + 2.75);
    chordOscs.push(osc);
  }
  rt.bindGroupCleanup(chordOscs, [chordGain, ...chR]);
}

export function synthBossRoar(rt: SynthRuntime): void {
  const ctx = rt.readyCtx();
  const { pinkNoiseBuffer, brownNoiseBuffer, gritClipCurve } = rt.getBuffers();
  if (!ctx || !pinkNoiseBuffer || !brownNoiseBuffer) return;

  const now = ctx.currentTime;
  const dur = 1.95;

  const sub = ctx.createOscillator();
  const subGain = ctx.createGain();
  sub.type = 'sine';
  sub.frequency.setValueAtTime(76, now);
  sub.frequency.linearRampToValueAtTime(54, now + 0.5);
  sub.frequency.exponentialRampToValueAtTime(26, now + dur);
  subGain.gain.setValueAtTime(EPS, now);
  subGain.gain.linearRampToValueAtTime(0.36, now + 0.12);
  subGain.gain.exponentialRampToValueAtTime(EPS, now + dur);
  sub.connect(subGain);
  const sr = rt.routeToBus(subGain, 1.0, 0.45);
  sub.start(now);
  sub.stop(now + dur + 0.05);
  rt.bindCleanup(sub, [subGain, ...sr]);

  const v1 = ctx.createOscillator();
  const v2 = ctx.createOscillator();
  const lfo = ctx.createOscillator();
  const lfoGain = ctx.createGain();
  const shaper = ctx.createWaveShaper();
  const formant = ctx.createBiquadFilter();
  const vGain = ctx.createGain();

  v1.type = 'sawtooth';
  v2.type = 'sawtooth';
  lfo.type = 'sine';

  v1.frequency.setValueAtTime(74, now);
  v1.frequency.linearRampToValueAtTime(118, now + 0.32);
  v1.frequency.exponentialRampToValueAtTime(46, now + dur);

  v2.frequency.setValueAtTime(79, now);
  v2.frequency.linearRampToValueAtTime(124, now + 0.34);
  v2.frequency.exponentialRampToValueAtTime(43, now + dur);

  lfo.frequency.setValueAtTime(34, now);
  lfo.frequency.linearRampToValueAtTime(19, now + dur);
  lfoGain.gain.setValueAtTime(38, now);

  shaper.curve = gritClipCurve;

  formant.type = 'bandpass';
  formant.frequency.setValueAtTime(340, now);
  formant.frequency.exponentialRampToValueAtTime(860, now + 0.35);
  formant.frequency.exponentialRampToValueAtTime(240, now + dur);
  formant.Q.setValueAtTime(2.4, now);

  vGain.gain.setValueAtTime(EPS, now);
  vGain.gain.linearRampToValueAtTime(0.32, now + 0.16);
  vGain.gain.setValueAtTime(0.28, now + 0.65);
  vGain.gain.exponentialRampToValueAtTime(EPS, now + dur);

  lfo.connect(lfoGain);
  lfoGain.connect(v1.frequency);
  lfoGain.connect(v2.frequency);
  v1.connect(shaper);
  v2.connect(shaper);
  shaper.connect(formant);
  formant.connect(vGain);
  const vr = rt.routeToBus(vGain, 0.95, 0.72);

  v1.start(now);
  v2.start(now);
  lfo.start(now);
  v1.stop(now + dur + 0.05);
  v2.stop(now + dur + 0.05);
  lfo.stop(now + dur + 0.05);
  rt.bindGroupCleanup([v1, v2, lfo], [lfoGain, shaper, formant, vGain, ...vr]);

  const bf = ctx.createBiquadFilter();
  const bg = ctx.createGain();
  bf.type = 'bandpass';
  bf.frequency.setValueAtTime(750, now);
  bf.frequency.exponentialRampToValueAtTime(1750, now + 0.35);
  bf.frequency.exponentialRampToValueAtTime(380, now + dur);
  bf.Q.setValueAtTime(1.5, now);
  bg.gain.setValueAtTime(EPS, now);
  bg.gain.linearRampToValueAtTime(0.22, now + 0.22);
  bg.gain.exponentialRampToValueAtTime(EPS, now + dur);
  const breath = rt.startNoise(ctx, pinkNoiseBuffer, now, dur + 0.05);
  breath.connect(bf);
  bf.connect(bg);
  const br = rt.routeToBus(bg, 0.9, 0.62);
  rt.bindCleanup(breath, [bf, bg, ...br]);

  const horn = ctx.createOscillator();
  const hornFilter = ctx.createBiquadFilter();
  const hornGain = ctx.createGain();
  horn.type = 'sawtooth';
  horn.frequency.setValueAtTime(55.0, now + 0.05);
  hornFilter.type = 'lowpass';
  hornFilter.frequency.setValueAtTime(280, now + 0.05);
  hornFilter.frequency.exponentialRampToValueAtTime(120, now + 1.85);
  hornGain.gain.setValueAtTime(EPS, now + 0.05);
  hornGain.gain.linearRampToValueAtTime(0.16, now + 0.25);
  hornGain.gain.exponentialRampToValueAtTime(EPS, now + 1.9);
  horn.connect(hornFilter);
  hornFilter.connect(hornGain);
  const hr = rt.routeToBus(hornGain, 0.8, 0.7);
  horn.start(now + 0.05);
  horn.stop(now + 1.95);
  rt.bindCleanup(horn, [hornFilter, hornGain, ...hr]);
}
