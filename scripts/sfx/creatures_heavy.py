"""Heavy bestiary & enemy death SFX generators (drowned knight, briar golem,
enemy_death_flesh, enemy_death_bone) for ELDERMIRE: NIGHT OF ASH.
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
    _bubble_pop,
    _declick_and_finish,
    _env_exp,
    _formant_bank,
    _glottal_voice,
    _hp,
    _lp,
    _mix,
    _modal_ping,
    _new_buf,
    _osc,
    _reverb,
    _sat,
    _svf_sweep,
    _swept_fm,
    _swept_sine,
)
from dsp import noise_brown, noise_pink, noise_white, osc_saw, osc_sine, osc_tri  # noqa: E402


def gen_clang_drowned() -> list[float]:
    """6. Heavy waterlogged iron plate groan & deep hollow breath (1.18s)."""
    dur = 1.18
    out = _new_buf(dur)

    # Heavy dampened corroded iron plate clangs (muffled as if waterlogged)
    clang1 = _modal_ping(
        duration=0.62,
        modes=[
            (142.0, 0.78, 5.2),
            (238.0, 0.90, 6.5),
            (389.0, 0.75, 8.4),
            (614.0, 0.58, 11.2),
            (892.0, 0.40, 14.5),
            (1320.0, 0.24, 19.0),
        ],
        click_amp=0.38,
        click_decay=120.0,
        seed=601,
    )
    clang1 = _lp(clang1, 2600.0, 0.9)
    out = _mix(out, clang1, 0.78, 0.004)

    # Secondary settling plate shift
    clang2 = _modal_ping(
        duration=0.45,
        modes=[
            (164.0, 0.60, 6.8),
            (278.0, 0.72, 8.4),
            (462.0, 0.58, 10.5),
            (745.0, 0.44, 13.5),
            (1260.0, 0.30, 16.5),
        ],
        click_amp=0.34,
        click_decay=140.0,
        seed=602,
    )
    clang2 = _lp(clang2, 2300.0, 0.85)
    out = _mix(out, clang2, 0.56, 0.23)

    # Corroded iron joint stress groan (slow metallic FM bend)
    groan = _swept_fm(
        0.72,
        carrier_pts=[(0.0, 112.0), (0.35, 162.0), (0.72, 128.0), (1.0, 88.0)],
        mod_ratio=1.618,
        index_pts=[(0.0, 1.8), (0.42, 4.4), (0.78, 2.8), (1.0, 1.1)],
        amp_pts=[(0.0, 0.0), (0.16, 0.85), (0.55, 1.0), (0.88, 0.40), (1.0, 0.0)],
        vib_hz=3.8,
        vib_depth=0.018,
    )
    groan = _formant_bank(
        groan,
        [
            ([(0.0, 290.0), (0.5, 480.0), (1.0, 250.0)], 4.2, 0.85),
            ([(0.0, 760.0), (0.5, 1180.0), (1.0, 680.0)], 5.0, 0.72),
            ([(0.0, 1650.0), (0.5, 2250.0), (1.0, 1450.0)], 5.5, 0.45),
        ],
    )
    groan = _sat(groan, 2.2)
    out = _mix(out, groan, 0.62, 0.08)

    # Deep hollow breath inside a flooded iron greathelm
    breath_dur = 0.86
    breath_raw = _new_buf(breath_dur)
    breath_raw = _mix(breath_raw, noise_brown(breath_dur, seed=603), 0.72)
    breath_raw = _mix(breath_raw, noise_pink(breath_dur, seed=604), 0.68)
    breath = _formant_bank(
        breath_raw,
        [
            ([(0.0, 195.0), (0.45, 255.0), (1.0, 175.0)], 5.2, 1.0),
            ([(0.0, 490.0), (0.45, 640.0), (1.0, 430.0)], 6.0, 0.92),
            ([(0.0, 1020.0), (0.50, 1280.0), (1.0, 880.0)], 5.2, 0.62),
            ([(0.0, 2100.0), (0.50, 2450.0), (1.0, 1750.0)], 5.5, 0.32),
        ],
    )
    breath = _apply_curve_env(
        breath,
        [(0.0, 0.0), (0.14, 0.82), (0.48, 1.0), (0.84, 0.56), (1.0, 0.0)],
    )
    out = _mix(out, breath, 0.98, 0.26)

    # Muffled waterlogged helmet bubbles
    for idx, (t, f0, f1) in enumerate(
        [(0.38, 110.0, 245.0), (0.50, 145.0, 320.0), (0.64, 98.0, 215.0), (0.76, 130.0, 290.0)]
    ):
        wbub = _lp(_bubble_pop(f0, f1, 0.065, amp=1.0), 620.0, 1.0)
        out = _mix(out, wbub, 0.22, t)

    out = _reverb(out, wet=0.38, decay=0.58)
    return _declick_and_finish(out, hp_hz=28.0, grit_wet=0.26, fade_out_ms=42.0)


def gen_rumble_golem() -> list[float]:
    """7. Creaking ancient timber & grinding boulder tremor (1.36s)."""
    dur = 1.36
    out = _new_buf(dur)
    rng = random.Random(701)

    # Sub-seismic boulder & earth tremor
    earth = _lp(noise_brown(1.28, seed=702), 145.0, 1.0)
    earth = _apply_curve_env(
        earth, [(0.0, 0.0), (0.14, 0.85), (0.52, 1.0), (0.84, 0.55), (1.0, 0.0)]
    )
    sub_a = _osc(osc_sine, 39.0, 1.24)
    sub_b = _osc(osc_tri, 43.2, 1.24)
    sub_bed = _new_buf(1.24)
    sub_bed = _mix(sub_bed, sub_a, 0.65)
    sub_bed = _mix(sub_bed, sub_b, 0.35)
    sub_bed = _apply_curve_env(
        sub_bed, [(0.0, 0.0), (0.18, 0.82), (0.60, 0.90), (1.0, 0.0)]
    )
    out = _mix(out, earth, 0.78, 0.0)
    out = _mix(out, sub_bed, 0.52, 0.02)

    # Stick-slip creaking ancient oak/briar timber (two strained bends)
    creak1 = _swept_fm(
        0.58,
        carrier_pts=[(0.0, 82.0), (0.28, 178.0), (0.55, 134.0), (0.82, 152.0), (1.0, 74.0)],
        mod_ratio=2.32,
        index_pts=[(0.0, 2.2), (0.35, 5.2), (0.72, 3.6), (1.0, 1.4)],
        amp_pts=[(0.0, 0.0), (0.12, 0.82), (0.45, 1.0), (0.85, 0.52), (1.0, 0.0)],
        vib_hz=14.0,
        vib_depth=0.055,
    )
    creak1 = _formant_bank(
        creak1,
        [
            ([(0.0, 240.0), (0.5, 340.0), (1.0, 210.0)], 4.5, 0.95),
            ([(0.0, 620.0), (0.5, 840.0), (1.0, 560.0)], 5.2, 0.75),
            ([(0.0, 1280.0), (0.5, 1620.0), (1.0, 1100.0)], 5.0, 0.38),
        ],
    )
    creak1 = _sat(creak1, 2.2)
    out = _mix(out, creak1, 0.62, 0.10)

    creak2 = _swept_fm(
        0.48,
        carrier_pts=[(0.0, 96.0), (0.40, 146.0), (0.75, 112.0), (1.0, 68.0)],
        mod_ratio=1.87,
        index_pts=[(0.0, 1.8), (0.45, 4.0), (1.0, 1.2)],
        amp_pts=[(0.0, 0.0), (0.15, 0.75), (0.55, 0.90), (1.0, 0.0)],
        vib_hz=11.0,
        vib_depth=0.048,
    )
    creak2 = _bp(creak2, 520.0, 2.8)
    out = _mix(out, creak2, 0.48, 0.62)

    # Grinding stone-on-stone granular scrape
    grind_dur = 1.06
    grind_raw = list(noise_pink(grind_dur, seed=703))
    grit_lfo = _osc(osc_saw, 27.0, grind_dur)
    grind_raw = [
        grind_raw[i] * (0.62 + 0.38 * grit_lfo[i])
        for i in range(min(len(grind_raw), len(grit_lfo)))
    ]
    grind = _svf_sweep(
        grind_raw,
        [(0.0, 340.0), (0.35, 780.0), (0.72, 560.0), (1.0, 310.0)],
        q=2.2,
        mode="bp",
    )
    grind = _apply_curve_env(
        grind, [(0.0, 0.0), (0.14, 0.75), (0.48, 1.0), (0.84, 0.45), (1.0, 0.0)]
    )
    out = _mix(out, grind, 0.56, 0.14)

    # Small falling moss-stone pebbles dislodged by movement
    for idx in range(10):
        t = rng.uniform(0.18, 1.16)
        sc = rng.uniform(0.75, 1.35)
        peb = _modal_ping(
            0.075,
            modes=[
                (760.0 * sc, 0.55, 62.0),
                (1520.0 * sc, 0.65, 84.0),
                (2780.0 * sc, 0.42, 110.0),
            ],
            click_amp=0.45,
            click_decay=200.0,
            seed=720 + idx,
        )
        out = _mix(out, peb, rng.uniform(0.14, 0.28), t)

    out = _reverb(out, wet=0.26, decay=0.45)
    return _declick_and_finish(out, hp_hz=24.0, grit_wet=0.26, fade_out_ms=42.0)


def gen_enemy_death_flesh() -> list[float]:
    """8. Fading dark exhale + body collapse thump + soul release whisper (1.26s)."""
    dur = 1.26
    out = _new_buf(dur)

    # Beat 1: Fading dark dying groan / exhale (0.00-0.64s)
    groan = _glottal_voice(
        0.64,
        pitch_pts=[(0.0, 166.0), (0.24, 128.0), (0.58, 82.0), (0.85, 58.0), (1.0, 46.0)],
        roughness=0.52,
        sub_mix=0.30,
        flutter_hz=24.0,
        flutter_depth=0.26,
        jitter=0.06,
        seed=801,
    )
    groan = _formant_bank(
        groan,
        [
            ([(0.0, 560.0), (0.45, 420.0), (1.0, 260.0)], 4.0, 1.0),
            ([(0.0, 1280.0), (0.50, 920.0), (1.0, 620.0)], 4.8, 0.65),
        ],
    )
    groan = _apply_curve_env(
        groan, [(0.0, 0.0), (0.07, 0.96), (0.35, 0.82), (0.72, 0.36), (1.0, 0.0)]
    )
    out = _mix(out, groan, 0.92, 0.005)

    exhale = _svf_sweep(
        noise_pink(0.62, seed=802),
        [(0.0, 1320.0), (0.45, 760.0), (1.0, 380.0)],
        q=2.2,
        mode="bp",
    )
    exhale = _apply_curve_env(
        exhale, [(0.0, 0.0), (0.09, 0.88), (0.55, 0.50), (1.0, 0.0)]
    )
    out = _mix(out, exhale, 0.62, 0.03)

    # Beat 2: Heavy body collapse thump on ground (0.34s + secondary bounce 0.51s)
    thud1 = _swept_sine(
        0.24,
        freq_pts=[(0.0, 102.0), (0.28, 52.0), (1.0, 31.0)],
        amp_pts=[(0.0, 0.0), (0.04, 1.0), (0.38, 0.52), (1.0, 0.0)],
    )
    floor1 = _lp(noise_brown(0.22, seed=803), 310.0, 0.9)
    floor1 = _env_exp(floor1, attack=0.004, decay_rate=16.0)
    scuff1 = _bp(noise_pink(0.18, seed=804), 760.0, 1.5)
    scuff1 = _env_exp(scuff1, attack=0.006, decay_rate=19.0)
    out = _mix(out, thud1, 0.64, 0.34)
    out = _mix(out, floor1, 0.58, 0.34)
    out = _mix(out, scuff1, 0.36, 0.35)

    thud2 = _swept_sine(
        0.15,
        freq_pts=[(0.0, 84.0), (0.4, 46.0), (1.0, 34.0)],
        amp_pts=[(0.0, 0.0), (0.06, 0.8), (0.5, 0.3), (1.0, 0.0)],
    )
    out = _mix(out, thud2, 0.32, 0.51)

    # Beat 3: Ethereal soul-release whisper & vanishing spectral chime (0.44-1.24s)
    soul_dur = 0.78
    soul_air = _svf_sweep(
        noise_pink(soul_dur, seed=805),
        [(0.0, 720.0), (0.42, 2850.0), (0.78, 2100.0), (1.0, 1180.0)],
        q=3.6,
        mode="bp",
    )
    soul_air = _apply_curve_env(
        soul_air, [(0.0, 0.0), (0.18, 0.92), (0.58, 0.78), (1.0, 0.0)]
    )
    soul_shimmer = _hp(noise_white(soul_dur, seed=806), 2800.0, 0.9)
    soul_shimmer = _apply_curve_env(
        soul_shimmer, [(0.0, 0.0), (0.24, 0.75), (0.62, 0.52), (1.0, 0.0)]
    )
    chime_a = _swept_sine(
        soul_dur,
        freq_pts=[(0.0, 587.3), (0.65, 659.3), (1.0, 622.3)],
        amp_pts=[(0.0, 0.0), (0.18, 0.88), (0.62, 0.52), (1.0, 0.0)],
        vib_hz=5.5,
        vib_depth=0.018,
    )
    chime_b = _swept_sine(
        soul_dur,
        freq_pts=[(0.0, 1174.7), (0.65, 1318.5), (1.0, 1244.5)],
        amp_pts=[(0.0, 0.0), (0.22, 0.70), (0.62, 0.42), (1.0, 0.0)],
        vib_hz=6.3,
        vib_depth=0.022,
    )
    soul_mix = _new_buf(soul_dur)
    soul_mix = _mix(soul_mix, soul_air, 0.92)
    soul_mix = _mix(soul_mix, soul_shimmer, 0.30)
    soul_mix = _mix(soul_mix, chime_a, 0.44)
    soul_mix = _mix(soul_mix, chime_b, 0.28)
    soul_mix = _reverb(soul_mix, wet=0.46, decay=0.62)
    out = _mix(out, soul_mix, 0.92, 0.44)

    out = _reverb(out, wet=0.22, decay=0.42)
    return _declick_and_finish(out, hp_hz=26.0, grit_wet=0.22, fade_out_ms=45.0)


def gen_enemy_death_bone() -> list[float]:
    """9. Cascading clattering pile of dry bones collapsing on stone (1.28s)."""
    dur = 1.28
    out = _new_buf(dur)
    rng = random.Random(901)

    # Initial shattering snap & hollow sternum break
    crack = _modal_ping(
        0.13,
        modes=[
            (380.0, 0.70, 38.0),
            (920.0, 0.85, 48.0),
            (1880.0, 0.80, 62.0),
            (3320.0, 0.56, 85.0),
        ],
        click_amp=0.85,
        click_decay=180.0,
        seed=902,
    )
    stone_thud = _swept_sine(
        0.14,
        freq_pts=[(0.0, 118.0), (0.4, 58.0), (1.0, 38.0)],
        amp_pts=[(0.0, 0.0), (0.05, 0.85), (0.45, 0.35), (1.0, 0.0)],
    )
    out = _mix(out, crack, 0.82, 0.0)
    out = _mix(out, stone_thud, 0.54, 0.01)

    # Main cascading pile of bones (heavy femurs/skull + raining ribs/vertebrae)
    cascade_times = [
        0.045, 0.072, 0.098, 0.120, 0.146, 0.170, 0.195, 0.218,
        0.245, 0.270, 0.296, 0.328, 0.356, 0.388, 0.422, 0.456,
        0.495, 0.532, 0.576, 0.620, 0.672, 0.725, 0.785, 0.850,
        0.922, 0.995, 1.062, 1.120,
    ]
    for idx, t in enumerate(cascade_times):
        # Heavy bones land early; light ribs & vertebrae settle last
        is_skull = idx in (3, 10)
        is_femur = idx in (1, 5, 8, 13)
        if is_skull:
            base = rng.uniform(350.0, 440.0)
            modes = [
                (base, 0.78, 28.0),
                (base * 2.12, 0.82, 38.0),
                (base * 3.74, 0.56, 54.0),
                (base * 5.60, 0.34, 75.0),
            ]
            amp = rng.uniform(0.65, 0.82)
        elif is_femur:
            base = rng.uniform(520.0, 680.0)
            modes = [
                (base, 0.72, 36.0),
                (base * 1.94, 0.85, 48.0),
                (base * 3.22, 0.64, 65.0),
                (base * 4.95, 0.38, 92.0),
            ]
            amp = rng.uniform(0.55, 0.74)
        else:
            sc = rng.uniform(0.85, 1.48)
            modes = [
                (820.0 * sc, 0.55, rng.uniform(46.0, 74.0)),
                (1480.0 * sc, 0.82, rng.uniform(58.0, 92.0)),
                (2380.0 * sc, 0.70, rng.uniform(74.0, 118.0)),
                (3650.0 * sc, 0.44, rng.uniform(96.0, 148.0)),
            ]
            fade = max(0.18, 1.0 - 0.76 * (t / 1.15))
            amp = rng.uniform(0.32, 0.60) * fade

        hit = _modal_ping(
            0.12 if (is_skull or is_femur) else 0.085,
            modes=modes,
            click_amp=0.50 if not is_skull else 0.40,
            click_decay=200.0,
            seed=910 + idx,
        )
        hit = _hp(hit, 240.0, 0.8)
        out = _mix(out, hit, amp, t)

    # Dropped rusted iron blade bouncing onto flagstones
    for idx, (t, amp, mul) in enumerate([(0.16, 0.52, 1.0), (0.37, 0.32, 1.05), (0.54, 0.18, 0.97)]):
        blade = _modal_ping(
            0.22,
            modes=[
                (1340.0 * mul, 0.52, 15.0),
                (2210.0 * mul, 0.68, 19.0),
                (3560.0 * mul, 0.46, 25.0),
            ],
            click_amp=0.35,
            click_decay=210.0,
            seed=970 + idx,
        )
        out = _mix(out, blade, amp, t)

    out = _reverb(out, wet=0.34, decay=0.52)
    return _declick_and_finish(out, hp_hz=85.0, grit_wet=0.22, fade_out_ms=40.0)
