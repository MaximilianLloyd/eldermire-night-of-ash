"""Regular bestiary vocal & presence SFX generators (hollow, hound, skeleton,
wraith, mire stalker) for ELDERMIRE: NIGHT OF ASH.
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
    _env_adsr,
    _env_exp,
    _formant_bank,
    _glottal_voice,
    _hp,
    _karplus,
    _lp,
    _mix,
    _modal_ping,
    _new_buf,
    _osc,
    _reverb,
    _sat,
    _svf_sweep,
    _swept_sine,
)
from dsp import noise_pink, noise_white, osc_sine, osc_tri  # noqa: E402


def gen_growl_hollow() -> list[float]:
    """1. Raspy cursed villager snarl / guttural rasp (0.86s)."""
    dur = 0.86
    out = _new_buf(dur)

    # Cursed dry-throat glottal snarl core
    voice = _glottal_voice(
        0.74,
        pitch_pts=[
            (0.00, 108.0),
            (0.14, 134.0),
            (0.32, 158.0),
            (0.58, 122.0),
            (0.82, 92.0),
            (1.00, 74.0),
        ],
        roughness=0.68,
        sub_mix=0.34,
        flutter_hz=35.0,
        flutter_depth=0.30,
        jitter=0.075,
        seed=101,
    )
    snarl_formants = _formant_bank(
        voice,
        [
            ([(0.0, 410.0), (0.30, 740.0), (0.65, 520.0), (1.0, 320.0)], 4.4, 1.0),
            ([(0.0, 1040.0), (0.32, 1680.0), (0.68, 1260.0), (1.0, 860.0)], 5.2, 0.78),
            ([(0.0, 2280.0), (0.35, 2900.0), (1.0, 1980.0)], 5.8, 0.36),
        ],
    )
    snarl_formants = _sat(snarl_formants, 2.3)
    snarl_formants = _apply_curve_env(
        snarl_formants,
        [(0.0, 0.0), (0.08, 0.75), (0.28, 1.0), (0.62, 0.82), (0.88, 0.30), (1.0, 0.0)],
    )
    out = _mix(out, snarl_formants, 0.82, 0.02)

    # Hollow dark chest undertone
    chest = _lp(voice, 210.0, 1.1)
    chest = _apply_curve_env(
        chest, [(0.0, 0.0), (0.12, 0.9), (0.55, 0.75), (1.0, 0.0)]
    )
    out = _mix(out, chest, 0.42, 0.02)

    # Parched phlegmy breath rasp modulated with guttural rattle
    rasp = list(noise_pink(0.76, seed=102))
    rattle_mod = _osc(osc_sine, 39.0, 0.76)
    rasp = [rasp[i] * (0.62 + 0.38 * rattle_mod[i]) for i in range(min(len(rasp), len(rattle_mod)))]
    rasp = _svf_sweep(
        rasp,
        [(0.0, 900.0), (0.28, 1950.0), (0.65, 1320.0), (1.0, 740.0)],
        q=2.6,
        mode="bp",
    )
    rasp = _apply_curve_env(
        rasp,
        [(0.0, 0.0), (0.06, 0.65), (0.26, 1.0), (0.72, 0.55), (1.0, 0.0)],
    )
    out = _mix(out, rasp, 0.52, 0.01)

    # Dry teeth/saliva hiss at snarl apex
    hiss = _hp(noise_white(0.45, seed=103), 2300.0, 0.8)
    hiss = _env_adsr(hiss, 0.05, 0.14, 0.42, 0.16)
    out = _mix(out, hiss, 0.16, 0.12)

    out = _reverb(out, wet=0.18, decay=0.34)
    return _declick_and_finish(out, hp_hz=38.0, grit_wet=0.28, fade_out_ms=30.0)


def gen_growl_hound() -> list[float]:
    """2. Feral blighted wolf bark-snarl with aggressive formant sweep (0.68s)."""
    dur = 0.68
    out = _new_buf(dur)

    # Phase A: Explosive feral bark snap (0.00-0.21s)
    bark_src = _glottal_voice(
        0.21,
        pitch_pts=[(0.0, 145.0), (0.26, 305.0), (0.62, 220.0), (1.0, 140.0)],
        roughness=0.58,
        sub_mix=0.25,
        flutter_hz=44.0,
        flutter_depth=0.18,
        jitter=0.06,
        seed=201,
    )
    bark = _formant_bank(
        bark_src,
        [
            ([(0.0, 380.0), (0.32, 880.0), (1.0, 440.0)], 4.0, 1.0),
            ([(0.0, 980.0), (0.30, 2150.0), (1.0, 1180.0)], 4.8, 0.85),
            ([(0.0, 2400.0), (0.35, 3250.0), (1.0, 2200.0)], 5.2, 0.42),
        ],
    )
    bark = _sat(bark, 2.7)
    bark = _env_exp(bark, attack=0.008, decay_rate=10.5)
    out = _mix(out, bark, 0.92, 0.005)

    # Sharp fang-snap transient on bark onset
    snap = _bp(noise_white(0.07, seed=202), 1950.0, 1.8)
    snap = _env_exp(snap, attack=0.002, decay_rate=42.0)
    out = _mix(out, snap, 0.45, 0.0)

    # Phase B: Aggressive lunging canine throat-snarl (0.11-0.63s)
    snarl_src = _glottal_voice(
        0.52,
        pitch_pts=[
            (0.00, 152.0),
            (0.24, 194.0),
            (0.55, 136.0),
            (0.82, 102.0),
            (1.00, 82.0),
        ],
        roughness=0.76,
        sub_mix=0.40,
        flutter_hz=46.0,
        flutter_depth=0.34,
        jitter=0.07,
        seed=203,
    )
    snarl = _formant_bank(
        snarl_src,
        [
            ([(0.0, 470.0), (0.28, 720.0), (0.72, 430.0), (1.0, 300.0)], 4.2, 1.0),
            ([(0.0, 1180.0), (0.26, 1860.0), (0.70, 1120.0), (1.0, 860.0)], 5.0, 0.82),
            ([(0.0, 2350.0), (0.30, 3150.0), (1.0, 1850.0)], 5.5, 0.40),
        ],
    )
    snarl = _sat(snarl, 2.9)
    snarl = _apply_curve_env(
        snarl,
        [(0.0, 0.0), (0.10, 0.88), (0.34, 1.0), (0.74, 0.68), (1.0, 0.0)],
    )
    out = _mix(out, snarl, 0.86, 0.11)

    # Aggressive nasal snort / fang air sweep
    air = _svf_sweep(
        noise_white(0.54, seed=204),
        [(0.0, 1450.0), (0.24, 2950.0), (0.62, 1850.0), (1.0, 1050.0)],
        q=2.4,
        mode="bp",
    )
    air = _apply_curve_env(
        air, [(0.0, 0.0), (0.08, 0.95), (0.40, 0.65), (0.80, 0.30), (1.0, 0.0)]
    )
    out = _mix(out, air, 0.34, 0.05)

    out = _reverb(out, wet=0.14, decay=0.28)
    return _declick_and_finish(out, hp_hz=42.0, grit_wet=0.26, fade_out_ms=24.0)


def gen_rattle_skeleton() -> list[float]:
    """3. Eerie clattering dry ribcage & sword-hilt rattle (0.88s)."""
    dur = 0.88
    out = _new_buf(dur)
    rng = random.Random(301)

    # Two shuddering clusters of dry hollow ribcage & vertebra clacks
    bone_times = [
        0.005, 0.038, 0.068, 0.105, 0.145, 0.188, 0.238, 0.282,
        0.355, 0.392, 0.432, 0.478, 0.525, 0.578, 0.635, 0.702,
    ]
    for idx, t in enumerate(bone_times):
        scale = rng.uniform(0.80, 1.24)
        heavy = idx in (0, 3, 8, 11)
        modes = [
            ((430.0 if heavy else 690.0) * scale, 0.65 if heavy else 0.48, rng.uniform(34.0, 56.0)),
            (1260.0 * scale, 0.88, rng.uniform(44.0, 74.0)),
            (2040.0 * scale, 0.76, rng.uniform(55.0, 90.0)),
            (3180.0 * scale, 0.52, rng.uniform(72.0, 115.0)),
            (4420.0 * scale, 0.28, rng.uniform(95.0, 145.0)),
        ]
        clack = _modal_ping(
            duration=0.11,
            modes=modes,
            click_amp=0.52 if heavy else 0.42,
            click_decay=190.0,
            seed=310 + idx,
        )
        clack = _hp(clack, 290.0, 0.8)
        amp = (0.72 if heavy else rng.uniform(0.36, 0.62)) * (1.0 - 0.38 * (t / dur))
        out = _mix(out, clack, amp, t)

    # Rusted sword-hilt & crossguard metallic clinks
    hilt_hits = [(0.14, 0.56, 1.0), (0.34, 0.42, 1.07), (0.54, 0.30, 0.94)]
    for idx, (t, amp, pitch_mul) in enumerate(hilt_hits):
        metal = _modal_ping(
            duration=0.24,
            modes=[
                (1490.0 * pitch_mul, 0.55, 16.0),
                (2380.0 * pitch_mul, 0.72, 20.0),
                (3710.0 * pitch_mul, 0.50, 26.0),
                (5240.0 * pitch_mul, 0.28, 34.0),
            ],
            click_amp=0.35,
            click_decay=220.0,
            seed=360 + idx,
        )
        ks = _karplus(745.0 * pitch_mul, 0.18, decay=0.986, seed=370 + idx)
        ks = _bp(ks, 2400.0 * pitch_mul, 2.2)
        ks = _env_exp(ks, attack=0.002, decay_rate=18.0)
        out = _mix(out, metal, amp, t)
        out = _mix(out, ks, amp * 0.40, t)

    # Subtle rusted blade draw / bone-scrape rasp
    scrape = _bp(noise_white(0.34, seed=380), 3100.0, 4.2)
    scrape = _env_adsr(scrape, 0.04, 0.10, 0.45, 0.12)
    out = _mix(out, scrape, 0.14, 0.18)

    # Faint eerie crypt air passing through dry ribs
    draft = _bp(noise_pink(0.75, seed=381), 560.0, 5.0)
    draft = _env_adsr(draft, 0.15, 0.20, 0.4, 0.25)
    out = _mix(out, draft, 0.13, 0.04)

    out = _reverb(out, wet=0.28, decay=0.45)
    return _declick_and_finish(out, hp_hz=120.0, grit_wet=0.22, fade_out_ms=30.0)


def gen_wail_wraith() -> list[float]:
    """4. Haunting ghostly choir-like vibrato shriek with dark reverb (1.48s)."""
    body_dur = 1.18
    out = _new_buf(body_dur)

    # Primary ghostly soprano shriek with sorrowful vibrato
    main_pitch = [
        (0.00, 392.0),
        (0.18, 620.0),
        (0.38, 860.0),
        (0.56, 815.0),
        (0.78, 610.0),
        (1.00, 445.0),
    ]
    v1 = _swept_sine(body_dur, main_pitch, vib_hz=6.1, vib_depth=0.036, phase0=0.0)
    v1_h2 = _swept_sine(
        body_dur,
        [(t, f * 2.002) for t, f in main_pitch],
        vib_hz=6.1,
        vib_depth=0.038,
        phase0=0.6,
    )
    v1_h3 = _swept_sine(
        body_dur,
        [(t, f * 2.995) for t, f in main_pitch],
        vib_hz=6.4,
        vib_depth=0.042,
        phase0=1.2,
    )

    # Haunting dissonant phantom choir voices (minor 2nd & ghostly tritone)
    v_m2 = _swept_sine(
        body_dur,
        [(t, f * 1.0595) for t, f in main_pitch],
        vib_hz=5.3,
        vib_depth=0.032,
        phase0=2.1,
    )
    v_tri = _swept_sine(
        body_dur,
        [(t, f * 1.414) for t, f in main_pitch],
        vib_hz=5.7,
        vib_depth=0.040,
        phase0=0.9,
    )

    choir_raw = _new_buf(body_dur)
    choir_raw = _mix(choir_raw, v1, 0.72)
    choir_raw = _mix(choir_raw, v1_h2, 0.36)
    choir_raw = _mix(choir_raw, v1_h3, 0.18)
    choir_raw = _mix(choir_raw, v_m2, 0.32)
    choir_raw = _mix(choir_raw, v_tri, 0.24)
    choir_raw = _sat(choir_raw, 1.55)

    # Spectral choral "OOO -> EEE -> AAH" formant morph
    choir = _formant_bank(
        choir_raw,
        [
            ([(0.0, 420.0), (0.36, 780.0), (0.72, 620.0), (1.0, 410.0)], 4.8, 0.95),
            ([(0.0, 1120.0), (0.38, 2380.0), (0.76, 1780.0), (1.0, 1180.0)], 6.0, 0.85),
            ([(0.0, 2450.0), (0.40, 3200.0), (1.0, 2300.0)], 6.5, 0.40),
        ],
    )
    # Blend a touch of direct crystalline shriek for piercing clarity
    choir = _mix(choir, choir_raw, 0.26)
    choir = _apply_curve_env(
        choir,
        [(0.0, 0.0), (0.14, 0.78), (0.36, 1.0), (0.64, 0.76), (0.86, 0.28), (1.0, 0.0)],
    )
    out = _mix(out, choir, 0.86, 0.0)

    # Hollow grave undertone anchoring the floating wraith
    under = _swept_sine(
        body_dur,
        [(0.0, 196.0), (0.38, 246.9), (0.80, 185.0), (1.0, 155.0)],
        vib_hz=4.8,
        vib_depth=0.022,
    )
    under = _apply_curve_env(
        under, [(0.0, 0.0), (0.20, 0.7), (0.60, 0.55), (1.0, 0.0)]
    )
    out = _mix(out, under, 0.22, 0.02)

    # Ghostly wind-tunnel breath sweeping alongside the wail
    wind = _svf_sweep(
        noise_pink(body_dur, seed=401),
        [(0.0, 720.0), (0.38, 1980.0), (0.75, 1320.0), (1.0, 680.0)],
        q=5.2,
        mode="bp",
    )
    wind = _apply_curve_env(
        wind, [(0.0, 0.0), (0.16, 0.85), (0.42, 1.0), (0.85, 0.35), (1.0, 0.0)]
    )
    out = _mix(out, wind, 0.42, 0.0)

    # Icy upper spectral shimmer
    shimmer = _hp(noise_white(0.95, seed=402), 3400.0, 0.9)
    shimmer = _env_adsr(shimmer, 0.14, 0.28, 0.35, 0.32)
    out = _mix(out, shimmer, 0.10, 0.08)

    # Cavernous dark reverb with 0.30s natural tail (total 1.48s)
    out = _reverb(out, wet=0.52, decay=0.72, pad_tail_sec=0.30)
    return _declick_and_finish(out, hp_hz=70.0, grit_wet=0.18, fade_out_ms=65.0, max_duration=1.50)


def gen_gurgle_mire() -> list[float]:
    """5. Wet bubbling swamp-beast hiss & acid throat rattle (0.98s)."""
    dur = 0.98
    out = _new_buf(dur)
    rng = random.Random(501)

    # Low fluid-filled throat gurgle with heavy 17 Hz liquid slosh modulation
    throat_dur = 0.84
    throat = _glottal_voice(
        throat_dur,
        pitch_pts=[(0.0, 82.0), (0.28, 108.0), (0.64, 76.0), (1.0, 58.0)],
        roughness=0.58,
        sub_mix=0.42,
        flutter_hz=17.5,
        flutter_depth=0.52,
        jitter=0.08,
        seed=502,
    )
    throat = _formant_bank(
        throat,
        [
            ([(0.0, 230.0), (0.35, 480.0), (0.75, 310.0), (1.0, 210.0)], 4.8, 1.0),
            ([(0.0, 640.0), (0.40, 1220.0), (0.80, 780.0), (1.0, 560.0)], 5.6, 0.72),
        ],
    )
    throat = _sat(throat, 2.0)
    throat = _apply_curve_env(
        throat, [(0.0, 0.0), (0.12, 0.9), (0.52, 1.0), (0.85, 0.45), (1.0, 0.0)]
    )
    out = _mix(out, throat, 0.76, 0.03)

    # Cluster of wet rising swamp bubbles (large bog glugs -> tiny acid pops)
    for idx in range(20):
        t = rng.uniform(0.02, 0.82)
        size_roll = rng.random()
        if size_roll < 0.35:
            f0 = rng.uniform(115.0, 220.0)
            f1 = f0 * rng.uniform(2.1, 3.1)
            bdur = rng.uniform(0.048, 0.075)
            amp = rng.uniform(0.32, 0.50)
        elif size_roll < 0.75:
            f0 = rng.uniform(240.0, 440.0)
            f1 = f0 * rng.uniform(2.0, 2.9)
            bdur = rng.uniform(0.028, 0.050)
            amp = rng.uniform(0.24, 0.40)
        else:
            f0 = rng.uniform(480.0, 820.0)
            f1 = f0 * rng.uniform(1.8, 2.6)
            bdur = rng.uniform(0.018, 0.034)
            amp = rng.uniform(0.16, 0.30)
        bub = _bubble_pop(f0, f1, bdur, amp=1.0)
        out = _mix(out, bub, amp, t)

    # Corrosive reptilian acid hiss & caustic throat sizzle
    hiss_dur = 0.76
    hiss_raw = list(noise_white(hiss_dur, seed=503))
    fizz_lfo = _osc(osc_tri, 23.0, hiss_dur)
    hiss_raw = [
        hiss_raw[i] * (0.68 + 0.32 * fizz_lfo[i])
        for i in range(min(len(hiss_raw), len(fizz_lfo)))
    ]
    hiss = _svf_sweep(
        hiss_raw,
        [(0.0, 1450.0), (0.35, 3600.0), (0.72, 2400.0), (1.0, 1300.0)],
        q=2.2,
        mode="bp",
    )
    hiss = _apply_curve_env(
        hiss, [(0.0, 0.0), (0.14, 0.55), (0.42, 1.0), (0.78, 0.60), (1.0, 0.0)]
    )
    out = _mix(out, hiss, 0.56, 0.16)

    acid_sizzle = _hp(noise_pink(0.66, seed=504), 3100.0, 0.8)
    acid_sizzle = _env_adsr(acid_sizzle, 0.08, 0.18, 0.48, 0.24)
    out = _mix(out, acid_sizzle, 0.20, 0.24)

    out = _reverb(out, wet=0.22, decay=0.38)
    return _declick_and_finish(out, hp_hz=34.0, grit_wet=0.24, fade_out_ms=30.0)
