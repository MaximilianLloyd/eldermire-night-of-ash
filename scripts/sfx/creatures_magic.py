"""Enemy spell & projectile SFX generators (projectile_soul, projectile_venom,
projectile_impact) for ELDERMIRE: NIGHT OF ASH.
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
    _hp,
    _karplus,
    _lp,
    _mix,
    _new_buf,
    _osc,
    _osc_fm,
    _reverb,
    _sat,
    _svf_sweep,
    _swept_fm,
    _swept_sine,
)
from dsp import noise_pink, noise_white, osc_square  # noqa: E402


def gen_projectile_soul() -> list[float]:
    """13. Eerie whistling spectral bolt cast (0.74s)."""
    body_dur = 0.58
    out = _new_buf(body_dur)

    # Sharp arcane release pluck / snap
    pluck = _karplus(1174.66, 0.16, decay=0.985, seed=1301)
    pluck = _bp(pluck, 1900.0, 2.0)
    pluck = _env_exp(pluck, attack=0.002, decay_rate=18.0)
    out = _mix(out, pluck, 0.52, 0.0)

    # Haunting hollow spectral whistle gliding downward with phantom flutter
    whistle = _swept_sine(
        body_dur,
        freq_pts=[(0.0, 1420.0), (0.16, 1080.0), (0.50, 740.0), (1.0, 490.0)],
        amp_pts=[(0.0, 0.0), (0.05, 1.0), (0.45, 0.72), (0.85, 0.25), (1.0, 0.0)],
        vib_hz=9.8,
        vib_depth=0.042,
    )
    # Ghostly fifth / eerie upper shimmer harmonic
    overtone = _swept_sine(
        0.46,
        freq_pts=[(0.0, 2130.0), (0.22, 1620.0), (0.65, 1110.0), (1.0, 740.0)],
        amp_pts=[(0.0, 0.0), (0.06, 0.78), (0.50, 0.42), (1.0, 0.0)],
        vib_hz=11.4,
        vib_depth=0.048,
        phase0=1.1,
    )
    # Hollow spectral sub-whistle
    sub_soul = _swept_sine(
        0.52,
        freq_pts=[(0.0, 460.0), (0.35, 340.0), (1.0, 220.0)],
        amp_pts=[(0.0, 0.0), (0.08, 0.70), (0.65, 0.32), (1.0, 0.0)],
        vib_hz=7.5,
        vib_depth=0.028,
    )
    out = _mix(out, whistle, 0.74, 0.008)
    out = _mix(out, overtone, 0.34, 0.01)
    out = _mix(out, sub_soul, 0.32, 0.02)

    # High-Q whistling wind-bolt whoosh
    whoosh = _svf_sweep(
        noise_pink(body_dur, seed=1302),
        [(0.0, 2750.0), (0.22, 1520.0), (0.62, 860.0), (1.0, 520.0)],
        q=4.8,
        mode="bp",
    )
    whoosh = _apply_curve_env(
        whoosh, [(0.0, 0.0), (0.07, 0.95), (0.38, 0.70), (0.82, 0.25), (1.0, 0.0)]
    )
    out = _mix(out, whoosh, 0.56, 0.0)

    out = _reverb(out, wet=0.34, decay=0.48, pad_tail_sec=0.16)
    return _declick_and_finish(out, hp_hz=90.0, grit_wet=0.18, fade_out_ms=36.0, max_duration=0.76)


def gen_projectile_venom() -> list[float]:
    """14. Wet splattering acid glob launch (0.58s)."""
    dur = 0.58
    out = _new_buf(dur)
    rng = random.Random(1401)

    # Viscous squelchy launch pop (thick glob expelled under pressure)
    gloop = _swept_sine(
        0.19,
        freq_pts=[(0.0, 125.0), (0.26, 465.0), (0.62, 260.0), (1.0, 150.0)],
        amp_pts=[(0.0, 0.0), (0.08, 1.0), (0.48, 0.65), (1.0, 0.0)],
    )
    gloop = _sat(gloop, 1.8)
    out = _mix(out, gloop, 0.78, 0.0)

    squelch = _svf_sweep(
        noise_pink(0.28, seed=1402),
        [(0.0, 360.0), (0.22, 1620.0), (0.60, 880.0), (1.0, 460.0)],
        q=3.4,
        mode="bp",
    )
    squelch = _env_exp(squelch, attack=0.006, decay_rate=11.0)
    out = _mix(out, squelch, 0.72, 0.005)

    # Wet splattering droplet burst
    for idx in range(13):
        t = rng.uniform(0.025, 0.42)
        f0 = rng.uniform(220.0, 560.0)
        f1 = f0 * rng.uniform(2.1, 3.2)
        bdur = rng.uniform(0.020, 0.044)
        bub = _bubble_pop(f0, f1, bdur, amp=1.0)
        fade = max(0.25, 1.0 - 0.7 * (t / 0.45))
        out = _mix(out, bub, rng.uniform(0.24, 0.46) * fade, t)

    # Caustic acid hiss & chemical sizzle trail
    fizz_dur = 0.46
    fizz = list(noise_white(fizz_dur, seed=1403))
    mod = _osc(osc_square, 29.0, fizz_dur)
    fizz = [fizz[i] * (0.72 + 0.28 * mod[i]) for i in range(min(len(fizz), len(mod)))]
    fizz = _hp(fizz, 2150.0, 0.9)
    fizz = _apply_curve_env(
        fizz, [(0.0, 0.0), (0.08, 0.92), (0.45, 0.62), (0.85, 0.22), (1.0, 0.0)]
    )
    out = _mix(out, fizz, 0.48, 0.05)

    out = _reverb(out, wet=0.14, decay=0.26)
    return _declick_and_finish(out, hp_hz=45.0, grit_wet=0.22, fade_out_ms=24.0)


def gen_projectile_impact() -> list[float]:
    """15. Crackling arcane/toxic burst on impact (0.68s)."""
    body_dur = 0.56
    out = _new_buf(body_dur)
    rng = random.Random(1501)

    # Punchy impact burst pop & low thump
    thump = _swept_sine(
        0.16,
        freq_pts=[(0.0, 225.0), (0.24, 88.0), (0.65, 52.0), (1.0, 38.0)],
        amp_pts=[(0.0, 0.0), (0.03, 1.0), (0.35, 0.55), (1.0, 0.0)],
    )
    burst = _lp(noise_pink(0.18, seed=1502), 1650.0, 0.9)
    burst = _sat(burst, 2.3)
    burst = _env_exp(burst, attack=0.002, decay_rate=22.0)
    out = _mix(out, thump, 0.85, 0.0)
    out = _mix(out, burst, 0.78, 0.0)

    # Arcane crystalline-electric FM shatter core
    shard_core = _swept_fm(
        0.26,
        carrier_pts=[(0.0, 1080.0), (0.25, 680.0), (1.0, 360.0)],
        mod_ratio=2.718,
        index_pts=[(0.0, 5.4), (0.35, 2.8), (1.0, 0.6)],
        amp_pts=[(0.0, 0.0), (0.03, 1.0), (0.40, 0.45), (1.0, 0.0)],
    )
    shard_core = _hp(shard_core, 320.0, 0.8)
    out = _mix(out, shard_core, 0.54, 0.002)

    # Rapid crackling arcane sparks & static zaps
    for idx in range(18):
        t = (idx / 18.0) ** 1.35 * 0.46 + rng.uniform(0.0, 0.015)
        zap_dur = rng.uniform(0.012, 0.032)
        if idx % 2 == 0:
            zap = _hp(noise_white(zap_dur, seed=1510 + idx), rng.uniform(2200.0, 4200.0), 1.4)
            zap = _env_exp(zap, attack=0.001, decay_rate=rng.uniform(120.0, 220.0))
        else:
            f = rng.uniform(1700.0, 4400.0)
            zap = _osc_fm(f, f * 1.73, 3.2, zap_dur)
            zap = _env_exp(zap, attack=0.001, decay_rate=rng.uniform(90.0, 175.0))
        fade = max(0.18, 1.0 - 0.78 * (t / 0.50))
        out = _mix(out, zap, rng.uniform(0.24, 0.52) * fade, t)

    # Toxic/arcane sizzling tail with tiny acid crackle bubbles
    sizzle = _svf_sweep(
        noise_white(0.48, seed=1540),
        [(0.0, 3900.0), (0.35, 2250.0), (1.0, 1250.0)],
        q=1.8,
        mode="bp",
    )
    sizzle = _env_exp(sizzle, attack=0.005, decay_rate=7.5)
    out = _mix(out, sizzle, 0.48, 0.025)

    for idx in range(7):
        t = rng.uniform(0.05, 0.42)
        f0 = rng.uniform(420.0, 760.0)
        bub = _bubble_pop(f0, f0 * 2.3, 0.022, amp=1.0)
        out = _mix(out, bub, rng.uniform(0.14, 0.28), t)

    out = _reverb(out, wet=0.26, decay=0.40, pad_tail_sec=0.12)
    return _declick_and_finish(out, hp_hz=34.0, grit_wet=0.24, fade_out_ms=32.0, max_duration=0.70)
