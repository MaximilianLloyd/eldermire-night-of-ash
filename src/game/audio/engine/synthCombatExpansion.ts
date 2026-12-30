import type { Vec3Like } from '../../spatialAudio';
import { triggerBellHit, triggerCrystalChime } from './noiseAndReverb';
import { EPS, randRange, type SpellSfxId, type SynthRuntime } from './types';

/**
 * Sharp metallic / cursed windup telegraph sting so players can read attacks by ear.
 */
export function synthEnemyTelegraph(
  rt: SynthRuntime,
  pos: Vec3Like | undefined,
  unblockable: boolean,
  isBoss: boolean
): void {
  const ctx = rt.readyCtx();
  const { whiteNoiseBuffer } = rt.getBuffers();
  if (!ctx) return;

  const now = ctx.currentTime;
  const scale = isBoss ? 0.78 : 1.0;
  const refDist = isBoss ? 12 : 7;
  const maxDist = isBoss ? 72 : 44;

  if (unblockable) {
    // Piercing cursed crimson omen: dissonant tritone FM shriek + dread sub-pulse
    const dur = isBoss ? 0.44 : 0.34;
    const carrier = ctx.createOscillator();
    const mod = ctx.createOscillator();
    const modGain = ctx.createGain();
    const shriek = ctx.createOscillator();
    const bus = ctx.createGain();

    carrier.type = 'sawtooth';
    mod.type = 'sine';
    shriek.type = 'triangle';

    carrier.frequency.setValueAtTime(622.25 * scale, now);
    carrier.frequency.exponentialRampToValueAtTime(880 * scale, now + dur * 0.72);
    mod.frequency.setValueAtTime(1244.5 * scale, now);
    modGain.gain.setValueAtTime(420, now);
    modGain.gain.exponentialRampToValueAtTime(45, now + dur);

    shriek.frequency.setValueAtTime(1760 * scale, now);
    shriek.frequency.exponentialRampToValueAtTime(1244.5 * scale, now + dur);

    bus.gain.setValueAtTime(EPS, now);
    bus.gain.linearRampToValueAtTime(isBoss ? 0.24 : 0.19, now + 0.025);
    bus.gain.exponentialRampToValueAtTime(EPS, now + dur);

    mod.connect(modGain);
    modGain.connect(carrier.frequency);
    carrier.connect(bus);
    shriek.connect(bus);
    const route = rt.routeSpatialOrBus(ctx, bus, pos, 0.95, 0.46, refDist, maxDist);

    carrier.start(now);
    mod.start(now);
    shriek.start(now);
    carrier.stop(now + dur + 0.02);
    mod.stop(now + dur + 0.02);
    shriek.stop(now + dur + 0.02);
    rt.bindGroupCleanup([carrier, mod, shriek], [modGain, bus, ...route]);

    // Low omen thump
    const sub = ctx.createOscillator();
    const sg = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(isBoss ? 78 : 104, now);
    sub.frequency.exponentialRampToValueAtTime(42, now + 0.22);
    sg.gain.setValueAtTime(isBoss ? 0.22 : 0.15, now);
    sg.gain.exponentialRampToValueAtTime(EPS, now + 0.24);
    sub.connect(sg);
    const sr = rt.routeSpatialOrBus(ctx, sg, pos, 1.0, 0.22, refDist, maxDist);
    sub.start(now);
    sub.stop(now + 0.25);
    rt.bindCleanup(sub, [sg, ...sr]);
    return;
  }

  // Standard parryable telegraph: crisp steel-draw metallic glint
  const dur = isBoss ? 0.24 : 0.18;
  const f1 = randRange(1380, 1540) * scale;
  const oscA = ctx.createOscillator();
  const oscB = ctx.createOscillator();
  const hp = ctx.createBiquadFilter();
  const g = ctx.createGain();

  oscA.type = 'triangle';
  oscB.type = 'sine';
  oscA.frequency.setValueAtTime(f1, now);
  oscA.frequency.exponentialRampToValueAtTime(f1 * 1.65, now + dur * 0.65);
  oscB.frequency.setValueAtTime(f1 * 2.18, now);
  oscB.frequency.exponentialRampToValueAtTime(f1 * 1.48, now + dur);

  hp.type = 'highpass';
  hp.frequency.setValueAtTime(900, now);

  g.gain.setValueAtTime(EPS, now);
  g.gain.linearRampToValueAtTime(isBoss ? 0.17 : 0.13, now + 0.014);
  g.gain.exponentialRampToValueAtTime(EPS, now + dur);

  oscA.connect(hp);
  oscB.connect(hp);
  hp.connect(g);
  const route = rt.routeSpatialOrBus(ctx, g, pos, 0.92, 0.34, refDist, maxDist);

  oscA.start(now);
  oscB.start(now);
  oscA.stop(now + dur + 0.02);
  oscB.stop(now + dur + 0.02);
  rt.bindGroupCleanup([oscA, oscB], [hp, g, ...route]);

  if (whiteNoiseBuffer) {
    const bp = ctx.createBiquadFilter();
    const ng = ctx.createGain();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(3400 * scale, now);
    bp.Q.setValueAtTime(4.0, now);
    ng.gain.setValueAtTime(0.08, now);
    ng.gain.exponentialRampToValueAtTime(EPS, now + 0.06);
    const src = rt.startNoise(ctx, whiteNoiseBuffer, now, 0.07);
    src.connect(bp);
    bp.connect(ng);
    const nr = rt.routeSpatialOrBus(ctx, ng, pos, 0.9, 0.25, refDist, maxDist);
    rt.bindCleanup(src, [bp, ng, ...nr]);
  }
}

export function synthEnemySwing(
  rt: SynthRuntime,
  pos: Vec3Like | undefined,
  isBoss: boolean,
  heavy: boolean
): void {
  const ctx = rt.readyCtx();
  const { pinkNoiseBuffer, brownNoiseBuffer } = rt.getBuffers();
  if (!ctx || !pinkNoiseBuffer || !brownNoiseBuffer) return;

  const now = ctx.currentTime;
  const dur = isBoss ? (heavy ? 0.44 : 0.34) : heavy ? 0.3 : 0.2;
  const startFreq = isBoss ? 720 : heavy ? 1120 : 1580;
  const endFreq = isBoss ? 120 : heavy ? 210 : 380;
  const vol = isBoss ? 0.3 : heavy ? 0.24 : 0.18;
  const refDist = isBoss ? 10 : 6;
  const maxDist = isBoss ? 68 : 42;

  const bp = ctx.createBiquadFilter();
  const g = ctx.createGain();
  bp.type = 'bandpass';
  bp.frequency.setValueAtTime(startFreq * randRange(0.92, 1.08), now);
  bp.frequency.exponentialRampToValueAtTime(endFreq, now + dur);
  bp.Q.setValueAtTime(isBoss ? 1.3 : 1.8, now);

  g.gain.setValueAtTime(EPS, now);
  g.gain.linearRampToValueAtTime(vol, now + dur * 0.32);
  g.gain.exponentialRampToValueAtTime(EPS, now + dur);

  const src = rt.startNoise(ctx, isBoss || heavy ? brownNoiseBuffer : pinkNoiseBuffer, now, dur + 0.03);
  src.connect(bp);
  bp.connect(g);
  const route = rt.routeSpatialOrBus(ctx, g, pos, 1.0, isBoss ? 0.28 : 0.18, refDist, maxDist);
  rt.bindCleanup(src, [bp, g, ...route]);

  if (isBoss || heavy) {
    const sub = ctx.createOscillator();
    const sg = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(isBoss ? 105 : 138, now + 0.02);
    sub.frequency.exponentialRampToValueAtTime(isBoss ? 32 : 46, now + dur * 0.9);
    sg.gain.setValueAtTime(EPS, now);
    sg.gain.linearRampToValueAtTime(isBoss ? 0.2 : 0.12, now + dur * 0.32);
    sg.gain.exponentialRampToValueAtTime(EPS, now + dur);
    sub.connect(sg);
    const sr = rt.routeSpatialOrBus(ctx, sg, pos, 1.0, 0.2, refDist, maxDist);
    sub.start(now);
    sub.stop(now + dur + 0.02);
    rt.bindCleanup(sub, [sg, ...sr]);
  }
}

export function synthEnemyFootstep(
  rt: SynthRuntime,
  pos: Vec3Like | undefined,
  isBoss: boolean
): void {
  const ctx = rt.readyCtx();
  const { brownNoiseBuffer } = rt.getBuffers();
  if (!ctx || !brownNoiseBuffer) return;

  const now = ctx.currentTime;
  const dur = isBoss ? 0.28 : 0.16;
  const refDist = isBoss ? 10 : 5.5;
  const maxDist = isBoss ? 64 : 36;

  const sub = ctx.createOscillator();
  const sg = ctx.createGain();
  sub.type = 'sine';
  sub.frequency.setValueAtTime((isBoss ? 84 : 108) * randRange(0.92, 1.08), now);
  sub.frequency.exponentialRampToValueAtTime(isBoss ? 26 : 38, now + dur * 0.85);
  sg.gain.setValueAtTime(isBoss ? 0.3 : 0.18, now);
  sg.gain.exponentialRampToValueAtTime(EPS, now + dur);
  sub.connect(sg);
  const sr = rt.routeSpatialOrBus(ctx, sg, pos, 1.0, isBoss ? 0.3 : 0.16, refDist, maxDist);
  sub.start(now);
  sub.stop(now + dur + 0.02);
  rt.bindCleanup(sub, [sg, ...sr]);

  const lp = ctx.createBiquadFilter();
  const ng = ctx.createGain();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(isBoss ? 340 : 480, now);
  ng.gain.setValueAtTime(isBoss ? 0.22 : 0.13, now);
  ng.gain.exponentialRampToValueAtTime(EPS, now + dur * 0.9);
  const grit = rt.startNoise(ctx, brownNoiseBuffer, now, dur);
  grit.connect(lp);
  lp.connect(ng);
  const nr = rt.routeSpatialOrBus(ctx, ng, pos, 0.95, isBoss ? 0.24 : 0.12, refDist, maxDist);
  rt.bindCleanup(grit, [lp, ng, ...nr]);
}

export function synthDodgeGraze(rt: SynthRuntime, pos: Vec3Like | undefined): void {
  const ctx = rt.readyCtx();
  const { pinkNoiseBuffer } = rt.getBuffers();
  if (!ctx || !pinkNoiseBuffer) return;

  const now = ctx.currentTime;

  // 1. Razor-crisp slipstream evade whoosh
  const bp = ctx.createBiquadFilter();
  const wg = ctx.createGain();
  bp.type = 'bandpass';
  bp.frequency.setValueAtTime(680, now);
  bp.frequency.exponentialRampToValueAtTime(2950, now + 0.065);
  bp.frequency.exponentialRampToValueAtTime(860, now + 0.22);
  bp.Q.setValueAtTime(2.3, now);
  wg.gain.setValueAtTime(EPS, now);
  wg.gain.linearRampToValueAtTime(0.24, now + 0.035);
  wg.gain.exponentialRampToValueAtTime(EPS, now + 0.23);
  const whoosh = rt.startNoise(ctx, pinkNoiseBuffer, now, 0.25);
  whoosh.connect(bp);
  bp.connect(wg);
  const wr = rt.routeSpatialOrBus(ctx, wg, pos, 1.0, 0.28, 6, 32);
  rt.bindCleanup(whoosh, [bp, wg, ...wr]);

  // 2. Soft low sub-focus pulse
  const sub = ctx.createOscillator();
  const sg = ctx.createGain();
  sub.type = 'sine';
  sub.frequency.setValueAtTime(165, now);
  sub.frequency.exponentialRampToValueAtTime(58, now + 0.1);
  sg.gain.setValueAtTime(0.16, now);
  sg.gain.exponentialRampToValueAtTime(EPS, now + 0.12);
  sub.connect(sg);
  const sr = rt.routeSpatialOrBus(ctx, sg, pos, 1.0, 0.14, 6, 32);
  sub.start(now);
  sub.stop(now + 0.13);
  rt.bindCleanup(sub, [sg, ...sr]);

  // 3. Ethereal reflex reward glint (E5 -> B5 -> E6)
  const notes = [659.25, 987.77, 1318.51];
  for (let i = 0; i < notes.length; i++) {
    triggerCrystalChime(rt, ctx, notes[i], now + i * 0.028, 0.26, 0.095, 0.48);
  }
}

export function synthRiposteBoom(rt: SynthRuntime, pos: Vec3Like | undefined): void {
  const ctx = rt.readyCtx();
  const { pinkNoiseBuffer, softClipCurve } = rt.getBuffers();
  if (!ctx || !pinkNoiseBuffer) return;

  const now = ctx.currentTime;

  const sub = ctx.createOscillator();
  const shaper = ctx.createWaveShaper();
  const sg = ctx.createGain();
  sub.type = 'sine';
  sub.frequency.setValueAtTime(142, now);
  sub.frequency.exponentialRampToValueAtTime(26, now + 0.55);
  shaper.curve = softClipCurve;
  sg.gain.setValueAtTime(0.42, now);
  sg.gain.exponentialRampToValueAtTime(EPS, now + 0.65);
  sub.connect(shaper);
  shaper.connect(sg);
  const sr = rt.routeSpatialOrBus(ctx, sg, pos, 1.0, 0.36, 10, 68);
  sub.start(now);
  sub.stop(now + 0.68);
  rt.bindCleanup(sub, [shaper, sg, ...sr]);

  const bp = ctx.createBiquadFilter();
  const ng = ctx.createGain();
  bp.type = 'bandpass';
  bp.frequency.setValueAtTime(1350, now);
  bp.frequency.exponentialRampToValueAtTime(260, now + 0.22);
  bp.Q.setValueAtTime(1.1, now);
  ng.gain.setValueAtTime(0.32, now);
  ng.gain.exponentialRampToValueAtTime(EPS, now + 0.24);
  const impact = rt.startNoise(ctx, pinkNoiseBuffer, now, 0.26);
  impact.connect(bp);
  bp.connect(ng);
  const nr = rt.routeSpatialOrBus(ctx, ng, pos, 1.0, 0.32, 10, 68);
  rt.bindCleanup(impact, [bp, ng, ...nr]);

  triggerBellHit(rt, ctx, 220.0, now + 0.015, 1.35, 0.22, 0.65);
}

export function synthSpellCast(
  rt: SynthRuntime,
  spellId: SpellSfxId,
  pos: Vec3Like | undefined
): void {
  const ctx = rt.readyCtx();
  const { pinkNoiseBuffer, whiteNoiseBuffer, brownNoiseBuffer } = rt.getBuffers();
  if (!ctx || !pinkNoiseBuffer) return;

  const now = ctx.currentTime;

  switch (spellId) {
    case 'crescent': {
      // Razor lunar slash arc
      const bp = ctx.createBiquadFilter();
      const g = ctx.createGain();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(2600, now);
      bp.frequency.exponentialRampToValueAtTime(520, now + 0.32);
      bp.Q.setValueAtTime(2.6, now);
      g.gain.setValueAtTime(EPS, now);
      g.gain.linearRampToValueAtTime(0.24, now + 0.03);
      g.gain.exponentialRampToValueAtTime(EPS, now + 0.34);
      const src = rt.startNoise(ctx, pinkNoiseBuffer, now, 0.36);
      src.connect(bp);
      bp.connect(g);
      const r = rt.routeSpatialOrBus(ctx, g, pos, 0.95, 0.4, 8, 55);
      rt.bindCleanup(src, [bp, g, ...r]);

      triggerCrystalChime(rt, ctx, 880.0, now, 0.48, 0.14, 0.55);
      triggerCrystalChime(rt, ctx, 1318.51, now + 0.04, 0.42, 0.11, 0.6);
      break;
    }

    case 'flame_nova': {
      // Blazing radial fire burst
      const lp = ctx.createBiquadFilter();
      const g = ctx.createGain();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(240, now);
      lp.frequency.exponentialRampToValueAtTime(3200, now + 0.09);
      lp.frequency.exponentialRampToValueAtTime(320, now + 0.85);
      g.gain.setValueAtTime(EPS, now);
      g.gain.linearRampToValueAtTime(0.36, now + 0.06);
      g.gain.exponentialRampToValueAtTime(EPS, now + 0.9);
      const blast = rt.startNoise(ctx, brownNoiseBuffer ?? pinkNoiseBuffer, now, 0.94);
      blast.connect(lp);
      lp.connect(g);
      const r = rt.routeSpatialOrBus(ctx, g, pos, 1.0, 0.46, 10, 68);
      rt.bindCleanup(blast, [lp, g, ...r]);

      const sub = ctx.createOscillator();
      const sg = ctx.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(120, now);
      sub.frequency.exponentialRampToValueAtTime(32, now + 0.45);
      sg.gain.setValueAtTime(0.32, now);
      sg.gain.exponentialRampToValueAtTime(EPS, now + 0.5);
      sub.connect(sg);
      const sr = rt.routeSpatialOrBus(ctx, sg, pos, 1.0, 0.25, 10, 68);
      sub.start(now);
      sub.stop(now + 0.52);
      rt.bindCleanup(sub, [sg, ...sr]);
      break;
    }

    case 'phantom_step': {
      // Shadow blink phase-shift whoosh
      const bp = ctx.createBiquadFilter();
      const g = ctx.createGain();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(320, now);
      bp.frequency.exponentialRampToValueAtTime(2200, now + 0.14);
      bp.frequency.exponentialRampToValueAtTime(420, now + 0.34);
      bp.Q.setValueAtTime(3.2, now);
      g.gain.setValueAtTime(EPS, now);
      g.gain.linearRampToValueAtTime(0.22, now + 0.1);
      g.gain.exponentialRampToValueAtTime(EPS, now + 0.36);
      const src = rt.startNoise(ctx, pinkNoiseBuffer, now, 0.38);
      src.connect(bp);
      bp.connect(g);
      const r = rt.routeSpatialOrBus(ctx, g, pos, 0.9, 0.5, 6, 42);
      rt.bindCleanup(src, [bp, g, ...r]);

      const wisp = ctx.createOscillator();
      const wg = ctx.createGain();
      wisp.type = 'sine';
      wisp.frequency.setValueAtTime(330, now);
      wisp.frequency.exponentialRampToValueAtTime(660, now + 0.18);
      wisp.frequency.exponentialRampToValueAtTime(293.66, now + 0.36);
      wg.gain.setValueAtTime(EPS, now);
      wg.gain.linearRampToValueAtTime(0.11, now + 0.08);
      wg.gain.exponentialRampToValueAtTime(EPS, now + 0.38);
      wisp.connect(wg);
      const wr = rt.routeSpatialOrBus(ctx, wg, pos, 0.8, 0.62, 6, 42);
      wisp.start(now);
      wisp.stop(now + 0.4);
      rt.bindCleanup(wisp, [wg, ...wr]);
      break;
    }

    case 'moon_judgment': {
      // Descending celestial bell + starlight pillar impact
      triggerBellHit(rt, ctx, 293.66, now, 1.8, 0.2, 0.78);
      triggerCrystalChime(rt, ctx, 1174.66, now + 0.05, 0.9, 0.14, 0.72);

      const sub = ctx.createOscillator();
      const sg = ctx.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(160, now + 0.08);
      sub.frequency.exponentialRampToValueAtTime(30, now + 0.95);
      sg.gain.setValueAtTime(EPS, now);
      sg.gain.linearRampToValueAtTime(0.32, now + 0.12);
      sg.gain.exponentialRampToValueAtTime(EPS, now + 1.0);
      sub.connect(sg);
      const sr = rt.routeSpatialOrBus(ctx, sg, pos, 1.0, 0.45, 12, 80);
      sub.start(now);
      sub.stop(now + 1.05);
      rt.bindCleanup(sub, [sg, ...sr]);

      if (whiteNoiseBuffer) {
        const bp = ctx.createBiquadFilter();
        const ng = ctx.createGain();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(3800, now);
        bp.frequency.exponentialRampToValueAtTime(420, now + 0.7);
        bp.Q.setValueAtTime(2.0, now);
        ng.gain.setValueAtTime(EPS, now);
        ng.gain.linearRampToValueAtTime(0.18, now + 0.1);
        ng.gain.exponentialRampToValueAtTime(EPS, now + 0.75);
        const beam = rt.startNoise(ctx, whiteNoiseBuffer, now, 0.78);
        beam.connect(bp);
        bp.connect(ng);
        const nr = rt.routeSpatialOrBus(ctx, ng, pos, 0.88, 0.62, 12, 80);
        rt.bindCleanup(beam, [bp, ng, ...nr]);
      }
      break;
    }
  }
}
