"""Geospaced distant nocturnal forest wildlife & ruin SFX generators
(owl, wolf, bell, crow) for ELDERMIRE: NIGHT OF ASH.
"""

from __future__ import annotations

import math
import os
import sys

_HERE = os.path.dirname(os.path.abspath(__file__))
if _HERE not in sys.path:
    sys.path.insert(0, _HERE)

from dsp import (  # noqa: E402
    SAMPLE_RATE,
    biquad_bandpass,
    biquad_lowpass,
    env_exp,
    make_buf,
    mix,
    noise_pink,
    normalize,
    osc_tri,
    ps1_grit,
    reverb_dark,
    saturate,
)
from world_utils import (  # noqa: E402
    TAU,
    _add_echo_taps,
    _apply_points,
    _contour_osc,
    _gothic_bell,
)


def gen_ambient_owl() -> list[float]:
    """5. Classic haunting nocturnal woodland owl hoot ('hoo-hooo-hoo') with forest echo."""
    dur = 2.45
    out = make_buf(dur)
    base = 392.0  # G4 woodland owl

    syllables = [
        (0.06, 0.27, [(0.0, base * 1.03), (0.09, base * 1.01), (0.27, base * 0.95)], 0.72),
        (0.45, 0.62, [(0.0, base * 1.05), (0.16, base * 1.02), (0.42, base * 0.94), (0.62, base * 0.86)], 0.92),
        (1.20, 0.38, [(0.0, base * 0.98), (0.14, base * 0.94), (0.38, base * 0.84)], 0.76),
    ]

    for idx, (t0, s_dur, pts, vol) in enumerate(syllables):
        voice = _contour_osc(
            s_dur,
            pts,
            harmonics=((1.0, 0.90), (2.0, 0.08), (3.0, 0.025)),
            vib_hz=5.4,
            vib_depth=2.2,
            vib_delay=0.06,
        )
        voice = _apply_points(voice, [(0.0, 0.0), (0.045, 1.0), (s_dur * 0.62, 0.82), (s_dur, 0.0)])
        breath = biquad_bandpass(noise_pink(s_dur, seed=500 + idx), base * 1.15, q=5.5)
        breath = _apply_points(breath, [(0.0, 0.0), (0.05, 0.22), (s_dur, 0.0)])
        mix(voice, breath, gain=0.25)
        mix(out, voice, gain=vol, offset_sec=t0)

    out = _add_echo_taps(out, [(0.34, 0.28, 1150.0), (0.68, 0.14, 800.0)])
    out = reverb_dark(out, room=0.72, wet=0.44)
    out = ps1_grit(out, bits=13, crush_mix=0.16)
    return normalize(out, peak=0.86)


def gen_ambient_wolf() -> list[float]:
    """6. Mournful distant ridge wolf howl with valley reverb."""
    dur = 3.25
    out = make_buf(dur)
    howl_dur = 2.35

    pts = [
        (0.00, 232.0),
        (0.22, 268.0),
        (0.68, 386.0),
        (1.05, 392.0),
        (1.48, 368.0),
        (1.92, 294.0),
        (2.35, 218.0),
    ]
    raw_voice = _contour_osc(
        howl_dur,
        pts,
        harmonics=(
            (1.0, 0.68),
            (2.0, 0.44),
            (3.0, 0.26),
            (4.0, 0.15),
            (5.0, 0.08),
            (6.0, 0.04),
        ),
        vib_hz=5.3,
        vib_depth=4.8,
        vib_delay=0.42,
    )

    f1 = biquad_bandpass(raw_voice, 540.0, q=2.7)
    f2 = biquad_bandpass(raw_voice, 1180.0, q=3.4)
    wolf = make_buf(howl_dur)
    mix(wolf, f1, gain=0.78)
    mix(wolf, f2, gain=0.38)
    mix(wolf, biquad_lowpass(raw_voice, 620.0, q=0.8), gain=0.22)
    mix(wolf, biquad_bandpass(noise_pink(howl_dur, seed=601), 980.0, q=2.4), gain=0.14)

    wolf = _apply_points(
        wolf,
        [(0.00, 0.0), (0.24, 0.55), (0.68, 1.00), (1.45, 0.86), (1.95, 0.45), (2.35, 0.0)],
    )
    wolf = saturate(wolf, drive=1.2)
    mix(out, wolf, gain=0.92, offset_sec=0.06)

    out = _add_echo_taps(out, [(0.42, 0.26, 1050.0), (0.86, 0.13, 720.0)])
    out = reverb_dark(out, room=0.80, wet=0.50)
    out = ps1_grit(out, bits=13, crush_mix=0.18)
    return normalize(out, peak=0.86)


def gen_ambient_bell() -> list[float]:
    """7. Weathered rusted iron chapel bell toll with rich inharmonic partials."""
    dur = 3.70
    out = _gothic_bell(146.83, dur, brightness=0.92, rust=0.85, clapper=True, seed=701)

    # Subtle weathered iron pitch settle right after clapper impact
    groan = env_exp(osc_tri(0.18, 152.0, 146.83), attack=0.002, decay_rate=18.0)
    mix(out, groan, gain=0.14)

    out = saturate(out, drive=1.15)
    out = reverb_dark(out, room=0.82, wet=0.48)
    out = ps1_grit(out, bits=12, crush_mix=0.22)
    return normalize(out, peak=0.88)


def gen_ambient_crow() -> list[float]:
    """8. Raspy dark-forest raven caw."""
    dur = 1.60
    out = make_buf(dur)
    sr = float(SAMPLE_RATE)
    sin = math.sin

    caws = [
        (0.05, 0.42, [(0.0, 198.0), (0.09, 248.0), (0.28, 215.0), (0.42, 166.0)], 0.92, 801),
        (0.58, 0.36, [(0.0, 186.0), (0.08, 226.0), (0.24, 194.0), (0.36, 148.0)], 0.78, 802),
    ]

    for t0, c_dur, pts, vol, seed in caws:
        raw = _contour_osc(
            c_dur,
            pts,
            harmonics=(
                (1.0, 0.55),
                (2.0, 0.48),
                (3.0, 0.42),
                (4.0, 0.36),
                (5.0, 0.30),
                (6.0, 0.24),
                (7.0, 0.18),
                (8.0, 0.14),
                (9.0, 0.10),
            ),
            vib_hz=44.0,
            vib_depth=14.0,
            vib_delay=0.0,
        )
        for i in range(len(raw)):
            raw[i] *= 0.68 + 0.32 * sin(TAU * 48.0 * (i / sr))
        raw = saturate(raw, drive=2.75)

        f1 = biquad_bandpass(raw, 1180.0, q=3.6)
        f2 = biquad_bandpass(raw, 2180.0, q=4.2)
        rasp = biquad_bandpass(noise_pink(c_dur, seed=seed), 1750.0, q=2.2)

        caw = make_buf(c_dur)
        mix(caw, f1, gain=0.68)
        mix(caw, f2, gain=0.52)
        mix(caw, rasp, gain=0.22)
        caw = _apply_points(caw, [(0.0, 0.0), (0.028, 1.0), (c_dur * 0.68, 0.80), (c_dur, 0.0)])
        mix(out, caw, gain=vol, offset_sec=t0)

    out = _add_echo_taps(out, [(0.24, 0.24, 1450.0), (0.50, 0.10, 950.0)])
    out = reverb_dark(out, room=0.64, wet=0.36)
    out = ps1_grit(out, bits=12, crush_mix=0.22)
    return normalize(out, peak=0.86)
