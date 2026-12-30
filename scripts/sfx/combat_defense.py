"""Parry, shield block, guard break, poise break & weapon swap SFX generators
for ELDERMIRE: NIGHT OF ASH.
"""

from __future__ import annotations

import os
import sys

_THIS_DIR = os.path.dirname(os.path.abspath(__file__))
if _THIS_DIR not in sys.path:
    sys.path.insert(0, _THIS_DIR)

from combat_utils import (  # noqa: E402
    _bell_stack,
    _finish,
    _fm_decay,
    _norm_layer,
    _sweep_bp,
    _whoosh_env,
)
from dsp import (  # noqa: E402
    biquad_bandpass,
    biquad_highpass,
    biquad_lowpass,
    env_exp,
    karplus_strong,
    make_buf,
    mix,
    noise_brown,
    noise_pink,
    noise_white,
    normalize,
    osc_fm,
    osc_saw,
    osc_sine,
    osc_square,
    osc_tri,
    saturate,
)


def gen_parry_clang() -> str:
    """
    13. parry_clang.wav — ICONIC resonant PS1/PS2 steel CLANG!
    Layered inharmonic FM bells + Karplus-Strong steel ring + bright spark burst.
    """
    dur = 0.88
    out = make_buf(dur)

    # Layer 1: Razor-sharp steel collision crack + heroic time-stopping sub-punch
    clash_core = make_buf(0.24)
    mix(clash_core, env_exp(biquad_highpass(noise_white(0.065, seed=1301), 1750.0, q=0.8), attack=0.0008, decay_rate=46.0), gain=0.86)
    mix(clash_core, env_exp(osc_sine(0.19, 194.0, 46.0), attack=0.0015, decay_rate=16.5), gain=0.82)
    clash_core = saturate(normalize(clash_core, 0.95), drive=2.0)
    mix(out, clash_core, gain=0.84, offset_sec=0.0)

    # Layer 2: Bright sizzling steel spark burst (7 staggered normalized micro-sparks!)
    sparks = [
        (0.004, 4250.0, 0.42, 1302),
        (0.014, 5850.0, 0.36, 1303),
        (0.026, 4880.0, 0.32, 1304),
        (0.041, 6920.0, 0.28, 1305),
        (0.058, 5340.0, 0.23, 1306),
        (0.078, 7450.0, 0.18, 1307),
        (0.102, 6150.0, 0.14, 1308),
    ]
    for offset, freq, gain, seed in sparks:
        sp_noise = env_exp(_norm_layer(biquad_bandpass(noise_white(0.032, seed=seed), freq, q=5.2)), attack=0.0008, decay_rate=82.0)
        sp_ping = env_exp(osc_sine(0.035, freq * 0.88), attack=0.001, decay_rate=74.0)
        mix(out, sp_noise, gain=gain, offset_sec=offset)
        mix(out, sp_ping, gain=gain * 0.40, offset_sec=offset)

    # Layer 3: Layered inharmonic FM steel bells (true struck-sword metallic clang!)
    # Bell A: Primary blade clang (ratio 2.76 — classic vibrating steel bar!)
    fm_a_atk = env_exp(osc_fm(0.24, 740.0, 2042.4, 5.2), attack=0.001, decay_rate=15.0)
    fm_a_body = env_exp(_fm_decay(0.62, 740.0, 736.0, 2042.4, 2036.0, idx0=3.4, idx1=0.25, idx_decay=7.0), attack=0.002, decay_rate=5.0)
    # Bell B: Crossguard iron bell (ratio sqrt(2) = 1.414 — iconic metallic shimmer)
    fm_b = env_exp(osc_fm(0.58, 1174.66, 1661.22, 3.6), attack=0.0015, decay_rate=6.2)
    # Bell C: Razor edge high shing (inharmonic upper clang)
    fm_c = env_exp(osc_fm(0.40, 2349.32, 3920.0, 2.4), attack=0.001, decay_rate=9.8)

    mix(out, fm_a_atk, gain=0.52, offset_sec=0.0)
    mix(out, fm_a_body, gain=0.58, offset_sec=0.001)
    mix(out, fm_b, gain=0.46, offset_sec=0.002)
    mix(out, fm_c, gain=0.28, offset_sec=0.001)

    # Layer 4: Karplus-Strong physical vibrating steel-blade ring (3 stiff-steel modes)
    ks_1 = env_exp(_norm_layer(karplus_strong(0.84, 587.33, damping=0.9980, seed=1310)), attack=0.002, decay_rate=3.0)
    ks_2 = env_exp(_norm_layer(karplus_strong(0.78, 1174.66, damping=0.9975, seed=1311)), attack=0.002, decay_rate=3.5)
    ks_3 = env_exp(_norm_layer(karplus_strong(0.64, 1774.0, damping=0.9965, seed=1312)), attack=0.002, decay_rate=4.5)
    mix(out, ks_1, gain=0.48, offset_sec=0.003)
    mix(out, ks_2, gain=0.44, offset_sec=0.003)
    mix(out, ks_3, gain=0.30, offset_sec=0.004)

    # Layer 5: Iconic PS1/PS2 singing harmonic ring-out with slight shimmer detune
    ring = _bell_stack(
        0.86,
        [
            (587.33, 0.36, 2.9, "tri"),     # D5 heroic steel fundamental
            (590.10, 0.16, 3.2, "sine"),    # shimmer beat
            (880.00, 0.20, 3.5, "sine"),    # A5 resonant fifth
            (1174.66, 0.38, 3.2, "sine"),   # D6 singing octave
            (1178.40, 0.18, 3.5, "sine"),   # shimmer beat
            (1769.00, 0.26, 4.2, "sine"),   # slightly sharp steel 3rd partial
            (2349.32, 0.24, 4.9, "sine"),   # D7 crystalline steel ring
            (3545.00, 0.14, 6.5, "sine"),   # high blade brilliance
        ],
        attack=0.003,
    )
    mix(out, ring, gain=0.68, offset_sec=0.003)

    return _finish(
        out,
        "parry_clang.wav",
        sat_drive=1.65,
        grit_bits=12,
        grit_mix=0.20,
        rev_room=0.66,
        rev_wet=0.36,
        peak=0.95,
    )


def gen_shield_block() -> str:
    """14. shield_block.wav — solid iron buckler thud + short damped metallic ring."""
    dur = 0.30
    out = make_buf(dur)

    # Layer 1: Solid braced iron buckler thud + oak/leather backing knock
    mix(out, env_exp(osc_sine(0.14, 142.0, 44.0), attack=0.0012, decay_rate=22.0), gain=0.94)
    wood_knock = env_exp(_norm_layer(biquad_bandpass(noise_brown(0.11, seed=1401), 295.0, q=2.2)), attack=0.0015, decay_rate=26.0)
    mix(out, wood_knock, gain=0.86)

    # Layer 2: Short tightly damped inharmonic iron buckler ring (grounded — distinct from parry!)
    buckler_modes = _bell_stack(
        0.22,
        [
            (312.0, 0.34, 19.0, "tri"),
            (688.0, 0.28, 22.0, "sine"),
            (1195.0, 0.22, 26.0, "sine"),
            (1910.0, 0.14, 32.0, "sine"),
        ],
        attack=0.0012,
    )
    ks_damped = env_exp(_norm_layer(karplus_strong(0.18, 415.0, damping=0.968, seed=1402)), attack=0.0012, decay_rate=21.0)
    fm_clack = env_exp(_fm_decay(0.14, 360.0, 330.0, 995.0, 915.0, idx0=3.4, idx1=0.3, idx_decay=22.0), attack=0.001, decay_rate=24.0)
    mix(out, buckler_modes, gain=0.58)
    mix(out, ks_damped, gain=0.32, offset_sec=0.002)
    mix(out, fm_clack, gain=0.52)

    # Layer 3: Crisp iron-on-iron glancing impact transient & short scrape
    clang_snap = env_exp(_norm_layer(biquad_highpass(noise_white(0.042, seed=1404), 1950.0)), attack=0.0008, decay_rate=58.0)
    scrape = env_exp(_norm_layer(_sweep_bp(noise_pink(0.095, seed=1403), f0=1850.0, f1=720.0, q=1.8)), attack=0.001, decay_rate=32.0)
    mix(out, clang_snap, gain=0.64)
    mix(out, scrape, gain=0.68)

    return _finish(
        out,
        "shield_block.wav",
        sat_drive=1.90,
        grit_bits=12,
        grit_mix=0.22,
        rev_room=0.34,
        rev_wet=0.15,
        peak=0.90,
    )


def gen_guard_break() -> str:
    """15. guard_break.wav — shattering shield recoil crack + descending metallic groan."""
    dur = 0.56
    out = make_buf(dur)

    # Layer 1: Shattering shield recoil crack (violent splinter bursts + knockback thump at t=0!)
    crack_bus = make_buf(0.22)
    mix(crack_bus, env_exp(osc_sine(0.20, 172.0, 36.0), attack=0.001, decay_rate=14.0), gain=0.92)
    cracks = [
        (0.000, 2150.0, 0.95, 1501),
        (0.020, 2980.0, 0.62, 1502),
        (0.048, 1680.0, 0.48, 1503),
    ]
    for offset, fc, gain, seed in cracks:
        sn = env_exp(_norm_layer(biquad_highpass(noise_white(0.055, seed=seed), fc * 0.7)), attack=0.0008, decay_rate=46.0)
        bp = env_exp(_norm_layer(biquad_bandpass(noise_pink(0.07, seed=seed + 20), fc, q=2.1)), attack=0.0008, decay_rate=36.0)
        mix(crack_bus, sn, gain=gain * 0.72, offset_sec=offset)
        mix(crack_bus, bp, gain=gain * 0.74, offset_sec=offset)
    crack_bus = saturate(normalize(crack_bus, 0.98), drive=2.2)
    mix(out, crack_bus, gain=1.02, offset_sec=0.0)

    # Layer 2: Descending buckled-iron metallic groan (dissonant downward pitch sag)
    groan_bus = make_buf(0.50)
    mix(groan_bus, osc_saw(0.50, 345.0, 114.0), gain=0.45)
    mix(groan_bus, osc_saw(0.50, 488.0, 156.0), gain=0.35)  # tense tritone stress
    mix(groan_bus, _fm_decay(0.48, 275.0, 96.0, 710.0, 245.0, idx0=3.4, idx1=0.7, idx_decay=5.5), gain=0.52)
    groan_bus = env_exp(_sweep_bp(groan_bus, f0=920.0, f1=210.0, q=1.7), attack=0.010, decay_rate=5.8)
    groan_bus = saturate(normalize(groan_bus, 0.85), drive=2.1)
    mix(out, groan_bus, gain=0.78, offset_sec=0.014)

    # Layer 3: Falling iron rivet / shield recoil clatter
    rattles = [
        (0.072, 1140.0, 0.28),
        (0.155, 835.0, 0.22),
        (0.245, 605.0, 0.16),
    ]
    for offset, freq, gain in rattles:
        r = env_exp(osc_fm(0.11, freq, freq * 1.47, 2.2, freq * 0.92), attack=0.001, decay_rate=24.0)
        mix(out, r, gain=gain, offset_sec=offset)

    return _finish(
        out,
        "guard_break.wav",
        sat_drive=1.80,
        grit_bits=11,
        grit_mix=0.28,
        rev_room=0.52,
        rev_wet=0.28,
        peak=0.92,
    )


def gen_poise_break() -> str:
    """16. poise_break.wav — dramatic staggering armor-shatter boom + ringing stagger cue."""
    dur = 0.66
    out = make_buf(dur)

    # Layer 1: Dramatic staggering seismic armor-shatter boom (dominant initial punch at t=0!)
    boom_core = make_buf(0.46)
    mix(boom_core, env_exp(osc_sine(0.44, 156.0, 27.0), attack=0.0015, decay_rate=6.8), gain=1.05)
    mix(boom_core, biquad_lowpass(env_exp(osc_square(0.26, 98.0, 32.0), attack=0.0015, decay_rate=12.0), 195.0), gain=0.42)
    mix(boom_core, env_exp(_norm_layer(_sweep_bp(noise_pink(0.28, seed=1601), f0=2350.0, f1=380.0, q=1.15)), attack=0.001, decay_rate=11.5), gain=0.92)
    mix(boom_core, env_exp(_norm_layer(biquad_highpass(noise_white(0.08, seed=1602), 1900.0)), attack=0.0008, decay_rate=34.0), gain=0.82)
    boom_core = saturate(normalize(boom_core, 0.98), drive=2.3)
    mix(out, boom_core, gain=1.04, offset_sec=0.0)

    # Layer 2: Shattering iron armor plate shards
    shards = [
        (0.008, 1380.0, 0.30, 1603),
        (0.036, 2120.0, 0.25, 1604),
        (0.072, 1020.0, 0.22, 1605),
        (0.118, 2680.0, 0.16, 1606),
        (0.168, 1590.0, 0.13, 1607),
    ]
    for offset, freq, gain, seed in shards:
        sh = env_exp(osc_fm(0.11, freq, freq * 1.63, 2.8), attack=0.001, decay_rate=26.0)
        sh_n = env_exp(_norm_layer(biquad_bandpass(noise_white(0.035, seed=seed), freq * 1.2, q=3.5)), attack=0.001, decay_rate=64.0)
        mix(out, sh, gain=gain, offset_sec=offset)
        mix(out, sh_n, gain=gain * 0.50, offset_sec=offset)

    # Layer 3: Unmistakable tolling gothic stagger cue (dark heroic D-fifth bell bloom)
    cue_bus = _bell_stack(
        0.62,
        [
            (293.66, 0.42, 4.0, "tri"),     # D4 deep resonant stagger toll
            (440.00, 0.34, 4.4, "sine"),    # A4 dark heroic fifth
            (587.33, 0.36, 4.8, "tri"),     # D5 clear combat readability
            (880.00, 0.24, 5.4, "sine"),    # A5 singing cue overtone
            (1174.66, 0.20, 6.2, "sine"),   # D6 crisp top chime
            (1760.00, 0.11, 7.6, "sine"),   # A6 bell crown
        ],
        attack=0.010,
    )
    mix(cue_bus, env_exp(osc_fm(0.48, 587.33, 880.0, 1.9), attack=0.008, decay_rate=6.5), gain=0.30)
    mix(cue_bus, env_exp(_norm_layer(karplus_strong(0.58, 293.66, damping=0.9960, seed=1608)), attack=0.006, decay_rate=4.5), gain=0.34)
    cue_bus = normalize(cue_bus, 0.76)
    mix(out, cue_bus, gain=0.80, offset_sec=0.020)

    return _finish(
        out,
        "poise_break.wav",
        sat_drive=1.45,
        grit_bits=11,
        grit_mix=0.24,
        rev_room=0.62,
        rev_wet=0.35,
        peak=0.94,
    )


def gen_weapon_swap() -> str:
    """17. weapon_swap.wav — crisp steel unsheathe scrape (bandpassed metallic shimmer sweep)."""
    dur = 0.32
    out = make_buf(dur)

    # Layer 1: Crisp scabbard throat unlatch click at t=0
    unlatch_n = env_exp(biquad_bandpass(noise_white(0.032, seed=1701), 1980.0, q=2.6), attack=0.001, decay_rate=78.0)
    unlatch_pop = env_exp(osc_tri(0.038, 440.0, 195.0), attack=0.001, decay_rate=64.0)
    mix(out, unlatch_n, gain=0.46, offset_sec=0.0)
    mix(out, unlatch_pop, gain=0.26, offset_sec=0.0)

    # Layer 2: Iconic ascending bandpassed metallic shimmer sweep (*shing!*)
    scrape_src = make_buf(0.28)
    mix(scrape_src, noise_white(0.28, seed=1702), gain=0.68)
    mix(scrape_src, noise_pink(0.28, seed=1703), gain=0.52)

    shing_band1 = _whoosh_env(
        _sweep_bp(scrape_src, f0=1420.0, f1=4950.0, q=5.6, f_mid=3450.0, mid_pos=0.55),
        peak_pos=0.48,
        rise_pow=1.35,
        fall_pow=2.1,
    )
    shing_band2 = _whoosh_env(
        _sweep_bp(noise_white(0.26, seed=1704), f0=2650.0, f1=7150.0, q=4.8),
        peak_pos=0.52,
        rise_pow=1.5,
        fall_pow=2.2,
    )
    mix(out, shing_band1, gain=1.22, offset_sec=0.012)
    mix(out, shing_band2, gain=0.74, offset_sec=0.016)

    # Layer 3: Ascending steel-blade resonance partials & FM edge slide
    glide_1 = _whoosh_env(osc_sine(0.24, 1720.0, 2640.0), peak_pos=0.52, rise_pow=1.4, fall_pow=2.2)
    glide_2 = _whoosh_env(osc_sine(0.22, 2860.0, 4180.0), peak_pos=0.56, rise_pow=1.5, fall_pow=2.4)
    glide_3 = _whoosh_env(osc_sine(0.20, 4120.0, 5680.0), peak_pos=0.58, rise_pow=1.5, fall_pow=2.6)
    slide_fm = _whoosh_env(_fm_decay(0.22, 1920.0, 2950.0, 3150.0, 4720.0, idx0=1.2, idx1=0.25, idx_decay=8.0), peak_pos=0.50, rise_pow=1.4, fall_pow=2.3)

    mix(out, glide_1, gain=0.14, offset_sec=0.022)
    mix(out, glide_2, gain=0.11, offset_sec=0.028)
    mix(out, glide_3, gain=0.07, offset_sec=0.035)
    mix(out, slide_fm, gain=0.16, offset_sec=0.020)

    # Layer 4: Subtle blade-tip clear silver shimmer
    tip_ks = env_exp(karplus_strong(0.16, 2637.02, damping=0.994, seed=1705), attack=0.004, decay_rate=16.0)
    tip_ring = env_exp(osc_sine(0.14, 3951.07), attack=0.004, decay_rate=18.0)
    mix(out, tip_ks, gain=0.16, offset_sec=0.135)
    mix(out, tip_ring, gain=0.08, offset_sec=0.140)

    return _finish(
        out,
        "weapon_swap.wav",
        sat_drive=1.40,
        grit_bits=12,
        grit_mix=0.18,
        rev_room=0.38,
        rev_wet=0.18,
        peak=0.86,
    )
