"""World interactable, loot pickup & progression SFX generators
(shrine_kindle, seal_break, chest_open, monolith_hum, pickup_*,
soul_absorb, level_up) for ELDERMIRE: NIGHT OF ASH.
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
    env_adsr,
    env_exp,
    make_buf,
    mix,
    noise_brown,
    noise_pink,
    noise_white,
    normalize,
    osc_fm,
    osc_sine,
    osc_square,
    osc_tri,
    ps1_grit,
    reverb_dark,
    saturate,
)
from world_utils import (  # noqa: E402
    TAU,
    _apply_points,
    _contour_osc,
    _crystal_chime,
    _gothic_bell,
    _organ_chord,
    _sweeping_bandpass,
)


def gen_shrine_kindle() -> list[float]:
    """9. Dramatic fire whoosh ignition + solemn minor-to-fifth gothic sanctuary chord."""
    dur = 3.15
    out = make_buf(dur)

    # 1. Ignition sub-thump
    thump = saturate(env_exp(osc_sine(0.58, 118.0, 34.0), attack=0.008, decay_rate=5.8), drive=1.4)
    mix(out, thump, gain=0.44, offset_sec=0.03)

    # 2. Dramatic sweeping flame whoosh + warm deep roar
    whoosh = _sweeping_bandpass(
        noise_pink(1.45, seed=901),
        [(0.0, 210.0, 1.2), (0.20, 1850.0, 1.3), (0.52, 820.0, 1.1), (1.0, 320.0, 1.0)],
    )
    whoosh = _apply_points(whoosh, [(0.0, 0.0), (0.16, 1.0), (0.48, 0.58), (1.45, 0.0)])
    mix(out, whoosh, gain=0.58, offset_sec=0.0)

    roar = biquad_lowpass(noise_brown(1.35, seed=902), 280.0, q=0.9)
    roar = _apply_points(roar, [(0.0, 0.0), (0.18, 0.72), (1.35, 0.0)])
    mix(out, roar, gain=0.38, offset_sec=0.04)

    # 3. Burst of rising shrine embers
    rng = random.Random(903)
    for k in range(14):
        t0 = 0.14 + k * 0.085 + rng.uniform(0.0, 0.045)
        pop = biquad_highpass(noise_white(0.028, seed=910 + k), rng.uniform(2500.0, 5000.0), q=1.0)
        pop = env_exp(pop, attack=0.001, decay_rate=95.0)
        mix(out, pop, gain=rng.uniform(0.14, 0.28), offset_sec=t0)

    # 4. Solemn D-minor -> luminous D open-fifth gothic sanctuary chord
    minor_pad = _organ_chord(
        [146.83, 174.61, 220.0, 293.66],
        1.15,
        cutoff_hz=760.0,
        attack=0.22,
        release=0.45,
        chiff=False,
        seed=904,
    )
    mix(out, minor_pad, gain=0.36, offset_sec=0.20)
    mix(out, biquad_bandpass(minor_pad, 480.0, q=2.4), gain=0.22, offset_sec=0.20)
    mix(out, biquad_bandpass(minor_pad, 1060.0, q=2.8), gain=0.14, offset_sec=0.20)

    fifth_pad = _organ_chord(
        [73.42, 146.83, 220.0, 293.66, 329.63, 440.0],
        2.05,
        cutoff_hz=1240.0,
        attack=0.24,
        release=0.95,
        chiff=True,
        seed=905,
    )
    mix(out, fifth_pad, gain=0.48, offset_sec=0.98)

    mix(out, _crystal_chime(587.33, 1.45, harp_blend=0.35, seed=906), gain=0.22, offset_sec=1.02)
    mix(out, _crystal_chime(880.0, 1.35, harp_blend=0.25, seed=907), gain=0.17, offset_sec=1.22)

    out = reverb_dark(out, room=0.76, wet=0.46)
    out = ps1_grit(out, bits=13, crush_mix=0.18)
    return normalize(out, peak=0.88)


def gen_seal_break() -> list[float]:
    """10. Shattering ancient obsidian crystal + deep seismic curse release."""
    dur = 3.25
    out = make_buf(dur)
    rng = random.Random(1001)

    # 1. Razor obsidian fracture crack
    crack = env_exp(biquad_bandpass(noise_white(0.14, seed=1002), 1850.0, q=1.2), attack=0.001, decay_rate=26.0)
    mix(out, crack, gain=0.62, offset_sec=0.0)

    snap_fm = env_exp(osc_fm(0.22, 1680.0, 3940.0, 4.2, carrier_end_hz=920.0), attack=0.001, decay_rate=22.0)
    mix(out, snap_fm, gain=0.34, offset_sec=0.0)

    # 2. Cascading obsidian crystal shards & stone clatters
    for k in range(18):
        t0 = 0.02 + k * 0.058 + rng.uniform(0.0, 0.035)
        f_shard = rng.uniform(1650.0, 6200.0)
        s_dur = rng.uniform(0.09, 0.28)
        shard = osc_fm(s_dur, f_shard, f_shard * rng.uniform(1.72, 2.85), rng.uniform(1.4, 3.2))
        shard = env_exp(shard, attack=0.001, decay_rate=rng.uniform(16.0, 38.0))
        mix(out, shard, gain=rng.uniform(0.09, 0.22) * (1.0 - k * 0.035), offset_sec=t0)

        if k % 2 == 0:
            debris = biquad_bandpass(noise_pink(0.11, seed=1050 + k), rng.uniform(480.0, 1650.0), q=rng.uniform(2.2, 4.5))
            debris = env_exp(debris, attack=0.002, decay_rate=rng.uniform(24.0, 44.0))
            mix(out, debris, gain=0.22 * (1.0 - k * 0.04), offset_sec=t0 + 0.01)

    # 3. Deep seismic shockwave drop & subterranean collapse rumble
    quake = saturate(env_exp(osc_sine(1.85, 96.0, 23.0), attack=0.005, decay_rate=2.1), drive=1.75)
    mix(out, quake, gain=0.66, offset_sec=0.0)

    rumble = biquad_lowpass(noise_brown(2.15, seed=1003), 460.0, q=1.0)
    rumble = _apply_points(rumble, [(0.0, 0.85), (0.28, 0.95), (1.1, 0.42), (2.15, 0.0)])
    mix(out, rumble, gain=0.46, offset_sec=0.02)

    # 4. Ancient bronze seal resonance & spectral curse release wail
    mix(out, _gothic_bell(146.83, 2.85, brightness=0.85, rust=0.55, clapper=False, seed=1004), gain=0.46, offset_sec=0.08)

    wail = _contour_osc(
        2.30,
        [(0.0, 311.13), (0.55, 293.66), (1.35, 220.0), (2.30, 146.83)],
        harmonics=((1.0, 0.72), (1.5, 0.28), (2.0, 0.18)),
        vib_hz=4.8,
        vib_depth=3.0,
        vib_delay=0.20,
    )
    wail = _apply_points(wail, [(0.0, 0.0), (0.28, 0.75), (1.40, 0.42), (2.30, 0.0)])
    mix(out, wail, gain=0.24, offset_sec=0.22)

    out = reverb_dark(out, room=0.80, wet=0.48)
    out = ps1_grit(out, bits=12, crush_mix=0.24)
    return normalize(out, peak=0.90)


def gen_chest_open() -> list[float]:
    """11. Heavy iron latch clunk + creaking ancient oak lid + warm sparkle."""
    dur = 1.70
    out = make_buf(dur)
    sr = float(SAMPLE_RATE)
    sin = math.sin

    # 1. Heavy iron latch clunk & bolt release
    latch = biquad_lowpass(env_exp(osc_square(0.055, 1680.0, 480.0), attack=0.001, decay_rate=55.0), 3200.0)
    mix(out, latch, gain=0.34, offset_sec=0.0)

    bolt = env_exp(osc_sine(0.095, 235.0, 82.0), attack=0.002, decay_rate=28.0)
    mix(out, bolt, gain=0.44, offset_sec=0.015)

    for hz, amp in ((415.0, 0.22), (890.0, 0.15), (1540.0, 0.10)):
        mix(out, env_exp(osc_tri(0.12, hz), attack=0.001, decay_rate=32.0), gain=amp, offset_sec=0.012)

    scrape = env_exp(biquad_bandpass(noise_pink(0.08, seed=1101), 1600.0, q=2.2), attack=0.002, decay_rate=35.0)
    mix(out, scrape, gain=0.24, offset_sec=0.01)

    # 2. Creaking ancient oak lid
    creak_dur = 0.56
    creak = _contour_osc(
        creak_dur,
        [(0.0, 142.0), (0.14, 218.0), (0.30, 272.0), (0.44, 205.0), (0.56, 168.0)],
        harmonics=((1.0, 0.55), (2.0, 0.42), (3.0, 0.32), (4.0, 0.24), (5.0, 0.18), (6.0, 0.12)),
        vib_hz=21.0,
        vib_depth=14.0,
    )
    for i in range(len(creak)):
        creak[i] *= 0.72 + 0.28 * sin(TAU * 16.5 * (i / sr))
    oak = make_buf(creak_dur)
    mix(oak, biquad_bandpass(creak, 590.0, q=4.6), gain=0.68)
    mix(oak, biquad_bandpass(creak, 1140.0, q=4.2), gain=0.38)
    oak = _apply_points(oak, [(0.0, 0.0), (0.08, 0.95), (0.32, 0.78), (0.46, 0.55), (0.56, 0.0)])
    mix(out, oak, gain=0.52, offset_sec=0.10)

    bump = env_exp(osc_sine(0.09, 130.0, 52.0), attack=0.002, decay_rate=26.0)
    mix(out, bump, gain=0.28, offset_sec=0.62)

    # 3. Warm PS1 treasure discovery sparkle
    for idx, f_hz in enumerate((440.0, 587.33, 698.46, 880.0, 1174.66)):
        mix(out, _crystal_chime(f_hz, 0.78, harp_blend=0.45, seed=1110 + idx), gain=0.26, offset_sec=0.52 + idx * 0.082)

    out = reverb_dark(out, room=0.62, wet=0.36)
    out = ps1_grit(out, bits=13, crush_mix=0.18)
    return normalize(out, peak=0.88)


def gen_monolith_hum() -> list[float]:
    """12. Resonant carved runestone whisper chord when reading lore."""
    dur = 2.50
    out = make_buf(dur)

    # 1. Deep carved-stone bedrock hum (D2 + A2)
    stone = make_buf(dur)
    mix(stone, osc_sine(dur, 73.42), gain=0.45)
    mix(stone, osc_tri(dur, 110.0), gain=0.32)
    stone = env_adsr(biquad_lowpass(stone, 220.0, q=1.1), 0.32, 0.35, 0.70, 0.95)
    mix(out, stone, gain=0.48)

    # 2. Mystical D Dorian / minor-9th runic shimmer chord
    chord = make_buf(dur)
    for idx, f_hz in enumerate((146.83, 220.0, 329.63, 349.23, 493.88, 659.25)):
        voice = osc_fm(dur, f_hz, f_hz * 2.0, 0.65) if idx >= 2 else osc_tri(dur, f_hz)
        comp = osc_sine(dur, f_hz * (1.003 if idx % 2 == 0 else 0.997))
        mix(chord, voice, gain=0.22 / math.sqrt(idx + 1))
        mix(chord, comp, gain=0.16 / math.sqrt(idx + 1))
    chord = env_adsr(biquad_lowpass(chord, 1650.0, q=0.9), 0.38, 0.45, 0.62, 1.05)
    mix(out, chord, gain=0.62, offset_sec=0.04)

    # 3. Ancient carved-stone vocal whisper gusts
    w_src = noise_pink(2.10, seed=1201)
    whisper_a = _sweeping_bandpass(w_src, [(0.0, 620.0, 5.5), (0.45, 980.0, 6.0), (1.0, 560.0, 5.0)])
    whisper_b = _sweeping_bandpass(w_src, [(0.0, 1420.0, 6.0), (0.50, 1980.0, 6.5), (1.0, 1280.0, 5.5)])
    whisper_a = _apply_points(whisper_a, [(0.0, 0.0), (0.42, 0.85), (1.25, 0.55), (2.10, 0.0)])
    whisper_b = _apply_points(whisper_b, [(0.0, 0.0), (0.55, 0.72), (1.35, 0.45), (2.10, 0.0)])
    mix(out, whisper_a, gain=0.28, offset_sec=0.12)
    mix(out, whisper_b, gain=0.18, offset_sec=0.16)

    out = reverb_dark(out, room=0.78, wet=0.50)
    out = ps1_grit(out, bits=13, crush_mix=0.16)
    return normalize(out, peak=0.86)


def gen_pickup_common() -> list[float]:
    """13. Crisp PS1 RPG crystalline 2-note pickup chime (D5 -> A5)."""
    dur = 0.68
    out = make_buf(dur)
    for idx, (t0, f_hz, n_dur, amp) in enumerate(((0.00, 587.33, 0.42, 0.75), (0.075, 880.00, 0.56, 0.88))):
        mix(out, _crystal_chime(f_hz, n_dur, harp_blend=0.20, seed=1301 + idx), gain=amp, offset_sec=t0)

    out = reverb_dark(out, room=0.52, wet=0.28)
    out = ps1_grit(out, bits=13, crush_mix=0.15)
    return normalize(out, peak=0.86)


def gen_pickup_rare() -> list[float]:
    """14. Bright 3-note gothic harp/bell arpeggio (D5 -> F5 -> A5)."""
    dur = 1.20
    out = make_buf(dur)

    notes = ((0.00, 587.33, 0.62, 0.68), (0.082, 698.46, 0.72, 0.76), (0.164, 880.00, 0.96, 0.92))
    for idx, (t0, f_hz, n_dur, amp) in enumerate(notes):
        mix(out, _crystal_chime(f_hz, n_dur, harp_blend=0.68, seed=1401 + idx), gain=amp, offset_sec=t0)
        if idx == 2:
            mix(out, env_exp(osc_sine(0.82, f_hz * 2.0), attack=0.006, decay_rate=5.8), gain=0.22, offset_sec=t0)

    glow = _organ_chord([293.66, 440.0], 0.90, cutoff_hz=920.0, attack=0.10, release=0.52, chiff=False, seed=1405)
    mix(out, glow, gain=0.20, offset_sec=0.14)

    out = reverb_dark(out, room=0.64, wet=0.38)
    out = ps1_grit(out, bits=13, crush_mix=0.16)
    return normalize(out, peak=0.88)


def gen_pickup_legendary() -> list[float]:
    """15. Glorious 5-note cathedral bell & shimmering relic fanfare."""
    dur = 2.45
    out = make_buf(dur)

    motif = (
        (0.00, 587.33, 0.72, 0.56),
        (0.095, 698.46, 0.78, 0.62),
        (0.190, 880.00, 0.88, 0.70),
        (0.285, 1046.50, 0.98, 0.76),
        (0.395, 1174.66, 1.85, 0.94),
    )
    for idx, (t0, f_hz, n_dur, amp) in enumerate(motif):
        mix(out, _crystal_chime(f_hz, n_dur, harp_blend=0.55, seed=1501 + idx), gain=amp, offset_sec=t0)

    mix(out, _gothic_bell(293.66, 1.75, brightness=1.1, rust=0.15, clapper=True, seed=1510), gain=0.34, offset_sec=0.00)
    mix(out, _gothic_bell(587.33, 1.95, brightness=1.2, rust=0.10, clapper=True, seed=1511), gain=0.46, offset_sec=0.395)

    pad = _organ_chord(
        [146.83, 220.0, 293.66, 369.99, 440.0, 587.33],
        2.00,
        cutoff_hz=1550.0,
        attack=0.22,
        release=0.95,
        chiff=False,
        seed=1512,
    )
    mix(out, pad, gain=0.38, offset_sec=0.28)

    for idx, f_hz in enumerate((1760.0, 2349.32, 2959.96)):
        dust = env_exp(osc_sine(1.25, f_hz), attack=0.05, decay_rate=3.4)
        mix(out, dust, gain=0.11 - idx * 0.025, offset_sec=0.44 + idx * 0.07)

    out = reverb_dark(out, room=0.78, wet=0.48)
    out = ps1_grit(out, bits=13, crush_mix=0.16)
    return normalize(out, peak=0.90)


def gen_soul_absorb() -> list[float]:
    """16. Ethereal rising spectral wisp chime."""
    dur = 1.20
    out = make_buf(dur)

    # 1. Rising spectral wisp swirl
    swirl = _sweeping_bandpass(
        noise_pink(0.92, seed=1601),
        [(0.0, 420.0, 4.2), (0.55, 1380.0, 4.8), (1.0, 2250.0, 4.0)],
    )
    swirl = _apply_points(swirl, [(0.0, 0.0), (0.18, 0.72), (0.62, 0.90), (0.92, 0.0)])
    mix(out, swirl, gain=0.34, offset_sec=0.0)

    # 2. Ethereal rising dual spirit voice glide
    glide_a = _contour_osc(
        0.76,
        [(0.0, 329.63), (0.38, 587.33), (0.76, 880.0)],
        harmonics=((1.0, 0.90), (2.0, 0.14)),
        vib_hz=6.8,
        vib_depth=6.5,
    )
    glide_b = osc_tri(0.76, 332.0, 884.0)
    glide_a = _apply_points(glide_a, [(0.0, 0.0), (0.16, 0.85), (0.58, 0.65), (0.76, 0.0)])
    glide_b = _apply_points(glide_b, [(0.0, 0.0), (0.20, 0.45), (0.60, 0.32), (0.76, 0.0)])
    mix(out, glide_a, gain=0.44, offset_sec=0.03)
    mix(out, glide_b, gain=0.22, offset_sec=0.05)

    # 3. Ascending silver spirit chime glints
    for idx, (t0, f_hz) in enumerate(((0.14, 587.33), (0.28, 880.0), (0.42, 1174.66))):
        mix(out, _crystal_chime(f_hz, 0.68, harp_blend=0.25, seed=1610 + idx), gain=0.34 + idx * 0.06, offset_sec=t0)

    out = reverb_dark(out, room=0.72, wet=0.44)
    out = ps1_grit(out, bits=13, crush_mix=0.15)
    return normalize(out, peak=0.86)


def gen_level_up() -> list[float]:
    """17. Iconic deep gothic cathedral organ + bell ascension fanfare."""
    dur = 3.20
    out = make_buf(dur)

    # Phrase 1: Solemn D minor cathedral organ + bell
    mix(out, _organ_chord([73.42, 146.83, 174.61, 220.0, 293.66], 0.68, cutoff_hz=780.0, attack=0.06, release=0.24, seed=1701), gain=0.58, offset_sec=0.00)
    mix(out, _gothic_bell(293.66, 1.15, brightness=0.95, rust=0.20, clapper=True, seed=1702), gain=0.34, offset_sec=0.00)

    # Phrase 2: Ascending dark C/G passing cadence + bell
    mix(out, _organ_chord([65.41, 130.81, 196.0, 261.63, 329.63], 0.62, cutoff_hz=960.0, attack=0.05, release=0.22, seed=1703), gain=0.58, offset_sec=0.46)
    mix(out, _gothic_bell(329.63, 1.05, brightness=1.0, rust=0.18, clapper=True, seed=1704), gain=0.34, offset_sec=0.46)

    # Phrase 3: Monumental D open-fifth ascension organ + soaring twin bells
    mix(
        out,
        _organ_chord([73.42, 110.0, 146.83, 220.0, 293.66, 440.0, 587.33], 2.15, cutoff_hz=1420.0, attack=0.07, release=0.95, seed=1705),
        gain=0.72,
        offset_sec=0.92,
    )
    mix(out, _gothic_bell(587.33, 2.15, brightness=1.15, rust=0.12, clapper=True, seed=1706), gain=0.48, offset_sec=0.92)
    mix(out, _gothic_bell(880.0, 1.90, brightness=1.15, rust=0.10, clapper=True, seed=1707), gain=0.36, offset_sec=1.10)

    out = saturate(out, drive=1.15)
    out = reverb_dark(out, room=0.80, wet=0.48)
    out = ps1_grit(out, bits=13, crush_mix=0.18)
    return normalize(out, peak=0.90)
