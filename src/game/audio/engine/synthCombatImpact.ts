import { EPS, randRange, type SynthRuntime } from './types';

export function synthHit(rt: SynthRuntime, heavy: boolean, isCrit: boolean): void {
  const ctx = rt.readyCtx();
  const { pinkNoiseBuffer, whiteNoiseBuffer, softClipCurve } = rt.getBuffers();
  if (!ctx || !pinkNoiseBuffer || !whiteNoiseBuffer) return;

  const now = ctx.currentTime;
  const pitchVar = randRange(0.92, 1.08);
  const weight = heavy ? 1.28 : 1.0;

  const thump = ctx.createOscillator();
  const shaper = ctx.createWaveShaper();
  const thumpGain = ctx.createGain();
  thump.type = 'sine';
  thump.frequency.setValueAtTime((heavy ? 185 : 150) * pitchVar, now);
  thump.frequency.exponentialRampToValueAtTime(heavy ? 32 : 42, now + (heavy ? 0.16 : 0.11));
  shaper.curve = softClipCurve;
  thumpGain.gain.setValueAtTime(0.32 * weight, now);
  thumpGain.gain.exponentialRampToValueAtTime(EPS, now + (heavy ? 0.19 : 0.13));
  thump.connect(shaper);
  shaper.connect(thumpGain);
  const tr = rt.routeToBus(thumpGain, 1.0, heavy ? 0.22 : 0.14);
  thump.start(now);
  thump.stop(now + 0.21);
  rt.bindCleanup(thump, [shaper, thumpGain, ...tr]);

  const crunchFilter = ctx.createBiquadFilter();
  const crunchGain = ctx.createGain();
  crunchFilter.type = 'bandpass';
  crunchFilter.frequency.setValueAtTime((heavy ? 950 : 1250) * pitchVar, now);
  crunchFilter.frequency.exponentialRampToValueAtTime(360, now + 0.11);
  crunchFilter.Q.setValueAtTime(1.2, now);
  crunchGain.gain.setValueAtTime(0.28 * weight, now);
  crunchGain.gain.exponentialRampToValueAtTime(EPS, now + (heavy ? 0.14 : 0.095));
  const crunchSrc = rt.startNoise(ctx, pinkNoiseBuffer, now, 0.16);
  crunchSrc.connect(crunchFilter);
  crunchFilter.connect(crunchGain);
  const cr = rt.routeToBus(crunchGain, 1.0, 0.18);
  rt.bindCleanup(crunchSrc, [crunchFilter, crunchGain, ...cr]);

  const biteA = ctx.createOscillator();
  const biteB = ctx.createOscillator();
  const biteGain = ctx.createGain();
  biteA.type = 'triangle';
  biteB.type = 'square';
  biteA.frequency.setValueAtTime(1180 * pitchVar, now);
  biteA.frequency.exponentialRampToValueAtTime(520, now + 0.07);
  biteB.frequency.setValueAtTime(2490 * pitchVar, now);
  biteB.frequency.exponentialRampToValueAtTime(1320, now + 0.055);
  biteGain.gain.setValueAtTime(0.11 * weight, now);
  biteGain.gain.exponentialRampToValueAtTime(EPS, now + 0.08);
  biteA.connect(biteGain);
  biteB.connect(biteGain);
  const br = rt.routeToBus(biteGain, 0.9, 0.25);
  biteA.start(now);
  biteB.start(now);
  biteA.stop(now + 0.085);
  biteB.stop(now + 0.085);
  rt.bindGroupCleanup([biteA, biteB], [biteGain, ...br]);

  if (isCrit) {
    const snapHp = ctx.createBiquadFilter();
    const snapGain = ctx.createGain();
    snapHp.type = 'highpass';
    snapHp.frequency.setValueAtTime(2200, now);
    snapGain.gain.setValueAtTime(0.24, now);
    snapGain.gain.exponentialRampToValueAtTime(EPS, now + 0.055);
    const snapSrc = rt.startNoise(ctx, whiteNoiseBuffer, now, 0.06);
    snapSrc.connect(snapHp);
    snapHp.connect(snapGain);
    const sr = rt.routeToBus(snapGain, 1.0, 0.35);
    rt.bindCleanup(snapSrc, [snapHp, snapGain, ...sr]);

    const critPartials = [1318.5, 1975.5, 2637.0, 3520.0];
    const critGain = ctx.createGain();
    critGain.gain.setValueAtTime(EPS, now);
    critGain.gain.linearRampToValueAtTime(0.15, now + 0.006);
    critGain.gain.exponentialRampToValueAtTime(EPS, now + 0.48);
    const critRoute = rt.routeToBus(critGain, 0.85, 0.55);

    const oscs: OscillatorNode[] = [];
    for (let i = 0; i < critPartials.length; i++) {
      const osc = ctx.createOscillator();
      const og = ctx.createGain();
      osc.type = i === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(critPartials[i] * randRange(0.992, 1.008), now);
      og.gain.setValueAtTime(1 / (i + 1.2), now);
      osc.connect(og);
      og.connect(critGain);
      osc.start(now);
      osc.stop(now + 0.5);
      oscs.push(osc);
      rt.bindCleanup(osc, [og]);
    }
    rt.bindGroupCleanup(oscs, [critGain, ...critRoute]);
  }
}

export function synthPlayerHit(rt: SynthRuntime): void {
  const ctx = rt.readyCtx();
  const { pinkNoiseBuffer } = rt.getBuffers();
  if (!ctx || !pinkNoiseBuffer) return;

  const now = ctx.currentTime;
  const pitchVar = randRange(0.93, 1.07);

  const platePartials = [385, 815, 1460, 2290];
  const plateGain = ctx.createGain();
  plateGain.gain.setValueAtTime(0.22, now);
  plateGain.gain.exponentialRampToValueAtTime(EPS, now + 0.24);
  const pr = rt.routeToBus(plateGain, 1.0, 0.3);

  const plateOscs: OscillatorNode[] = [];
  for (let i = 0; i < platePartials.length; i++) {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = i < 2 ? 'square' : 'triangle';
    osc.frequency.setValueAtTime(platePartials[i] * pitchVar, now);
    osc.frequency.exponentialRampToValueAtTime(platePartials[i] * 0.92 * pitchVar, now + 0.2);
    g.gain.setValueAtTime(0.45 / (i + 1), now);
    osc.connect(g);
    g.connect(plateGain);
    osc.start(now);
    osc.stop(now + 0.25);
    plateOscs.push(osc);
    rt.bindCleanup(osc, [g]);
  }
  rt.bindGroupCleanup(plateOscs, [plateGain, ...pr]);

  const thud = ctx.createOscillator();
  const thudGain = ctx.createGain();
  thud.type = 'sine';
  thud.frequency.setValueAtTime(135, now);
  thud.frequency.exponentialRampToValueAtTime(34, now + 0.16);
  thudGain.gain.setValueAtTime(0.32, now);
  thudGain.gain.exponentialRampToValueAtTime(EPS, now + 0.19);
  thud.connect(thudGain);
  const tr = rt.routeToBus(thudGain, 1.0, 0.15);
  thud.start(now);
  thud.stop(now + 0.2);
  rt.bindCleanup(thud, [thudGain, ...tr]);

  const gruntOsc = ctx.createOscillator();
  const formant = ctx.createBiquadFilter();
  const gruntGain = ctx.createGain();
  gruntOsc.type = 'sawtooth';
  gruntOsc.frequency.setValueAtTime(145 * pitchVar, now + 0.015);
  gruntOsc.frequency.exponentialRampToValueAtTime(84 * pitchVar, now + 0.2);
  formant.type = 'bandpass';
  formant.frequency.setValueAtTime(480, now);
  formant.Q.setValueAtTime(3.2, now);
  gruntGain.gain.setValueAtTime(EPS, now);
  gruntGain.gain.linearRampToValueAtTime(0.14, now + 0.035);
  gruntGain.gain.exponentialRampToValueAtTime(EPS, now + 0.22);
  gruntOsc.connect(formant);
  formant.connect(gruntGain);
  const gr = rt.routeToBus(gruntGain, 0.9, 0.28);
  gruntOsc.start(now + 0.01);
  gruntOsc.stop(now + 0.24);
  rt.bindCleanup(gruntOsc, [formant, gruntGain, ...gr]);

  const slapBp = ctx.createBiquadFilter();
  const slapGain = ctx.createGain();
  slapBp.type = 'bandpass';
  slapBp.frequency.setValueAtTime(1600, now);
  slapBp.Q.setValueAtTime(1.4, now);
  slapGain.gain.setValueAtTime(0.2, now);
  slapGain.gain.exponentialRampToValueAtTime(EPS, now + 0.09);
  const slap = rt.startNoise(ctx, pinkNoiseBuffer, now, 0.1);
  slap.connect(slapBp);
  slapBp.connect(slapGain);
  const sr = rt.routeToBus(slapGain, 1.0, 0.2);
  rt.bindCleanup(slap, [slapBp, slapGain, ...sr]);
}

export function synthParry(rt: SynthRuntime): void {
  const ctx = rt.readyCtx();
  const { whiteNoiseBuffer } = rt.getBuffers();
  if (!ctx || !whiteNoiseBuffer) return;

  const now = ctx.currentTime;
  const pitchVar = randRange(0.97, 1.03);

  const hp = ctx.createBiquadFilter();
  const crackGain = ctx.createGain();
  hp.type = 'highpass';
  hp.frequency.setValueAtTime(1400, now);
  crackGain.gain.setValueAtTime(0.34, now);
  crackGain.gain.exponentialRampToValueAtTime(EPS, now + 0.055);
  const crack = rt.startNoise(ctx, whiteNoiseBuffer, now, 0.065);
  crack.connect(hp);
  hp.connect(crackGain);
  const cr = rt.routeToBus(crackGain, 1.0, 0.45);
  rt.bindCleanup(crack, [hp, crackGain, ...cr]);

  const punch = ctx.createOscillator();
  const punchGain = ctx.createGain();
  punch.type = 'sine';
  punch.frequency.setValueAtTime(170, now);
  punch.frequency.exponentialRampToValueAtTime(48, now + 0.14);
  punchGain.gain.setValueAtTime(0.28, now);
  punchGain.gain.exponentialRampToValueAtTime(EPS, now + 0.18);
  punch.connect(punchGain);
  const pr = rt.routeToBus(punchGain, 1.0, 0.25);
  punch.start(now);
  punch.stop(now + 0.2);
  rt.bindCleanup(punch, [punchGain, ...pr]);

  const carrier = ctx.createOscillator();
  const mod = ctx.createOscillator();
  const modGain = ctx.createGain();
  const fmOut = ctx.createGain();

  carrier.type = 'triangle';
  mod.type = 'sine';
  carrier.frequency.setValueAtTime(840 * pitchVar, now);
  mod.frequency.setValueAtTime(2115 * pitchVar, now);
  modGain.gain.setValueAtTime(2400, now);
  modGain.gain.exponentialRampToValueAtTime(60, now + 0.26);

  fmOut.gain.setValueAtTime(0.3, now);
  fmOut.gain.exponentialRampToValueAtTime(EPS, now + 0.46);

  mod.connect(modGain);
  modGain.connect(carrier.frequency);
  carrier.connect(fmOut);
  const fmr = rt.routeToBus(fmOut, 1.0, 0.65);

  carrier.start(now);
  mod.start(now);
  carrier.stop(now + 0.48);
  mod.stop(now + 0.48);
  rt.bindGroupCleanup([carrier, mod], [modGain, fmOut, ...fmr]);

  const ringFreqs = [659.25, 1318.5, 1984.0, 2793.8, 3968.0];
  const ringDurs = [1.05, 0.95, 0.82, 0.68, 0.55];
  const ringBus = ctx.createGain();
  ringBus.gain.setValueAtTime(0.24, now);
  const rr = rt.routeToBus(ringBus, 0.85, 0.78);

  const ringOscs: OscillatorNode[] = [];
  for (let i = 0; i < ringFreqs.length; i++) {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = i === 0 ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(ringFreqs[i] * pitchVar * randRange(0.996, 1.004), now);
    const amp = 0.5 / (i * 0.75 + 1);
    g.gain.setValueAtTime(EPS, now);
    g.gain.linearRampToValueAtTime(amp, now + 0.005);
    g.gain.exponentialRampToValueAtTime(EPS, now + ringDurs[i]);
    osc.connect(g);
    g.connect(ringBus);
    osc.start(now);
    osc.stop(now + ringDurs[i] + 0.02);
    ringOscs.push(osc);
    rt.bindCleanup(osc, [g]);
  }
  rt.bindGroupCleanup(ringOscs, [ringBus, ...rr]);
}
