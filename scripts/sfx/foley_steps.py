"""Surface footstep SFX generators (dirt, grass, stone, water, wood)
for ELDERMIRE: NIGHT OF ASH.
"""

from __future__ import annotations

import os
import sys

_HERE = os.path.dirname(os.path.abspath(__file__))
if _HERE not in sys.path:
    sys.path.insert(0, _HERE)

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
    osc_fm,
    osc_sine,
    osc_tri,
)
from foley_utils import (  # noqa: E402
    _env_bell,
    _finalize,
    _make_chainmail_jangle,
    _make_droplet_bloop,
    _make_gravel_grains,
    _make_plate_knock,
    _make_wood_creak,
    _norm,
    _swept_bandpass,
)


# ---------------------------------------------------------------------------
# 1. DIRT FOOTSTEPS (footstep_dirt_1.wav, footstep_dirt_2.wav)
# ---------------------------------------------------------------------------


def _gen_footstep_dirt(variant: int) -> list[float]:
    dur = 0.18 if variant == 1 else 0.19
    seed = 101 if variant == 1 else 217
    buf = make_buf(dur)

    # Heavy armored boot thud (compact, weighty, grounded under dirt crunch)
    f_thump = 110.0 if variant == 1 else 96.0
    thump = osc_sine(0.082, f_thump, 38.0, phase=0.0 if variant == 1 else 1.1)
    thump = env_exp(thump, attack=0.002, decay_rate=32.0)
    buf = mix(buf, thump, gain=0.52)

    # Earth low-mid thump body
    body = noise_brown(0.095, seed=seed + 1)
    body = _norm(biquad_lowpass(body, cutoff_hz=260.0 if variant == 1 else 235.0, q=0.85))
    body = env_exp(body, attack=0.002, decay_rate=26.0)
    buf = mix(buf, body, gain=0.42)

    # Heel-strike packed soil impact
    heel_c = 1060.0 if variant == 1 else 1240.0
    heel = noise_pink(0.090, seed=seed + 2)
    heel = _norm(biquad_bandpass(heel, center_hz=heel_c, q=1.25))
    heel = env_exp(heel, attack=0.002, decay_rate=26.0)
    buf = mix(buf, heel, gain=0.88)

    # Toe push-off gritty forest dirt scrape (second half of step)
    toe_off = 0.036 if variant == 1 else 0.044
    toe_dur = 0.125
    toe = noise_pink(toe_dur, seed=seed + 3)
    toe = _norm(
        _swept_bandpass(
            toe,
            freq_start=1520.0 if variant == 1 else 1320.0,
            freq_peak=1940.0 if variant == 1 else 1680.0,
            freq_end=680.0,
            peak_pos=0.28,
            q=1.3,
        )
    )
    toe = _env_bell(toe, peak_pos=0.25, power=1.55)
    buf = mix(buf, toe, gain=0.92, offset_sec=toe_off)

    # Crunchy forest gravel & pebble micro-impacts
    gravel = _make_gravel_grains(
        dur,
        count=8 if variant == 1 else 9,
        seed=seed + 10,
        t_start=0.004,
        t_end=0.135,
        freq_lo=1700.0,
        freq_hi=4900.0,
        grain_dur=0.014,
    )
    buf = mix(buf, gravel, gain=0.78)

    # Subtle chainmail & greave clink
    clink_t = 0.016 if variant == 1 else 0.022
    chain = _make_chainmail_jangle(
        dur,
        count=2,
        seed=seed + 30,
        t_start=clink_t,
        t_end=clink_t + 0.050,
        base_freq=2750.0 if variant == 1 else 2480.0,
        spread=1800.0,
    )
    buf = mix(buf, chain, gain=0.28)

    return _finalize(
        buf,
        dur,
        drive=1.80,
        bits=12,
        crush_mix=0.22,
        reverb_room=0.30,
        reverb_wet=0.08,
        fade_out=0.022,
    )


# ---------------------------------------------------------------------------
# 2. GRASS FOOTSTEPS (footstep_grass_1.wav, footstep_grass_2.wav)
# ---------------------------------------------------------------------------


def _gen_footstep_grass(variant: int) -> list[float]:
    dur = 0.19 if variant == 1 else 0.20
    seed = 307 if variant == 1 else 419
    buf = make_buf(dur)

    # Crisp fern & forest leaf entry brush
    brush = noise_pink(0.145, seed=seed + 1)
    brush = _norm(
        _swept_bandpass(
            brush,
            freq_start=3650.0 if variant == 1 else 3120.0,
            freq_peak=2850.0 if variant == 1 else 2480.0,
            freq_end=1450.0,
            peak_pos=0.22,
            q=1.05,
        )
    )
    brush = _env_bell(brush, peak_pos=0.18, power=1.5)
    buf = mix(buf, brush, gain=0.98, offset_sec=0.0)

    # Crisp dry-leaf rustle & twig snap ticks
    leaves = _make_gravel_grains(
        dur,
        count=7 if variant == 1 else 8,
        seed=seed + 11,
        t_start=0.004,
        t_end=0.140,
        freq_lo=2600.0,
        freq_hi=5600.0,
        grain_dur=0.013,
    )
    buf = mix(buf, leaves, gain=0.76)

    # Soft muddy / mossy boot stomp underneath
    stomp_t = 0.014 if variant == 1 else 0.019
    thump = osc_sine(0.084, 86.0 if variant == 1 else 76.0, 32.0, phase=0.0 if variant == 1 else 1.4)
    thump = env_exp(thump, attack=0.004, decay_rate=28.0)
    buf = mix(buf, thump, gain=0.48, offset_sec=stomp_t)

    mud = noise_brown(0.098, seed=seed + 2)
    mud = _norm(biquad_lowpass(mud, cutoff_hz=310.0, q=0.9))
    mud = env_exp(mud, attack=0.005, decay_rate=23.0)
    buf = mix(buf, mud, gain=0.46, offset_sec=stomp_t)

    # Damp grass/stem compression tail
    crush = noise_pink(0.125, seed=seed + 3)
    crush = _norm(
        _swept_bandpass(
            crush,
            freq_start=2350.0 if variant == 1 else 2080.0,
            freq_peak=1780.0,
            freq_end=1020.0,
            peak_pos=0.30,
            q=1.2,
        )
    )
    crush = _env_bell(crush, peak_pos=0.26, power=1.6)
    buf = mix(buf, crush, gain=0.84, offset_sec=0.044 if variant == 1 else 0.052)

    # Subtle plate & chainmail rattle
    rattle_t = 0.022 if variant == 1 else 0.028
    plate = _make_plate_knock(
        0.055,
        carrier_hz=1180.0 if variant == 1 else 1040.0,
        mod_ratio=2.14,
        seed=seed + 20,
    )
    buf = mix(buf, plate, gain=0.18, offset_sec=rattle_t)

    chain = _make_chainmail_jangle(
        dur,
        count=2,
        seed=seed + 25,
        t_start=rattle_t + 0.008,
        t_end=rattle_t + 0.058,
        base_freq=2950.0,
        spread=1750.0,
    )
    buf = mix(buf, chain, gain=0.24)

    return _finalize(
        buf,
        dur,
        drive=1.55,
        bits=12,
        crush_mix=0.18,
        reverb_room=0.28,
        reverb_wet=0.07,
        fade_out=0.024,
    )


# ---------------------------------------------------------------------------
# 3. STONE FOOTSTEPS (footstep_stone_1.wav, footstep_stone_2.wav)
# ---------------------------------------------------------------------------


def _gen_footstep_stone(variant: int) -> list[float]:
    dur = 0.21 if variant == 1 else 0.22
    seed = 509 if variant == 1 else 613
    buf = make_buf(dur)

    # Sharp gothic flagstone heel clack transient
    crack_c = 2240.0 if variant == 1 else 1980.0
    crack = noise_white(0.052, seed=seed + 1)
    crack = _norm(biquad_bandpass(crack, center_hz=crack_c, q=2.4))
    crack = env_exp(crack, attack=0.0008, decay_rate=52.0)
    buf = mix(buf, crack, gain=0.98)

    # Dense flagstone low impact body
    thump = osc_sine(0.068, 148.0 if variant == 1 else 132.0, 48.0, phase=0.0 if variant == 1 else 1.2)
    thump = env_exp(thump, attack=0.001, decay_rate=42.0)
    buf = mix(buf, thump, gain=0.34)

    # Stone slab modal knock (Karplus-Strong damped + masonry partials)
    slab_hz = 360.0 if variant == 1 else 322.0
    ks = karplus_strong(0.072, freq_hz=slab_hz, damping=0.905, seed=seed + 2)
    ks = _norm(biquad_bandpass(ks, center_hz=1240.0 if variant == 1 else 1080.0, q=2.2))
    ks = env_exp(ks, attack=0.001, decay_rate=40.0)
    buf = mix(buf, ks, gain=0.72)

    modes = (690.0, 1340.0, 2140.0) if variant == 1 else (620.0, 1215.0, 1960.0)
    for i, mf in enumerate(modes):
        m = osc_tri(0.068, mf, mf * 0.89)
        m = env_exp(m, attack=0.0008, decay_rate=46.0 + i * 12.0)
        buf = mix(buf, m, gain=0.40 / (i * 0.7 + 1.0))

    # Crisp iron sabaton heel-strike click (t = 0.002s)
    heel_hz = 3040.0 if variant == 1 else 2780.0
    sab_heel = osc_fm(
        0.052,
        carrier_hz=heel_hz,
        mod_hz=heel_hz * 1.58,
        mod_index=2.1,
        carrier_end_hz=heel_hz * 0.92,
    )
    sab_heel = _norm(biquad_highpass(sab_heel, cutoff_hz=1250.0, q=0.707))
    sab_heel = env_exp(sab_heel, attack=0.0008, decay_rate=60.0)
    buf = mix(buf, sab_heel, gain=0.62, offset_sec=0.002)

    # Secondary iron sabaton toe-plate settle click (t = 0.032s / 0.038s)
    toe_t = 0.032 if variant == 1 else 0.038
    toe_hz = 2420.0 if variant == 1 else 2240.0
    sab_toe = osc_fm(
        0.052,
        carrier_hz=toe_hz,
        mod_hz=toe_hz * 1.64,
        mod_index=1.7,
        carrier_end_hz=toe_hz * 0.94,
    )
    sab_toe = _norm(biquad_highpass(sab_toe, cutoff_hz=1100.0, q=0.707))
    sab_toe = env_exp(sab_toe, attack=0.0008, decay_rate=62.0)
    buf = mix(buf, sab_toe, gain=0.52, offset_sec=toe_t)

    toe_tap = noise_white(0.034, seed=seed + 5)
    toe_tap = _norm(biquad_bandpass(toe_tap, center_hz=1820.0, q=2.8))
    toe_tap = env_exp(toe_tap, attack=0.0008, decay_rate=82.0)
    buf = mix(buf, toe_tap, gain=0.62, offset_sec=toe_t)

    # Fine stone dust grit
    grit = _make_gravel_grains(
        dur,
        count=4,
        seed=seed + 15,
        t_start=0.008,
        t_end=0.085,
        freq_lo=2500.0,
        freq_hi=5200.0,
        grain_dur=0.011,
    )
    buf = mix(buf, grit, gain=0.38)

    return _finalize(
        buf,
        dur,
        drive=2.20,
        bits=12,
        crush_mix=0.24,
        reverb_room=0.62,
        reverb_wet=0.32,
        fade_out=0.032,
    )


# ---------------------------------------------------------------------------
# 4. WATER FOOTSTEPS (footstep_water_1.wav, footstep_water_2.wav)
# ---------------------------------------------------------------------------


def _gen_footstep_water(variant: int) -> list[float]:
    dur = 0.28 if variant == 1 else 0.29
    seed = 719 if variant == 1 else 827
    buf = make_buf(dur)

    # Submerged boot plunge weight (controlled so splash & droplets shine)
    thump = osc_sine(0.095, 92.0 if variant == 1 else 82.0, 34.0, phase=0.0 if variant == 1 else 1.3)
    thump = env_exp(thump, attack=0.006, decay_rate=24.0)
    buf = mix(buf, thump, gain=0.30)

    surge = noise_brown(0.17, seed=seed + 1)
    surge = _norm(biquad_lowpass(surge, cutoff_hz=340.0, q=0.9))
    surge = _env_bell(surge, peak_pos=0.22, power=1.65)
    buf = mix(buf, surge, gain=0.36)

    # Main wading splash burst (swept liquid turbulence)
    splash_dur = 0.23 if variant == 1 else 0.24
    splash = noise_pink(splash_dur, seed=seed + 2)
    splash = _norm(
        _swept_bandpass(
            splash,
            freq_start=540.0 if variant == 1 else 470.0,
            freq_peak=2620.0 if variant == 1 else 2340.0,
            freq_end=760.0,
            peak_pos=0.22,
            q=1.25,
        )
    )
    splash = _env_bell(splash, peak_pos=0.16, power=1.50)
    buf = mix(buf, splash, gain=1.0, offset_sec=0.004)

    # Crisp surface water spray & droplet mist
    spray = noise_white(0.18, seed=seed + 3)
    spray = biquad_highpass(spray, cutoff_hz=2350.0, q=0.8)
    spray = _norm(biquad_lowpass(spray, cutoff_hz=6400.0, q=0.707))
    spray = env_exp(spray, attack=0.009, decay_rate=16.5)
    buf = mix(buf, spray, gain=0.58, offset_sec=0.010)

    # Bubbling pitch-swept Minnaert droplet bloops
    bloops = (
        [
            (0.022, 0.048, 390.0, 980.0, 0.56),
            (0.068, 0.044, 570.0, 1420.0, 0.50),
            (0.122, 0.040, 770.0, 1780.0, 0.42),
            (0.172, 0.046, 460.0, 1120.0, 0.34),
        ]
        if variant == 1
        else [
            (0.026, 0.050, 340.0, 860.0, 0.56),
            (0.076, 0.044, 630.0, 1520.0, 0.50),
            (0.132, 0.038, 840.0, 1900.0, 0.40),
            (0.182, 0.044, 500.0, 1180.0, 0.34),
        ]
    )
    for idx, (t0, b_dur, f0, f1, gain) in enumerate(bloops):
        bloop = _make_droplet_bloop(b_dur, f0, f1, seed=seed + 20 + idx)
        buf = mix(buf, bloop, gain=gain, offset_sec=t0)

    # Subtle wet greave clink
    chain = _make_chainmail_jangle(
        dur,
        count=2,
        seed=seed + 40,
        t_start=0.018,
        t_end=0.080,
        base_freq=2400.0,
        spread=1500.0,
        low_pass_hz=4800.0,
    )
    buf = mix(buf, chain, gain=0.22)

    return _finalize(
        buf,
        dur,
        drive=1.50,
        bits=12,
        crush_mix=0.20,
        reverb_room=0.42,
        reverb_wet=0.16,
        fade_out=0.030,
    )


# ---------------------------------------------------------------------------
# 5. WOOD FOOTSTEPS (footstep_wood_1.wav, footstep_wood_2.wav)
# ---------------------------------------------------------------------------


def _gen_footstep_wood(variant: int) -> list[float]:
    dur = 0.22 if variant == 1 else 0.24
    seed = 911 if variant == 1 else 1021
    buf = make_buf(dur)

    # Hollow bridge/boardwalk fundamental thump
    f0 = 136.0 if variant == 1 else 120.0
    thump = osc_sine(0.088, f0, 54.0 if variant == 1 else 48.0, phase=0.0 if variant == 1 else 1.5)
    thump = env_exp(thump, attack=0.002, decay_rate=30.0)
    buf = mix(buf, thump, gain=0.42)

    # Strong hollow cavity board resonance (the signature timber boardwalk tone)
    cav_hz = 285.0 if variant == 1 else 252.0
    cav = noise_brown(0.115, seed=seed + 1)
    cav = _norm(biquad_bandpass(cav, center_hz=cav_hz, q=3.5))
    cav = env_exp(cav, attack=0.002, decay_rate=22.0)
    buf = mix(buf, cav, gain=0.96)

    # Karplus-Strong resonant wooden plank strike
    plank_hz = 205.0 if variant == 1 else 184.0
    plank = karplus_strong(0.115, freq_hz=plank_hz, damping=0.955, seed=seed + 2)
    plank = _norm(biquad_lowpass(plank, cutoff_hz=840.0, q=1.1))
    plank = env_exp(plank, attack=0.0015, decay_rate=22.0)
    buf = mix(buf, plank, gain=0.72)

    # Second hollow cavity mode
    ov = osc_tri(0.085, cav_hz * 1.58, cav_hz * 1.46)
    ov = env_exp(ov, attack=0.0015, decay_rate=30.0)
    buf = mix(buf, ov, gain=0.42)

    # Crisp sole-on-timber grain knock transient
    tap = noise_pink(0.048, seed=seed + 3)
    tap = _norm(biquad_bandpass(tap, center_hz=1280.0 if variant == 1 else 1120.0, q=2.2))
    tap = env_exp(tap, attack=0.001, decay_rate=50.0)
    buf = mix(buf, tap, gain=0.72)

    # Subtle iron heel click on weathered wood
    heel = osc_fm(0.040, carrier_hz=2680.0 if variant == 1 else 2420.0, mod_hz=4180.0, mod_index=1.6)
    heel = _norm(biquad_highpass(heel, cutoff_hz=1350.0, q=0.707))
    heel = env_exp(heel, attack=0.001, decay_rate=68.0)
    buf = mix(buf, heel, gain=0.38, offset_sec=0.003)

    # Audible weathered wood creak resonance as the board flexes under armor
    creak_t = 0.026 if variant == 1 else 0.034
    creak_dur = 0.145 if variant == 1 else 0.158
    if variant == 1:
        creak = _make_wood_creak(creak_dur, f_start=154.0, f_end=212.0, formant_hz=790.0, seed=seed + 10)
    else:
        creak = _make_wood_creak(creak_dur, f_start=204.0, f_end=142.0, formant_hz=710.0, seed=seed + 10)
    buf = mix(buf, creak, gain=0.72, offset_sec=creak_t)

    return _finalize(
        buf,
        dur,
        drive=1.60,
        bits=12,
        crush_mix=0.22,
        reverb_room=0.44,
        reverb_wet=0.16,
        fade_out=0.028,
    )
