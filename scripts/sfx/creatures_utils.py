"""Shared creature DSP, vocal-tract, formant, and physical-modeling helpers
for ELDERMIRE: NIGHT OF ASH bestiary, boss & spell SFX.
"""

from __future__ import annotations

import math
import os
import random
import sys
from typing import Callable, Sequence

_THIS_DIR = os.path.dirname(os.path.abspath(__file__))
if _THIS_DIR not in sys.path:
    sys.path.insert(0, _THIS_DIR)

from dsp import (  # noqa: E402
    OUT_DIR,
    SAMPLE_RATE,
    biquad_bandpass,
    biquad_highpass,
    biquad_lowpass,
    env_adsr,
    env_exp,
    karplus_strong,
    make_buf,
    mix,
    normalize,
    osc_fm,
    ps1_grit,
    reverb_dark,
    saturate,
    write_wav,
)

TAU = math.tau


# ============================================================================
# Direct DSP Convenience Helpers (matched to scripts/sfx/dsp.py)
# ============================================================================

def _new_buf(duration: float) -> list[float]:
    return make_buf(duration)


def _mix(
    dst: list[float],
    src: Sequence[float],
    gain: float = 1.0,
    offset_sec: float = 0.0,
) -> list[float]:
    return mix(dst, list(src), gain, offset_sec)


def _env_adsr(
    buf: Sequence[float],
    attack: float,
    decay: float,
    sustain: float,
    release: float,
) -> list[float]:
    return env_adsr(list(buf), attack, decay, sustain, release)


def _env_exp(
    buf: Sequence[float],
    attack: float = 0.004,
    decay_rate: float = 8.0,
) -> list[float]:
    return env_exp(list(buf), attack, decay_rate)


def _norm(buf: Sequence[float], peak: float = 0.88) -> list[float]:
    return normalize(list(buf), peak)


def _clamp_freq(freq: float) -> float:
    return max(18.0, min(freq, SAMPLE_RATE * 0.45))


def _lp(buf: Sequence[float], cutoff: float, q: float = 0.707) -> list[float]:
    return biquad_lowpass(list(buf), _clamp_freq(cutoff), q)


def _hp(buf: Sequence[float], cutoff: float, q: float = 0.707) -> list[float]:
    return biquad_highpass(list(buf), _clamp_freq(cutoff), q)


def _bp(buf: Sequence[float], center: float, q: float = 1.4) -> list[float]:
    return biquad_bandpass(list(buf), _clamp_freq(center), q)


def _sat(buf: Sequence[float], drive: float = 2.0) -> list[float]:
    return saturate(list(buf), drive)


def _osc(fn: Callable, freq: float, duration: float) -> list[float]:
    return fn(duration, freq)


def _osc_fm(
    carrier: float,
    mod_freq: float,
    mod_index: float,
    duration: float,
) -> list[float]:
    return osc_fm(duration, carrier, mod_freq, mod_index)


def _karplus(
    freq: float,
    duration: float,
    decay: float = 0.992,
    seed: int = 1,
) -> list[float]:
    return karplus_strong(duration, freq, damping=decay, seed=seed)


def _reverb(
    buf: Sequence[float],
    wet: float = 0.35,
    decay: float = 0.55,
    pad_tail_sec: float = 0.0,
) -> list[float]:
    work = list(buf)
    if pad_tail_sec > 0.0:
        work.extend([0.0] * int(round(pad_tail_sec * SAMPLE_RATE)))
    return reverb_dark(work, room=decay, wet=wet)


def _ps1_blend(buf: Sequence[float], wet: float = 0.25) -> list[float]:
    if wet <= 0.0:
        return list(buf)
    return ps1_grit(list(buf), bits=12, crush_mix=wet)


# ============================================================================
# Expressive Creature, Vocal-Tract & Physical-Modeling Helpers
# ============================================================================

def _interp_curve(t: float, pts: Sequence[tuple[float, float]]) -> float:
    if t <= pts[0][0]:
        return pts[0][1]
    if t >= pts[-1][0]:
        return pts[-1][1]
    for idx in range(len(pts) - 1):
        t0, v0 = pts[idx]
        t1, v1 = pts[idx + 1]
        if t <= t1:
            span = t1 - t0
            if span <= 1e-9:
                return v1
            u = (t - t0) / span
            return v0 + (v1 - v0) * u
    return pts[-1][1]


def _apply_curve_env(
    buf: Sequence[float],
    pts: Sequence[tuple[float, float]],
) -> list[float]:
    n = len(buf)
    if n <= 1:
        return list(buf)
    inv_n = 1.0 / (n - 1)
    return [buf[i] * _interp_curve(i * inv_n, pts) for i in range(n)]


def _svf_sweep(
    buf: Sequence[float],
    freq_pts: Sequence[tuple[float, float]],
    q: float = 3.5,
    mode: str = "bp",
) -> list[float]:
    """Unconditionally stable Cytomic TPT State-Variable Filter with smooth
    block-updated frequency sweeps (bp normalized to 0 dB center gain)."""
    n = len(buf)
    if n == 0:
        return []
    sr = float(SAMPLE_RATE)
    max_f = sr * 0.44
    inv_n = 1.0 / max(1, n - 1)
    k = 1.0 / max(0.35, q)
    tan = math.tan
    pi = math.pi

    ic1eq = 0.0
    ic2eq = 0.0
    out = [0.0] * n
    block = 16

    for start in range(0, n, block):
        end = min(n, start + block)
        fc = _interp_curve((start + 0.5 * (end - start)) * inv_n, freq_pts)
        if fc < 22.0:
            fc = 22.0
        elif fc > max_f:
            fc = max_f
        g = tan(pi * fc / sr)
        a1 = 1.0 / (1.0 + g * (g + k))
        a2 = g * a1
        a3 = g * a2

        if mode == "bp":
            for i in range(start, end):
                v0 = buf[i]
                v3 = v0 - ic2eq
                v1 = a1 * ic1eq + a2 * v3
                v2 = ic2eq + a2 * ic1eq + a3 * v3
                ic1eq = 2.0 * v1 - ic1eq
                ic2eq = 2.0 * v2 - ic2eq
                out[i] = v1 * k
        elif mode == "lp":
            for i in range(start, end):
                v0 = buf[i]
                v3 = v0 - ic2eq
                v1 = a1 * ic1eq + a2 * v3
                v2 = ic2eq + a2 * ic1eq + a3 * v3
                ic1eq = 2.0 * v1 - ic1eq
                ic2eq = 2.0 * v2 - ic2eq
                out[i] = v2
        else:
            for i in range(start, end):
                v0 = buf[i]
                v3 = v0 - ic2eq
                v1 = a1 * ic1eq + a2 * v3
                v2 = ic2eq + a2 * ic1eq + a3 * v3
                ic1eq = 2.0 * v1 - ic1eq
                ic2eq = 2.0 * v2 - ic2eq
                out[i] = v0 - k * v1 - v2

    return out


def _formant_bank(
    src: Sequence[float],
    formants: Sequence[tuple[Sequence[tuple[float, float]], float, float]],
) -> list[float]:
    """Routes an excitation source through parallel sweeping vocal formants."""
    n = len(src)
    acc = [0.0] * n
    for freq_pts, q, gain in formants:
        band = _svf_sweep(src, freq_pts, q=q, mode="bp")
        for i in range(n):
            acc[i] += band[i] * gain
    return acc


def _glottal_voice(
    duration: float,
    pitch_pts: Sequence[tuple[float, float]],
    roughness: float = 0.45,
    sub_mix: float = 0.28,
    flutter_hz: float = 30.0,
    flutter_depth: float = 0.22,
    jitter: float = 0.05,
    seed: int = 1,
) -> list[float]:
    """Rich organic creature vocal-cord source with harmonics, subharmonic
    period-doubling growl, laryngeal vocal-fry flutter, and pitch jitter."""
    n = max(1, int(round(duration * SAMPLE_RATE)))
    rng = random.Random(seed)
    sr = float(SAMPLE_RATE)
    inv_n = 1.0 / max(1, n - 1)
    sin = math.sin
    tanh = math.tanh
    two_pi = TAU

    out = [0.0] * n
    phase = rng.uniform(0.0, two_pi)
    sub_phase = phase * 0.5
    flut_phase = rng.uniform(0.0, two_pi)
    jit_lp = 0.0
    rasp_lp = 0.0
    drive = 1.25 + roughness * 2.4

    for i in range(n):
        tn = i * inv_n
        f0 = _interp_curve(tn, pitch_pts)
        # Smooth organic micro-jitter & irregular laryngeal rattle
        jit_lp = 0.94 * jit_lp + 0.06 * rng.uniform(-1.0, 1.0)
        rasp_lp = 0.86 * rasp_lp + 0.14 * rng.uniform(-1.0, 1.0)

        flut_phase += two_pi * (flutter_hz * (1.0 + 0.28 * rasp_lp)) / sr
        if flut_phase > two_pi:
            flut_phase -= two_pi
        flut_wave = sin(flut_phase)

        inst_f = max(18.0, f0 * (1.0 + jitter * jit_lp + 0.045 * roughness * flut_wave))
        dphi = two_pi * inst_f / sr
        phase += dphi
        if phase > two_pi:
            phase -= two_pi
        sub_phase += dphi * 0.5
        if sub_phase > two_pi:
            sub_phase -= two_pi

        # Band-limited asymmetric glottal pulse harmonics
        s = (
            1.00 * sin(phase)
            + 0.64 * sin(2.0 * phase + 0.25)
            + 0.44 * sin(3.0 * phase + 0.4)
            + 0.30 * sin(4.0 * phase)
            + 0.20 * sin(5.0 * phase + 0.15)
            + 0.13 * sin(6.0 * phase)
            + 0.08 * sin(7.0 * phase)
        )
        # Period-doubling subharmonic undertone for feral/demonic weight
        sub = sin(sub_phase + 0.35 * sin(phase))
        glottal = tanh((s + sub_mix * 1.45 * sub) * drive * 0.48)

        # Vocal-fry amplitude flutter + subtle phlegm turbulence
        amp_mod = 1.0 - flutter_depth * (0.5 + 0.5 * flut_wave)
        turbulence = roughness * 0.16 * rasp_lp * (0.6 + 0.4 * abs(glottal))
        out[i] = glottal * amp_mod + turbulence

    return out


def _swept_sine(
    duration: float,
    freq_pts: Sequence[tuple[float, float]],
    amp_pts: Sequence[tuple[float, float]] | None = None,
    vib_hz: float = 0.0,
    vib_depth: float = 0.0,
    phase0: float = 0.0,
) -> list[float]:
    n = max(1, int(round(duration * SAMPLE_RATE)))
    sr = float(SAMPLE_RATE)
    inv_n = 1.0 / max(1, n - 1)
    sin = math.sin
    two_pi = TAU

    out = [0.0] * n
    phase = phase0
    vib_phase = phase0 * 0.7

    for i in range(n):
        tn = i * inv_n
        f = _interp_curve(tn, freq_pts)
        if vib_hz > 0.0 and vib_depth > 0.0:
            vib_phase += two_pi * vib_hz / sr
            f *= 1.0 + vib_depth * sin(vib_phase)
        phase += two_pi * max(12.0, f) / sr
        if phase > two_pi:
            phase -= two_pi
        val = sin(phase)
        if amp_pts is not None:
            val *= _interp_curve(tn, amp_pts)
        out[i] = val
    return out


def _swept_fm(
    duration: float,
    carrier_pts: Sequence[tuple[float, float]],
    mod_ratio: float,
    index_pts: Sequence[tuple[float, float]],
    amp_pts: Sequence[tuple[float, float]] | None = None,
    vib_hz: float = 0.0,
    vib_depth: float = 0.0,
) -> list[float]:
    n = max(1, int(round(duration * SAMPLE_RATE)))
    sr = float(SAMPLE_RATE)
    inv_n = 1.0 / max(1, n - 1)
    sin = math.sin
    two_pi = TAU

    out = [0.0] * n
    c_phase = 0.0
    m_phase = 0.0
    v_phase = 0.0

    for i in range(n):
        tn = i * inv_n
        fc = _interp_curve(tn, carrier_pts)
        if vib_hz > 0.0 and vib_depth > 0.0:
            v_phase += two_pi * vib_hz / sr
            fc *= 1.0 + vib_depth * sin(v_phase)
        fc = max(15.0, fc)
        idx = _interp_curve(tn, index_pts)
        c_phase += two_pi * fc / sr
        m_phase += two_pi * (fc * mod_ratio) / sr
        if c_phase > two_pi:
            c_phase -= two_pi
        if m_phase > two_pi:
            m_phase -= two_pi
        val = sin(c_phase + idx * sin(m_phase))
        if amp_pts is not None:
            val *= _interp_curve(tn, amp_pts)
        out[i] = val
    return out


def _modal_ping(
    duration: float,
    modes: Sequence[tuple[float, float, float]],
    click_amp: float = 0.4,
    click_decay: float = 160.0,
    seed: int = 1,
) -> list[float]:
    """Physical modal ping (dry bones, stone chunks, hollow iron armor).
    Each mode is (freq_hz, amplitude, decay_rate)."""
    n = max(1, int(round(duration * SAMPLE_RATE)))
    sr = float(SAMPLE_RATE)
    rng = random.Random(seed)
    sin = math.sin
    exp = math.exp
    two_pi = TAU

    out = [0.0] * n
    for freq, amp, decay in modes:
        if freq >= sr * 0.46:
            continue
        w = two_pi * freq / sr
        ph = rng.uniform(0.0, 0.35)
        dec_step = exp(-decay / sr)
        env = amp
        for i in range(n):
            # Subtle 1.2 ms attack ramp to prevent harsh digital click
            att = i / 26.0 if i < 26 else 1.0
            out[i] += att * env * sin(ph + w * i)
            env *= dec_step
            if env < 1e-5:
                break

    if click_amp > 0.0:
        click_len = min(n, int(0.025 * sr))
        dec_step = exp(-click_decay / sr)
        env = click_amp
        prev = 0.0
        for i in range(click_len):
            raw = rng.uniform(-1.0, 1.0)
            hp_sample = raw - 0.68 * prev
            prev = raw
            out[i] += hp_sample * env
            env *= dec_step

    return out


def _bubble_pop(
    f_start: float,
    f_end: float,
    duration: float,
    amp: float = 1.0,
) -> list[float]:
    """Minnaert-inspired wet swamp/acid bubble chirp sweeping upward."""
    n = max(1, int(round(duration * SAMPLE_RATE)))
    sr = float(SAMPLE_RATE)
    inv_n = 1.0 / max(1, n - 1)
    sin = math.sin
    two_pi = TAU

    out = [0.0] * n
    phase = 0.0
    for i in range(n):
        tn = i * inv_n
        # Accelerating pitch rise as cavity pinches off
        f = f_start + (f_end - f_start) * (tn * tn)
        phase += two_pi * min(f, sr * 0.44) / sr
        # Teardrop bubble burst envelope
        env = math.sin(math.pi * tn) ** 0.7 * (1.0 - 0.35 * tn)
        out[i] = amp * env * (sin(phase) + 0.18 * sin(2.0 * phase))
    return out


def _declick_and_finish(
    buf: Sequence[float],
    hp_hz: float = 26.0,
    grit_wet: float = 0.24,
    fade_in_ms: float = 3.0,
    fade_out_ms: float = 28.0,
    max_duration: float = 1.80,
) -> list[float]:
    """DC-blocks, trims safely within max_duration, adds vintage PS1/PS2 grit,
    and applies smooth boundary fades for zero clicks or clipping."""
    max_n = int(round(max_duration * SAMPLE_RATE))
    work = list(buf[:max_n])
    work = _hp(work, hp_hz, 0.707)
    work = _ps1_blend(work, grit_wet)

    n = len(work)
    fi = min(n // 4, max(1, int(round(fade_in_ms * 0.001 * SAMPLE_RATE))))
    fo = min(n // 3, max(1, int(round(fade_out_ms * 0.001 * SAMPLE_RATE))))
    for i in range(fi):
        work[i] *= 0.5 * (1.0 - math.cos(math.pi * i / fi))
    for i in range(fo):
        idx = n - 1 - i
        work[idx] *= 0.5 * (1.0 - math.cos(math.pi * i / fo))

    # Gentle safety soft-ceiling prior to write_wav normalization
    peak = max((abs(x) for x in work), default=0.0)
    if peak > 1e-6:
        inv_p = 1.0 / peak
        work = [math.tanh(x * inv_p * 1.12) for x in work]
    return _norm(work, 0.88)


def _save(filename: str, buf: Sequence[float], peak: float = 0.88) -> str:
    res = write_wav(filename, list(buf), peak=peak)
    if isinstance(res, (str, os.PathLike)):
        return str(res)
    return os.path.join(str(OUT_DIR), filename)
