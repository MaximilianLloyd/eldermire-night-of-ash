"""Shared synthesis building blocks for ELDERMIRE: NIGHT OF ASH
world ambience, wildlife, interactables, and gothic UI SFX.
"""

from __future__ import annotations

import math
import os
import sys
from typing import Sequence

_HERE = os.path.dirname(os.path.abspath(__file__))
if _HERE not in sys.path:
    sys.path.insert(0, _HERE)

from dsp import (  # noqa: E402
    SAMPLE_RATE,
    biquad_bandpass,
    biquad_lowpass,
    env_adsr,
    env_exp,
    karplus_strong,
    make_buf,
    mix,
    noise_pink,
    noise_white,
    osc_fm,
    osc_saw,
    osc_sine,
    osc_tri,
    saturate,
)

TAU = math.tau
NYQUIST_SAFE = SAMPLE_RATE * 0.43


def _apply_points(buf: list[float], points: Sequence[tuple[float, float]]) -> list[float]:
    """Multiply buf by a piecewise-linear envelope given as (time_sec, level) pairs."""
    n = len(buf)
    if n == 0 or not points:
        return list(buf)
    sr = float(SAMPLE_RATE)
    pts = sorted(points, key=lambda p: p[0])
    out = [0.0] * n
    seg = 0
    last_idx = len(pts) - 1
    for i in range(n):
        t = i / sr
        if t <= pts[0][0]:
            env = pts[0][1]
        elif t >= pts[last_idx][0]:
            env = pts[last_idx][1]
        else:
            while seg < last_idx - 1 and t > pts[seg + 1][0]:
                seg += 1
            t0, v0 = pts[seg]
            t1, v1 = pts[seg + 1]
            span = t1 - t0
            u = (t - t0) / span if span > 1e-9 else 1.0
            env = v0 + (v1 - v0) * u
        out[i] = buf[i] * env
    return out


def _contour_osc(
    duration: float,
    freq_points: Sequence[tuple[float, float]],
    harmonics: Sequence[tuple[float, float]] = ((1.0, 1.0),),
    vib_hz: float = 0.0,
    vib_depth: float = 0.0,
    vib_delay: float = 0.0,
) -> list[float]:
    """Multi-breakpoint smooth pitch-contour additive voice (wolf howls, owl hoots, creaks, brass)."""
    n = max(1, int(round(duration * SAMPLE_RATE)))
    out = [0.0] * n
    sr = float(SAMPLE_RATE)
    sin = math.sin
    cos = math.cos
    pi = math.pi
    pts = sorted(freq_points, key=lambda p: p[0])
    last = len(pts) - 1
    seg = 0
    phase = 0.0

    for i in range(n):
        t = i / sr
        if t <= pts[0][0]:
            f = pts[0][1]
        elif t >= pts[last][0]:
            f = pts[last][1]
        else:
            while seg < last - 1 and t > pts[seg + 1][0]:
                seg += 1
            t0, f0 = pts[seg]
            t1, f1 = pts[seg + 1]
            span = t1 - t0
            u = (t - t0) / span if span > 1e-9 else 1.0
            u_s = 0.5 - 0.5 * cos(pi * u)
            f = f0 + (f1 - f0) * u_s

        if vib_hz > 0.0 and vib_depth > 0.0 and t > vib_delay:
            ramp = min(1.0, (t - vib_delay) / 0.24)
            f += vib_depth * ramp * sin(TAU * vib_hz * t)

        phase += TAU * max(12.0, f) / sr
        acc = 0.0
        for mult, amp in harmonics:
            if f * mult < NYQUIST_SAFE:
                acc += amp * sin(phase * mult)
        out[i] = acc
    return out


def _sweeping_bandpass(
    noise_buf: list[float],
    bands: Sequence[tuple[float, float, float]],
) -> list[float]:
    """Smoothly crossfade biquad_bandpass bands across time: (time_frac, center_hz, q)."""
    n = len(noise_buf)
    if n == 0:
        return []
    if len(bands) == 1:
        return biquad_bandpass(noise_buf, bands[0][1], q=bands[0][2])

    filtered = [biquad_bandpass(noise_buf, hz, q=q) for _, hz, q in bands]
    times = [tf for tf, _, _ in bands]
    out = [0.0] * n
    inv_n = 1.0 / max(1, n - 1)
    m = len(bands)
    cos = math.cos
    pi = math.pi
    seg = 0

    for i in range(n):
        u = i * inv_n
        if u <= times[0]:
            out[i] = filtered[0][i]
        elif u >= times[m - 1]:
            out[i] = filtered[m - 1][i]
        else:
            while seg < m - 2 and u > times[seg + 1]:
                seg += 1
            t0 = times[seg]
            t1 = times[seg + 1]
            span = t1 - t0
            w = (u - t0) / span if span > 1e-9 else 1.0
            w_s = 0.5 - 0.5 * cos(pi * w)
            out[i] = filtered[seg][i] * (1.0 - w_s) + filtered[seg + 1][i] * w_s
    return out


def _fade_tail(buf: list[float], fade_sec: float = 0.035) -> list[float]:
    """Smooth cosine fade-out on the final tail of one-shot SFX to prevent reverb truncation clicks."""
    n = len(buf)
    fade = min(n // 4, max(8, int(round(fade_sec * SAMPLE_RATE))))
    if fade <= 1:
        return buf
    out = list(buf)
    start = n - fade
    inv = math.pi / (fade - 1)
    cos = math.cos
    for k in range(fade):
        out[start + k] *= 0.5 * (1.0 + cos(k * inv))
    return out


def _add_echo_taps(
    buf: list[float],
    taps: Sequence[tuple[float, float, float]],
) -> list[float]:
    """Add distant forest/valley echo reflections: (delay_sec, gain, lowpass_hz)."""
    out = list(buf)
    for delay_sec, gain, lp_hz in taps:
        tap = biquad_lowpass(buf, lp_hz, q=0.7)
        mix(out, tap, gain=gain, offset_sec=delay_sec)
    return out


def _gothic_bell(
    base_hz: float,
    duration: float,
    brightness: float = 1.0,
    rust: float = 0.0,
    clapper: bool = True,
    seed: int = 1,
) -> list[float]:
    """Authentic inharmonic gothic bronze/rusted-iron church bell with minor tierce & clapper."""
    out = make_buf(duration)
    # European gothic bell partial ratios (minor third tierce at 1.188 gives solemn dark character)
    partials = [
        (0.500, 0.32, 0.72, osc_sine),  # Hum tone (octave below)
        (1.000, 0.58, 1.05, osc_tri),   # Prime
        (1.188, 0.38, 1.32, osc_sine),  # Minor third tierce
        (1.504, 0.24, 1.72, osc_sine),  # Quint
        (2.002, 0.40, 1.58, osc_sine),  # Nominal
        (2.756, 0.22 * brightness, 2.38, osc_sine),
        (3.410, 0.13 * brightness, 3.20, osc_sine),
        (4.070, 0.12 * brightness, 4.10, osc_sine),
        (5.404, 0.07 * brightness, 5.75, osc_sine),
        (6.760, 0.04 * brightness, 7.40, osc_sine),
    ]
    decay_base = 3.2 / max(0.4, duration)
    for ratio, amp, decay_mult, fn in partials:
        hz = base_hz * ratio
        if hz >= NYQUIST_SAFE or amp <= 0.001:
            continue
        tone = env_exp(fn(duration, hz), attack=0.004, decay_rate=decay_base * decay_mult)
        mix(out, tone, gain=amp)
        # Weathered iron detuned beating companion on primary ringing modes
        if rust > 0.0 and ratio in (1.0, 1.188, 2.002, 2.756):
            beat_hz = hz * (1.0 + 0.0048 * rust * (1.0 if ratio < 2.0 else -1.15))
            if beat_hz < NYQUIST_SAFE:
                comp = env_exp(
                    osc_sine(duration, beat_hz),
                    attack=0.007,
                    decay_rate=decay_base * decay_mult * 1.12,
                )
                mix(out, comp, gain=amp * 0.42 * rust)

    if clapper:
        strike_dur = min(0.24, duration * 0.35)
        fm_clank = env_exp(
            osc_fm(strike_dur, base_hz * 2.756, base_hz * 4.91, 2.8 + rust * 2.0),
            attack=0.0015,
            decay_rate=22.0,
        )
        mix(out, fm_clank, gain=0.26 * (0.65 + 0.35 * brightness))

        clack_n = biquad_bandpass(noise_white(0.06, seed=seed), min(3200.0, base_hz * 7.5), q=2.4)
        clack_n = env_exp(clack_n, attack=0.001, decay_rate=48.0)
        mix(out, clack_n, gain=0.24)

    return out


def _crystal_chime(
    freq: float,
    duration: float,
    harp_blend: float = 0.0,
    seed: int = 1,
) -> list[float]:
    """Crisp PS1 RPG celesta / gothic harp-bell chime."""
    out = make_buf(duration)
    decay_rate = 5.4 / max(0.25, duration)

    fund = env_exp(osc_sine(duration, freq), attack=0.003, decay_rate=decay_rate)
    mix(out, fund, gain=0.62)

    if freq * 2.0 < NYQUIST_SAFE:
        oct_tone = env_exp(osc_tri(duration, freq * 2.0), attack=0.002, decay_rate=decay_rate * 1.55)
        mix(out, oct_tone, gain=0.24)

    if freq * 3.01 < NYQUIST_SAFE:
        shimmer = env_exp(osc_sine(duration, freq * 3.01), attack=0.002, decay_rate=decay_rate * 2.5)
        mix(out, shimmer, gain=0.11)

    spark_dur = min(0.14, duration)
    spark = env_exp(osc_fm(spark_dur, freq, freq * 2.756, 1.4), attack=0.0015, decay_rate=30.0)
    mix(out, spark, gain=0.18)

    if harp_blend > 0.0:
        harp = karplus_strong(duration, freq, damping=0.995, seed=seed)
        harp = env_exp(harp, attack=0.002, decay_rate=decay_rate * 0.65)
        mix(out, harp, gain=0.45 * harp_blend)

    return out


def _organ_chord(
    freqs: Sequence[float],
    duration: float,
    cutoff_hz: float = 1150.0,
    attack: float = 0.09,
    release: float = 0.55,
    chiff: bool = True,
    seed: int = 1,
) -> list[float]:
    """Deep gothic cathedral pipe organ chord with detuned ranks & airy pipe chiff."""
    out = make_buf(duration)
    v_gain = 1.0 / math.sqrt(max(1, len(freqs)))

    for idx, f in enumerate(freqs):
        mix(out, osc_saw(duration, f * 0.9975), gain=0.22 * v_gain)
        mix(out, osc_saw(duration, f * 1.0025), gain=0.22 * v_gain)
        mix(out, osc_tri(duration, f), gain=0.30 * v_gain)
        if f * 2.0 < NYQUIST_SAFE:
            mix(out, osc_sine(duration, f * 2.0), gain=0.14 * v_gain)
        if idx == 0 and f * 0.5 >= 32.0:
            mix(out, osc_sine(duration, f * 0.5), gain=0.28 * v_gain)

    out = biquad_lowpass(out, cutoff_hz, q=0.95)
    out = env_adsr(out, attack, min(0.25, duration * 0.2), 0.78, min(release, duration * 0.55))

    if chiff:
        chiff_dur = min(0.14, duration * 0.35)
        air = biquad_bandpass(noise_pink(chiff_dur, seed=seed), min(2200.0, cutoff_hz * 1.3), q=2.2)
        air = env_exp(air, attack=0.008, decay_rate=18.0)
        mix(out, air, gain=0.10)

    return out


def _brass_ensemble(
    freqs: Sequence[float],
    duration: float,
    cutoff_hz: float = 950.0,
    attack: float = 0.12,
    release: float = 0.45,
    sag_ratio: float = 1.0,
    sag_start_frac: float = 0.38,
) -> list[float]:
    """Dark fantasy PS1 cathedral brass & low strings ensemble (with optional tragic sag)."""
    out = make_buf(duration)
    v_gain = 1.0 / math.sqrt(max(1, len(freqs)))
    brass_harmonics = (
        (1.0, 0.52),
        (2.0, 0.34),
        (3.0, 0.22),
        (4.0, 0.13),
        (5.0, 0.08),
        (6.0, 0.045),
    )
    t_sag0 = duration * sag_start_frac
    t_sag1 = duration * min(0.92, sag_start_frac + 0.42)

    for idx, f in enumerate(freqs):
        detunes = (-0.0038, 0.0038) if idx < 3 else (0.0,)
        for d in detunes:
            f0 = f * (1.0 + d)
            f1 = f0 * sag_ratio
            pts = [(0.0, f0), (t_sag0, f0), (t_sag1, f1), (duration, f1)]
            voice = _contour_osc(
                duration,
                pts,
                harmonics=brass_harmonics,
                vib_hz=4.4 + (idx % 3) * 0.25,
                vib_depth=f0 * 0.0035,
                vib_delay=0.22,
            )
            mix(out, voice, gain=(0.45 if len(detunes) == 2 else 0.60) * v_gain)

    out = biquad_lowpass(out, cutoff_hz, q=1.15)
    out = saturate(out, drive=1.28)
    out = env_adsr(out, attack, min(0.28, duration * 0.22), 0.76, min(release, duration * 0.5))
    return out
