"""Shared shaping & synthesis utilities for ELDERMIRE: NIGHT OF ASH foley SFX."""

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
    noise_white,
    normalize,
    osc_fm,
    osc_saw,
    osc_sine,
    osc_tri,
    ps1_grit,
    reverb_dark,
    saturate,
)


def _norm(buf: list[float], peak: float = 1.0) -> list[float]:
    """Peak-normalize a stem so filtered noise layers balance predictably against oscillators."""
    return normalize(buf, peak=peak)


def _fade_edges(
    buf: list[float],
    fade_in_sec: float = 0.002,
    fade_out_sec: float = 0.018,
) -> list[float]:
    """Apply smooth raised-cosine fades at buffer boundaries to prevent clicks."""
    n = len(buf)
    if n == 0:
        return []
    out = list(buf)
    fi = min(n // 2, max(0, int(round(fade_in_sec * SAMPLE_RATE))))
    fo = min(n - fi, max(0, int(round(fade_out_sec * SAMPLE_RATE))))
    for i in range(fi):
        w = 0.5 * (1.0 - math.cos(math.pi * i / fi))
        out[i] *= w
    for i in range(fo):
        idx = n - 1 - i
        w = 0.5 * (1.0 - math.cos(math.pi * i / fo))
        out[idx] *= w
    return out


def _fit_length(buf: list[float], duration_sec: float) -> list[float]:
    target = max(1, int(round(duration_sec * SAMPLE_RATE)))
    n = len(buf)
    if n == target:
        return buf
    if n > target:
        return buf[:target]
    return buf + [0.0] * (target - n)


def _swept_bandpass(
    buf: list[float],
    freq_start: float,
    freq_peak: float,
    freq_end: float,
    peak_pos: float = 0.28,
    q: float = 1.5,
) -> list[float]:
    """Time-varying 2x-oversampled Chamberlin SVF bandpass for whooshes & splashes."""
    n = len(buf)
    if n == 0:
        return []
    q_safe = max(0.72, min(8.5, q))
    damp = 1.0 / q_safe
    sr2 = SAMPLE_RATE * 2.0
    f_lo = 45.0
    f_hi = 6200.0

    f0 = max(f_lo, min(f_hi, freq_start))
    fp = max(f_lo, min(f_hi, freq_peak))
    f1 = max(f_lo, min(f_hi, freq_end))
    p_pos = max(0.05, min(0.95, peak_pos))

    low = 0.0
    band = 0.0
    prev_x = 0.0
    out = [0.0] * n
    denom = max(1, n - 1)

    for i, x in enumerate(buf):
        t = i / denom
        if t <= p_pos:
            u = t / p_pos
            freq = f0 * ((fp / f0) ** u)
        else:
            u = (t - p_pos) / (1.0 - p_pos)
            freq = fp * ((f1 / fp) ** u)
        f = 2.0 * math.sin(math.pi * freq / sr2)
        if f > 0.86:
            f = 0.86

        # 2x internal oversampling keeps SVF unconditionally stable up to 6.2 kHz
        mid_x = 0.5 * (prev_x + x)
        prev_x = x

        high = mid_x - low - damp * band
        band += f * high
        low += f * band

        high = x - low - damp * band
        band += f * high
        low += f * band

        if band > 4.0:
            band = 4.0
        elif band < -4.0:
            band = -4.0
        out[i] = band

    return out


def _env_bell(buf: list[float], peak_pos: float = 0.3, power: float = 1.6) -> list[float]:
    """Asymmetric smooth swell envelope (0 -> 1 at peak_pos -> 0)."""
    n = len(buf)
    if n == 0:
        return []
    p = max(0.04, min(0.92, peak_pos))
    denom = max(1, n - 1)
    out = [0.0] * n
    for i, s in enumerate(buf):
        t = i / denom
        if t <= p:
            w = math.sin(0.5 * math.pi * (t / p)) ** 1.15
        else:
            rem = (t - p) / (1.0 - p)
            w = math.cos(0.5 * math.pi * rem) ** power
        out[i] = s * w
    return out


def _make_gravel_grains(
    duration: float,
    count: int,
    seed: int,
    t_start: float,
    t_end: float,
    freq_lo: float = 1600.0,
    freq_hi: float = 4800.0,
    grain_dur: float = 0.015,
) -> list[float]:
    """Scatter crunchy mineral/gravel/leaf micro-impacts across a time window."""
    rng = random.Random(seed)
    buf = make_buf(duration)
    span = max(0.005, t_end - t_start)
    for idx in range(count):
        base_t = t_start + (idx / max(1, count)) * span
        jitter = rng.uniform(-0.25, 0.25) * (span / max(1, count))
        t0 = max(0.0, min(duration - grain_dur - 0.004, base_t + jitter))
        center = rng.uniform(freq_lo, freq_hi)
        q = rng.uniform(1.6, 3.4)
        g_seed = seed * 31 + idx * 17 + 3
        g = noise_white(grain_dur, seed=g_seed)
        g = _norm(biquad_bandpass(g, center_hz=center, q=q))
        g = env_exp(g, attack=0.001, decay_rate=rng.uniform(135.0, 225.0))
        amp = rng.uniform(0.55, 1.0) * (1.0 - 0.30 * (idx / max(1, count)))
        buf = mix(buf, g, gain=amp, offset_sec=t0)
    return _norm(buf)


def _make_plate_knock(
    duration: float,
    carrier_hz: float,
    mod_ratio: float = 2.27,
    seed: int = 1,
) -> list[float]:
    """Struck medieval iron plate clank (two-stage FM + steel contact transient)."""
    buf = make_buf(duration)

    # Stage 1: sharp high-index metallic impact bite
    bite_dur = min(duration, 0.055)
    bite = osc_fm(
        bite_dur,
        carrier_hz=carrier_hz,
        mod_hz=carrier_hz * mod_ratio,
        mod_index=2.9,
        carrier_end_hz=carrier_hz * 0.93,
    )
    bite = env_exp(bite, attack=0.001, decay_rate=46.0)
    buf = mix(buf, bite, gain=0.68)

    # Stage 2: resonant iron plate body ring
    ring = osc_fm(
        duration,
        carrier_hz=carrier_hz * 1.01,
        mod_hz=carrier_hz * (mod_ratio * 0.985),
        mod_index=1.05,
        carrier_end_hz=carrier_hz * 0.97,
    )
    ring = env_exp(ring, attack=0.002, decay_rate=18.0)
    buf = mix(buf, ring, gain=0.50)

    # Inharmonic upper steel mode
    mode = osc_tri(duration, carrier_hz * 1.63, carrier_hz * 1.59)
    mode = env_exp(mode, attack=0.0015, decay_rate=25.0)
    buf = mix(buf, mode, gain=0.28)

    # Crisp steel-on-steel contact click
    click_dur = min(duration, 0.022)
    click = noise_white(click_dur, seed=seed * 19 + 5)
    click = _norm(biquad_bandpass(click, center_hz=min(6200.0, carrier_hz * 3.4), q=2.4))
    click = env_exp(click, attack=0.0008, decay_rate=105.0)
    buf = mix(buf, click, gain=0.45)

    buf = biquad_highpass(buf, cutoff_hz=260.0, q=0.707)
    return _norm(buf)


def _make_chainmail_jangle(
    duration: float,
    count: int,
    seed: int,
    t_start: float,
    t_end: float,
    base_freq: float = 2400.0,
    spread: float = 2400.0,
    low_pass_hz: float | None = None,
) -> list[float]:
    """Cascading riveted chainmail ring rattle with staggered micro-clinks."""
    rng = random.Random(seed)
    buf = make_buf(duration)
    span = max(0.01, t_end - t_start)

    for idx in range(count):
        frac = idx / max(1, count)
        t0 = t_start + frac * span + rng.uniform(-0.004, 0.006)
        link_dur = min(0.062, max(0.026, duration - t0 - 0.006))
        if t0 < 0.0 or t0 + link_dur > duration:
            continue

        f0 = rng.uniform(base_freq, base_freq + spread)
        mod_r = rng.uniform(1.38, 1.72)

        ring = osc_fm(
            link_dur,
            carrier_hz=f0,
            mod_hz=min(7400.0, f0 * mod_r),
            mod_index=rng.uniform(1.4, 2.3),
            carrier_end_hz=f0 * rng.uniform(0.91, 0.98),
        )
        ring = env_exp(ring, attack=0.001, decay_rate=rng.uniform(50.0, 88.0))

        ping = osc_tri(link_dur, min(7200.0, f0 * 1.29), min(6800.0, f0 * 1.21))
        ping = env_exp(ping, attack=0.001, decay_rate=rng.uniform(68.0, 115.0))

        tick_dur = min(link_dur, 0.012)
        tick = noise_white(tick_dur, seed=seed * 41 + idx * 13 + 7)
        tick = _norm(biquad_bandpass(tick, center_hz=min(6800.0, f0 * 1.1), q=3.0))
        tick = env_exp(tick, attack=0.0006, decay_rate=175.0)

        clink = make_buf(link_dur)
        clink = mix(clink, ring, gain=0.72)
        clink = mix(clink, ping, gain=0.34)
        clink = mix(clink, tick, gain=0.40)

        amp = rng.uniform(0.65, 1.05) * (1.0 - 0.38 * frac)
        buf = mix(buf, _norm(clink), gain=amp, offset_sec=t0)

    buf = biquad_highpass(buf, cutoff_hz=1250.0, q=0.707)
    if low_pass_hz is not None:
        buf = biquad_lowpass(buf, cutoff_hz=low_pass_hz, q=0.707)
    return _norm(buf)


def _make_droplet_bloop(
    duration: float,
    f_start: float,
    f_end: float,
    seed: int = 1,
) -> list[float]:
    """Minnaert pitch-swept liquid bubble / droplet bloop."""
    buf = make_buf(duration)
    main = osc_sine(duration, f_start, f_end)
    over = osc_sine(duration, f_start * 1.98, f_end * 2.02)
    a = min(0.004, duration * 0.12)
    d = duration * 0.34
    r = duration * 0.44
    main = env_adsr(main, attack=a, decay=d, sustain=0.24, release=r)
    over = env_adsr(over, attack=a, decay=d * 0.7, sustain=0.10, release=r * 0.8)

    buf = mix(buf, main, gain=0.92)
    buf = mix(buf, over, gain=0.18)

    pop_dur = min(duration, 0.009)
    pop = noise_white(pop_dur, seed=seed * 23 + 11)
    pop = _norm(biquad_bandpass(pop, center_hz=min(6000.0, f_end * 1.35), q=3.4))
    pop = env_exp(pop, attack=0.0008, decay_rate=175.0)
    buf = mix(buf, pop, gain=0.28)
    return _norm(buf)


def _make_wood_creak(
    duration: float,
    f_start: float,
    f_end: float,
    formant_hz: float,
    seed: int = 1,
) -> list[float]:
    """Organic stick-slip wooden plank creak via detuned saws + woody formant."""
    saw_a = osc_saw(duration, f_start, f_end)
    saw_b = osc_saw(duration, f_start * 1.032, f_end * 0.978)
    raw = make_buf(duration)
    raw = mix(raw, saw_a, gain=0.58)
    raw = mix(raw, saw_b, gain=0.45)

    # Stick-slip wooden roughness modulation
    lfo = osc_tri(duration, 24.0 + (seed % 7) * 2.5, 14.0 + (seed % 5) * 2.0)
    mod = [s * (0.68 + 0.32 * lfo[i]) for i, s in enumerate(raw)]

    res_hi = _norm(biquad_bandpass(mod, center_hz=formant_hz, q=4.5))
    res_lo = _norm(biquad_bandpass(mod, center_hz=max(180.0, formant_hz * 0.56), q=3.2))
    out = make_buf(duration)
    out = mix(out, res_hi, gain=0.82)
    out = mix(out, res_lo, gain=0.48)

    a = min(0.020, duration * 0.22)
    d = duration * 0.28
    r = duration * 0.36
    out = env_adsr(out, attack=a, decay=d, sustain=0.52, release=r)
    return _norm(out)


def _finalize(
    buf: list[float],
    target_dur: float,
    *,
    drive: float = 1.65,
    bits: int = 12,
    crush_mix: float = 0.22,
    reverb_room: float = 0.36,
    reverb_wet: float = 0.12,
    peak: float = 0.88,
    fade_out: float = 0.022,
) -> list[float]:
    """Master foley strip: DC block -> pre-norm -> warm sat -> PS1 grit -> dark space -> clean fade."""
    out = _fit_length(buf, target_dur)
    out = biquad_highpass(out, cutoff_hz=30.0, q=0.707)
    out = normalize(out, peak=0.84)
    out = saturate(out, drive=drive)
    out = ps1_grit(out, bits=bits, crush_mix=crush_mix)
    if reverb_wet > 0.001:
        out = reverb_dark(out, room=reverb_room, wet=reverb_wet)
    out = _fit_length(out, target_dur)
    out = biquad_highpass(out, cutoff_hz=30.0, q=0.707)
    out = _fade_edges(out, fade_in_sec=0.002, fade_out_sec=fade_out)
    out = normalize(out, peak=peak)
    return out
