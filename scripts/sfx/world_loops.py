"""Seamless 3D spatial environmental loop generators (3.5s-3.8s)
for ELDERMIRE: NIGHT OF ASH.
"""

from __future__ import annotations

import math
import os
import random
import sys

_HERE = os.path.dirname(os.path.abspath(__file__))
if _HERE not in sys.path:
    sys.path.insert(0, _HERE)

from dsp import (  # noqa: E402
    SAMPLE_RATE,
    biquad_bandpass,
    biquad_highpass,
    biquad_lowpass,
    env_adsr,
    env_exp,
    make_buf,
    make_seamless_loop,
    mix,
    noise_brown,
    noise_pink,
    noise_white,
    normalize,
    osc_fm,
    osc_saw,
    osc_sine,
    osc_tri,
    ps1_grit,
    reverb_dark,
    saturate,
)
from world_utils import TAU, _apply_points, _sweeping_bandpass  # noqa: E402


def gen_loop_shrine_fire() -> list[float]:
    """1. Warm roaring hearth brazier crackle + low flame rumble + crisp ember pops."""
    loop_dur = 3.60
    xfade = 0.40
    raw_dur = loop_dur + xfade
    out = make_buf(raw_dur)
    sr = float(SAMPLE_RATE)
    sin = math.sin
    inv_T = 1.0 / loop_dur  # Exact integer harmonics of loop_dur -> zero seam dip

    # Layer 1: Deep roaring hearth flame rumble with organic flicker
    rumble = biquad_lowpass(noise_brown(raw_dur, seed=101), 175.0, q=0.85)
    for i in range(len(rumble)):
        t = i / sr
        flicker = (
            0.78
            + 0.14 * sin(TAU * (3.0 * inv_T) * t)
            + 0.09 * sin(TAU * (7.0 * inv_T) * t + 0.8)
            + 0.07 * sin(TAU * (12.0 * inv_T) * t + 1.9)
            + 0.05 * sin(TAU * (19.0 * inv_T) * t + 0.4)
        )
        rumble[i] *= flicker
    mix(out, rumble, gain=0.68)

    # Layer 2: Licking mid-range flame roar (two fluttering bands)
    flame_mid = biquad_bandpass(noise_pink(raw_dur, seed=102), 450.0, q=0.95)
    flame_hi = biquad_bandpass(noise_pink(raw_dur, seed=103), 1250.0, q=1.15)
    for i in range(min(len(flame_mid), len(flame_hi))):
        t = i / sr
        flame_mid[i] *= 0.72 + 0.20 * sin(TAU * (8.0 * inv_T) * t + 0.5) + 0.11 * sin(TAU * (17.0 * inv_T) * t)
        flame_hi[i] *= 0.65 + 0.24 * sin(TAU * (13.0 * inv_T) * t + 1.4) + 0.13 * sin(TAU * (25.0 * inv_T) * t + 2.1)
    mix(out, flame_mid, gain=0.44)
    mix(out, flame_hi, gain=0.22)

    # Layer 3: Crisp wood crackles, dry snaps & glowing ember pops
    rng = random.Random(104)
    for k in range(54):
        offset = rng.uniform(0.04, raw_dur - 0.14)
        is_big_snap = rng.random() < 0.26
        pop_dur = rng.uniform(0.012, 0.032) if is_big_snap else rng.uniform(0.008, 0.022)
        pop = noise_white(pop_dur, seed=1000 + k)
        center = rng.uniform(2200.0, 4400.0) if is_big_snap else rng.uniform(3400.0, 6800.0)
        pop = biquad_bandpass(pop, center, q=rng.uniform(2.0, 3.8))
        pop = env_exp(pop, attack=0.0008, decay_rate=rng.uniform(75.0, 165.0))
        mix(out, pop, gain=rng.uniform(0.28, 0.62) if is_big_snap else rng.uniform(0.12, 0.34), offset_sec=offset)

        if is_big_snap and rng.random() < 0.45:
            siz_dur = rng.uniform(0.055, 0.13)
            siz = biquad_bandpass(noise_white(siz_dur, seed=1500 + k), rng.uniform(4200.0, 7200.0), q=1.6)
            siz = env_exp(siz, attack=0.004, decay_rate=22.0)
            mix(out, siz, gain=rng.uniform(0.09, 0.18), offset_sec=offset + 0.006)

    # Layer 4: Subtle warm iron-brazier D3 hearth resonance
    mix(out, osc_sine(raw_dur, 146.83), gain=0.045)

    out = biquad_highpass(out, 28.0, q=0.707)
    out = saturate(out, drive=1.25)
    out = ps1_grit(out, bits=13, crush_mix=0.18)
    out = make_seamless_loop(out, crossfade_sec=xfade)
    return normalize(out, peak=0.86)


def gen_loop_seal_hum() -> list[float]:
    """2. Eerie pulsing crimson-obsidian resonant drone + crystalline harmonic shimmer."""
    loop_dur = 3.60
    xfade = 0.45
    raw_dur = loop_dur + xfade
    out = make_buf(raw_dur)
    sr = float(SAMPLE_RATE)
    sin = math.sin
    inv_T = 1.0 / loop_dur

    # Layer 1: Deep crimson-obsidian pulsing drone (A1 + E2 + ominous tritone Eb2)
    # Snap carrier frequencies to exact integer cycles over loop_dur for phase-locked loop wrap!
    f_root = round(55.0 * loop_dur) * inv_T
    f_det = (round(55.0 * loop_dur) + 2.0) * inv_T
    f_fifth = round(82.41 * loop_dur) * inv_T
    f_tri = round(77.78 * loop_dur) * inv_T

    drone = make_buf(raw_dur)
    mix(drone, osc_sine(raw_dur, f_root), gain=0.52)
    mix(drone, osc_saw(raw_dur, f_root), gain=0.22)
    mix(drone, osc_saw(raw_dur, f_det), gain=0.22)
    mix(drone, osc_tri(raw_dur, f_fifth), gain=0.26)
    mix(drone, osc_tri(raw_dur, f_tri), gain=0.14)
    drone = biquad_lowpass(drone, 235.0, q=1.65)
    for i in range(len(drone)):
        t = i / sr
        drone[i] *= 0.72 + 0.28 * sin(TAU * (2.0 * inv_T) * t)
    mix(out, drone, gain=0.66)

    # Layer 2: Resonant carved-obsidian FM monolith throat hum
    f_c = round(165.0 * loop_dur) * inv_T
    f_m = round(247.5 * loop_dur) * inv_T
    throat = biquad_bandpass(osc_fm(raw_dur, f_c, f_m, 1.35), 360.0, q=2.8)
    for i in range(len(throat)):
        t = i / sr
        throat[i] *= 0.65 + 0.35 * sin(TAU * (3.0 * inv_T) * t + 0.9)
    mix(out, throat, gain=0.26)

    # Layer 3: Crystalline obsidian harmonic shimmer (phase-locked periodic swells)
    shimmer_specs = (
        (659.25, 2.0, 0.0, 0.14),   # E5
        (987.77, 3.0, 1.2, 0.11),   # B5
        (1318.51, 4.0, 2.4, 0.09),  # E6
        (1567.98, 2.0, 3.8, 0.065), # G6
        (2217.46, 3.0, 0.7, 0.045), # C#7 obsidian crystalline glint
    )
    shimmer = make_buf(raw_dur)
    for raw_hz, cycles, ph, amp in shimmer_specs:
        f_hz = round(raw_hz * loop_dur) * inv_T
        tone = osc_sine(raw_dur, f_hz)
        lfo_hz = cycles * inv_T
        for i in range(len(tone)):
            t = i / sr
            env = 0.5 + 0.5 * sin(TAU * lfo_hz * t + ph)
            tone[i] *= env * env
        mix(shimmer, tone, gain=amp)
    mix(out, shimmer, gain=0.48)

    # Layer 4: Faint dark crystalline static breath
    hiss = biquad_bandpass(noise_pink(raw_dur, seed=202), 2350.0, q=4.2)
    for i in range(len(hiss)):
        t = i / sr
        hiss[i] *= 0.55 + 0.45 * sin(TAU * (2.0 * inv_T) * t + 1.5)
    mix(out, hiss, gain=0.10)

    out = biquad_highpass(out, 24.0, q=0.707)
    out = reverb_dark(out, room=0.52, wet=0.26)
    out = ps1_grit(out, bits=13, crush_mix=0.16)
    out = make_seamless_loop(out, crossfade_sec=xfade)
    return normalize(out, peak=0.84)


def gen_loop_marsh_water() -> list[float]:
    """3. Dark bog gentle water lapping + occasional murky swamp bubbles."""
    loop_dur = 3.60
    xfade = 0.42
    raw_dur = loop_dur + xfade
    out = make_buf(raw_dur)
    sr = float(SAMPLE_RATE)
    sin = math.sin
    inv_T = 1.0 / loop_dur

    # Layer 1: Deep murky bog water bed
    bog_low = biquad_lowpass(noise_brown(raw_dur, seed=301), 240.0, q=0.8)
    bog_mid = biquad_bandpass(noise_pink(raw_dur, seed=302), 620.0, q=1.3)
    bog_top = biquad_bandpass(noise_pink(raw_dur, seed=303), 1650.0, q=1.9)
    for i in range(len(bog_low)):
        t = i / sr
        lap1 = 0.68 + 0.32 * sin(TAU * (2.0 * inv_T) * t)
        lap2 = 0.55 + 0.45 * sin(TAU * (3.0 * inv_T) * t + 1.3)
        bog_low[i] *= 0.82 + 0.18 * sin(TAU * inv_T * t)
        bog_mid[i] *= lap1
        bog_top[i] *= lap2 * 0.85
    mix(out, bog_low, gain=0.46)
    mix(out, bog_mid, gain=0.34)
    mix(out, bog_top, gain=0.14)

    # Layer 2: Soft shoreline water laps against rotting pilings
    rng = random.Random(304)
    lap_times = [0.22, 0.88, 1.48, 2.12, 2.74, 3.32]
    for idx, t0 in enumerate(lap_times):
        l_dur = rng.uniform(0.32, 0.50)
        slosh = _sweeping_bandpass(
            noise_pink(l_dur, seed=310 + idx),
            [
                (0.0, rng.uniform(340.0, 480.0), 1.6),
                (0.45, rng.uniform(950.0, 1450.0), 2.1),
                (1.0, rng.uniform(420.0, 620.0), 1.5),
            ],
        )
        slosh = env_adsr(slosh, 0.08, 0.12, 0.45, l_dur * 0.45)
        mix(out, slosh, gain=rng.uniform(0.24, 0.38), offset_sec=t0)

    # Layer 3: Murky viscous swamp bubbles (rising-pitch sine bloops)
    bubble_times = [0.42, 0.56, 1.18, 1.29, 1.38, 1.96, 2.48, 2.61, 3.08, 3.19, 3.55]
    for t0 in bubble_times:
        b_dur = rng.uniform(0.055, 0.105)
        f0 = rng.uniform(118.0, 255.0)
        f1 = f0 * rng.uniform(2.2, 3.15)
        bloop = osc_sine(b_dur, f0, f1)
        mix(bloop, osc_sine(b_dur, f0 * 1.98, f1 * 1.98), gain=0.16)
        bloop = _apply_points(bloop, [(0.0, 0.0), (0.014, 1.0), (b_dur * 0.65, 0.55), (b_dur, 0.0)])
        mix(out, bloop, gain=rng.uniform(0.18, 0.34), offset_sec=t0)

    # Layer 4: Two distant wet canopy water droplets
    for idx, t0 in enumerate((1.72, 3.42)):
        f0 = 640.0 + idx * 140.0
        drop = env_exp(osc_sine(0.042, f0, f0 * 2.35), attack=0.002, decay_rate=55.0)
        mix(out, drop, gain=0.16, offset_sec=t0)

    out = biquad_highpass(out, 28.0, q=0.707)
    out = reverb_dark(out, room=0.45, wet=0.22)
    out = ps1_grit(out, bits=13, crush_mix=0.16)
    out = make_seamless_loop(out, crossfade_sec=xfade)
    return normalize(out, peak=0.84)


def gen_loop_forest_wind() -> list[float]:
    """4. Haunted nocturnal pine canopy wind sighing softly."""
    loop_dur = 3.80
    xfade = 0.45
    raw_dur = loop_dur + xfade
    out = make_buf(raw_dur)
    sr = float(SAMPLE_RATE)
    sin = math.sin
    inv_T = 1.0 / loop_dur

    # Layer 1: Deep night-canopy air pressure swell
    deep = biquad_lowpass(noise_brown(raw_dur, seed=401), 200.0, q=0.75)
    for i in range(len(deep)):
        t = i / sr
        deep[i] *= 0.72 + 0.28 * sin(TAU * inv_T * t + 0.4)
    mix(out, deep, gain=0.46)

    # Layer 2: Sighing pine-needle canopy wind currents
    canopy_a = biquad_bandpass(noise_pink(raw_dur, seed=402), 460.0, q=3.4)
    canopy_b = biquad_bandpass(noise_pink(raw_dur, seed=403), 760.0, q=4.1)
    needles = biquad_bandpass(noise_pink(raw_dur, seed=404), 2150.0, q=1.55)
    for i in range(len(canopy_a)):
        t = i / sr
        gust_a = 0.50 + 0.50 * sin(TAU * inv_T * t)
        gust_b = 0.50 + 0.50 * sin(TAU * (2.0 * inv_T) * t + 1.8)
        canopy_a[i] *= 0.45 + 0.55 * gust_a
        canopy_b[i] *= 0.35 + 0.65 * gust_b
        needles[i] *= 0.32 + 0.68 * (0.6 * gust_a + 0.4 * gust_b)
    mix(out, canopy_a, gain=0.50)
    mix(out, canopy_b, gain=0.36)
    mix(out, needles, gain=0.16)

    # Layer 3: Subtle haunted branch whistle sigh (hollow E4 ghostly resonance)
    moan_n = biquad_bandpass(noise_pink(raw_dur, seed=405), 330.0, q=10.5)
    f_moan = round(329.63 * loop_dur) * inv_T
    moan_t = osc_sine(raw_dur, f_moan)
    for i in range(len(moan_n)):
        t = i / sr
        swell = 0.5 + 0.5 * sin(TAU * inv_T * t - 0.8)
        env = swell * swell * swell
        moan_n[i] *= env
        moan_t[i] *= env
    mix(out, moan_n, gain=0.22)
    mix(out, moan_t, gain=0.055)

    out = biquad_highpass(out, 28.0, q=0.707)
    out = reverb_dark(out, room=0.58, wet=0.30)
    out = ps1_grit(out, bits=13, crush_mix=0.15)
    out = make_seamless_loop(out, crossfade_sec=xfade)
    return normalize(out, peak=0.82)
