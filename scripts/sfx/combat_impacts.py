"""Melee hit & damage impact SFX generators (flesh, bone, heavy, crit,
player_hit) for ELDERMIRE: NIGHT OF ASH.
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
    _tremolo_grit,
)
from dsp import (  # noqa: E402
    biquad_bandpass,
    biquad_highpass,
    biquad_lowpass,
    env_adsr,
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


def gen_hit_flesh() -> str:
    """8. hit_flesh.wav — punchy meaty impact thump + crisp wet/gritty slash crunch."""
    dur = 0.26
    out = make_buf(dur)

    # Layer 1: Immediate punchy meaty impact thump
    thump = saturate(env_exp(osc_sine(0.145, 205.0, 44.0), attack=0.0012, decay_rate=23.0), drive=2.0)
    mix(out, thump, gain=0.78, offset_sec=0.0)

    # Layer 2: Crisp blade-slice transient bite at t=0 (normalized so edge snap cuts right through!)
    bite_noise = _norm_layer(biquad_bandpass(noise_white(0.055, seed=801), 2650.0, q=1.35))
    bite_noise = env_exp(bite_noise, attack=0.0008, decay_rate=52.0)
    bite_steel = env_exp(osc_tri(0.05, 1520.0, 540.0), attack=0.001, decay_rate=50.0)
    mix(out, bite_noise, gain=0.68, offset_sec=0.0)
    mix(out, bite_steel, gain=0.26, offset_sec=0.0)

    # Layer 3: Meaty body slap & chunky mid crunch
    slap = _norm_layer(_sweep_bp(noise_pink(0.16, seed=802), f0=1120.0, f1=245.0, q=1.3))
    slap = env_exp(slap, attack=0.0015, decay_rate=20.0)
    mix(out, slap, gain=0.84, offset_sec=0.003)

    # Layer 4: Gritty wet slash tear with rapid organic flutter
    tear = _norm_layer(_sweep_bp(noise_pink(0.18, seed=803), f0=1820.0, f1=450.0, q=1.7))
    tear = env_exp(_tremolo_grit(tear, rate_hz=72.0, depth=0.58, seed=804), attack=0.006, decay_rate=17.5)
    squelch = _norm_layer(biquad_bandpass(osc_saw(0.11, 540.0, 178.0), 460.0, q=2.5))
    squelch = env_exp(squelch, attack=0.005, decay_rate=25.0)
    mix(out, tear, gain=0.76, offset_sec=0.008)
    mix(out, squelch, gain=0.24, offset_sec=0.010)

    return _finish(
        out,
        "hit_flesh.wav",
        sat_drive=2.05,
        grit_bits=12,
        grit_mix=0.24,
        rev_room=0.30,
        rev_wet=0.14,
        peak=0.92,
    )


def gen_hit_bone() -> str:
    """9. hit_bone.wav — sharp clattering skeletal crack + brittle bone scatter resonance."""
    dur = 0.31
    out = make_buf(dur)

    # Layer 1: Razor-sharp dry fracture crack at t=0 (compressed slightly so scatter stays loud!)
    crack_core = make_buf(0.095)
    crack = env_exp(_norm_layer(biquad_highpass(noise_white(0.05, seed=901), 1580.0, q=0.9)), attack=0.0008, decay_rate=66.0)
    crack_mid = env_exp(_norm_layer(biquad_bandpass(noise_white(0.065, seed=902), 1880.0, q=2.6)), attack=0.0008, decay_rate=42.0)
    mix(crack_core, crack, gain=0.82)
    mix(crack_core, crack_mid, gain=0.76)
    mix(crack_core, env_exp(osc_tri(0.09, 265.0, 96.0), attack=0.0012, decay_rate=34.0), gain=0.62)
    mix(crack_core, env_exp(osc_tri(0.075, 660.0, 565.0), attack=0.001, decay_rate=40.0), gain=0.52)
    mix(crack_core, env_exp(osc_sine(0.065, 1225.0, 1080.0), attack=0.001, decay_rate=46.0), gain=0.38)
    mix(crack_core, env_exp(osc_sine(0.055, 2260.0, 1990.0), attack=0.001, decay_rate=54.0), gain=0.26)
    crack_core = saturate(normalize(crack_core, 0.95), drive=2.3)
    mix(out, crack_core, gain=0.94, offset_sec=0.0)

    # Layer 2: Brittle bone scatter clatters (staggered Karplus-Strong + dry calcified pops)
    clatters = [
        (0.024, 950.0, 0.66, 903),
        (0.056, 1540.0, 0.56, 904),
        (0.092, 795.0, 0.48, 905),
        (0.138, 1960.0, 0.36, 906),
        (0.188, 1280.0, 0.28, 907),
    ]
    for offset, freq, gain, seed in clatters:
        ks_clack = _norm_layer(biquad_bandpass(karplus_strong(0.09, freq, damping=0.976, seed=seed), freq * 1.1, q=2.2))
        ks_clack = env_exp(ks_clack, attack=0.001, decay_rate=28.0)
        pop = _norm_layer(biquad_bandpass(noise_white(0.032, seed=seed + 50), freq * 1.35, q=3.5))
        pop = env_exp(pop, attack=0.001, decay_rate=72.0)
        mix(out, ks_clack, gain=gain, offset_sec=offset)
        mix(out, pop, gain=gain * 0.62, offset_sec=offset)

    return _finish(
        out,
        "hit_bone.wav",
        sat_drive=1.85,
        grit_bits=12,
        grit_mix=0.24,
        rev_room=0.40,
        rev_wet=0.21,
        peak=0.92,
    )


def gen_hit_heavy() -> str:
    """10. hit_heavy.wav — earth-shaking crushing cleave impact with bass drop & steel ring."""
    dur = 0.52
    out = make_buf(dur)

    # Layer 1: Earth-shaking seismic sub-bass drop
    sub_bus = make_buf(0.38)
    mix(sub_bus, env_exp(osc_sine(0.38, 178.0, 28.0), attack=0.002, decay_rate=8.5), gain=0.95)
    mix(sub_bus, biquad_lowpass(env_exp(osc_square(0.30, 88.0, 26.0), attack=0.002, decay_rate=11.0), 170.0), gain=0.38)
    sub_bus = saturate(normalize(sub_bus, 0.95), drive=2.4)
    mix(out, sub_bus, gain=0.95, offset_sec=0.0)

    # Layer 2: Crushing cleave impact crunch
    snap = env_exp(biquad_highpass(noise_white(0.06, seed=1001), 1750.0), attack=0.001, decay_rate=46.0)
    smash_src = make_buf(0.25)
    mix(smash_src, noise_pink(0.25, seed=1002), gain=0.80)
    mix(smash_src, noise_brown(0.25, seed=1003), gain=1.05)
    smash = env_exp(_sweep_bp(smash_src, f0=1580.0, f1=205.0, q=1.2), attack=0.002, decay_rate=13.5)
    smash = saturate(normalize(smash, 0.95), drive=2.4)
    mix(out, snap, gain=0.68, offset_sec=0.0)
    mix(out, smash, gain=0.92, offset_sec=0.003)

    # Layer 3: Heavy forged steel impact ring-out (FM clash + Karplus-Strong blade vibe)
    steel_fm = env_exp(_fm_decay(0.36, 440.0, 415.0, 1130.0, 1080.0, idx0=4.2, idx1=0.35, idx_decay=10.0), attack=0.002, decay_rate=8.5)
    ks_steel = env_exp(karplus_strong(0.44, 587.33, damping=0.9955, seed=1004), attack=0.002, decay_rate=5.8)
    ring_stack = _bell_stack(
        0.46,
        [
            (440.0, 0.24, 7.5, "tri"),
            (587.33, 0.20, 6.8, "sine"),
            (1192.0, 0.14, 9.5, "sine"),
            (1845.0, 0.09, 13.0, "sine"),
        ],
        attack=0.003,
    )
    mix(out, steel_fm, gain=0.36, offset_sec=0.002)
    mix(out, ks_steel, gain=0.34, offset_sec=0.004)
    mix(out, ring_stack, gain=0.44, offset_sec=0.005)

    return _finish(
        out,
        "hit_heavy.wav",
        sat_drive=1.9,
        grit_bits=11,
        grit_mix=0.28,
        rev_room=0.55,
        rev_wet=0.28,
        peak=0.94,
    )


def gen_hit_crit() -> str:
    """11. hit_crit.wav — explosive visceral strike + shimmering high gothic harmonic chime."""
    dur = 0.72
    out = make_buf(dur)

    # Layer 1: Explosive visceral strike core (hits immediately at t=0 with maximum punch!)
    core = make_buf(0.32)
    mix(core, env_exp(osc_sine(0.24, 232.0, 34.0), attack=0.001, decay_rate=12.5), gain=1.00)
    mix(core, env_exp(_norm_layer(biquad_highpass(noise_white(0.07, seed=1101), 2100.0)), attack=0.0008, decay_rate=38.0), gain=0.86)
    mix(core, env_exp(_norm_layer(_sweep_bp(noise_pink(0.20, seed=1102), f0=1550.0, f1=285.0, q=1.35)), attack=0.0015, decay_rate=14.5), gain=0.92)
    mix(core, env_exp(_fm_decay(0.18, 1180.0, 1150.0, 2920.0, 2860.0, idx0=5.0, idx1=0.3, idx_decay=16.0), attack=0.001, decay_rate=16.0), gain=0.52)
    core = saturate(normalize(core, 0.98), drive=2.4)
    mix(out, core, gain=1.05, offset_sec=0.0)

    # Layer 2: Shimmering high gothic harmonic chime (blooming right behind the explosive strike)
    chime_bus = _bell_stack(
        0.68,
        [
            (659.25, 0.34, 4.1, "tri"),     # E5 gothic root
            (987.77, 0.28, 4.4, "sine"),    # B5 hollow cathedral fifth
            (1318.51, 0.36, 4.5, "sine"),   # E6 bright silver shimmer
            (1324.20, 0.16, 4.7, "sine"),   # detuned pair -> crystalline beating!
            (1567.98, 0.18, 5.2, "sine"),   # G6 dark minor third glint
            (1975.53, 0.26, 5.5, "sine"),   # B6 high harmonic spire
            (1983.00, 0.12, 5.9, "sine"),   # beating sparkle
            (2637.02, 0.20, 6.6, "sine"),   # E7 crystalline apex
            (3951.07, 0.11, 8.6, "sine"),   # B7 glass sparkle
        ],
        attack=0.008,
    )
    silver_fm = env_exp(osc_fm(0.44, 1318.51, 1864.65, 2.1), attack=0.005, decay_rate=8.8)
    ks_hi_a = env_exp(karplus_strong(0.56, 1318.51, damping=0.9968, seed=1103), attack=0.005, decay_rate=4.6)
    ks_hi_b = env_exp(karplus_strong(0.48, 1975.53, damping=0.9962, seed=1104), attack=0.005, decay_rate=5.6)
    mix(chime_bus, silver_fm, gain=0.28)
    mix(chime_bus, ks_hi_a, gain=0.30, offset_sec=0.004)
    mix(chime_bus, ks_hi_b, gain=0.22, offset_sec=0.008)
    chime_bus = normalize(chime_bus, 0.72)

    mix(out, chime_bus, gain=0.82, offset_sec=0.014)

    return _finish(
        out,
        "hit_crit.wav",
        sat_drive=1.35,
        grit_bits=12,
        grit_mix=0.18,
        rev_room=0.64,
        rev_wet=0.35,
        peak=0.94,
    )


def gen_player_hit() -> str:
    """12. player_hit.wav — heavy iron breastplate dent + low muffled grunt thud."""
    dur = 0.36
    out = make_buf(dur)

    # Layer 1: Heavy iron breastplate dent (dull, thick hammered-iron plate shock + dent bend)
    plate = make_buf(0.24)
    mix(plate, env_exp(osc_tri(0.20, 325.0, 275.0), attack=0.001, decay_rate=19.0), gain=0.38)
    mix(plate, env_exp(osc_tri(0.18, 692.0, 610.0), attack=0.001, decay_rate=22.0), gain=0.28)
    mix(plate, env_exp(osc_sine(0.15, 1265.0, 1140.0), attack=0.001, decay_rate=26.0), gain=0.20)
    mix(plate, env_exp(osc_sine(0.12, 2040.0, 1870.0), attack=0.001, decay_rate=32.0), gain=0.14)
    dent_fm = env_exp(_fm_decay(0.16, 390.0, 325.0, 1085.0, 910.0, idx0=4.6, idx1=0.45, idx_decay=20.0), attack=0.001, decay_rate=20.0)
    mix(plate, dent_fm, gain=0.56)
    plate = biquad_lowpass(plate, 3400.0)
    mix(out, plate, gain=0.80, offset_sec=0.0)

    # Layer 2: Visceral heavy chest shock thud
    chest = saturate(env_exp(osc_sine(0.22, 158.0, 34.0), attack=0.0015, decay_rate=14.0), drive=2.2)
    mix(out, chest, gain=1.02, offset_sec=0.0)

    # Layer 3: Sharp iron-plate crunch & armor-slap transient
    slap_hi = env_exp(_norm_layer(biquad_highpass(noise_white(0.055, seed=1202), 1850.0)), attack=0.0008, decay_rate=48.0)
    scrape = env_exp(_norm_layer(_sweep_bp(noise_pink(0.12, seed=1201), f0=1950.0, f1=520.0, q=1.5)), attack=0.001, decay_rate=26.0)
    mix(out, slap_hi, gain=0.66, offset_sec=0.0)
    mix(out, scrape, gain=0.82, offset_sec=0.0)

    # Layer 4: Low muffled cursed-knight iron-visor grunt (dual dark helm formants)
    grunt_mix = make_buf(0.26)
    mix(grunt_mix, osc_saw(0.26, 136.0, 72.0), gain=0.68)
    mix(grunt_mix, _fm_decay(0.26, 132.0, 70.0, 29.0, 19.0, idx0=1.35, idx1=0.65, idx_decay=4.0), gain=0.48)
    grunt = make_buf(0.26)
    mix(grunt, biquad_bandpass(grunt_mix, 390.0, q=3.0), gain=1.05)
    mix(grunt, biquad_bandpass(grunt_mix, 860.0, q=3.6), gain=0.48)
    grunt = _norm_layer(env_adsr(grunt, attack=0.016, decay=0.08, sustain=0.45, release=0.14))
    mix(out, grunt, gain=0.66, offset_sec=0.016)

    return _finish(
        out,
        "player_hit.wav",
        sat_drive=2.05,
        grit_bits=11,
        grit_mix=0.26,
        rev_room=0.42,
        rev_wet=0.20,
        peak=0.92,
    )
