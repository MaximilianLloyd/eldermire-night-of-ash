"""Armor & locomotion SFX generators (armor_clink, roll_start, roll_land,
jump_hop, land_heavy, water_wade) for ELDERMIRE: NIGHT OF ASH.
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
    osc_square,
    osc_tri,
)
from foley_utils import (  # noqa: E402
    _env_bell,
    _finalize,
    _make_chainmail_jangle,
    _make_droplet_bloop,
    _make_gravel_grains,
    _make_plate_knock,
    _norm,
    _swept_bandpass,
)


# ---------------------------------------------------------------------------
# 6. ARMOR CLINK (armor_clink.wav)
# ---------------------------------------------------------------------------


def _gen_armor_clink() -> list[float]:
    dur = 0.27
    seed = 1151
    buf = make_buf(dur)

    # Primary heavy pauldron/cuirass iron knock
    plate_a = _make_plate_knock(0.130, carrier_hz=545.0, mod_ratio=2.29, seed=seed + 1)
    buf = mix(buf, plate_a, gain=0.88, offset_sec=0.0)

    # Secondary staggered steel greave/buckle clack ("clank-tink")
    plate_b = _make_plate_knock(0.115, carrier_hz=755.0, mod_ratio=2.13, seed=seed + 2)
    buf = mix(buf, plate_b, gain=0.70, offset_sec=0.066)

    # Tertiary light iron settle ping
    plate_c = _make_plate_knock(0.085, carrier_hz=990.0, mod_ratio=2.41, seed=seed + 3)
    buf = mix(buf, plate_c, gain=0.44, offset_sec=0.128)

    # Cascading chainmail link rattle across the motion
    chain = _make_chainmail_jangle(
        dur,
        count=9,
        seed=seed + 20,
        t_start=0.010,
        t_end=0.195,
        base_freq=2350.0,
        spread=3050.0,
    )
    buf = mix(buf, chain, gain=0.78)

    # Metallic Karplus-Strong high-tension steel tang
    ks = karplus_strong(0.12, freq_hz=645.0, damping=0.968, seed=seed + 5)
    ks = _norm(biquad_highpass(ks, cutoff_hz=620.0, q=0.8))
    ks = env_exp(ks, attack=0.001, decay_rate=25.0)
    buf = mix(buf, ks, gain=0.34, offset_sec=0.004)

    # Subtle leather armor strap rub underneath
    leather = noise_pink(0.12, seed=seed + 9)
    leather = _norm(biquad_bandpass(leather, center_hz=640.0, q=1.4))
    leather = _env_bell(leather, peak_pos=0.32, power=1.7)
    buf = mix(buf, leather, gain=0.32, offset_sec=0.006)

    return _finalize(
        buf,
        dur,
        drive=1.75,
        bits=12,
        crush_mix=0.24,
        reverb_room=0.45,
        reverb_wet=0.18,
        fade_out=0.030,
    )


# ---------------------------------------------------------------------------
# 7. ROLL START (roll_start.wav)
# ---------------------------------------------------------------------------


def _gen_roll_start() -> list[float]:
    dur = 0.29
    seed = 1303
    buf = make_buf(dur)

    # Megabonk-style snappy springy crouch-launch impulse (coil -> spring -> release)
    coil = osc_sine(0.064, 96.0, 265.0)
    coil = env_exp(coil, attack=0.003, decay_rate=16.0)
    buf = mix(buf, coil, gain=0.46, offset_sec=0.0)

    spring_body = osc_tri(0.115, 255.0, 78.0)
    spring_body = _norm(biquad_lowpass(spring_body, cutoff_hz=760.0, q=1.15))
    spring_body = env_exp(spring_body, attack=0.004, decay_rate=22.0)
    buf = mix(buf, spring_body, gain=0.42, offset_sec=0.038)

    # Crisp ground push-off boot thump
    push = osc_sine(0.065, 122.0, 44.0)
    push = env_exp(push, attack=0.0015, decay_rate=36.0)
    buf = mix(buf, push, gain=0.34, offset_sec=0.0)

    # Kinetic dodge-launch air whoosh
    whoosh = noise_pink(0.245, seed=seed + 1)
    whoosh = _norm(
        _swept_bandpass(
            whoosh,
            freq_start=380.0,
            freq_peak=1980.0,
            freq_end=460.0,
            peak_pos=0.28,
            q=1.45,
        )
    )
    whoosh = _env_bell(whoosh, peak_pos=0.24, power=1.55)
    buf = mix(buf, whoosh, gain=1.0, offset_sec=0.005)

    # High-velocity air tear shimmer
    air_hi = noise_white(0.185, seed=seed + 2)
    air_hi = _norm(
        _swept_bandpass(
            air_hi,
            freq_start=1500.0,
            freq_peak=3750.0,
            freq_end=1150.0,
            peak_pos=0.30,
            q=1.65,
        )
    )
    air_hi = _env_bell(air_hi, peak_pos=0.25, power=1.75)
    buf = mix(buf, air_hi, gain=0.58, offset_sec=0.016)

    # Heavy leather harness flex & tattered crimson cape whip-snap
    snap_t = 0.034
    cape_snap = noise_pink(0.095, seed=seed + 3)
    cape_snap = _norm(biquad_bandpass(cape_snap, center_hz=1580.0, q=1.25))
    cape_snap = env_exp(cape_snap, attack=0.0025, decay_rate=24.0)
    buf = mix(buf, cape_snap, gain=0.86, offset_sec=snap_t)

    cape_crack = noise_white(0.038, seed=seed + 4)
    cape_crack = _norm(biquad_highpass(cape_crack, cutoff_hz=2450.0, q=0.9))
    cape_crack = env_exp(cape_crack, attack=0.001, decay_rate=68.0)
    buf = mix(buf, cape_crack, gain=0.66, offset_sec=snap_t + 0.004)

    leather = noise_brown(0.13, seed=seed + 5)
    leather = _norm(biquad_bandpass(leather, center_hz=410.0, q=1.5))
    leather = _env_bell(leather, peak_pos=0.30, power=1.7)
    buf = mix(buf, leather, gain=0.52, offset_sec=0.010)

    # Iron plate & chainmail kinetic clatter during launch
    plate = _make_plate_knock(0.095, carrier_hz=685.0, mod_ratio=2.24, seed=seed + 8)
    buf = mix(buf, plate, gain=0.54, offset_sec=0.016)

    chain = _make_chainmail_jangle(
        dur,
        count=7,
        seed=seed + 25,
        t_start=0.020,
        t_end=0.215,
        base_freq=2750.0,
        spread=2650.0,
    )
    buf = mix(buf, chain, gain=0.68)

    return _finalize(
        buf,
        dur,
        drive=2.0,
        bits=12,
        crush_mix=0.24,
        reverb_room=0.40,
        reverb_wet=0.14,
        fade_out=0.030,
    )


# ---------------------------------------------------------------------------
# 8. ROLL LAND (roll_land.wav)
# ---------------------------------------------------------------------------


def _gen_roll_land() -> list[float]:
    dur = 0.33
    seed = 1487
    buf = make_buf(dur)

    # Weighty armored tuck-roll impact thump
    thump = osc_sine(0.150, 128.0, 32.0)
    thump = env_exp(thump, attack=0.002, decay_rate=18.5)
    buf = mix(buf, thump, gain=0.72)

    # Secondary body punch harmonic
    punch = osc_tri(0.105, 195.0, 56.0)
    punch = _norm(biquad_lowpass(punch, cutoff_hz=380.0, q=0.9))
    punch = env_exp(punch, attack=0.002, decay_rate=25.0)
    buf = mix(buf, punch, gain=0.42)

    # Heavy earth shockwave rumble
    shock = noise_brown(0.17, seed=seed + 1)
    shock = _norm(biquad_lowpass(shock, cutoff_hz=250.0, q=0.85))
    shock = env_exp(shock, attack=0.003, decay_rate=16.5)
    buf = mix(buf, shock, gain=0.56)

    # Gravel & forest-floor braking skid
    skid = noise_pink(0.23, seed=seed + 2)
    skid = _norm(
        _swept_bandpass(
            skid,
            freq_start=1820.0,
            freq_peak=1450.0,
            freq_end=580.0,
            peak_pos=0.20,
            q=1.2,
        )
    )
    skid = _env_bell(skid, peak_pos=0.16, power=1.55)
    buf = mix(buf, skid, gain=0.96, offset_sec=0.012)

    # Tactile scattered gravel crunch grains across the skid
    gravel = _make_gravel_grains(
        dur,
        count=11,
        seed=seed + 12,
        t_start=0.014,
        t_end=0.235,
        freq_lo=1700.0,
        freq_hi=4900.0,
        grain_dur=0.015,
    )
    buf = mix(buf, gravel, gain=0.82)

    # Initial armored shoulder/cuirass touchdown clank
    impact_plate = _make_plate_knock(0.125, carrier_hz=470.0, mod_ratio=2.31, seed=seed + 20)
    buf = mix(buf, impact_plate, gain=0.72, offset_sec=0.006)

    # Crisp stance-recovery plate settle clacks
    settle_a = _make_plate_knock(0.095, carrier_hz=725.0, mod_ratio=2.16, seed=seed + 21)
    buf = mix(buf, settle_a, gain=0.62, offset_sec=0.095)

    settle_b = _make_plate_knock(0.085, carrier_hz=940.0, mod_ratio=2.38, seed=seed + 22)
    buf = mix(buf, settle_b, gain=0.46, offset_sec=0.162)

    chain = _make_chainmail_jangle(
        dur,
        count=8,
        seed=seed + 30,
        t_start=0.024,
        t_end=0.255,
        base_freq=2450.0,
        spread=2750.0,
    )
    buf = mix(buf, chain, gain=0.68)

    return _finalize(
        buf,
        dur,
        drive=1.95,
        bits=12,
        crush_mix=0.26,
        reverb_room=0.44,
        reverb_wet=0.16,
        fade_out=0.032,
    )


# ---------------------------------------------------------------------------
# 9. JUMP HOP (jump_hop.wav)
# ---------------------------------------------------------------------------


def _gen_jump_hop() -> list[float]:
    dur = 0.22
    seed = 1621
    buf = make_buf(dur)

    # Crisp boot push-off kick from the ground
    kick = osc_sine(0.062, 120.0, 46.0)
    kick = env_exp(kick, attack=0.0015, decay_rate=38.0)
    buf = mix(buf, kick, gain=0.38)

    push_grit = noise_pink(0.060, seed=seed + 1)
    push_grit = _norm(biquad_bandpass(push_grit, center_hz=1340.0, q=1.4))
    push_grit = env_exp(push_grit, attack=0.0015, decay_rate=36.0)
    buf = mix(buf, push_grit, gain=0.72)

    # Punchy upward spring-off hop contour
    hop_a = osc_sine(0.105, 138.0, 345.0)
    hop_a = env_exp(hop_a, attack=0.004, decay_rate=22.0)
    buf = mix(buf, hop_a, gain=0.48, offset_sec=0.006)

    hop_b = osc_tri(0.092, 195.0, 420.0)
    hop_b = _norm(biquad_lowpass(hop_b, cutoff_hz=920.0, q=0.95))
    hop_b = env_exp(hop_b, attack=0.005, decay_rate=26.0)
    buf = mix(buf, hop_b, gain=0.36, offset_sec=0.010)

    # Rising air & cloak lift whoosh
    whoosh = noise_pink(0.185, seed=seed + 2)
    whoosh = _norm(
        _swept_bandpass(
            whoosh,
            freq_start=480.0,
            freq_peak=2250.0,
            freq_end=1180.0,
            peak_pos=0.42,
            q=1.65,
        )
    )
    whoosh = _env_bell(whoosh, peak_pos=0.34, power=1.65)
    buf = mix(buf, whoosh, gain=0.98, offset_sec=0.008)

    # Crisp cape lift flutter
    cape = noise_white(0.135, seed=seed + 3)
    cape = _norm(biquad_bandpass(cape, center_hz=2850.0, q=1.35))
    cape = _env_bell(cape, peak_pos=0.36, power=1.75)
    buf = mix(buf, cape, gain=0.52, offset_sec=0.020)

    # Ascending iron greave & chainmail spring clinks
    for idx, (t0, cf) in enumerate([(0.016, 2600.0), (0.048, 3450.0), (0.084, 4250.0)]):
        clink = osc_fm(
            0.046,
            carrier_hz=cf,
            mod_hz=min(7200.0, cf * 1.54),
            mod_index=1.7,
            carrier_end_hz=cf * 1.04,
        )
        clink = _norm(biquad_highpass(clink, cutoff_hz=1400.0, q=0.707))
        clink = env_exp(clink, attack=0.001, decay_rate=60.0)
        buf = mix(buf, clink, gain=0.48 * (1.0 - idx * 0.14), offset_sec=t0)

    plate = _make_plate_knock(0.075, carrier_hz=810.0, mod_ratio=2.18, seed=seed + 10)
    buf = mix(buf, plate, gain=0.40, offset_sec=0.012)

    return _finalize(
        buf,
        dur,
        drive=1.80,
        bits=12,
        crush_mix=0.20,
        reverb_room=0.36,
        reverb_wet=0.12,
        fade_out=0.026,
    )


# ---------------------------------------------------------------------------
# 10. HEAVY LANDING (land_heavy.wav)
# ---------------------------------------------------------------------------


def _gen_land_heavy() -> list[float]:
    dur = 0.38
    seed = 1789
    buf = make_buf(dur)

    # Seismic armored knight stomp impact (primary + micro-staggered brace boot)
    sub_a = osc_sine(0.22, 142.0, 28.0)
    sub_a = env_exp(sub_a, attack=0.0015, decay_rate=15.0)
    buf = mix(buf, sub_a, gain=0.80)

    sub_b = osc_sine(0.16, 104.0, 32.0, phase=0.9)
    sub_b = env_exp(sub_b, attack=0.002, decay_rate=19.0)
    buf = mix(buf, sub_b, gain=0.42, offset_sec=0.017)

    # Gritty low-mid stomp punch
    punch = osc_square(0.075, 118.0, 44.0, duty=0.45)
    punch = _norm(biquad_lowpass(punch, cutoff_hz=280.0, q=0.95))
    punch = env_exp(punch, attack=0.001, decay_rate=34.0)
    buf = mix(buf, punch, gain=0.44)

    # Ground impact shock rumble & heavy earth/stone crunch
    rumble = noise_brown(0.22, seed=seed + 1)
    rumble = _norm(biquad_lowpass(rumble, cutoff_hz=290.0, q=0.85))
    rumble = env_exp(rumble, attack=0.002, decay_rate=14.5)
    buf = mix(buf, rumble, gain=0.64)

    crunch = noise_pink(0.14, seed=seed + 2)
    crunch = _norm(biquad_bandpass(crunch, center_hz=1020.0, q=1.15))
    crunch = env_exp(crunch, attack=0.0015, decay_rate=21.0)
    buf = mix(buf, crunch, gain=0.92)

    debris = _make_gravel_grains(
        dur,
        count=9,
        seed=seed + 11,
        t_start=0.006,
        t_end=0.165,
        freq_lo=1700.0,
        freq_hi=4900.0,
        grain_dur=0.016,
    )
    buf = mix(buf, debris, gain=0.76)

    # Heavy iron cuirass/pauldron compression slam
    slam_a = _make_plate_knock(0.165, carrier_hz=405.0, mod_ratio=2.33, seed=seed + 20)
    buf = mix(buf, slam_a, gain=0.82, offset_sec=0.005)

    slam_b = _make_plate_knock(0.130, carrier_hz=660.0, mod_ratio=2.19, seed=seed + 21)
    buf = mix(buf, slam_b, gain=0.62, offset_sec=0.032)

    # Rich trailing chainmail jangle settling after the heavy stomp
    chain = _make_chainmail_jangle(
        dur,
        count=11,
        seed=seed + 35,
        t_start=0.022,
        t_end=0.305,
        base_freq=2250.0,
        spread=3250.0,
    )
    buf = mix(buf, chain, gain=0.82)

    return _finalize(
        buf,
        dur,
        drive=2.10,
        bits=12,
        crush_mix=0.26,
        reverb_room=0.52,
        reverb_wet=0.20,
        fade_out=0.036,
    )


# ---------------------------------------------------------------------------
# 11. WATER WADE / MARSH SLOSH (water_wade.wav)
# ---------------------------------------------------------------------------


def _gen_water_wade() -> list[float]:
    dur = 0.43
    seed = 1949
    buf = make_buf(dur)

    # Deep murky Blackwater Marsh plunge weight (deeper than regular water footstep)
    sub = osc_sine(0.19, 86.0, 31.0)
    sub = env_exp(sub, attack=0.010, decay_rate=13.5)
    buf = mix(buf, sub, gain=0.50)

    # Heavy rolling water displacement swells (two overlapping surges)
    swell_a = noise_brown(0.25, seed=seed + 1)
    swell_a = _norm(biquad_lowpass(swell_a, cutoff_hz=300.0, q=0.95))
    swell_a = _env_bell(swell_a, peak_pos=0.22, power=1.55)
    buf = mix(buf, swell_a, gain=0.58, offset_sec=0.0)

    swell_b = noise_brown(0.26, seed=seed + 2)
    swell_b = _norm(biquad_lowpass(swell_b, cutoff_hz=260.0, q=0.9))
    swell_b = _env_bell(swell_b, peak_pos=0.30, power=1.60)
    buf = mix(buf, swell_b, gain=0.38, offset_sec=0.115)

    # Primary wide marsh slosh surge
    slosh_a = noise_pink(0.30, seed=seed + 3)
    slosh_a = _norm(
        _swept_bandpass(
            slosh_a,
            freq_start=360.0,
            freq_peak=2240.0,
            freq_end=560.0,
            peak_pos=0.22,
            q=1.25,
        )
    )
    slosh_a = _env_bell(slosh_a, peak_pos=0.18, power=1.50)
    buf = mix(buf, slosh_a, gain=1.0, offset_sec=0.004)

    # Secondary backwash / wake slosh as knight rolls through the bog
    slosh_b = noise_pink(0.27, seed=seed + 4)
    slosh_b = _norm(
        _swept_bandpass(
            slosh_b,
            freq_start=500.0,
            freq_peak=1760.0,
            freq_end=430.0,
            peak_pos=0.26,
            q=1.35,
        )
    )
    slosh_b = _env_bell(slosh_b, peak_pos=0.24, power=1.55)
    buf = mix(buf, slosh_b, gain=0.84, offset_sec=0.120)

    # Frothy churning marsh spray
    froth = noise_white(0.29, seed=seed + 5)
    froth = biquad_highpass(froth, cutoff_hz=1950.0, q=0.75)
    froth = _norm(biquad_lowpass(froth, cutoff_hz=5900.0, q=0.707))
    froth = _env_bell(froth, peak_pos=0.22, power=1.70)
    buf = mix(buf, froth, gain=0.60, offset_sec=0.015)

    # Rich Blackwater Marsh glugs & surface bubble bloops
    marsh_bubbles = [
        (0.028, 0.060, 240.0, 630.0, 0.56),
        (0.078, 0.052, 400.0, 990.0, 0.50),
        (0.132, 0.056, 285.0, 740.0, 0.52),
        (0.180, 0.044, 560.0, 1380.0, 0.44),
        (0.228, 0.048, 350.0, 860.0, 0.40),
        (0.278, 0.040, 680.0, 1580.0, 0.34),
        (0.324, 0.044, 430.0, 1020.0, 0.28),
    ]
    for idx, (t0, b_dur, f0, f1, gain) in enumerate(marsh_bubbles):
        bloop = _make_droplet_bloop(b_dur, f0, f1, seed=seed + 25 + idx)
        buf = mix(buf, bloop, gain=gain, offset_sec=t0)

    # Water-damped armored knight rattle wading through the marsh
    wet_chain = _make_chainmail_jangle(
        dur,
        count=6,
        seed=seed + 50,
        t_start=0.030,
        t_end=0.265,
        base_freq=1850.0,
        spread=1950.0,
        low_pass_hz=4100.0,
    )
    buf = mix(buf, wet_chain, gain=0.38)

    return _finalize(
        buf,
        dur,
        drive=1.60,
        bits=12,
        crush_mix=0.22,
        reverb_room=0.50,
        reverb_wet=0.22,
        fade_out=0.040,
    )
