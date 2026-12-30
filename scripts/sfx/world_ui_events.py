"""Consumable, gothic PS1 UI, death dirge & victory fanfare SFX generators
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
    env_exp,
    make_buf,
    mix,
    noise_brown,
    noise_pink,
    noise_white,
    normalize,
    osc_fm,
    osc_sine,
    osc_tri,
    ps1_grit,
    reverb_dark,
    saturate,
)
from world_utils import (  # noqa: E402
    TAU,
    _apply_points,
    _brass_ensemble,
    _contour_osc,
    _crystal_chime,
    _gothic_bell,
    _organ_chord,
    _sweeping_bandpass,
)


def gen_consumable_drink() -> list[float]:
    """18. Cork pop + 2 glugs + soothing crimson warmth shimmer."""
    dur = 1.50
    out = make_buf(dur)

    # 1. Glass flask cork pop
    mix(out, env_exp(osc_sine(0.036, 175.0, 660.0), attack=0.002, decay_rate=65.0), gain=0.56, offset_sec=0.005)
    mix(out, env_exp(biquad_bandpass(noise_pink(0.045, seed=1801), 1550.0, q=2.4), attack=0.002, decay_rate=55.0), gain=0.28, offset_sec=0.0)
    mix(out, env_exp(osc_sine(0.06, 2240.0), attack=0.001, decay_rate=48.0), gain=0.12, offset_sec=0.012)

    # 2. Two crisp liquid glugs
    glugs = (
        (0.14, 0.14, [(0.0, 185.0), (0.045, 470.0), (0.10, 320.0), (0.14, 240.0)], 1802),
        (0.34, 0.15, [(0.0, 205.0), (0.048, 520.0), (0.11, 350.0), (0.15, 260.0)], 1803),
    )
    for t0, g_dur, pts, seed in glugs:
        glug = _contour_osc(g_dur, pts, harmonics=((1.0, 0.88), (2.0, 0.16)))
        glug = _apply_points(glug, [(0.0, 0.0), (0.018, 1.0), (g_dur * 0.65, 0.55), (g_dur, 0.0)])
        liquid = biquad_bandpass(noise_pink(g_dur, seed=seed), 920.0, q=1.8)
        liquid = _apply_points(liquid, [(0.0, 0.0), (0.03, 0.45), (g_dur, 0.0)])
        mix(out, glug, gain=0.52, offset_sec=t0)
        mix(out, liquid, gain=0.22, offset_sec=t0)

    # 3. Soothing crimson restorative warmth shimmer (D major warm glow)
    warm_pad = _organ_chord([146.83, 293.66, 369.99, 440.0], 0.98, cutoff_hz=860.0, attack=0.16, release=0.52, chiff=False, seed=1804)
    mix(out, warm_pad, gain=0.34, offset_sec=0.44)

    for idx, f_hz in enumerate((293.66, 369.99, 440.0, 587.33, 739.99)):
        mix(out, _crystal_chime(f_hz, 0.62, harp_blend=0.30, seed=1810 + idx), gain=0.26, offset_sec=0.48 + idx * 0.072)

    out = reverb_dark(out, room=0.58, wet=0.34)
    out = ps1_grit(out, bits=13, crush_mix=0.15)
    return normalize(out, peak=0.88)


def gen_consumable_oil() -> list[float]:
    """19. Slick blade-wipe hiss + arcane/ember ignition sizzle."""
    dur = 1.40
    out = make_buf(dur)
    rng = random.Random(1901)

    # 1. Slick oiled cloth sliding along cold steel blade
    wipe = _sweeping_bandpass(
        noise_pink(0.46, seed=1902),
        [(0.0, 720.0, 2.0), (0.48, 2850.0, 2.4), (1.0, 1450.0, 2.0)],
    )
    wipe = _apply_points(wipe, [(0.0, 0.0), (0.07, 0.95), (0.32, 0.72), (0.46, 0.0)])
    mix(out, wipe, gain=0.54, offset_sec=0.0)

    sheen = _apply_points(osc_sine(0.40, 1780.0, 2420.0), [(0.0, 0.0), (0.12, 0.8), (0.40, 0.0)])
    sheen2 = _apply_points(osc_sine(0.40, 3120.0, 3860.0), [(0.0, 0.0), (0.14, 0.6), (0.40, 0.0)])
    mix(out, sheen, gain=0.11, offset_sec=0.02)
    mix(out, sheen2, gain=0.06, offset_sec=0.02)

    # 2. Arcane / ember resin ignition flare & hot-steel sizzle
    mix(out, env_exp(osc_sine(0.32, 138.0, 46.0), attack=0.006, decay_rate=9.5), gain=0.38, offset_sec=0.32)

    flare = _sweeping_bandpass(
        noise_pink(0.88, seed=1903),
        [(0.0, 420.0, 1.3), (0.22, 2300.0, 1.4), (0.65, 1150.0, 1.2), (1.0, 520.0, 1.1)],
    )
    flare = _apply_points(flare, [(0.0, 0.0), (0.10, 1.0), (0.42, 0.56), (0.88, 0.0)])
    mix(out, flare, gain=0.58, offset_sec=0.30)

    sizzle = biquad_bandpass(noise_white(0.82, seed=1904), 4800.0, q=1.3)
    sizzle = _apply_points(sizzle, [(0.0, 0.0), (0.08, 0.72), (0.45, 0.45), (0.82, 0.0)])
    mix(out, sizzle, gain=0.26, offset_sec=0.36)

    for k in range(14):
        t0 = 0.34 + k * 0.056 + rng.uniform(0.0, 0.025)
        sp = env_exp(biquad_highpass(noise_white(0.022, seed=1920 + k), rng.uniform(2800.0, 5600.0), q=1.0), attack=0.001, decay_rate=110.0)
        mix(out, sp, gain=rng.uniform(0.14, 0.28), offset_sec=t0)

    mix(out, env_exp(osc_fm(0.78, 440.0, 659.25, 1.2), attack=0.03, decay_rate=4.2), gain=0.14, offset_sec=0.36)

    out = saturate(out, drive=1.25)
    out = reverb_dark(out, room=0.55, wet=0.32)
    out = ps1_grit(out, bits=13, crush_mix=0.18)
    return normalize(out, peak=0.88)


def gen_consumable_soul() -> list[float]:
    """20. Glass vessel shatter + rushing soul absorption swirl."""
    dur = 1.70
    out = make_buf(dur)
    rng = random.Random(2001)
    sr = float(SAMPLE_RATE)
    sin = math.sin

    # 1. Glass vessel shatter crack + tinkling shards
    snap = env_exp(biquad_highpass(noise_white(0.045, seed=2002), 2500.0, q=1.0), attack=0.0008, decay_rate=68.0)
    mix(out, snap, gain=0.52, offset_sec=0.0)

    for k in range(12):
        t0 = 0.004 + k * 0.022 + rng.uniform(0.0, 0.014)
        f_g = rng.uniform(2350.0, 7400.0)
        s_dur = rng.uniform(0.06, 0.19)
        tink = osc_fm(s_dur, f_g, f_g * rng.uniform(1.58, 2.65), rng.uniform(0.9, 2.2))
        tink = env_exp(tink, attack=0.001, decay_rate=rng.uniform(22.0, 48.0))
        mix(out, tink, gain=rng.uniform(0.11, 0.24) * (1.0 - k * 0.05), offset_sec=t0)

    # 2. Rushing soul absorption wind swirl
    sw_dur = 1.32
    swirl = _sweeping_bandpass(
        noise_pink(sw_dur, seed=2003),
        [(0.0, 320.0, 3.0), (0.35, 1950.0, 3.8), (0.72, 1180.0, 3.5), (1.0, 460.0, 2.8)],
    )
    for i in range(len(swirl)):
        swirl[i] *= 0.68 + 0.32 * sin(TAU * 7.5 * (i / sr))
    swirl = _apply_points(swirl, [(0.0, 0.0), (0.20, 0.92), (0.75, 0.58), (sw_dur, 0.0)])
    mix(out, swirl, gain=0.52, offset_sec=0.10)

    # 3. Ascending released-soul spirit arpeggio & rising wisp
    for idx, f_hz in enumerate((329.63, 493.88, 659.25, 783.99, 987.77)):
        mix(out, _crystal_chime(f_hz, 0.85, harp_blend=0.30, seed=2020 + idx), gain=0.30 + idx * 0.04, offset_sec=0.16 + idx * 0.075)

    wisp = _contour_osc(0.95, [(0.0, 246.94), (0.45, 587.33), (0.95, 987.77)], harmonics=((1.0, 0.88), (2.0, 0.14)), vib_hz=6.5, vib_depth=6.0)
    wisp = _apply_points(wisp, [(0.0, 0.0), (0.25, 0.72), (0.72, 0.45), (0.95, 0.0)])
    mix(out, wisp, gain=0.28, offset_sec=0.14)

    out = reverb_dark(out, room=0.72, wet=0.44)
    out = ps1_grit(out, bits=13, crush_mix=0.18)
    return normalize(out, peak=0.88)


def gen_consumable_homeward() -> list[float]:
    """21. Swirling ash wind + solemn teleport bell."""
    dur = 2.50
    out = make_buf(dur)
    sr = float(SAMPLE_RATE)
    sin = math.sin
    rng = random.Random(2101)

    # 1. Swirling ash-cinder wind vortex
    w_dur = 2.25
    vortex = _sweeping_bandpass(
        noise_pink(w_dur, seed=2102),
        [(0.0, 260.0, 3.0), (0.38, 1680.0, 3.6), (0.70, 920.0, 3.4), (1.0, 220.0, 2.6)],
    )
    for i in range(len(vortex)):
        t = i / sr
        spin_hz = 2.8 + 4.8 * sin(math.pi * (t / w_dur))
        vortex[i] *= 0.68 + 0.32 * sin(TAU * spin_hz * t)
    vortex = _apply_points(vortex, [(0.0, 0.0), (0.45, 0.95), (1.35, 0.65), (w_dur, 0.0)])
    mix(out, vortex, gain=0.52, offset_sec=0.0)

    ash_low = biquad_lowpass(noise_brown(2.0, seed=2103), 240.0, q=0.85)
    ash_low = _apply_points(ash_low, [(0.0, 0.0), (0.40, 0.65), (1.2, 0.45), (2.0, 0.0)])
    mix(out, ash_low, gain=0.32, offset_sec=0.05)

    for k in range(10):
        t0 = 0.20 + k * 0.14 + rng.uniform(0.0, 0.05)
        ash = env_exp(biquad_highpass(noise_white(0.026, seed=2110 + k), rng.uniform(3000.0, 5800.0), q=1.0), attack=0.001, decay_rate=95.0)
        mix(out, ash, gain=rng.uniform(0.08, 0.16), offset_sec=t0)

    # 2. Solemn homeward sanctuary bronze bell toll + fifth answer
    mix(out, _gothic_bell(293.66, 2.25, brightness=1.05, rust=0.25, clapper=True, seed=2104), gain=0.62, offset_sec=0.12)
    mix(out, _gothic_bell(440.0, 1.85, brightness=0.95, rust=0.18, clapper=False, seed=2105), gain=0.28, offset_sec=0.46)
    mix(out, _crystal_chime(587.33, 1.35, harp_blend=0.35, seed=2106), gain=0.24, offset_sec=0.58)

    out = reverb_dark(out, room=0.80, wet=0.50)
    out = ps1_grit(out, bits=13, crush_mix=0.18)
    return normalize(out, peak=0.88)


def gen_ui_click() -> list[float]:
    """22. Crisp tactile PS1 stone/iron menu tick."""
    dur = 0.095
    out = make_buf(dur)

    tap = env_exp(biquad_bandpass(noise_white(0.024, seed=2201), 2150.0, q=3.4), attack=0.0006, decay_rate=160.0)
    mix(out, tap, gain=0.58, offset_sec=0.0)

    body = env_exp(osc_tri(0.042, 920.0, 370.0), attack=0.001, decay_rate=88.0)
    mix(out, body, gain=0.56, offset_sec=0.0)

    glint = env_exp(osc_sine(0.032, 2680.0), attack=0.0008, decay_rate=125.0)
    mix(out, glint, gain=0.22, offset_sec=0.002)

    out = reverb_dark(out, room=0.25, wet=0.08)
    out = ps1_grit(out, bits=13, crush_mix=0.14)
    return normalize(out, peak=0.84)


def gen_ui_equip() -> list[float]:
    """23. Heavy iron buckle & steel lock-in clink."""
    dur = 0.38
    out = make_buf(dur)

    # Stage 1: Heavy leather/plate seat & buckle clunk
    mix(out, env_exp(osc_sine(0.09, 155.0, 56.0), attack=0.002, decay_rate=34.0), gain=0.50, offset_sec=0.0)
    mix(out, env_exp(biquad_bandpass(noise_pink(0.075, seed=2301), 680.0, q=1.8), attack=0.004, decay_rate=36.0), gain=0.34, offset_sec=0.0)
    mix(out, env_exp(osc_tri(0.08, 1380.0), attack=0.001, decay_rate=46.0), gain=0.24, offset_sec=0.015)

    # Stage 2: Authoritative steel lock-in clink
    mix(out, env_exp(biquad_highpass(noise_white(0.03, seed=2302), 2100.0, q=1.0), attack=0.0008, decay_rate=95.0), gain=0.40, offset_sec=0.088)
    mix(out, env_exp(osc_fm(0.16, 1180.0, 2860.0, 2.8), attack=0.001, decay_rate=26.0), gain=0.42, offset_sec=0.088)

    for hz, amp, rate in ((1760.0, 0.30, 18.0), (2645.0, 0.22, 24.0), (3990.0, 0.12, 32.0)):
        mix(out, env_exp(osc_sine(0.24, hz), attack=0.001, decay_rate=rate), gain=amp, offset_sec=0.090)

    out = reverb_dark(out, room=0.42, wet=0.22)
    out = ps1_grit(out, bits=12, crush_mix=0.20)
    return normalize(out, peak=0.88)


def gen_ui_open() -> list[float]:
    """24. Parchment unfurl + dark iron hinge whisper."""
    dur = 0.50
    out = make_buf(dur)

    # 1. Tiny antique iron book/scroll clasp click
    mix(out, env_exp(osc_tri(0.035, 1950.0), attack=0.001, decay_rate=110.0), gain=0.18, offset_sec=0.0)

    # 2. Crisp aged parchment unfurl (double-fold dry paper rustle)
    p_dur = 0.34
    parchment = _sweeping_bandpass(
        noise_white(p_dur, seed=2401),
        [(0.0, 1750.0, 1.7), (0.35, 3450.0, 2.1), (0.72, 2400.0, 1.8), (1.0, 1350.0, 1.5)],
    )
    parchment = _apply_points(
        parchment,
        [(0.0, 0.0), (0.035, 0.95), (0.12, 0.42), (0.18, 0.78), (0.26, 0.35), (p_dur, 0.0)],
    )
    mix(out, parchment, gain=0.58, offset_sec=0.01)

    paper_low = biquad_bandpass(noise_pink(0.28, seed=2402), 680.0, q=1.4)
    paper_low = _apply_points(paper_low, [(0.0, 0.0), (0.05, 0.55), (0.28, 0.0)])
    mix(out, paper_low, gain=0.28, offset_sec=0.02)

    # 3. Subtle dark iron hinge whisper
    h_dur = 0.36
    hinge = _contour_osc(
        h_dur,
        [(0.0, 238.0), (0.14, 312.0), (0.28, 286.0), (0.36, 255.0)],
        harmonics=((1.0, 0.48), (2.0, 0.36), (3.0, 0.28), (4.0, 0.20), (5.0, 0.14)),
        vib_hz=15.0,
        vib_depth=4.5,
    )
    hinge = biquad_bandpass(hinge, 940.0, q=5.8)
    hinge = _apply_points(hinge, [(0.0, 0.0), (0.07, 0.85), (0.24, 0.55), (h_dur, 0.0)])
    mix(out, hinge, gain=0.30, offset_sec=0.05)

    out = reverb_dark(out, room=0.45, wet=0.24)
    out = ps1_grit(out, bits=13, crush_mix=0.16)
    return normalize(out, peak=0.84)


def gen_player_death() -> list[float]:
    """25. Haunting PS1 funeral bell knell + descending tragic brass dirge."""
    dur = 3.95
    out = make_buf(dur)

    # 1. Haunting bronze funeral bell knells: D3 -> devastating tritone Ab2
    mix(out, _gothic_bell(146.83, 3.20, brightness=0.85, rust=0.55, clapper=True, seed=2501), gain=0.58, offset_sec=0.00)
    mix(out, _gothic_bell(103.83, 2.70, brightness=0.72, rust=0.65, clapper=True, seed=2502), gain=0.54, offset_sec=1.18)

    # 2. Descending tragic PS1 brass & low strings dirge (D minor sagging half-step to C# minor)
    semitone_down = 2.0 ** (-1.0 / 12.0)
    dirge = _brass_ensemble(
        [73.42, 146.83, 174.61, 220.0, 293.66],
        3.55,
        cutoff_hz=720.0,
        attack=0.34,
        release=1.35,
        sag_ratio=semitone_down,
        sag_start_frac=0.32,
    )
    mix(out, dirge, gain=0.64, offset_sec=0.10)

    # 3. Cold ash sub-octave fade & desolate wind whisper
    sub = _apply_points(osc_sine(3.45, 73.42, 36.71), [(0.0, 0.0), (0.25, 0.85), (1.6, 0.55), (3.45, 0.0)])
    mix(out, sub, gain=0.36, offset_sec=0.04)

    ash_wind = biquad_bandpass(noise_pink(3.30, seed=2503), 380.0, q=2.6)
    ash_wind = _apply_points(ash_wind, [(0.0, 0.0), (0.8, 0.45), (2.0, 0.30), (3.30, 0.0)])
    mix(out, ash_wind, gain=0.18, offset_sec=0.30)

    out = reverb_dark(out, room=0.84, wet=0.52)
    out = ps1_grit(out, bits=12, crush_mix=0.22)
    return normalize(out, peak=0.90)


def gen_victory_fanfare() -> list[float]:
    """26. Triumphant dark-fantasy sovereign-slain cathedral brass & bell finale."""
    dur = 4.25
    out = make_buf(dur)

    def _timpani(f_start: float, f_end: float, seed: int) -> list[float]:
        drum = env_exp(osc_sine(0.55, f_start, f_end), attack=0.004, decay_rate=5.6)
        skin = env_exp(biquad_bandpass(noise_pink(0.11, seed=seed), 340.0, q=1.8), attack=0.002, decay_rate=30.0)
        mix(drum, skin, gain=0.36)
        return saturate(drum, drive=1.35)

    # Opening noble timpani & bronze cathedral bell
    mix(out, _timpani(98.0, 58.27, 2601), gain=0.46, offset_sec=0.00)
    mix(out, _gothic_bell(146.83, 1.60, brightness=0.95, rust=0.20, clapper=True, seed=2602), gain=0.34, offset_sec=0.00)

    # Phrase 1: Noble dark-fantasy Bb major brass & organ swell
    mix(out, _brass_ensemble([58.27, 116.54, 146.83, 174.61, 233.08, 293.66], 0.92, cutoff_hz=1120.0, attack=0.10, release=0.24), gain=0.52, offset_sec=0.00)
    mix(out, _organ_chord([116.54, 174.61, 233.08, 293.66], 0.92, cutoff_hz=1050.0, attack=0.08, release=0.24, seed=2603), gain=0.34, offset_sec=0.00)

    # Phrase 2: Rising triumphant C major lift + horn call + bell
    mix(out, _timpani(108.0, 65.41, 2604), gain=0.42, offset_sec=0.78)
    mix(out, _brass_ensemble([65.41, 130.81, 196.0, 261.63, 329.63, 392.0], 0.86, cutoff_hz=1320.0, attack=0.09, release=0.22), gain=0.56, offset_sec=0.78)
    mix(out, _organ_chord([130.81, 196.0, 261.63, 329.63], 0.86, cutoff_hz=1180.0, attack=0.07, release=0.22, seed=2605), gain=0.36, offset_sec=0.78)
    mix(out, _gothic_bell(523.25, 1.35, brightness=1.1, rust=0.12, clapper=True, seed=2606), gain=0.28, offset_sec=0.80)

    # Phrase 3: Radiant D MAJOR Picardy-third Sovereign-Slain Finale
    mix(out, _timpani(116.0, 73.42, 2607), gain=0.56, offset_sec=1.52)
    mix(
        out,
        _brass_ensemble([73.42, 110.0, 146.83, 220.0, 293.66, 369.99, 440.0, 587.33], 2.62, cutoff_hz=1680.0, attack=0.12, release=1.15),
        gain=0.66,
        offset_sec=1.52,
    )
    mix(
        out,
        _organ_chord([73.42, 146.83, 220.0, 293.66, 369.99, 440.0, 587.33], 2.62, cutoff_hz=1550.0, attack=0.10, release=1.15, seed=2608),
        gain=0.46,
        offset_sec=1.52,
    )

    # Cascading cathedral victory bells (D5 -> F#5 -> A5 -> D6)
    finale_bells = (
        (1.52, 587.33, 2.55, 0.44),
        (1.74, 739.99, 2.35, 0.34),
        (1.96, 880.00, 2.15, 0.36),
        (2.22, 1174.66, 1.95, 0.34),
    )
    for idx, (t0, f_hz, b_dur, amp) in enumerate(finale_bells):
        mix(out, _gothic_bell(f_hz, b_dur, brightness=1.2, rust=0.10, clapper=True, seed=2620 + idx), gain=amp, offset_sec=t0)

    out = saturate(out, drive=1.18)
    out = reverb_dark(out, room=0.82, wet=0.50)
    out = ps1_grit(out, bits=13, crush_mix=0.18)
    return normalize(out, peak=0.90)
