"""Boss encounter SFX generators (boss_roar, boss_phase2, boss_shockwave)
for ELDERMIRE: NIGHT OF ASH.
"""

from __future__ import annotations

import os
import random
import sys

_THIS_DIR = os.path.dirname(os.path.abspath(__file__))
if _THIS_DIR not in sys.path:
    sys.path.insert(0, _THIS_DIR)

from creatures_utils import (  # noqa: E402
    _apply_curve_env,
    _bp,
    _declick_and_finish,
    _env_exp,
    _formant_bank,
    _glottal_voice,
    _hp,
    _lp,
    _mix,
    _modal_ping,
    _new_buf,
    _reverb,
    _sat,
    _svf_sweep,
    _swept_fm,
    _swept_sine,
)
from dsp import noise_brown, noise_pink, noise_white  # noqa: E402


def gen_boss_roar() -> list[float]:
    """10. Massive cavernous demonic-knight bellow with sub-octave brassy rumble
    & gothic hall reverb (1.68s)."""
    body_dur = 1.36
    out = _new_buf(body_dur)

    # Layer 1: Titanic sub-octave monster chest roar
    chest_src = _glottal_voice(
        body_dur,
        pitch_pts=[
            (0.00, 56.0),
            (0.14, 78.0),
            (0.32, 86.0),
            (0.58, 72.0),
            (0.82, 52.0),
            (1.00, 40.0),
        ],
        roughness=0.72,
        sub_mix=0.58,
        flutter_hz=26.0,
        flutter_depth=0.28,
        jitter=0.065,
        seed=1001,
    )
    chest_formants = _formant_bank(
        chest_src,
        [
            ([(0.0, 230.0), (0.26, 580.0), (0.64, 470.0), (1.0, 210.0)], 3.8, 1.0),
            ([(0.0, 680.0), (0.28, 1460.0), (0.66, 1150.0), (1.0, 560.0)], 4.2, 1.05),
            ([(0.0, 1780.0), (0.30, 2750.0), (1.0, 1480.0)], 4.6, 0.68),
        ],
    )
    chest_formants = _sat(chest_formants, 3.2)
    chest_formants = _apply_curve_env(
        chest_formants,
        [(0.0, 0.0), (0.09, 0.88), (0.28, 1.0), (0.62, 0.86), (0.86, 0.36), (1.0, 0.0)],
    )
    out = _mix(out, chest_formants, 0.90, 0.01)

    # Layer 2: Sub-octave earth-shaking rumble floor (28-43 Hz)
    sub_bellow = _swept_sine(
        body_dur,
        freq_pts=[(0.0, 32.0), (0.28, 43.0), (0.66, 36.0), (1.0, 26.0)],
        amp_pts=[(0.0, 0.0), (0.12, 0.90), (0.58, 0.85), (0.88, 0.35), (1.0, 0.0)],
    )
    out = _mix(out, sub_bellow, 0.42, 0.02)

    # Layer 3: Brassy demonic war-horn overtone stack (power fifth + detuned FM)
    brass_a = _swept_fm(
        1.24,
        carrier_pts=[(0.0, 64.0), (0.26, 94.0), (0.62, 82.0), (1.0, 54.0)],
        mod_ratio=1.0,
        index_pts=[(0.0, 2.0), (0.28, 6.2), (0.66, 4.8), (1.0, 1.6)],
        amp_pts=[(0.0, 0.0), (0.12, 0.85), (0.34, 1.0), (0.72, 0.68), (1.0, 0.0)],
        vib_hz=4.5,
        vib_depth=0.016,
    )
    brass_b = _swept_fm(
        1.24,
        carrier_pts=[(0.0, 96.5), (0.26, 141.5), (0.62, 123.5), (1.0, 81.2)],
        mod_ratio=1.005,
        index_pts=[(0.0, 1.6), (0.30, 5.2), (0.70, 3.8), (1.0, 1.2)],
        amp_pts=[(0.0, 0.0), (0.14, 0.76), (0.36, 0.94), (0.74, 0.60), (1.0, 0.0)],
        vib_hz=5.1,
        vib_depth=0.020,
    )
    brass = _new_buf(1.24)
    brass = _mix(brass, brass_a, 0.68)
    brass = _mix(brass, brass_b, 0.56)
    brass = _svf_sweep(
        brass,
        [(0.0, 560.0), (0.28, 2450.0), (0.70, 1550.0), (1.0, 580.0)],
        q=1.8,
        mode="lp",
    )
    brass = _sat(brass, 3.0)
    out = _mix(out, brass, 0.76, 0.04)

    # Layer 4: Cavernous breath gale & iron-helm snarl grit
    gale = _svf_sweep(
        noise_pink(1.22, seed=1002),
        [(0.0, 580.0), (0.28, 2450.0), (0.68, 1480.0), (1.0, 620.0)],
        q=1.8,
        mode="bp",
    )
    gale = _apply_curve_env(
        gale, [(0.0, 0.0), (0.10, 0.85), (0.32, 1.0), (0.74, 0.54), (1.0, 0.0)]
    )
    out = _mix(out, gale, 0.62, 0.03)

    # Gothic stone hall reverb with 0.32s tail (total 1.68s)
    out = _reverb(out, wet=0.46, decay=0.72, pad_tail_sec=0.32)
    return _declick_and_finish(out, hp_hz=22.0, grit_wet=0.24, fade_out_ms=65.0, max_duration=1.70)


def gen_boss_phase2() -> list[float]:
    """11. Cataclysmic ember ignition roar + rising dark choir chord (1.76s)."""
    body_dur = 1.48
    out = _new_buf(body_dur)
    rng = random.Random(1101)

    # Layer 1: Cataclysmic ember ignition detonation (0.00-0.82s)
    sub_boom = _swept_sine(
        0.58,
        freq_pts=[(0.0, 114.0), (0.18, 48.0), (0.55, 34.0), (1.0, 26.0)],
        amp_pts=[(0.0, 0.0), (0.03, 1.0), (0.35, 0.68), (0.75, 0.28), (1.0, 0.0)],
    )
    out = _mix(out, sub_boom, 0.64, 0.0)

    fire_raw = _new_buf(0.95)
    fire_raw = _mix(fire_raw, noise_brown(0.95, seed=1102), 0.65)
    fire_raw = _mix(fire_raw, noise_pink(0.95, seed=1103), 0.72)
    fire_whoosh = _svf_sweep(
        fire_raw,
        [(0.0, 320.0), (0.18, 3400.0), (0.52, 1750.0), (1.0, 580.0)],
        q=1.8,
        mode="lp",
    )
    fire_whoosh = _sat(fire_whoosh, 2.3)
    fire_whoosh = _apply_curve_env(
        fire_whoosh,
        [(0.0, 0.0), (0.05, 1.0), (0.28, 0.85), (0.68, 0.40), (1.0, 0.0)],
    )
    out = _mix(out, fire_whoosh, 0.72, 0.0)

    # Crackling flying ember sparks
    for idx in range(22):
        t = rng.uniform(0.02, 1.05)
        spark = _hp(noise_white(0.028, seed=1110 + idx), rng.uniform(2400.0, 4600.0), 1.2)
        spark = _env_exp(spark, attack=0.001, decay_rate=rng.uniform(95.0, 190.0))
        out = _mix(out, spark, rng.uniform(0.28, 0.56), t)

    # Layer 2: Demonic cinder-awakening brassy surge roar (0.06-1.02s)
    surge = _swept_fm(
        0.94,
        carrier_pts=[(0.0, 55.0), (0.35, 73.42), (0.85, 73.42), (1.0, 69.3)],
        mod_ratio=1.5,
        index_pts=[(0.0, 2.0), (0.40, 4.8), (0.80, 3.2), (1.0, 1.5)],
        amp_pts=[(0.0, 0.0), (0.16, 0.82), (0.52, 0.92), (0.88, 0.38), (1.0, 0.0)],
    )
    surge = _sat(surge, 2.4)
    surge = _lp(surge, 1250.0, 1.0)
    out = _mix(out, surge, 0.52, 0.06)

    # Layer 3: Rising Dark Gothic Cathedral Choir Chord (D Phrygian / Dark Minor)
    # Notes: D2 (73.42), A2 (110.0), D3 (146.83), F3 (174.61), Bb3 (233.08),
    #        D4 (293.66), F4 (349.23), A4 (440.00)
    choir_dur = 1.34
    chord_notes = [
        (73.42, 0.44, 4.4),
        (110.00, 0.52, 4.9),
        (146.83, 0.68, 5.2),
        (174.61, 0.72, 5.6),
        (233.08, 0.58, 5.9),
        (293.66, 0.74, 6.2),
        (349.23, 0.56, 6.5),
        (440.00, 0.42, 6.8),
    ]
    choir_raw = _new_buf(choir_dur)
    for idx, (note_hz, gain, vib) in enumerate(chord_notes):
        # Slight upward glide on entry + subtle choral detune pair
        for detune, ph in ((0.9962, 0.0), (1.0040, 1.7 + idx * 0.5)):
            f_start = note_hz * detune * 0.955
            f_target = note_hz * detune
            # Rich vocal harmonic voice (fundamental + 2nd + 3rd + 4th harmonic)
            v_f1 = _swept_sine(
                choir_dur,
                [(0.0, f_start), (0.24, f_target), (1.0, f_target * 1.004)],
                vib_hz=vib,
                vib_depth=0.013,
                phase0=ph,
            )
            v_f2 = _swept_sine(
                choir_dur,
                [(0.0, f_start * 2.0), (0.24, f_target * 2.0), (1.0, f_target * 2.008)],
                vib_hz=vib,
                vib_depth=0.014,
                phase0=ph + 0.4,
            )
            v_f3 = _swept_sine(
                choir_dur,
                [(0.0, f_start * 3.0), (0.24, f_target * 3.0), (1.0, f_target * 3.012)],
                vib_hz=vib,
                vib_depth=0.015,
                phase0=ph + 0.8,
            )
            v_f4 = _swept_sine(
                choir_dur,
                [(0.0, f_start * 4.0), (0.24, f_target * 4.0), (1.0, f_target * 4.016)],
                vib_hz=vib,
                vib_depth=0.016,
                phase0=ph + 1.2,
            )
            choir_raw = _mix(choir_raw, v_f1, gain * 0.48)
            choir_raw = _mix(choir_raw, v_f2, gain * 0.34)
            choir_raw = _mix(choir_raw, v_f3, gain * 0.22)
            choir_raw = _mix(choir_raw, v_f4, gain * 0.14)

    # Sweeping gothic "OH -> AAH" cathedral vocal formants + bright singer's formant
    choir = _formant_bank(
        choir_raw,
        [
            ([(0.0, 380.0), (0.45, 650.0), (0.85, 740.0), (1.0, 560.0)], 4.0, 0.95),
            ([(0.0, 840.0), (0.48, 1340.0), (0.85, 1480.0), (1.0, 1120.0)], 4.6, 0.98),
            ([(0.0, 2400.0), (0.60, 2950.0), (1.0, 2600.0)], 5.0, 0.72),
        ],
    )
    choir = _mix(choir, _lp(choir_raw, 480.0, 0.8), 0.28)
    choir = _sat(choir, 1.45)
    choir = _apply_curve_env(
        choir,
        [(0.0, 0.0), (0.20, 0.52), (0.54, 0.98), (0.80, 1.0), (0.95, 0.48), (1.0, 0.0)],
    )
    out = _mix(out, choir, 1.25, 0.14)

    # Massive obsidian citadel reverb with 0.28s tail (total 1.76s)
    out = _reverb(out, wet=0.48, decay=0.72, pad_tail_sec=0.28)
    return _declick_and_finish(out, hp_hz=22.0, grit_wet=0.20, fade_out_ms=70.0, max_duration=1.78)


def gen_boss_shockwave() -> list[float]:
    """12. Colossal seismic ground-slam boom + cracking rock debris (1.56s)."""
    body_dur = 1.32
    out = _new_buf(body_dur)
    rng = random.Random(1201)

    # Layer 1: Colossal impact crack & sub-seismic dive boom
    impact_crack = _bp(noise_white(0.07, seed=1202), 1650.0, 1.0)
    impact_crack = _env_exp(impact_crack, attack=0.001, decay_rate=44.0)
    out = _mix(out, impact_crack, 0.92, 0.0)

    seismic_dive = _swept_sine(
        0.86,
        freq_pts=[(0.0, 136.0), (0.08, 62.0), (0.28, 38.0), (0.65, 28.0), (1.0, 22.0)],
        amp_pts=[(0.0, 0.0), (0.015, 1.0), (0.22, 0.82), (0.65, 0.40), (1.0, 0.0)],
    )
    seismic_dive = _sat(seismic_dive, 2.5)
    out = _mix(out, seismic_dive, 0.72, 0.002)

    # Rolling tectonic ground wave + shockwave blast roar
    tremor = _svf_sweep(
        noise_brown(1.16, seed=1203),
        [(0.0, 520.0), (0.14, 240.0), (0.55, 130.0), (1.0, 72.0)],
        q=1.2,
        mode="lp",
    )
    tremor = _apply_curve_env(
        tremor, [(0.0, 0.0), (0.02, 1.0), (0.34, 0.78), (0.76, 0.36), (1.0, 0.0)]
    )
    out = _mix(out, tremor, 0.78, 0.005)

    blast_mid = _svf_sweep(
        noise_pink(0.75, seed=1204),
        [(0.0, 1450.0), (0.25, 680.0), (0.70, 340.0), (1.0, 210.0)],
        q=1.4,
        mode="bp",
    )
    blast_mid = _env_exp(blast_mid, attack=0.003, decay_rate=5.8)
    out = _mix(out, blast_mid, 0.68, 0.004)

    # Layer 2: Radial stone fissure cracks propagating outward
    fissures = [(0.02, 0.88, 1.0), (0.085, 0.78, 1.18), (0.16, 0.70, 0.88), (0.27, 0.58, 1.25), (0.41, 0.46, 0.95)]
    for idx, (t, amp, sc) in enumerate(fissures):
        split_noise = _bp(noise_white(0.095, seed=1210 + idx), 1850.0 * sc, 1.6)
        split_noise = _env_exp(split_noise, attack=0.001, decay_rate=34.0)
        split_rock = _modal_ping(
            0.16,
            modes=[
                (310.0 * sc, 0.72, 28.0),
                (690.0 * sc, 0.88, 36.0),
                (1480.0 * sc, 0.76, 48.0),
                (2750.0 * sc, 0.52, 68.0),
            ],
            click_amp=0.72,
            click_decay=150.0,
            seed=1220 + idx,
        )
        out = _mix(out, split_noise, amp * 0.85, t)
        out = _mix(out, split_rock, amp * 0.82, t)

    # Layer 3: Tumbling boulders & gravel debris shower
    for idx in range(32):
        t = 0.10 + (idx / 32.0) ** 1.22 * 1.18 + rng.uniform(-0.02, 0.02)
        t = max(0.08, min(t, 1.26))
        heavy = idx < 9
        sc = rng.uniform(0.65, 1.55)
        modes = [
            ((420.0 if heavy else 880.0) * sc, 0.75, rng.uniform(32.0, 64.0)),
            ((980.0 if heavy else 1780.0) * sc, 0.86, rng.uniform(46.0, 86.0)),
            (3050.0 * sc, 0.58, rng.uniform(72.0, 125.0)),
        ]
        chunk = _modal_ping(
            0.11 if heavy else 0.070,
            modes=modes,
            click_amp=0.64,
            click_decay=180.0,
            seed=1240 + idx,
        )
        fade = max(0.24, 1.0 - 0.68 * (t / 1.28))
        out = _mix(out, chunk, rng.uniform(0.36, 0.68) * fade, t)

    out = _reverb(out, wet=0.34, decay=0.56, pad_tail_sec=0.24)
    return _declick_and_finish(out, hp_hz=20.0, grit_wet=0.25, fade_out_ms=55.0, max_duration=1.58)
