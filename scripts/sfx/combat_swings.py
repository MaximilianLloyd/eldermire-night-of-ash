"""Weapon swing SFX generators (dagger, sword, axe, polearm, greatsword,
scythe, heavy weapon-art) for ELDERMIRE: NIGHT OF ASH.
"""

from __future__ import annotations

import os
import sys

_THIS_DIR = os.path.dirname(os.path.abspath(__file__))
if _THIS_DIR not in sys.path:
    sys.path.insert(0, _THIS_DIR)

from combat_utils import (  # noqa: E402
    _arc_osc,
    _finish,
    _fm_decay,
    _norm_layer,
    _sweep_bp,
    _sweep_lp,
    _whoosh_env,
)
from dsp import (  # noqa: E402
    biquad_bandpass,
    biquad_highpass,
    biquad_lowpass,
    env_exp,
    make_buf,
    mix,
    noise_brown,
    noise_pink,
    noise_white,
    osc_fm,
    osc_saw,
    osc_sine,
    osc_tri,
)


def gen_swing_dagger() -> str:
    """1. swing_dagger.wav — razor-fast high-pitched air zip & metallic flick."""
    dur = 0.20
    out = make_buf(dur)

    # Layer 1: Razor-fast high-pitched air zip
    raw_air = make_buf(0.175)
    mix(raw_air, noise_white(0.175, seed=101), gain=0.65)
    mix(raw_air, noise_pink(0.175, seed=102), gain=0.55)
    zip_band = _sweep_bp(raw_air, f0=6200.0, f1=1550.0, q=3.0, f_mid=4800.0, mid_pos=0.20)
    zip_band = _whoosh_env(zip_band, peak_pos=0.18, rise_pow=1.05, fall_pow=2.5)
    mix(out, zip_band, gain=1.20, offset_sec=0.005)

    # Layer 2: Crisp metallic wrist-flick glint at initiation
    flick_fm = env_exp(osc_fm(0.065, 3680.0, 5940.0, 1.85, 2950.0), attack=0.001, decay_rate=48.0)
    flick_hp = env_exp(biquad_highpass(noise_white(0.04, seed=103), 3400.0, q=1.1), attack=0.001, decay_rate=68.0)
    mix(out, flick_fm, gain=0.26, offset_sec=0.0)
    mix(out, flick_hp, gain=0.32, offset_sec=0.0)

    # Layer 3: Thin razor steel edge sing
    edge_sing = _whoosh_env(osc_sine(0.14, 3600.0, 1820.0), peak_pos=0.20, rise_pow=1.15, fall_pow=2.3)
    mix(out, edge_sing, gain=0.14, offset_sec=0.010)

    # Layer 4: Tight upper-mid cut body
    body = _sweep_bp(noise_pink(0.14, seed=104), f0=2350.0, f1=880.0, q=1.6)
    body = _whoosh_env(body, peak_pos=0.22, rise_pow=1.2, fall_pow=2.2)
    mix(out, body, gain=0.45, offset_sec=0.008)

    return _finish(
        out,
        "swing_dagger.wav",
        sat_drive=1.45,
        grit_bits=12,
        grit_mix=0.18,
        rev_room=0.26,
        rev_wet=0.10,
        peak=0.86,
    )


def gen_swing_sword() -> str:
    """2. swing_sword.wav — crisp sweeping steel blade whoosh with subtle harmonic edge sing."""
    dur = 0.29
    out = make_buf(dur)

    # Layer 1: Crisp sweeping steel air whoosh
    air_main = _sweep_bp(
        noise_pink(0.26, seed=201),
        f0=2200.0,
        f1=440.0,
        q=2.1,
        f_mid=3150.0,
        mid_pos=0.24,
    )
    air_main = _whoosh_env(air_main, peak_pos=0.25, rise_pow=1.35, fall_pow=2.2)
    mix(out, air_main, gain=1.25, offset_sec=0.004)

    # Layer 2: Balanced mid-low blade wind mass
    air_body = make_buf(0.255)
    mix(air_body, noise_pink(0.255, seed=202), gain=0.58)
    mix(air_body, noise_brown(0.255, seed=203), gain=0.82)
    air_body = _sweep_bp(air_body, f0=1040.0, f1=245.0, q=1.35)
    air_body = _whoosh_env(air_body, peak_pos=0.28, rise_pow=1.4, fall_pow=2.0)
    mix(out, air_body, gain=0.85, offset_sec=0.008)

    # Layer 3: Subtle forged-steel harmonic edge sing
    edge_f1 = _whoosh_env(_arc_osc(0.22, 1580.0, 1860.0, 810.0, mid_pos=0.24, shape="sine"), peak_pos=0.24, rise_pow=1.3, fall_pow=2.4)
    edge_f2 = _whoosh_env(_arc_osc(0.20, 3190.0, 3720.0, 1620.0, mid_pos=0.24, shape="tri"), peak_pos=0.22, rise_pow=1.2, fall_pow=2.7)
    steel_fm = env_exp(osc_fm(0.16, 1520.0, 3060.0, 0.9, 980.0), attack=0.016, decay_rate=18.0)
    mix(out, edge_f1, gain=0.14, offset_sec=0.014)
    mix(out, edge_f2, gain=0.06, offset_sec=0.014)
    mix(out, steel_fm, gain=0.08, offset_sec=0.022)

    # Layer 4: Subtle crossguard / gauntlet draw flick at initiation
    guard = env_exp(biquad_bandpass(noise_white(0.035, seed=204), 2480.0, q=3.2), attack=0.002, decay_rate=62.0)
    mix(out, guard, gain=0.22, offset_sec=0.0)

    return _finish(
        out,
        "swing_sword.wav",
        sat_drive=1.55,
        grit_bits=12,
        grit_mix=0.20,
        rev_room=0.34,
        rev_wet=0.14,
        peak=0.88,
    )


def gen_swing_axe() -> str:
    """3. swing_axe.wav — meaty low-mid chopping swoosh with heavy wind cut."""
    dur = 0.37
    out = make_buf(dur)

    # Layer 1: Meaty front-weighted low-mid chopping wind cut (normalized so wind cuts forward!)
    chop_src = make_buf(0.335)
    mix(chop_src, noise_brown(0.335, seed=301), gain=0.85)
    mix(chop_src, noise_pink(0.335, seed=302), gain=0.95)
    chop_wind = _norm_layer(_sweep_bp(chop_src, f0=1320.0, f1=220.0, q=1.45, f_mid=1750.0, mid_pos=0.28))
    chop_wind = _whoosh_env(chop_wind, peak_pos=0.30, rise_pow=1.55, fall_pow=2.1)
    mix(out, chop_wind, gain=1.05, offset_sec=0.005)

    # Layer 2: Heavy air-vortex chop low-end punch (restrained below greatsword weight)
    sub_cut = _whoosh_env(_arc_osc(0.27, 172.0, 204.0, 64.0, mid_pos=0.25, shape="sine"), peak_pos=0.30, rise_pow=1.5, fall_pow=2.1)
    sub_tri = biquad_lowpass(_whoosh_env(osc_tri(0.25, 260.0, 92.0), peak_pos=0.28, rise_pow=1.4, fall_pow=2.3), 480.0)
    mix(out, sub_cut, gain=0.34, offset_sec=0.022)
    mix(out, sub_tri, gain=0.18, offset_sec=0.022)

    # Layer 3: Raw thick iron-wedge mid-chop edge
    wedge = _norm_layer(_sweep_bp(noise_pink(0.23, seed=303), f0=980.0, f1=310.0, q=2.0))
    wedge = _whoosh_env(wedge, peak_pos=0.33, rise_pow=1.4, fall_pow=2.4)
    grit_saw = _norm_layer(biquad_bandpass(osc_saw(0.20, 460.0, 185.0), 580.0, q=2.2))
    grit_saw = _whoosh_env(grit_saw, peak_pos=0.32, rise_pow=1.5, fall_pow=2.5)
    mix(out, wedge, gain=0.62, offset_sec=0.030)
    mix(out, grit_saw, gain=0.18, offset_sec=0.040)

    # Layer 4: Wooden haft heave thump at start
    haft = env_exp(osc_tri(0.075, 310.0, 130.0), attack=0.005, decay_rate=34.0)
    mix(out, haft, gain=0.20, offset_sec=0.0)

    return _finish(
        out,
        "swing_axe.wav",
        sat_drive=1.85,
        grit_bits=12,
        grit_mix=0.24,
        rev_room=0.38,
        rev_wet=0.16,
        peak=0.90,
    )


def gen_swing_polearm() -> str:
    """4. swing_polearm.wav — long sweeping shaft whistle & spinning air slice."""
    dur = 0.43
    out = make_buf(dur)

    # Layer 1: Spinning shaft resonant whistle (rising-to-peak then falling wide arc)
    shaft_noise = _sweep_bp(
        noise_pink(0.39, seed=401),
        f0=660.0,
        f1=410.0,
        q=4.6,
        f_mid=1850.0,
        mid_pos=0.34,
    )
    shaft_noise = _whoosh_env(shaft_noise, peak_pos=0.34, rise_pow=1.45, fall_pow=2.0)
    mix(out, shaft_noise, gain=1.20, offset_sec=0.004)

    # Layer 2: Aerodynamic spinning-shaft flute air tone
    whistle = _whoosh_env(_arc_osc(0.36, 810.0, 1610.0, 550.0, mid_pos=0.34, shape="sine"), peak_pos=0.34, rise_pow=1.5, fall_pow=2.2)
    whistle_h2 = _whoosh_env(_arc_osc(0.32, 1640.0, 3160.0, 1100.0, mid_pos=0.35, shape="sine"), peak_pos=0.36, rise_pow=1.6, fall_pow=2.5)
    mix(out, whistle, gain=0.17, offset_sec=0.012)
    mix(out, whistle_h2, gain=0.06, offset_sec=0.025)

    # Layer 3: Delayed outer-arc halberd/spear tip whip slice
    tip_src = make_buf(0.31)
    mix(tip_src, noise_white(0.31, seed=402), gain=0.45)
    mix(tip_src, noise_pink(0.31, seed=403), gain=0.72)
    tip_slice = _sweep_bp(tip_src, f0=2950.0, f1=510.0, q=2.2, f_mid=3500.0, mid_pos=0.22)
    tip_slice = _whoosh_env(tip_slice, peak_pos=0.26, rise_pow=1.2, fall_pow=2.2)
    mix(out, tip_slice, gain=1.05, offset_sec=0.072)

    # Layer 4: Wide-arc low air momentum rush
    low_arc = _sweep_lp(noise_brown(0.36, seed=404), f0=460.0, f1=125.0, q=0.9)
    low_arc = _whoosh_env(low_arc, peak_pos=0.38, rise_pow=1.5, fall_pow=1.9)
    mix(out, low_arc, gain=0.78, offset_sec=0.020)

    return _finish(
        out,
        "swing_polearm.wav",
        sat_drive=1.55,
        grit_bits=12,
        grit_mix=0.20,
        rev_room=0.42,
        rev_wet=0.18,
        peak=0.88,
    )


def gen_swing_greatsword() -> str:
    """5. swing_greatsword.wav — titanic deep roaring air cleave with sub-bass weight."""
    dur = 0.58
    out = make_buf(dur)

    # Layer 1: Titanic sub-bass air displacement wave
    sub_wave = _whoosh_env(_arc_osc(0.50, 106.0, 138.0, 31.0, mid_pos=0.26, shape="sine"), peak_pos=0.32, rise_pow=1.55, fall_pow=1.85)
    sub_grit = biquad_lowpass(_whoosh_env(_arc_osc(0.46, 162.0, 206.0, 46.0, mid_pos=0.26, shape="tri"), peak_pos=0.32, rise_pow=1.5, fall_pow=2.0), 320.0)
    mix(out, sub_wave, gain=0.68, offset_sec=0.020)
    mix(out, sub_grit, gain=0.32, offset_sec=0.025)

    # Layer 2: Cavernous deep roaring air cleave
    roar_deep = _sweep_bp(
        noise_brown(0.54, seed=501),
        f0=470.0,
        f1=102.0,
        q=1.25,
        f_mid=790.0,
        mid_pos=0.30,
    )
    roar_deep = _whoosh_env(roar_deep, peak_pos=0.32, rise_pow=1.6, fall_pow=1.85)
    roar_wide = _sweep_bp(
        noise_pink(0.50, seed=502),
        f0=1820.0,
        f1=230.0,
        q=1.5,
        f_mid=2180.0,
        mid_pos=0.28,
    )
    roar_wide = _whoosh_env(roar_wide, peak_pos=0.33, rise_pow=1.5, fall_pow=2.1)
    mix(out, roar_deep, gain=1.65, offset_sec=0.006)
    mix(out, roar_wide, gain=0.95, offset_sec=0.015)

    # Layer 3: Massive forged iron slab low harmonic groan
    iron_fm = _fm_decay(0.42, 232.0, 106.0, 580.0, 260.0, idx0=1.65, idx1=0.28, idx_decay=4.0)
    iron_fm = _whoosh_env(biquad_bandpass(iron_fm, 385.0, q=1.5), peak_pos=0.30, rise_pow=1.5, fall_pow=2.2)
    mix(out, iron_fm, gain=0.26, offset_sec=0.052)

    # Layer 4: Armored shoulder heave & grip creak at start
    heave = env_exp(biquad_bandpass(noise_pink(0.10, seed=503), 1260.0, q=2.8), attack=0.008, decay_rate=28.0)
    mix(out, heave, gain=0.24, offset_sec=0.0)

    return _finish(
        out,
        "swing_greatsword.wav",
        sat_drive=2.1,
        grit_bits=11,
        grit_mix=0.28,
        rev_room=0.52,
        rev_wet=0.24,
        peak=0.92,
    )


def gen_swing_scythe() -> str:
    """6. swing_scythe.wav — haunting curved reaping slice with eerie cursed spectral hum."""
    dur = 0.50
    out = make_buf(dur)

    # Layer 1: Curved hooking air slice (low -> sharp high curve -> reaping drop)
    reap_src = make_buf(0.40)
    mix(reap_src, noise_pink(0.40, seed=601), gain=0.82)
    mix(reap_src, noise_white(0.40, seed=602), gain=0.32)
    reap_air = _norm_layer(_sweep_bp(reap_src, f0=1020.0, f1=340.0, q=2.6, f_mid=3150.0, mid_pos=0.30))
    reap_air = _whoosh_env(reap_air, peak_pos=0.28, rise_pow=1.4, fall_pow=2.2)
    mix(out, reap_air, gain=0.95, offset_sec=0.005)

    # Layer 2: Eerie cursed spectral hum (detuned beating wraith pair + ominous tritone)
    hum_a = _arc_osc(0.42, 315.0, 430.0, 178.0, mid_pos=0.28, shape="tri")
    hum_b = _arc_osc(0.42, 329.0, 454.0, 166.0, mid_pos=0.28, shape="sine")
    hum_tritone = _arc_osc(0.40, 446.0, 610.0, 250.0, mid_pos=0.29, shape="sine")

    hum_bus = make_buf(0.42)
    mix(hum_bus, hum_a, gain=0.48)
    mix(hum_bus, hum_b, gain=0.42)
    mix(hum_bus, hum_tritone, gain=0.22)
    hum_bus = _norm_layer(_sweep_bp(hum_bus, f0=520.0, f1=255.0, q=2.2, f_mid=930.0, mid_pos=0.30))
    hum_bus = _whoosh_env(hum_bus, peak_pos=0.28, rise_pow=1.35, fall_pow=2.1)
    mix(out, hum_bus, gain=0.68, offset_sec=0.014)

    # Layer 3: Ghostly cursed FM shimmer lingering through the reap
    ghost_fm = _norm_layer(biquad_bandpass(osc_fm(0.36, 622.25, 933.38, 1.45, 440.0), 1060.0, q=2.8))
    ghost_fm = _whoosh_env(ghost_fm, peak_pos=0.24, rise_pow=1.2, fall_pow=2.3)
    mix(out, ghost_fm, gain=0.24, offset_sec=0.040)

    # Layer 4: Razor curved-sickle whisper edge
    sickle_edge = _norm_layer(_sweep_bp(noise_white(0.28, seed=603), f0=4250.0, f1=1450.0, q=4.2))
    sickle_edge = _whoosh_env(sickle_edge, peak_pos=0.28, rise_pow=1.3, fall_pow=2.5)
    mix(out, sickle_edge, gain=0.36, offset_sec=0.048)

    return _finish(
        out,
        "swing_scythe.wav",
        sat_drive=1.60,
        grit_bits=12,
        grit_mix=0.24,
        rev_room=0.52,
        rev_wet=0.28,
        peak=0.88,
        fade_out_sec=0.024,
    )


def gen_swing_heavy() -> str:
    """7. swing_heavy.wav — supercharged heavy weapon-art windup-to-cleave roar."""
    dur = 0.68
    out = make_buf(dur)

    # Stage 1 (0.00s–0.21s): Supercharged weapon-art windup inhale & tension rise
    windup_air = _whoosh_env(_sweep_bp(noise_pink(0.21, seed=701), f0=230.0, f1=1720.0, q=2.5), peak_pos=0.92, rise_pow=2.2, fall_pow=1.2)
    windup_hum = _whoosh_env(_sweep_bp(osc_saw(0.21, 138.0, 396.0), f0=280.0, f1=1020.0, q=2.4), peak_pos=0.90, rise_pow=2.0, fall_pow=1.4)
    windup_shimmer = _whoosh_env(osc_sine(0.20, 520.0, 1220.0), peak_pos=0.92, rise_pow=2.4, fall_pow=1.2)
    mix(out, windup_air, gain=0.72, offset_sec=0.0)
    mix(out, windup_hum, gain=0.26, offset_sec=0.0)
    mix(out, windup_shimmer, gain=0.14, offset_sec=0.01)

    # Stage 2 (0.18s): Apex ignition snap unleashing the heavy strike
    snap_crack = env_exp(biquad_highpass(noise_white(0.065, seed=702), 1850.0), attack=0.002, decay_rate=44.0)
    snap_fm = env_exp(osc_fm(0.12, 680.0, 1890.0, 3.2, 420.0), attack=0.002, decay_rate=26.0)
    mix(out, snap_crack, gain=0.58, offset_sec=0.18)
    mix(out, snap_fm, gain=0.36, offset_sec=0.18)

    # Stage 3 (0.18s–0.66s): Titanic supercharged cleave roar
    cleave_src = make_buf(0.48)
    mix(cleave_src, noise_brown(0.48, seed=703), gain=1.15)
    mix(cleave_src, noise_pink(0.48, seed=704), gain=0.80)
    cleave_roar = _whoosh_env(_sweep_bp(cleave_src, f0=2750.0, f1=135.0, q=1.25), peak_pos=0.16, rise_pow=1.1, fall_pow=1.9)
    cleave_edge = _whoosh_env(_sweep_bp(noise_pink(0.42, seed=705), f0=1820.0, f1=310.0, q=2.3), peak_pos=0.18, rise_pow=1.1, fall_pow=2.1)
    mix(out, cleave_roar, gain=1.45, offset_sec=0.18)
    mix(out, cleave_edge, gain=0.82, offset_sec=0.185)

    # Heavy sub-bass launch wave
    sub_launch = env_exp(osc_sine(0.44, 152.0, 32.0), attack=0.012, decay_rate=6.8)
    mix(out, sub_launch, gain=0.74, offset_sec=0.18)

    # Overdriven weapon-art steel power chord roar
    power_bus = make_buf(0.40)
    mix(power_bus, osc_saw(0.40, 293.66, 110.0), gain=0.55)
    mix(power_bus, osc_saw(0.40, 440.0, 164.81), gain=0.45)
    power_bus = env_exp(_sweep_bp(power_bus, f0=1320.0, f1=235.0, q=1.7), attack=0.010, decay_rate=8.5)
    mix(out, power_bus, gain=0.36, offset_sec=0.185)

    return _finish(
        out,
        "swing_heavy.wav",
        sat_drive=2.25,
        grit_bits=11,
        grit_mix=0.28,
        rev_room=0.54,
        rev_wet=0.27,
        peak=0.92,
    )
