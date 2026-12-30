"""DSP filters, saturation, PS1 grit, dark reverb, Karplus-Strong resonator,
seamless loop crossfader, and WAV writer for ELDERMIRE: NIGHT OF ASH.
"""

from __future__ import annotations

import math
import os
import random
import struct
import sys
import wave

_HERE = os.path.dirname(os.path.abspath(__file__))
if _HERE not in sys.path:
    sys.path.insert(0, _HERE)

from dsp_core import OUT_DIR, SAMPLE_RATE, _num_samples, normalize  # noqa: E402

__all__ = [
    "_biquad_process",
    "biquad_lowpass",
    "biquad_highpass",
    "biquad_bandpass",
    "saturate",
    "ps1_grit",
    "reverb_dark",
    "karplus_strong",
    "make_seamless_loop",
    "write_wav",
]


def _biquad_process(
    buf: list[float],
    b0: float,
    b1: float,
    b2: float,
    a1: float,
    a2: float,
) -> list[float]:
    """Transposed Direct Form II biquad filter pass."""
    n = len(buf)
    if n == 0:
        return []
    out = [0.0] * n
    z1 = 0.0
    z2 = 0.0
    for i in range(n):
        x = buf[i]
        y = b0 * x + z1
        z1 = b1 * x - a1 * y + z2
        z2 = b2 * x - a2 * y
        out[i] = y
    return out


def biquad_lowpass(
    buf: list[float],
    cutoff_hz: float,
    q: float = 0.707,
) -> list[float]:
    """2nd-order RBJ biquad low-pass filter."""
    if not buf:
        return []
    fc = max(5.0, min(float(cutoff_hz), SAMPLE_RATE * 0.48))
    qv = max(0.05, float(q))
    w0 = math.tau * fc / SAMPLE_RATE
    cos_w0 = math.cos(w0)
    alpha = math.sin(w0) / (2.0 * qv)
    inv_a0 = 1.0 / (1.0 + alpha)

    b1 = (1.0 - cos_w0) * inv_a0
    b0 = 0.5 * b1
    a1 = (-2.0 * cos_w0) * inv_a0
    a2 = (1.0 - alpha) * inv_a0
    return _biquad_process(buf, b0, b1, b0, a1, a2)


def biquad_highpass(
    buf: list[float],
    cutoff_hz: float,
    q: float = 0.707,
) -> list[float]:
    """2nd-order RBJ biquad high-pass filter."""
    if not buf:
        return []
    fc = max(5.0, min(float(cutoff_hz), SAMPLE_RATE * 0.48))
    qv = max(0.05, float(q))
    w0 = math.tau * fc / SAMPLE_RATE
    cos_w0 = math.cos(w0)
    alpha = math.sin(w0) / (2.0 * qv)
    inv_a0 = 1.0 / (1.0 + alpha)

    b0 = 0.5 * (1.0 + cos_w0) * inv_a0
    b1 = -(1.0 + cos_w0) * inv_a0
    a1 = (-2.0 * cos_w0) * inv_a0
    a2 = (1.0 - alpha) * inv_a0
    return _biquad_process(buf, b0, b1, b0, a1, a2)


def biquad_bandpass(
    buf: list[float],
    center_hz: float,
    q: float = 1.5,
) -> list[float]:
    """2nd-order RBJ biquad band-pass filter (constant 0 dB peak gain)."""
    if not buf:
        return []
    fc = max(5.0, min(float(center_hz), SAMPLE_RATE * 0.48))
    qv = max(0.05, float(q))
    w0 = math.tau * fc / SAMPLE_RATE
    cos_w0 = math.cos(w0)
    alpha = math.sin(w0) / (2.0 * qv)
    inv_a0 = 1.0 / (1.0 + alpha)

    b0 = alpha * inv_a0
    a1 = (-2.0 * cos_w0) * inv_a0
    a2 = (1.0 - alpha) * inv_a0
    return _biquad_process(buf, b0, 0.0, -b0, a1, a2)


def saturate(buf: list[float], drive: float = 2.0) -> list[float]:
    """Soft tanh analog saturation with unity-compensated gain."""
    if not buf:
        return []
    d = float(drive)
    if d <= 1e-6:
        return list(buf)
    tanh = math.tanh
    inv_norm = 1.0 / tanh(d)
    return [tanh(x * d) * inv_norm for x in buf]


def ps1_grit(
    buf: list[float],
    bits: int = 12,
    crush_mix: float = 0.25,
) -> list[float]:
    """Subtle PS1 SPU quantization & Gaussian-interpolator character without harsh aliasing."""
    n = len(buf)
    if n == 0:
        return []
    wet = max(0.0, min(1.0, float(crush_mix)))
    if wet == 0.0:
        return list(buf)

    b = max(4, min(16, int(bits)))
    levels = float(1 << (b - 1))
    inv_levels = 1.0 / levels
    dither_amp = 0.25 * inv_levels

    # Subtle deterministic TPDF-like micro-dither prevents dead-zone buzz on quiet tails
    rng = random.Random(0x505331)
    uniform = rng.uniform

    crushed = [0.0] * n
    prev_q = 0.0
    for i in range(n):
        x = buf[i]
        d = (uniform(-1.0, 1.0) + uniform(-1.0, 1.0)) * dither_amp
        q = round((x + d) * levels) * inv_levels
        # Subtle PS1 SPU clock texture on odd samples
        if i & 1:
            q = 0.72 * q + 0.28 * prev_q
        prev_q = q
        crushed[i] = q

    # Gentle PS1 SPU Gaussian-style rolloff removes harsh quantization aliasing
    crushed = biquad_lowpass(crushed, 7200.0, q=0.65)

    dry = 1.0 - wet
    return [buf[i] * dry + crushed[i] * wet for i in range(n)]


def reverb_dark(
    buf: list[float],
    room: float = 0.55,
    wet: float = 0.28,
) -> list[float]:
    """Dark gothic stone/forest Schroeder reverb (4 damped combs + 2 allpasses)."""
    n = len(buf)
    if n == 0:
        return []
    w = max(0.0, min(1.0, float(wet)))
    if w == 0.0:
        return list(buf)

    r = max(0.0, min(0.98, float(room)))
    fb = 0.50 + 0.44 * r  # strictly < 0.94 -> guaranteed stable
    damp = 0.45           # dark stone/forest high-frequency absorption
    one_m_damp = 1.0 - damp

    # 4 mutually prime comb delays tuned for 22050 Hz (~30-40 ms)
    comb_delays = (659, 733, 811, 887)
    wet_buf = [0.0] * n

    for delay in comb_delays:
        c_buf = [0.0] * delay
        idx = 0
        lp = 0.0
        for i in range(n):
            delayed = c_buf[idx]
            lp = delayed * one_m_damp + lp * damp
            c_buf[idx] = buf[i] + lp * fb
            wet_buf[i] += delayed
            idx += 1
            if idx == delay:
                idx = 0

    # 2 series Schroeder allpass diffusers (~5.1 ms, ~11.4 ms)
    ap_g = 0.5
    for delay in (113, 251):
        a_buf = [0.0] * delay
        idx = 0
        for i in range(n):
            d = a_buf[idx]
            v = wet_buf[i] + ap_g * d
            a_buf[idx] = v
            wet_buf[i] = d - ap_g * v
            idx += 1
            if idx == delay:
                idx = 0

    # Normalize 4-comb sum, apply gentle DC/mud block, and blend dry + wet
    dry = 1.0 - w
    wet_scale = 0.30 * w
    out = [0.0] * n
    prev_x = 0.0
    prev_y = 0.0
    for i in range(n):
        wx = wet_buf[i]
        wy = wx - prev_x + 0.985 * prev_y
        prev_x = wx
        prev_y = wy
        out[i] = buf[i] * dry + wy * wet_scale

    return out


def karplus_strong(
    duration: float,
    freq_hz: float,
    damping: float = 0.992,
    seed: int = 1,
) -> list[float]:
    """Karplus-Strong plucked/metallic resonator with fractional-delay allpass tuning."""
    n = _num_samples(duration)
    if n == 0:
        return []
    f = max(20.0, min(float(freq_hz), SAMPLE_RATE * 0.45))
    damp = max(0.0, min(0.9999, float(damping)))

    # Exact total loop delay = d_int + frac (allpass) + 0.5 (2-point average)
    target_delay = max(2.5, (SAMPLE_RATE / f) - 0.5)
    d_int = max(2, int(target_delay - 0.5))
    frac = target_delay - d_int  # in [0.5, 1.5)
    ap_c = (1.0 - frac) / (1.0 + frac)

    uniform = random.Random(seed).uniform
    ring = [uniform(-1.0, 1.0) for _ in range(d_int)]
    mean = sum(ring) / d_int
    for k in range(d_int):
        ring[k] -= mean

    out = [0.0] * n
    idx = 0
    prev_s = ring[d_int - 1]
    ap_x1 = 0.0
    ap_y1 = 0.0

    for i in range(n):
        s = ring[idx]
        out[i] = s
        avg = 0.5 * (s + prev_s) * damp
        prev_s = s
        ap_y = ap_c * avg + ap_x1 - ap_c * ap_y1
        ap_x1 = avg
        ap_y1 = ap_y
        ring[idx] = ap_y
        idx += 1
        if idx == d_int:
            idx = 0

    fade = min(44, n // 8)
    if fade > 1:
        inv_f = 1.0 / (fade - 1)
        start = n - fade
        for k in range(fade):
            out[start + k] *= 1.0 - k * inv_f

    return out


def make_seamless_loop(
    buf: list[float],
    crossfade_sec: float = 0.35,
) -> list[float]:
    """Create a click-free loop via equal-power (sin/cos) overlap crossfade."""
    n = len(buf)
    if n < 4:
        return list(buf)
    xf = int(round(crossfade_sec * SAMPLE_RATE))
    if xf <= 0:
        return list(buf)
    xf = min(xf, n // 2)
    out_len = n - xf
    if out_len <= 0:
        return list(buf)

    sin = math.sin
    cos = math.cos
    half_pi_inv_xf = (0.5 * math.pi) / xf

    out = [0.0] * out_len
    for i in range(xf):
        theta = i * half_pi_inv_xf
        out[i] = buf[i] * sin(theta) + buf[out_len + i] * cos(theta)
    out[xf:] = buf[xf:out_len]
    return out


def write_wav(filename: str, buf: list[float], peak: float = 0.88) -> str:
    """Normalize (when `peak > 0`), clamp to 16-bit mono PCM, and write to OUT_DIR."""
    os.makedirs(OUT_DIR, exist_ok=True)
    full_path = os.path.join(OUT_DIR, filename)
    parent = os.path.dirname(full_path)
    if parent:
        os.makedirs(parent, exist_ok=True)

    data = normalize(buf, peak) if (peak is not None and peak > 0.0) else buf
    scale = 32767.0
    pcm = [
        32767 if x >= 1.0 else (-32767 if x <= -1.0 else int(round(x * scale)))
        for x in data
    ]
    raw = struct.pack(f"<{len(pcm)}h", *pcm)

    with wave.open(full_path, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(SAMPLE_RATE)
        wf.writeframes(raw)

    return full_path
