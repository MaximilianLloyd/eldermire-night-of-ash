import type { SurfaceType, WeaponClass } from '../../types';
import { EPS, randRange, type SynthRuntime } from './types';

export function synthFootstep(
  rt: SynthRuntime,
  surface: SurfaceType,
  sprinting: boolean
): void {
  const ctx = rt.readyCtx();
  const { whiteNoiseBuffer, pinkNoiseBuffer, brownNoiseBuffer } = rt.getBuffers();
  if (!ctx || !pinkNoiseBuffer || !brownNoiseBuffer) return;

  const now = ctx.currentTime;
  const sprintMult = sprinting ? 1.32 : 1.0;
  // Playtester 3 calibration: stronger iron-on-stone crunch, softer grass rustle
  const surfaceScale = surface === 'stone' ? 1.24 : surface === 'grass' ? 0.78 : 1.0;
  const pitchVar = randRange(0.9, 1.12);

  // 1. Armored knight boot weight thump
  const thumpOsc = ctx.createOscillator();
  const thumpGain = ctx.createGain();
  thumpOsc.type = 'sine';
  const baseThump = surface === 'wood' ? 115 : surface === 'stone' ? 105 : 88;
  thumpOsc.frequency.setValueAtTime(baseThump * pitchVar, now);
  thumpOsc.frequency.exponentialRampToValueAtTime(34, now + 0.065);
  thumpGain.gain.setValueAtTime(0.11 * sprintMult * surfaceScale, now);
  thumpGain.gain.exponentialRampToValueAtTime(EPS, now + 0.075);
  thumpOsc.connect(thumpGain);
  const thumpRoute = rt.routeToBus(thumpGain, 1.0, surface === 'stone' ? 0.16 : 0.06);
  thumpOsc.start(now);
  thumpOsc.stop(now + 0.08);
  rt.bindCleanup(thumpOsc, [thumpGain, ...thumpRoute]);

  // 2. Subtle greave/chainmail armor clink
  const armorOsc = ctx.createOscillator();
  const armorFilter = ctx.createBiquadFilter();
  const armorGain = ctx.createGain();
  armorOsc.type = 'triangle';
  armorOsc.frequency.setValueAtTime(randRange(2350, 3250), now + 0.008);
  armorOsc.frequency.exponentialRampToValueAtTime(randRange(1400, 1850), now + 0.048);
  armorFilter.type = 'bandpass';
  armorFilter.frequency.setValueAtTime(2700, now);
  armorFilter.Q.setValueAtTime(3.2, now);
  const armorVol = (sprinting ? 0.036 : 0.019) * randRange(0.8, 1.15) * surfaceScale;
  armorGain.gain.setValueAtTime(EPS, now);
  armorGain.gain.linearRampToValueAtTime(armorVol, now + 0.012);
  armorGain.gain.exponentialRampToValueAtTime(EPS, now + 0.055);
  armorOsc.connect(armorFilter);
  armorFilter.connect(armorGain);
  const armorRoute = rt.routeToBus(armorGain, 1.0, 0.12);
  armorOsc.start(now);
  armorOsc.stop(now + 0.06);
  rt.bindCleanup(armorOsc, [armorFilter, armorGain, ...armorRoute]);

  // 3. Surface-specific foley layer
  switch (surface) {
    case 'dirt': {
      const bp = ctx.createBiquadFilter();
      const g = ctx.createGain();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(randRange(950, 1450) * (sprinting ? 1.15 : 1.0), now);
      bp.Q.setValueAtTime(1.4, now);
      g.gain.setValueAtTime(EPS, now);
      g.gain.linearRampToValueAtTime(0.15 * sprintMult, now + 0.012);
      g.gain.exponentialRampToValueAtTime(0.05 * sprintMult, now + 0.045);
      g.gain.linearRampToValueAtTime(0.08 * sprintMult, now + 0.062);
      g.gain.exponentialRampToValueAtTime(EPS, now + 0.12);
      const src = rt.startNoise(ctx, pinkNoiseBuffer, now, 0.13);
      src.connect(bp);
      bp.connect(g);
      const route = rt.routeToBus(g, 1.0, 0.07);
      rt.bindCleanup(src, [bp, g, ...route]);
      break;
    }

    case 'grass': {
      const bp = ctx.createBiquadFilter();
      const g = ctx.createGain();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(randRange(2000, 3100), now);
      bp.Q.setValueAtTime(0.95, now);
      g.gain.setValueAtTime(EPS, now);
      g.gain.linearRampToValueAtTime(0.078 * sprintMult, now + 0.018);
      g.gain.exponentialRampToValueAtTime(EPS, now + 0.13);
      const src = rt.startNoise(ctx, pinkNoiseBuffer, now, 0.14);
      src.connect(bp);
      bp.connect(g);
      const route = rt.routeToBus(g, 1.0, 0.05);
      rt.bindCleanup(src, [bp, g, ...route]);
      break;
    }

    case 'stone': {
      const bp = ctx.createBiquadFilter();
      const g = ctx.createGain();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(randRange(1600, 2350), now);
      bp.Q.setValueAtTime(3.6, now);
      g.gain.setValueAtTime(0.22 * sprintMult, now);
      g.gain.exponentialRampToValueAtTime(EPS, now + 0.055);
      const src = rt.startNoise(ctx, whiteNoiseBuffer ?? pinkNoiseBuffer, now, 0.065);
      src.connect(bp);
      bp.connect(g);
      const r1 = rt.routeToBus(g, 1.0, 0.28);
      rt.bindCleanup(src, [bp, g, ...r1]);

      const clack = ctx.createOscillator();
      const cg = ctx.createGain();
      clack.type = 'square';
      clack.frequency.setValueAtTime(randRange(760, 1080), now);
      clack.frequency.exponentialRampToValueAtTime(310, now + 0.032);
      cg.gain.setValueAtTime(0.072 * sprintMult, now);
      cg.gain.exponentialRampToValueAtTime(EPS, now + 0.036);
      clack.connect(cg);
      const r2 = rt.routeToBus(cg, 0.9, 0.25);
      clack.start(now);
      clack.stop(now + 0.04);
      rt.bindCleanup(clack, [cg, ...r2]);
      break;
    }

    case 'water': {
      const dur = sprinting ? 0.26 : 0.19;
      const bp = ctx.createBiquadFilter();
      const g = ctx.createGain();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(randRange(550, 750), now);
      bp.frequency.exponentialRampToValueAtTime(randRange(1900, 2600), now + 0.045);
      bp.frequency.exponentialRampToValueAtTime(700, now + dur);
      bp.Q.setValueAtTime(1.5, now);
      g.gain.setValueAtTime(EPS, now);
      g.gain.linearRampToValueAtTime(0.18 * sprintMult, now + 0.025);
      g.gain.exponentialRampToValueAtTime(EPS, now + dur);
      const src = rt.startNoise(ctx, pinkNoiseBuffer, now, dur + 0.02);
      src.connect(bp);
      bp.connect(g);
      const r1 = rt.routeToBus(g, 1.0, 0.2);
      rt.bindCleanup(src, [bp, g, ...r1]);

      const dropCount = sprinting ? 2 : 1;
      for (let i = 0; i < dropCount; i++) {
        const t0 = now + 0.04 + i * 0.055 + randRange(0, 0.02);
        const osc = ctx.createOscillator();
        const dg = ctx.createGain();
        osc.type = 'sine';
        const f0 = randRange(360, 620);
        osc.frequency.setValueAtTime(f0, t0);
        osc.frequency.exponentialRampToValueAtTime(f0 * 2.1, t0 + 0.055);
        dg.gain.setValueAtTime(EPS, t0);
        dg.gain.linearRampToValueAtTime(0.045 * sprintMult, t0 + 0.01);
        dg.gain.exponentialRampToValueAtTime(EPS, t0 + 0.06);
        osc.connect(dg);
        const rd = rt.routeToBus(dg, 0.9, 0.22);
        osc.start(t0);
        osc.stop(t0 + 0.065);
        rt.bindCleanup(osc, [dg, ...rd]);
      }
      break;
    }

    case 'wood': {
      const bp = ctx.createBiquadFilter();
      const g = ctx.createGain();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(randRange(260, 390), now);
      bp.Q.setValueAtTime(4.2, now);
      g.gain.setValueAtTime(0.22 * sprintMult, now);
      g.gain.exponentialRampToValueAtTime(EPS, now + 0.09);
      const src = rt.startNoise(ctx, brownNoiseBuffer, now, 0.1);
      src.connect(bp);
      bp.connect(g);
      const r1 = rt.routeToBus(g, 1.0, 0.16);
      rt.bindCleanup(src, [bp, g, ...r1]);

      if (Math.random() < (sprinting ? 0.8 : 0.55)) {
        const creak = ctx.createOscillator();
        const cf = ctx.createBiquadFilter();
        const cg = ctx.createGain();
        creak.type = 'sawtooth';
        const cf0 = randRange(150, 230);
        creak.frequency.setValueAtTime(cf0, now + 0.015);
        creak.frequency.linearRampToValueAtTime(cf0 * randRange(0.75, 1.25), now + 0.11);
        cf.type = 'bandpass';
        cf.frequency.setValueAtTime(720, now);
        cf.Q.setValueAtTime(5.0, now);
        cg.gain.setValueAtTime(EPS, now + 0.015);
        cg.gain.linearRampToValueAtTime(0.038 * sprintMult, now + 0.045);
        cg.gain.exponentialRampToValueAtTime(EPS, now + 0.12);
        creak.connect(cf);
        cf.connect(cg);
        const r2 = rt.routeToBus(cg, 0.9, 0.18);
        creak.start(now + 0.015);
        creak.stop(now + 0.13);
        rt.bindCleanup(creak, [cf, cg, ...r2]);
      }
      break;
    }
  }
}

export function synthWeaponSwing(
  rt: SynthRuntime,
  weaponClass: WeaponClass,
  heavy: boolean
): void {
  const ctx = rt.readyCtx();
  const { pinkNoiseBuffer, brownNoiseBuffer } = rt.getBuffers();
  if (!ctx || !pinkNoiseBuffer || !brownNoiseBuffer) return;

  const now = ctx.currentTime;
  const pitchVar = randRange(0.92, 1.08);
  const heavyMult = heavy ? 1.25 : 1.0;

  let dur = 0.18;
  let startFreq = 1600;
  let endFreq = 420;
  let q = 1.6;
  let noiseVol = 0.22;
  let useBrown = false;

  switch (weaponClass) {
    case 'dagger':
      dur = heavy ? 0.15 : 0.11;
      startFreq = 3400;
      endFreq = 1150;
      q = 2.6;
      noiseVol = 0.19;
      break;
    case 'sword':
      dur = heavy ? 0.25 : 0.17;
      startFreq = 1950;
      endFreq = 460;
      q = 1.9;
      noiseVol = 0.23;
      break;
    case 'axe':
      dur = heavy ? 0.31 : 0.23;
      startFreq = 1050;
      endFreq = 200;
      q = 1.4;
      noiseVol = 0.28;
      useBrown = true;
      break;
    case 'polearm':
      dur = heavy ? 0.32 : 0.23;
      startFreq = 1550;
      endFreq = 380;
      q = 2.8;
      noiseVol = 0.24;
      break;
    case 'greatsword':
      dur = heavy ? 0.42 : 0.31;
      startFreq = 820;
      endFreq = 135;
      q = 1.3;
      noiseVol = 0.32;
      useBrown = true;
      break;
    case 'scythe':
      dur = heavy ? 0.35 : 0.26;
      startFreq = 1650;
      endFreq = 310;
      q = 2.4;
      noiseVol = 0.24;
      break;
  }

  const bp = ctx.createBiquadFilter();
  const g = ctx.createGain();
  bp.type = 'bandpass';
  bp.frequency.setValueAtTime(startFreq * pitchVar * (heavy ? 0.8 : 1.0), now);
  bp.frequency.exponentialRampToValueAtTime(Math.max(60, endFreq * pitchVar), now + dur);
  bp.Q.setValueAtTime(q, now);

  const peakTime = dur * (heavy ? 0.38 : 0.28);
  g.gain.setValueAtTime(EPS, now);
  g.gain.linearRampToValueAtTime(noiseVol * heavyMult, now + peakTime);
  g.gain.exponentialRampToValueAtTime(EPS, now + dur);

  const src = rt.startNoise(ctx, useBrown ? brownNoiseBuffer : pinkNoiseBuffer, now, dur + 0.03);
  src.connect(bp);
  bp.connect(g);
  const route = rt.routeToBus(g, 1.0, heavy ? 0.24 : 0.14);
  rt.bindCleanup(src, [bp, g, ...route]);

  if (weaponClass === 'greatsword' || weaponClass === 'axe' || heavy) {
    const sub = ctx.createOscillator();
    const sg = ctx.createGain();
    sub.type = 'sine';
    const fStart = weaponClass === 'greatsword' ? 115 : 145;
    sub.frequency.setValueAtTime(fStart * pitchVar, now + 0.02);
    sub.frequency.exponentialRampToValueAtTime(38, now + dur * 0.95);
    sg.gain.setValueAtTime(EPS, now);
    sg.gain.linearRampToValueAtTime(
      weaponClass === 'greatsword' ? 0.17 * heavyMult : 0.11 * heavyMult,
      now + peakTime
    );
    sg.gain.exponentialRampToValueAtTime(EPS, now + dur);
    sub.connect(sg);
    const sr = rt.routeToBus(sg, 1.0, 0.15);
    sub.start(now);
    sub.stop(now + dur + 0.02);
    rt.bindCleanup(sub, [sg, ...sr]);
  }

  if (weaponClass === 'dagger' || weaponClass === 'sword' || weaponClass === 'polearm') {
    const glint = ctx.createOscillator();
    const gg = ctx.createGain();
    glint.type = 'sine';
    const f0 = weaponClass === 'dagger' ? 2700 : weaponClass === 'polearm' ? 1180 : 1850;
    glint.frequency.setValueAtTime(f0 * pitchVar * (heavy ? 0.8 : 1.0), now + 0.01);
    glint.frequency.exponentialRampToValueAtTime(f0 * 0.54, now + dur * 0.9);
    gg.gain.setValueAtTime(EPS, now);
    gg.gain.linearRampToValueAtTime(
      weaponClass === 'dagger' ? 0.055 : weaponClass === 'polearm' ? 0.042 : 0.03,
      now + peakTime * 0.65
    );
    gg.gain.exponentialRampToValueAtTime(EPS, now + dur * 0.95);
    glint.connect(gg);
    const gr = rt.routeToBus(gg, 0.9, 0.22);
    glint.start(now);
    glint.stop(now + dur);
    rt.bindCleanup(glint, [gg, ...gr]);
  }

  if (weaponClass === 'scythe') {
    const humA = ctx.createOscillator();
    const humB = ctx.createOscillator();
    const humFilter = ctx.createBiquadFilter();
    const humGain = ctx.createGain();

    humA.type = 'triangle';
    humB.type = 'sine';
    const base = (heavy ? 245 : 310) * pitchVar;
    humA.frequency.setValueAtTime(base, now);
    humA.frequency.exponentialRampToValueAtTime(base * 0.56, now + dur * 1.15);
    humB.frequency.setValueAtTime(base * 1.035, now);
    humB.frequency.exponentialRampToValueAtTime(base * 0.53, now + dur * 1.15);

    humFilter.type = 'bandpass';
    humFilter.frequency.setValueAtTime(base * 1.6, now);
    humFilter.Q.setValueAtTime(3.0, now);

    humGain.gain.setValueAtTime(EPS, now);
    humGain.gain.linearRampToValueAtTime(0.11 * heavyMult, now + peakTime);
    humGain.gain.exponentialRampToValueAtTime(EPS, now + dur * 1.2);

    humA.connect(humFilter);
    humB.connect(humFilter);
    humFilter.connect(humGain);
    const hr = rt.routeToBus(humGain, 0.85, 0.45);

    humA.start(now);
    humB.start(now);
    humA.stop(now + dur * 1.25);
    humB.stop(now + dur * 1.25);
    rt.bindGroupCleanup([humA, humB], [humFilter, humGain, ...hr]);
  }
}
