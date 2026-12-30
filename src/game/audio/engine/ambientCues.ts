import type { BiomeId } from '../../types';
import { BIOME_PROFILES } from './biomeProfiles';
import { triggerBellHit } from './noiseAndReverb';
import { EPS, clamp, randRange, type AmbientCueType, type SynthRuntime } from './types';

export function triggerBossPulseStep(
  rt: SynthRuntime,
  currentBiome: BiomeId,
  step: number,
  intensity: number
): void {
  const ctx = rt.readyCtx();
  const { pinkNoiseBuffer } = rt.getBuffers();
  if (!ctx || !pinkNoiseBuffer) return;

  const now = ctx.currentTime;
  const scale = clamp(intensity, 0, 1);

  // 16-step dark ritual war-drum pattern:
  // Heavy war drum on 0, 6, 8, 12; ghost low pulse on 3, 10, 14; iron accent on 15
  const isAccent = step === 0 || step === 8;
  const isMidHit = step === 6 || step === 12;
  const isGhost = step === 3 || step === 10 || step === 14;

  if (isAccent || isMidHit || isGhost) {
    const drum = ctx.createOscillator();
    const drumGain = ctx.createGain();
    drum.type = 'sine';
    const startF = isAccent ? 98 : isMidHit ? 86 : 74;
    const endF = isAccent ? 35 : 40;
    const dur = isAccent ? 0.34 : isMidHit ? 0.26 : 0.16;
    const vol = (isAccent ? 0.26 : isMidHit ? 0.18 : 0.1) * scale;

    drum.frequency.setValueAtTime(startF * randRange(0.97, 1.03), now);
    drum.frequency.exponentialRampToValueAtTime(endF, now + dur * 0.75);
    drumGain.gain.setValueAtTime(vol, now);
    drumGain.gain.exponentialRampToValueAtTime(EPS, now + dur);

    drum.connect(drumGain);
    const dr = rt.routeToBus(drumGain, 1.0, isAccent ? 0.38 : 0.22);
    drum.start(now);
    drum.stop(now + dur + 0.02);
    rt.bindCleanup(drum, [drumGain, ...dr]);

    if (isAccent || isMidHit) {
      const sf = ctx.createBiquadFilter();
      const sg = ctx.createGain();
      sf.type = 'bandpass';
      sf.frequency.setValueAtTime(isAccent ? 380 : 480, now);
      sf.Q.setValueAtTime(1.8, now);
      sg.gain.setValueAtTime((isAccent ? 0.12 : 0.08) * scale, now);
      sg.gain.exponentialRampToValueAtTime(EPS, now + 0.075);
      const skin = rt.startNoise(ctx, pinkNoiseBuffer, now, 0.09);
      skin.connect(sf);
      sf.connect(sg);
      const sr = rt.routeToBus(sg, 0.9, 0.3);
      rt.bindCleanup(skin, [sf, sg, ...sr]);
    }
  }

  if (step === 15) {
    const iron = ctx.createOscillator();
    const ig = ctx.createGain();
    iron.type = 'triangle';
    iron.frequency.setValueAtTime(randRange(1180, 1340), now);
    ig.gain.setValueAtTime(0.045 * scale, now);
    ig.gain.exponentialRampToValueAtTime(EPS, now + 0.14);
    iron.connect(ig);
    const ir = rt.routeToBus(ig, 0.8, 0.55);
    iron.start(now);
    iron.stop(now + 0.16);
    rt.bindCleanup(iron, [ig, ...ir]);
  }

  if (step === 0) {
    const profile = BIOME_PROFILES[currentBiome] ?? BIOME_PROFILES.obsidian_citadel;
    const bow = ctx.createOscillator();
    const bf = ctx.createBiquadFilter();
    const bg = ctx.createGain();
    bow.type = 'sawtooth';
    bow.frequency.setValueAtTime(profile.rootHz, now);
    bf.type = 'lowpass';
    bf.frequency.setValueAtTime(190, now);
    bf.frequency.linearRampToValueAtTime(340, now + 0.55);
    bf.frequency.exponentialRampToValueAtTime(150, now + 1.4);
    bg.gain.setValueAtTime(EPS, now);
    bg.gain.linearRampToValueAtTime(0.08 * scale, now + 0.35);
    bg.gain.exponentialRampToValueAtTime(EPS, now + 1.45);
    bow.connect(bf);
    bf.connect(bg);
    const br = rt.routeToBus(bg, 0.8, 0.55);
    bow.start(now);
    bow.stop(now + 1.5);
    rt.bindCleanup(bow, [bf, bg, ...br]);
  }
}

export function playProceduralBiomeCue(
  rt: SynthRuntime,
  chosen: AmbientCueType,
  pan: number
): void {
  switch (chosen) {
    case 'owl':
      playCueOwl(rt, pan);
      break;
    case 'wolf':
      playCueWolf(rt, pan);
      break;
    case 'bell':
      playCueRustedBell(rt, pan);
      break;
    case 'marsh_bubble':
      playCueMarshBubbles(rt, pan);
      break;
    case 'marsh_croak':
      playCueMarshCroak(rt, pan);
      break;
    case 'wood_creak':
      playCueWoodCreak(rt, pan);
      break;
    case 'deep_rumble':
      playCueDeepRumble(rt, pan);
      break;
    case 'spore_whisper':
      playCueSporeWhisper(rt, pan);
      break;
  }
}

function playCueOwl(rt: SynthRuntime, pan: number): void {
  const ctx = rt.readyCtx();
  if (!ctx) return;

  const now = ctx.currentTime;
  const base = randRange(360, 440);
  const syllables = [
    { delay: 0, dur: 0.28, f0: base * 1.03, f1: base * 0.96, vol: 0.048 },
    { delay: 0.42, dur: 0.16, f0: base * 1.05, f1: base, vol: 0.042 },
    { delay: 0.62, dur: 0.56, f0: base, f1: base * 0.88, vol: 0.055 },
  ];

  for (let i = 0; i < syllables.length; i++) {
    const s = syllables[i];
    const t0 = now + s.delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(s.f0, t0);
    osc.frequency.exponentialRampToValueAtTime(s.f1, t0 + s.dur);
    g.gain.setValueAtTime(EPS, t0);
    g.gain.linearRampToValueAtTime(s.vol, t0 + 0.05);
    g.gain.exponentialRampToValueAtTime(EPS, t0 + s.dur);
    osc.connect(g);
    const r = rt.routePanned(ctx, g, pan, 0.45, 0.82);
    osc.start(t0);
    osc.stop(t0 + s.dur + 0.03);
    rt.bindCleanup(osc, [g, ...r]);
  }
}

function playCueWolf(rt: SynthRuntime, pan: number): void {
  const ctx = rt.readyCtx();
  if (!ctx) return;

  const now = ctx.currentTime;
  const dur = randRange(2.1, 2.8);
  const fStart = randRange(245, 290);
  const fPeak = fStart * randRange(1.42, 1.56);

  const osc = ctx.createOscillator();
  const vib = ctx.createOscillator();
  const vibGain = ctx.createGain();
  const formant = ctx.createBiquadFilter();
  const g = ctx.createGain();

  osc.type = 'triangle';
  osc.frequency.setValueAtTime(fStart, now);
  osc.frequency.exponentialRampToValueAtTime(fPeak, now + dur * 0.32);
  osc.frequency.setValueAtTime(fPeak * 0.98, now + dur * 0.62);
  osc.frequency.exponentialRampToValueAtTime(fStart * 0.82, now + dur);

  vib.type = 'sine';
  vib.frequency.setValueAtTime(5.2, now);
  vibGain.gain.setValueAtTime(4.5, now);

  formant.type = 'bandpass';
  formant.frequency.setValueAtTime(fPeak * 1.4, now);
  formant.Q.setValueAtTime(2.8, now);

  g.gain.setValueAtTime(EPS, now);
  g.gain.linearRampToValueAtTime(0.058, now + dur * 0.28);
  g.gain.exponentialRampToValueAtTime(EPS, now + dur);

  vib.connect(vibGain);
  vibGain.connect(osc.frequency);
  osc.connect(formant);
  formant.connect(g);
  const r = rt.routePanned(ctx, g, pan, 0.38, 0.9);

  osc.start(now);
  vib.start(now);
  osc.stop(now + dur + 0.04);
  vib.stop(now + dur + 0.04);
  rt.bindGroupCleanup([osc, vib], [vibGain, formant, g, ...r]);
}

function playCueRustedBell(rt: SynthRuntime, pan: number): void {
  const ctx = rt.readyCtx();
  if (!ctx) return;

  const now = ctx.currentTime;
  const bellChoices = [146.83, 164.81, 196.0, 220.0];
  const base = bellChoices[Math.floor(Math.random() * bellChoices.length)];
  triggerBellHit(rt, ctx, base, now, 3.1, 0.075, 0.92, pan);
}

function playCueMarshBubbles(rt: SynthRuntime, pan: number): void {
  const ctx = rt.readyCtx();
  if (!ctx) return;

  const now = ctx.currentTime;
  const count = 2 + Math.floor(Math.random() * 3);
  for (let i = 0; i < count; i++) {
    const t0 = now + i * randRange(0.09, 0.19);
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    const f0 = randRange(130, 240);
    osc.frequency.setValueAtTime(f0, t0);
    osc.frequency.exponentialRampToValueAtTime(f0 * randRange(2.3, 3.1), t0 + 0.07);
    g.gain.setValueAtTime(EPS, t0);
    g.gain.linearRampToValueAtTime(0.055, t0 + 0.015);
    g.gain.exponentialRampToValueAtTime(EPS, t0 + 0.085);
    osc.connect(g);
    const r = rt.routePanned(ctx, g, pan, 0.65, 0.45);
    osc.start(t0);
    osc.stop(t0 + 0.09);
    rt.bindCleanup(osc, [g, ...r]);
  }
}

function playCueMarshCroak(rt: SynthRuntime, pan: number): void {
  const ctx = rt.readyCtx();
  if (!ctx) return;

  const now = ctx.currentTime;
  const croaks = Math.random() < 0.65 ? 2 : 1;
  for (let i = 0; i < croaks; i++) {
    const t0 = now + i * 0.36;
    const osc = ctx.createOscillator();
    const mod = ctx.createOscillator();
    const modGain = ctx.createGain();
    const bp = ctx.createBiquadFilter();
    const g = ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(randRange(72, 92), t0);
    osc.frequency.exponentialRampToValueAtTime(58, t0 + 0.22);

    mod.type = 'sine';
    mod.frequency.setValueAtTime(28, t0);
    modGain.gain.setValueAtTime(18, t0);

    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(randRange(380, 520), t0);
    bp.Q.setValueAtTime(4.0, t0);

    g.gain.setValueAtTime(EPS, t0);
    g.gain.linearRampToValueAtTime(0.06, t0 + 0.04);
    g.gain.exponentialRampToValueAtTime(EPS, t0 + 0.24);

    mod.connect(modGain);
    modGain.connect(osc.frequency);
    osc.connect(bp);
    bp.connect(g);
    const r = rt.routePanned(ctx, g, pan, 0.5, 0.65);

    osc.start(t0);
    mod.start(t0);
    osc.stop(t0 + 0.26);
    mod.stop(t0 + 0.26);
    rt.bindGroupCleanup([osc, mod], [modGain, bp, g, ...r]);
  }
}

function playCueWoodCreak(rt: SynthRuntime, pan: number): void {
  const ctx = rt.readyCtx();
  if (!ctx) return;

  const now = ctx.currentTime;
  const dur = randRange(0.75, 1.2);
  const osc = ctx.createOscillator();
  const bp = ctx.createBiquadFilter();
  const g = ctx.createGain();

  osc.type = 'sawtooth';
  const f0 = randRange(95, 155);
  osc.frequency.setValueAtTime(f0, now);
  osc.frequency.linearRampToValueAtTime(f0 * randRange(0.68, 0.85), now + dur);

  bp.type = 'bandpass';
  bp.frequency.setValueAtTime(randRange(420, 740), now);
  bp.Q.setValueAtTime(5.5, now);

  g.gain.setValueAtTime(EPS, now);
  g.gain.linearRampToValueAtTime(0.048, now + dur * 0.3);
  g.gain.exponentialRampToValueAtTime(EPS, now + dur);

  osc.connect(bp);
  bp.connect(g);
  const r = rt.routePanned(ctx, g, pan, 0.55, 0.65);
  osc.start(now);
  osc.stop(now + dur + 0.04);
  rt.bindCleanup(osc, [bp, g, ...r]);
}

function playCueDeepRumble(rt: SynthRuntime, pan: number): void {
  const ctx = rt.readyCtx();
  const { brownNoiseBuffer } = rt.getBuffers();
  if (!ctx || !brownNoiseBuffer) return;

  const now = ctx.currentTime;
  const dur = randRange(1.8, 2.5);
  const lp = ctx.createBiquadFilter();
  const g = ctx.createGain();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(140, now);
  lp.frequency.exponentialRampToValueAtTime(55, now + dur);
  g.gain.setValueAtTime(EPS, now);
  g.gain.linearRampToValueAtTime(0.11, now + dur * 0.35);
  g.gain.exponentialRampToValueAtTime(EPS, now + dur);
  const src = rt.startNoise(ctx, brownNoiseBuffer, now, dur + 0.05);
  src.connect(lp);
  lp.connect(g);
  const r = rt.routePanned(ctx, g, pan, 0.6, 0.7);
  rt.bindCleanup(src, [lp, g, ...r]);
}

function playCueSporeWhisper(rt: SynthRuntime, pan: number): void {
  const ctx = rt.readyCtx();
  if (!ctx) return;

  const now = ctx.currentTime;
  const dur = 1.9;
  const freqs = [randRange(680, 820), randRange(920, 1080)];
  const g = ctx.createGain();
  g.gain.setValueAtTime(EPS, now);
  g.gain.linearRampToValueAtTime(0.032, now + 0.7);
  g.gain.exponentialRampToValueAtTime(EPS, now + dur);
  const r = rt.routePanned(ctx, g, pan, 0.35, 0.92);

  const oscs: OscillatorNode[] = [];
  for (let i = 0; i < freqs.length; i++) {
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freqs[i], now);
    osc.frequency.exponentialRampToValueAtTime(freqs[i] * 0.96, now + dur);
    osc.connect(g);
    osc.start(now);
    osc.stop(now + dur + 0.04);
    oscs.push(osc);
  }
  rt.bindGroupCleanup(oscs, [g, ...r]);
}
