"""Shared dynamic sweep, envelope, FM, and mastering helpers for combat SFX."""

from __future__ import annotations

import math
import os
import random
import sys

_THIS_DIR = os.path.dirname(os.path.abspath(__file__))
if _THIS_DIR not in sys.path:
    sys.path.insert(0, _THIS_DIR)

from dsp import (  # noqa: E402
    SAMPLE_RATE,
    env_exp,
    make_buf,
    mix,
    normalize,
    osc_saw,
    osc_sine,
    osc_square,
    osc_tri,
    ps1_grit,
    reverb_dark,
    saturate,
    write_wav,
)

TWO_PI = math.tau
NYQUIST_SAFE = SAMPLE_RATE * 0.44


def _clamp_freq(freq: float) -> float:
    return max(24.0, min(NYQUIST_SAFE, float(freq)))


def _dc_block(buf: list[float]) -> list[float]:
    n = len(buf)
    if n == 0:
        return []
    out = [0.0] * n
    x_prev = 0.0
    y_prev = 0.0
    for i, x in enumerate(buf):
        y = x - x_prev + 0.994 * y_prev
        out[i] = y
        x_prev = x
        y_prev = y
    return out


def _finish(
    buf: list[float],
    filename: str,
    *,
    sat_drive: float = 1.6,
    grit_bits: int = 12,
    grit_mix: float = 0.22,
    rev_room: float = 0.36,
    rev_wet: float = 0.18,
    peak: float = 0.90,
    fade_out_sec: float = 0.006,
) -> str:
    """Consistent PS1/PS2 mastering stage: gain-stage -> saturate -> grit -> dark reverb -> clean tail."""
    sig = _dc_block(buf)
    sig = normalize(sig, 0.92)
    if sat_drive > 1.0:
        sig = saturate(sig, drive=sat_drive)
    if grit_mix > 0.0:
        sig = ps1_grit(sig, bits=grit_bits, crush_mix=grit_mix)
    if rev_wet > 0.0:
        sig = reverb_dark(sig, room=rev_room, wet=rev_wet)
    sig = _dc_block(sig)

    n = len(sig)
    fade_n = min(n, max(1, int(fade_out_sec * SAMPLE_RATE)))
    start = n - fade_n
    for i in range(fade_n):
        t = 1.0 - (i / fade_n)
        sig[start + i] *= t * t

    return write_wav(filename, sig, peak=peak)


def _interp_freq(
    t_norm: float,
    f0: float,
    f1: float,
    f_mid: float | None = None,
    mid_pos: float = 0.35,
) -> float:
    t = max(0.0, min(1.0, t_norm))
    if f_mid is not None:
        mp = max(0.02, min(0.98, mid_pos))
        if t <= mp:
            u = t / mp
            a, b = f0, f_mid
        else:
            u = (t - mp) / (1.0 - mp)
            a, b = f_mid, f1
    else:
        u = t
        a, b = f0, f1

    if a > 0.0 and b > 0.0:
        return a * ((b / a) ** u)
    return a + (b - a) * u


def _arc_osc(
    duration: float,
    f0: float,
    f_mid: float,
    f1: float,
    mid_pos: float = 0.30,
    shape: str = "sine",
) -> list[float]:
    """3-point pitch-arc oscillator (ideal for accelerating->decelerating weapon swings)."""
    n = max(1, int(round(duration * SAMPLE_RATE)))
    out = [0.0] * n
    ph = 0.0
    inv_sr = 1.0 / SAMPLE_RATE
    denom = max(1, n - 1)
    sin = math.sin

    for i in range(n):
        freq = _clamp_freq(_interp_freq(i / denom, f0, f1, f_mid, mid_pos))
        if shape == "sine":
            out[i] = sin(ph)
        elif shape == "tri":
            cyc = (ph / TWO_PI) % 1.0
            out[i] = 4.0 * abs(cyc - 0.5) - 1.0
        elif shape == "saw":
            cyc = (ph / TWO_PI) % 1.0
            out[i] = 2.0 * cyc - 1.0
        else:
            out[i] = 1.0 if sin(ph) >= 0.0 else -1.0
        ph += TWO_PI * freq * inv_sr
        if ph >= TWO_PI:
            ph -= TWO_PI * int(ph / TWO_PI)
    return out


def _fm_decay(
    duration: float,
    fc0: float,
    fc1: float,
    fm0: float,
    fm1: float,
    idx0: float,
    idx1: float,
    idx_decay: float = 6.0,
) -> list[float]:
    """Dynamic FM metal generator whose modulation index decays from harsh clash to clear ring."""
    n = max(1, int(round(duration * SAMPLE_RATE)))
    out = [0.0] * n
    ph_c = 0.0
    ph_m = 0.0
    inv_sr = 1.0 / SAMPLE_RATE
    denom = max(1, n - 1)
    sin = math.sin
    exp = math.exp

    for i in range(n):
        u = i / denom
        t = i * inv_sr
        fc = _clamp_freq(_interp_freq(u, fc0, fc1))
        fm = _clamp_freq(_interp_freq(u, fm0, fm1))
        idx = idx1 + (idx0 - idx1) * exp(-idx_decay * t)
        out[i] = sin(ph_c + idx * sin(ph_m))
        ph_c += TWO_PI * fc * inv_sr
        ph_m += TWO_PI * fm * inv_sr
    return out


def _sweep_bp(
    src: list[float],
    f0: float,
    f1: float,
    q: float = 2.0,
    f_mid: float | None = None,
    mid_pos: float = 0.35,
    block: int = 32,
) -> list[float]:
    """Zipper-free time-varying RBJ bandpass filter (constant 0 dB peak gain)."""
    n = len(src)
    if n == 0:
        return []
    out = [0.0] * n
    z1 = 0.0
    z2 = 0.0
    b0 = a1 = a2 = 0.0
    denom = max(1, n - 1)
    q_safe = max(0.35, float(q))
    sin = math.sin
    cos = math.cos

    for i in range(n):
        if i % block == 0:
            freq = _clamp_freq(_interp_freq(i / denom, f0, f1, f_mid, mid_pos))
            w0 = TWO_PI * freq / SAMPLE_RATE
            cos_w = cos(w0)
            alpha = sin(w0) / (2.0 * q_safe)
            inv_a0 = 1.0 / (1.0 + alpha)
            b0 = alpha * inv_a0
            a1 = (-2.0 * cos_w) * inv_a0
            a2 = (1.0 - alpha) * inv_a0
        x = src[i]
        y = b0 * x + z1
        z1 = -a1 * y + z2
        z2 = -b0 * x - a2 * y
        out[i] = y
    return out


def _sweep_lp(
    src: list[float],
    f0: float,
    f1: float,
    q: float = 0.707,
    block: int = 32,
) -> list[float]:
    """Time-varying RBJ low-pass filter."""
    n = len(src)
    if n == 0:
        return []
    out = [0.0] * n
    z1 = 0.0
    z2 = 0.0
    b0 = b1 = a1 = a2 = 0.0
    denom = max(1, n - 1)
    q_safe = max(0.4, float(q))
    sin = math.sin
    cos = math.cos

    for i in range(n):
        if i % block == 0:
            freq = _clamp_freq(_interp_freq(i / denom, f0, f1))
            w0 = TWO_PI * freq / SAMPLE_RATE
            cos_w = cos(w0)
            alpha = sin(w0) / (2.0 * q_safe)
            inv_a0 = 1.0 / (1.0 + alpha)
            b1 = (1.0 - cos_w) * inv_a0
            b0 = 0.5 * b1
            a1 = (-2.0 * cos_w) * inv_a0
            a2 = (1.0 - alpha) * inv_a0
        x = src[i]
        y = b0 * x + z1
        z1 = b1 * x - a1 * y + z2
        z2 = b0 * x - a2 * y
        out[i] = y
    return out


def _whoosh_env(
    buf: list[float],
    peak_pos: float = 0.28,
    rise_pow: float = 1.4,
    fall_pow: float = 2.1,
) -> list[float]:
    """Smooth asymmetric aerodynamic whoosh envelope."""
    n = len(buf)
    if n == 0:
        return []
    out = [0.0] * n
    pk = max(0.02, min(0.95, peak_pos))
    denom = max(1, n - 1)
    for i, x in enumerate(buf):
        u = i / denom
        if u <= pk:
            g = (u / pk) ** rise_pow
        else:
            g = ((1.0 - u) / (1.0 - pk)) ** fall_pow
        out[i] = x * g
    return out


def _tremolo_grit(
    buf: list[float],
    rate_hz: float = 64.0,
    depth: float = 0.52,
    seed: int = 1,
) -> list[float]:
    """Adds rapid irregular tearing/flutter grit for visceral flesh impacts."""
    rng = random.Random(seed)
    n = len(buf)
    out = [0.0] * n
    ph = 0.0
    inv_sr = 1.0 / SAMPLE_RATE
    jitter = 0.0
    sin = math.sin
    for i, x in enumerate(buf):
        if i % 56 == 0:
            jitter = rng.uniform(-0.35, 0.35)
        mod = 1.0 - depth * 0.5 * (1.0 + sin(ph) + jitter)
        out[i] = x * max(0.18, mod)
        ph += TWO_PI * rate_hz * inv_sr
    return out


def _norm_layer(buf: list[float], peak: float = 1.0) -> list[float]:
    """Normalize an individual synthesis layer so filtered noise layers match oscillator headroom."""
    return normalize(buf, peak)


def _bell_stack(
    duration: float,
    partials: list[tuple[float, float, float, str]],
    attack: float = 0.003,
) -> list[float]:
    """Additive pitched partial stack using dsp oscillators + exponential decay."""
    out = make_buf(duration)
    for freq, gain, decay_rate, shape in partials:
        f = _clamp_freq(freq)
        if shape == "tri":
            raw = osc_tri(duration, f)
        elif shape == "saw":
            raw = osc_saw(duration, f)
        elif shape == "square":
            raw = osc_square(duration, f)
        else:
            raw = osc_sine(duration, f)
        mix(out, env_exp(raw, attack=attack, decay_rate=decay_rate), gain=gain)
    return out
