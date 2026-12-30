"""Core pure-Python DSP buffer, envelope, oscillator, and noise primitives
for ELDERMIRE: NIGHT OF ASH (22050 Hz, 16-bit mono PCM WAV).
"""

from __future__ import annotations

import math
import os
import random

SAMPLE_RATE = 22050
OUT_DIR = os.path.normpath(
    os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "public", "sfx")
)

__all__ = [
    "SAMPLE_RATE",
    "OUT_DIR",
    "_num_samples",
    "make_buf",
    "mix",
    "normalize",
    "env_adsr",
    "env_exp",
    "_freq_sweep_params",
    "_poly_blep",
    "osc_sine",
    "osc_tri",
    "osc_saw",
    "osc_square",
    "osc_fm",
    "noise_white",
    "noise_pink",
    "noise_brown",
]


def _num_samples(duration_sec: float) -> int:
    if duration_sec <= 0.0:
        return 0
    return max(0, int(round(duration_sec * SAMPLE_RATE)))


def make_buf(duration_sec: float) -> list[float]:
    """Allocate a silent mono buffer of `duration_sec` seconds."""
    return [0.0] * _num_samples(duration_sec)


def mix(
    dst: list[float],
    src: list[float],
    gain: float = 1.0,
    offset_sec: float = 0.0,
) -> list[float]:
    """Mix `src * gain` into `dst` in-place at `offset_sec` and return `dst`."""
    if not dst or not src or gain == 0.0:
        return dst
    offset = int(round(offset_sec * SAMPLE_RATE))
    if offset >= 0:
        dst_i = offset
        src_i = 0
    else:
        dst_i = 0
        src_i = -offset
    dst_len = len(dst)
    src_len = len(src)
    if dst_i >= dst_len or src_i >= src_len:
        return dst
    count = min(dst_len - dst_i, src_len - src_i)
    if gain == 1.0:
        for k in range(count):
            dst[dst_i + k] += src[src_i + k]
    else:
        for k in range(count):
            dst[dst_i + k] += src[src_i + k] * gain
    return dst


def normalize(buf: list[float], peak: float = 0.88) -> list[float]:
    """Return a peak-normalized copy of `buf` scaled to `peak`."""
    if not buf:
        return []
    max_abs = max(abs(min(buf)), abs(max(buf)))
    if max_abs <= 1e-12 or peak <= 0.0:
        return [0.0] * len(buf)
    scale = peak / max_abs
    return [x * scale for x in buf]


def env_adsr(
    buf: list[float],
    attack: float,
    decay: float,
    sustain: float,
    release: float,
) -> list[float]:
    """Apply an ADSR amplitude envelope to `buf` and return a new buffer."""
    n = len(buf)
    if n == 0:
        return []
    a_len = max(0, int(round(attack * SAMPLE_RATE)))
    d_len = max(0, int(round(decay * SAMPLE_RATE)))
    r_len = max(0, int(round(release * SAMPLE_RATE)))
    sus = max(0.0, float(sustain))

    if a_len + r_len > n:
        if a_len > 0:
            scale = n / (a_len + r_len)
            a_len = int(a_len * scale)
            r_len = n - a_len
        else:
            r_len = n
    elif a_len + d_len + r_len < n and (attack + decay + release) * SAMPLE_RATE >= n - 0.5:
        if r_len > 0:
            r_len = n - a_len - d_len
        elif d_len > 0:
            d_len = n - a_len
        else:
            a_len = n

    rel_start = n - r_len

    # Envelope value right at the onset of the release segment
    if rel_start <= 0:
        rel_level = 1.0 if a_len == 0 else 0.0
    elif a_len > 0 and rel_start <= a_len:
        rel_level = rel_start / a_len
    elif d_len > 0 and rel_start < a_len + d_len:
        p = (rel_start - a_len) / d_len
        rel_level = sus + (1.0 - sus) * ((1.0 - p) ** 1.5)
    else:
        rel_level = sus

    out = [0.0] * n

    # Attack
    a_end = min(a_len, rel_start)
    if a_end > 0:
        inv_a = 1.0 / a_len
        for i in range(a_end):
            out[i] = buf[i] * (i * inv_a)

    # Decay
    d_end = min(a_len + d_len, rel_start)
    if d_end > a_end:
        inv_d = 1.0 / d_len
        delta = 1.0 - sus
        for i in range(a_end, d_end):
            p = (i - a_len) * inv_d
            g = sus + delta * ((1.0 - p) ** 1.5)
            out[i] = buf[i] * g

    # Sustain
    if rel_start > d_end:
        for i in range(d_end, rel_start):
            out[i] = buf[i] * sus

    # Release
    if r_len > 0:
        if r_len == 1:
            out[rel_start] = 0.0
        else:
            inv_r = 1.0 / (r_len - 1)
            for k in range(r_len):
                p = k * inv_r
                g = rel_level * ((1.0 - p) ** 1.5)
                out[rel_start + k] = buf[rel_start + k] * g

    return out


def env_exp(
    buf: list[float],
    attack: float = 0.004,
    decay_rate: float = 8.0,
) -> list[float]:
    """Apply a fast linear attack + exponential decay envelope (with clickless tail)."""
    n = len(buf)
    if n == 0:
        return []
    a_len = min(n, max(0, int(round(attack * SAMPLE_RATE))))
    k_decay = max(0.0, float(decay_rate))
    step = math.exp(-k_decay / SAMPLE_RATE)

    out = [0.0] * n
    if a_len > 0:
        inv_a = 1.0 / a_len
        for i in range(a_len):
            out[i] = buf[i] * (i * inv_a)

    g = 1.0
    for i in range(a_len, n):
        out[i] = buf[i] * g
        g *= step

    # Short 3ms anti-click tail taper when exponential hasn't fully decayed
    fade = min(66, n // 4)
    if fade > 1 and g > 1e-4:
        inv_f = 1.0 / (fade - 1)
        start = n - fade
        for k in range(fade):
            out[start + k] *= 1.0 - k * inv_f

    return out


def _freq_sweep_params(
    n: int,
    freq_start: float,
    freq_end: float | None,
) -> tuple[bool, bool, float]:
    """Return (is_constant, is_exp, step) for frequency sweeping across `n` samples."""
    if freq_end is None or freq_end == freq_start or n <= 1:
        return True, False, 0.0
    if freq_start > 0.0 and freq_end > 0.0:
        return False, True, (freq_end / freq_start) ** (1.0 / (n - 1))
    return False, False, (freq_end - freq_start) / (n - 1)


def _poly_blep(t: float, dt: float) -> float:
    """Polynomial band-limited step correction for aliasing-free saw/square edges."""
    if t < dt:
        x = t / dt
        return x + x - x * x - 1.0
    if t > 1.0 - dt:
        x = (t - 1.0) / dt
        return x * x + x + x + 1.0
    return 0.0


def osc_sine(
    duration: float,
    freq_start: float,
    freq_end: float | None = None,
    phase: float = 0.0,
) -> list[float]:
    """Generate a phase-accumulated sine oscillator with optional pitch sweep."""
    n = _num_samples(duration)
    if n == 0:
        return []
    sin = math.sin
    twopi_inv_sr = math.tau / SAMPLE_RATE
    ph = float(phase)
    out = [0.0] * n

    is_const, is_exp, step = _freq_sweep_params(n, freq_start, freq_end)
    if is_const:
        dph = freq_start * twopi_inv_sr
        for i in range(n):
            out[i] = sin(ph)
            ph += dph
    elif is_exp:
        f = float(freq_start)
        for i in range(n):
            out[i] = sin(ph)
            ph += f * twopi_inv_sr
            f *= step
    else:
        f = float(freq_start)
        for i in range(n):
            out[i] = sin(ph)
            ph += f * twopi_inv_sr
            f += step
    return out


def osc_tri(
    duration: float,
    freq_start: float,
    freq_end: float | None = None,
) -> list[float]:
    """Generate a triangle wave oscillator (zero-crossing start) with optional sweep."""
    n = _num_samples(duration)
    if n == 0:
        return []
    inv_sr = 1.0 / SAMPLE_RATE
    ph = 0.25  # starts at 0.0 rising toward +1.0
    out = [0.0] * n

    is_const, is_exp, step = _freq_sweep_params(n, freq_start, freq_end)
    if is_const:
        dt = freq_start * inv_sr
        for i in range(n):
            out[i] = 1.0 - 4.0 * abs(ph - 0.5)
            ph += dt
            if ph >= 1.0:
                ph -= int(ph)
            elif ph < 0.0:
                ph %= 1.0
    elif is_exp:
        f = float(freq_start)
        for i in range(n):
            out[i] = 1.0 - 4.0 * abs(ph - 0.5)
            ph += f * inv_sr
            if ph >= 1.0:
                ph -= int(ph)
            f *= step
    else:
        f = float(freq_start)
        for i in range(n):
            out[i] = 1.0 - 4.0 * abs(ph - 0.5)
            ph += f * inv_sr
            if ph >= 1.0:
                ph -= int(ph)
            elif ph < 0.0:
                ph %= 1.0
            f += step
    return out


def osc_saw(
    duration: float,
    freq_start: float,
    freq_end: float | None = None,
) -> list[float]:
    """Generate a PolyBLEP band-limited sawtooth oscillator with optional sweep."""
    n = _num_samples(duration)
    if n == 0:
        return []
    inv_sr = 1.0 / SAMPLE_RATE
    blep = _poly_blep
    ph = 0.0
    out = [0.0] * n

    is_const, is_exp, step = _freq_sweep_params(n, freq_start, freq_end)
    if is_const:
        dt = freq_start * inv_sr
        use_blep = 0.0 < dt < 0.5
        for i in range(n):
            v = 2.0 * ph - 1.0
            if use_blep:
                v -= blep(ph, dt)
            out[i] = v
            ph += dt
            if ph >= 1.0:
                ph -= int(ph)
            elif ph < 0.0:
                ph %= 1.0
    elif is_exp:
        f = float(freq_start)
        for i in range(n):
            dt = f * inv_sr
            v = 2.0 * ph - 1.0
            if 0.0 < dt < 0.5:
                v -= blep(ph, dt)
            out[i] = v
            ph += dt
            if ph >= 1.0:
                ph -= int(ph)
            f *= step
    else:
        f = float(freq_start)
        for i in range(n):
            dt = f * inv_sr
            v = 2.0 * ph - 1.0
            if 0.0 < dt < 0.5:
                v -= blep(ph, dt)
            out[i] = v
            ph += dt
            if ph >= 1.0:
                ph -= int(ph)
            elif ph < 0.0:
                ph %= 1.0
            f += step
    return out


def osc_square(
    duration: float,
    freq_start: float,
    freq_end: float | None = None,
    duty: float = 0.5,
) -> list[float]:
    """Generate a PolyBLEP band-limited pulse/square oscillator with optional sweep."""
    n = _num_samples(duration)
    if n == 0:
        return []
    inv_sr = 1.0 / SAMPLE_RATE
    blep = _poly_blep
    pw = max(0.01, min(0.99, float(duty)))
    ph = 0.0
    out = [0.0] * n

    is_const, is_exp, step = _freq_sweep_params(n, freq_start, freq_end)
    if is_const:
        dt = freq_start * inv_sr
        use_blep = 0.0 < dt < 0.5
        for i in range(n):
            v = 1.0 if ph < pw else -1.0
            if use_blep:
                v += blep(ph, dt)
                ph2 = ph - pw
                if ph2 < 0.0:
                    ph2 += 1.0
                v -= blep(ph2, dt)
            out[i] = v
            ph += dt
            if ph >= 1.0:
                ph -= int(ph)
            elif ph < 0.0:
                ph %= 1.0
    elif is_exp:
        f = float(freq_start)
        for i in range(n):
            dt = f * inv_sr
            v = 1.0 if ph < pw else -1.0
            if 0.0 < dt < 0.5:
                v += blep(ph, dt)
                ph2 = ph - pw
                if ph2 < 0.0:
                    ph2 += 1.0
                v -= blep(ph2, dt)
            out[i] = v
            ph += dt
            if ph >= 1.0:
                ph -= int(ph)
            f *= step
    else:
        f = float(freq_start)
        for i in range(n):
            dt = f * inv_sr
            v = 1.0 if ph < pw else -1.0
            if 0.0 < dt < 0.5:
                v += blep(ph, dt)
                ph2 = ph - pw
                if ph2 < 0.0:
                    ph2 += 1.0
                v -= blep(ph2, dt)
            out[i] = v
            ph += dt
            if ph >= 1.0:
                ph -= int(ph)
            elif ph < 0.0:
                ph %= 1.0
            f += step
    return out


def osc_fm(
    duration: float,
    carrier_hz: float,
    mod_hz: float,
    mod_index: float,
    carrier_end_hz: float | None = None,
) -> list[float]:
    """Generate a 2-operator phase-modulation FM oscillator."""
    n = _num_samples(duration)
    if n == 0:
        return []
    sin = math.sin
    twopi_inv_sr = math.tau / SAMPLE_RATE
    c_ph = 0.0
    m_ph = 0.0
    m_step = mod_hz * twopi_inv_sr
    idx = float(mod_index)
    out = [0.0] * n

    is_const, is_exp, step = _freq_sweep_params(n, carrier_hz, carrier_end_hz)
    if is_const:
        c_step = carrier_hz * twopi_inv_sr
        for i in range(n):
            out[i] = sin(c_ph + idx * sin(m_ph))
            c_ph += c_step
            m_ph += m_step
    elif is_exp:
        f = float(carrier_hz)
        for i in range(n):
            out[i] = sin(c_ph + idx * sin(m_ph))
            c_ph += f * twopi_inv_sr
            m_ph += m_step
            f *= step
    else:
        f = float(carrier_hz)
        for i in range(n):
            out[i] = sin(c_ph + idx * sin(m_ph))
            c_ph += f * twopi_inv_sr
            m_ph += m_step
            f += step
    return out


def noise_white(duration: float, seed: int = 1) -> list[float]:
    """Generate deterministic white noise in [-1.0, 1.0]."""
    n = _num_samples(duration)
    if n == 0:
        return []
    uniform = random.Random(seed).uniform
    return [uniform(-1.0, 1.0) for _ in range(n)]


def noise_pink(duration: float, seed: int = 1) -> list[float]:
    """Generate deterministic -3 dB/oct pink noise (Paul Kellet filter)."""
    n = _num_samples(duration)
    if n == 0:
        return []
    uniform = random.Random(seed).uniform
    b0 = b1 = b2 = b3 = b4 = b5 = b6 = 0.0

    # Warm up filter state so initial samples have full low-frequency energy
    for _ in range(32):
        w = uniform(-1.0, 1.0)
        b0 = 0.99886 * b0 + w * 0.0555179
        b1 = 0.99332 * b1 + w * 0.0750759
        b2 = 0.96900 * b2 + w * 0.1538520
        b3 = 0.86650 * b3 + w * 0.3104856
        b4 = 0.55000 * b4 + w * 0.5329522
        b5 = -0.7616 * b5 - w * 0.0168980
        b6 = w * 0.115926

    out = [0.0] * n
    for i in range(n):
        w = uniform(-1.0, 1.0)
        b0 = 0.99886 * b0 + w * 0.0555179
        b1 = 0.99332 * b1 + w * 0.0750759
        b2 = 0.96900 * b2 + w * 0.1538520
        b3 = 0.86650 * b3 + w * 0.3104856
        b4 = 0.55000 * b4 + w * 0.5329522
        b5 = -0.7616 * b5 - w * 0.0168980
        out[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11
        b6 = w * 0.115926
    return out


def noise_brown(duration: float, seed: int = 1) -> list[float]:
    """Generate deterministic -6 dB/oct brown (red) noise with DC leak."""
    n = _num_samples(duration)
    if n == 0:
        return []
    uniform = random.Random(seed).uniform
    y = 0.0

    for _ in range(64):
        y = (y + 0.05 * uniform(-1.0, 1.0)) * 0.995

    out = [0.0] * n
    for i in range(n):
        y = (y + 0.05 * uniform(-1.0, 1.0)) * 0.995
        out[i] = y
    return out
