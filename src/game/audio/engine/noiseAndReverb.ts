import {
  EPS,
  MASTER_FILTER_ACTIVE_HZ,
  MASTER_FILTER_DUCKED_HZ,
  MENU_DUCK_GAIN,
  clamp,
  randRange,
  type AudioBusGraph,
  type NoiseAndCurveBank,
  type SynthRuntime,
} from './types';

export function buildMasterAndReverbBus(
  ctx: AudioContext,
  masterVolume: number,
  menuDucked: boolean
): AudioBusGraph {
  const dryBus = ctx.createGain();
  dryBus.gain.value = 1.0;

  const reverbSendBus = ctx.createGain();
  reverbSendBus.gain.value = 1.0;

  const reverbReturnBus = ctx.createGain();
  reverbReturnBus.gain.value = 0.52;

  const initialDuck = menuDucked ? MENU_DUCK_GAIN : 1.0;

  // Ambient ducking sub-buses (~-8 dB when UI modals are open)
  const ambientDuckBus = ctx.createGain();
  ambientDuckBus.gain.value = initialDuck;
  ambientDuckBus.connect(dryBus);

  const ambientReverbDuckBus = ctx.createGain();
  ambientReverbDuckBus.gain.value = initialDuck;
  ambientReverbDuckBus.connect(reverbSendBus);

  // World/spatial ducking sub-buses (~-8 dB when UI modals are open)
  const worldDuckBus = ctx.createGain();
  worldDuckBus.gain.value = initialDuck;
  worldDuckBus.connect(dryBus);

  const worldReverbDuckBus = ctx.createGain();
  worldReverbDuckBus.gain.value = initialDuck;
  worldReverbDuckBus.connect(reverbSendBus);

  // 1. Procedural dark forest/cathedral impulse response ConvolverNode
  const convolver = ctx.createConvolver();
  convolver.buffer = createDarkImpulseResponse(ctx, 2.15);
  const convFilter = ctx.createBiquadFilter();
  convFilter.type = 'lowpass';
  convFilter.frequency.value = 2800;
  const convGain = ctx.createGain();
  convGain.gain.value = 0.72;

  reverbSendBus.connect(convolver);
  convolver.connect(convFilter);
  convFilter.connect(convGain);
  convGain.connect(reverbReturnBus);

  // 2. Subtle dark gothic feedback delay tap (classic PS1/PS2 tail)
  const delayL = ctx.createDelay(1.0);
  const delayR = ctx.createDelay(1.0);
  delayL.delayTime.value = 0.24;
  delayR.delayTime.value = 0.365;

  const fbFilter = ctx.createBiquadFilter();
  fbFilter.type = 'lowpass';
  fbFilter.frequency.value = 1250;

  const fbGain = ctx.createGain();
  fbGain.gain.value = 0.24;

  const delayOutGain = ctx.createGain();
  delayOutGain.gain.value = 0.24;

  reverbSendBus.connect(delayL);
  delayL.connect(delayR);
  delayR.connect(fbFilter);
  fbFilter.connect(fbGain);
  fbGain.connect(delayL);
  delayL.connect(delayOutGain);
  delayR.connect(delayOutGain);
  delayOutGain.connect(reverbReturnBus);

  // Master chain: masterGain -> warm PS1/PS2 rolloff filter -> DynamicsCompressor -> destination
  const masterGain = ctx.createGain();
  masterGain.gain.value = masterVolume * 0.85;

  const masterFilter = ctx.createBiquadFilter();
  masterFilter.type = 'lowpass';
  masterFilter.frequency.value = menuDucked ? MASTER_FILTER_DUCKED_HZ : MASTER_FILTER_ACTIVE_HZ;

  const compressor = ctx.createDynamicsCompressor();
  compressor.threshold.value = -14;
  compressor.knee.value = 18;
  compressor.ratio.value = 6;
  compressor.attack.value = 0.004;
  compressor.release.value = 0.18;

  dryBus.connect(masterGain);
  reverbReturnBus.connect(masterGain);
  masterGain.connect(masterFilter);
  masterFilter.connect(compressor);
  compressor.connect(ctx.destination);

  return {
    dryBus,
    reverbSendBus,
    reverbReturnBus,
    ambientDuckBus,
    ambientReverbDuckBus,
    worldDuckBus,
    worldReverbDuckBus,
    masterGain,
    masterFilter,
    compressor,
  };
}

export function createDarkImpulseResponse(ctx: AudioContext, durationSec: number): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.floor(sampleRate * durationSec);
  const buffer = ctx.createBuffer(2, length, sampleRate);

  const earlyTaps = [0.017, 0.033, 0.054, 0.079, 0.112];

  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    let lpState = 0;

    for (let i = 0; i < length; i++) {
      const t = i / length;
      const env = Math.pow(1 - t, 2.75);
      const raw = (Math.random() * 2 - 1) * env;
      const alpha = 0.32 * (1 - t * 0.72) + 0.04;
      lpState += alpha * (raw - lpState);
      data[i] = lpState * 0.75;
    }

    for (let k = 0; k < earlyTaps.length; k++) {
      const idx = Math.floor((earlyTaps[k] + ch * 0.004) * sampleRate);
      if (idx < length) {
        data[idx] += (k % 2 === 0 ? 1 : -1) * (0.34 / (k + 1));
      }
    }
  }

  return buffer;
}

export function buildNoiseAndCurves(ctx: AudioContext): NoiseAndCurveBank {
  const sr = ctx.sampleRate;

  // White noise (2.5s)
  const whiteLen = Math.floor(sr * 2.5);
  const white = ctx.createBuffer(1, whiteLen, sr);
  const wData = white.getChannelData(0);
  for (let i = 0; i < whiteLen; i++) {
    wData[i] = Math.random() * 2 - 1;
  }

  // Pink noise (3.0s, Paul Kellet approximation)
  const pinkLen = Math.floor(sr * 3.0);
  const pink = ctx.createBuffer(1, pinkLen, sr);
  const pData = pink.getChannelData(0);
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  let b3 = 0;
  let b4 = 0;
  let b5 = 0;
  let b6 = 0;
  for (let i = 0; i < pinkLen; i++) {
    const wn = Math.random() * 2 - 1;
    b0 = 0.99886 * b0 + wn * 0.0555179;
    b1 = 0.99332 * b1 + wn * 0.0750759;
    b2 = 0.969 * b2 + wn * 0.153852;
    b3 = 0.8665 * b3 + wn * 0.3104856;
    b4 = 0.55 * b4 + wn * 0.5329522;
    b5 = -0.7616 * b5 - wn * 0.016898;
    pData[i] = clamp((b0 + b1 + b2 + b3 + b4 + b5 + b6 + wn * 0.5362) * 0.11, -1, 1);
    b6 = wn * 0.115926;
  }

  // Brown noise (3.0s)
  const brownLen = Math.floor(sr * 3.0);
  const brown = ctx.createBuffer(1, brownLen, sr);
  const brData = brown.getChannelData(0);
  let lastOut = 0;
  for (let i = 0; i < brownLen; i++) {
    const wn = Math.random() * 2 - 1;
    lastOut = (lastOut + 0.02 * wn) / 1.02;
    brData[i] = clamp(lastOut * 3.2, -1, 1);
  }

  // Soft & gritty distortion curves
  const samples = 256;
  const soft = new Float32Array(new ArrayBuffer(samples * 4));
  const grit = new Float32Array(new ArrayBuffer(samples * 4));
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / (samples - 1) - 1;
    soft[i] = Math.tanh(x * 2.2);
    grit[i] = Math.tanh(x * 5.2);
  }

  return {
    whiteNoiseBuffer: white,
    pinkNoiseBuffer: pink,
    brownNoiseBuffer: brown,
    softClipCurve: soft,
    gritClipCurve: grit,
  };
}

export function startNoiseBuffer(
  ctx: AudioContext,
  buffer: AudioBuffer,
  startTime: number,
  duration: number
): AudioBufferSourceNode {
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.loop = true;
  const maxOffset = Math.max(0.01, buffer.duration - 0.1);
  src.start(startTime, randRange(0, maxOffset));
  src.stop(startTime + duration);
  return src;
}

export function bindSourceCleanup(source: AudioScheduledSourceNode, nodes: AudioNode[]): void {
  source.onended = () => {
    try {
      source.disconnect();
    } catch {
      // Already disconnected
    }
    for (let i = 0; i < nodes.length; i++) {
      try {
        nodes[i].disconnect();
      } catch {
        // Already disconnected
      }
    }
  };
}

export function bindSourceGroupCleanup(
  sources: AudioScheduledSourceNode[],
  sharedNodes: AudioNode[]
): void {
  let remaining = sources.length;
  if (remaining === 0) return;

  for (let i = 0; i < sources.length; i++) {
    const src = sources[i];
    const prevHandler = src.onended;
    src.onended = (ev: Event) => {
      if (prevHandler) {
        prevHandler.call(src, ev);
      }
      try {
        src.disconnect();
      } catch {
        // Already disconnected
      }
      remaining -= 1;
      if (remaining <= 0) {
        for (let j = 0; j < sharedNodes.length; j++) {
          try {
            sharedNodes[j].disconnect();
          } catch {
            // Already disconnected
          }
        }
      }
    };
  }
}

export function triggerCrystalChime(
  rt: SynthRuntime,
  ctx: AudioContext,
  freq: number,
  startTime: number,
  decay: number,
  vol: number,
  reverbSend: number
): void {
  const fund = ctx.createOscillator();
  const over = ctx.createOscillator();
  const overGain = ctx.createGain();
  const out = ctx.createGain();

  fund.type = 'sine';
  over.type = 'triangle';
  fund.frequency.setValueAtTime(freq, startTime);
  over.frequency.setValueAtTime(freq * 2.0, startTime);
  overGain.gain.setValueAtTime(0.24, startTime);

  out.gain.setValueAtTime(EPS, startTime);
  out.gain.linearRampToValueAtTime(vol, startTime + 0.006);
  out.gain.exponentialRampToValueAtTime(EPS, startTime + decay);

  fund.connect(out);
  over.connect(overGain);
  overGain.connect(out);
  const r = rt.routeToBus(out, 0.9, reverbSend);

  fund.start(startTime);
  over.start(startTime);
  fund.stop(startTime + decay + 0.02);
  over.stop(startTime + decay + 0.02);
  rt.bindGroupCleanup([fund, over], [overGain, out, ...r]);
}

export function triggerBellHit(
  rt: SynthRuntime,
  ctx: AudioContext,
  baseHz: number,
  startTime: number,
  decay: number,
  vol: number,
  reverbSend: number,
  pan = 0
): void {
  const ratios = [1.0, 2.0, 2.756, 4.07, 5.404];
  const amps = [0.55, 0.34, 0.22, 0.12, 0.06];
  const decayMults = [1.0, 0.78, 0.56, 0.38, 0.25];

  const bus = ctx.createGain();
  bus.gain.setValueAtTime(vol, startTime);

  const routeNodes =
    pan !== 0
      ? rt.routePanned(ctx, bus, pan, 0.55, reverbSend)
      : rt.routeToBus(bus, 0.8, reverbSend);

  const oscs: OscillatorNode[] = [];
  for (let i = 0; i < ratios.length; i++) {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = i === 0 ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(baseHz * ratios[i], startTime);
    const d = decay * decayMults[i];
    g.gain.setValueAtTime(EPS, startTime);
    g.gain.linearRampToValueAtTime(amps[i], startTime + 0.008);
    g.gain.exponentialRampToValueAtTime(EPS, startTime + d);
    osc.connect(g);
    g.connect(bus);
    osc.start(startTime);
    osc.stop(startTime + d + 0.03);
    oscs.push(osc);
    rt.bindCleanup(osc, [g]);
  }
  rt.bindGroupCleanup(oscs, [bus, ...routeNodes]);
}

export function triggerCathedralChord(
  rt: SynthRuntime,
  ctx: AudioContext,
  freqs: number[],
  startTime: number,
  dur: number,
  vol: number,
  cutoffHz: number
): void {
  const filter = ctx.createBiquadFilter();
  const g = ctx.createGain();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(cutoffHz, startTime);
  filter.frequency.exponentialRampToValueAtTime(Math.max(220, cutoffHz * 0.42), startTime + dur);

  g.gain.setValueAtTime(EPS, startTime);
  g.gain.linearRampToValueAtTime(vol, startTime + 0.08);
  g.gain.exponentialRampToValueAtTime(EPS, startTime + dur);

  filter.connect(g);
  const r = rt.routeToBus(g, 0.82, 0.78);

  const oscs: OscillatorNode[] = [];
  for (let i = 0; i < freqs.length; i++) {
    const osc = ctx.createOscillator();
    osc.type = i < 2 ? 'sawtooth' : 'triangle';
    osc.frequency.setValueAtTime(freqs[i], startTime);
    osc.detune.setValueAtTime(i % 2 === 0 ? -4 : 4, startTime);
    osc.connect(filter);
    osc.start(startTime);
    osc.stop(startTime + dur + 0.04);
    oscs.push(osc);
  }
  rt.bindGroupCleanup(oscs, [filter, g, ...r]);
}
