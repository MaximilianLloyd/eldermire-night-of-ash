"""ELDERMIRE: NIGHT OF ASH — Dark Magic, Weather, Destructibles & Expansion SFX Generator.
Generates 14 mono 22050 Hz 16-bit PCM WAV files into public/sfx/.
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
    SAMPLE_RATE, biquad_bandpass as bp, biquad_highpass as hp, biquad_lowpass as lp,
    env_adsr, env_exp, karplus_strong, make_buf, make_seamless_loop, mix,
    noise_brown, noise_pink, noise_white, osc_fm, osc_saw, osc_sine, osc_tri,
    ps1_grit, reverb_dark, saturate, write_wav,
)


def _lfo(buf: list[float], hz: float, depth: float, ph: float = 0.0) -> list[float]:
    w = math.tau * hz / SAMPLE_RATE
    sin = math.sin
    b, h = 1.0 - depth * 0.5, depth * 0.5
    return [buf[i] * (b + h * sin(i * w + ph)) for i in range(len(buf))]


def _swell(buf: list[float], peak: float = 0.35, exp: float = 1.5) -> list[float]:
    n = len(buf)
    if n <= 1:
        return list(buf)
    p = max(1, min(n - 1, int(n * peak)))
    iu, idn = 1.0 / p, 1.0 / max(1, n - p)
    return [buf[i] * ((i * iu) ** exp) if i < p else buf[i] * ((1.0 - (i - p) * idn) ** exp) for i in range(n)]


def _finish(buf: list[float], room: float, wet: float, drive: float = 0.0, bits: int = 12, grit: float = 0.22) -> list[float]:
    if drive > 0.0:
        buf = saturate(buf, drive)
    if wet > 0.0:
        buf = reverb_dark(buf, room=room, wet=wet)
    return ps1_grit(buf, bits=bits, crush_mix=grit)


# --- 4 CURSED KNIGHT DARK RITES ---

def gen_spell_crescent() -> list[float]:
    buf = make_buf(0.96)
    mix(buf, env_adsr(bp(noise_pink(0.58, 101), 1550.0, 1.7), 0.012, 0.14, 0.18, 0.34), 0.72, 0.0)
    mix(buf, env_adsr(bp(noise_pink(0.68, 102), 540.0, 1.3), 0.025, 0.18, 0.22, 0.38), 0.58, 0.02)
    mix(buf, hp(env_exp(osc_fm(0.75, 920.0, 460.0, 2.2, 410.0), 0.008, 4.8), 240.0), 0.42, 0.0)
    mix(buf, hp(env_exp(osc_fm(0.72, 1380.0, 690.0, 1.4, 620.0), 0.014, 5.4), 420.0), 0.28, 0.015)
    mix(buf, env_exp(karplus_strong(0.65, 1174.6, 0.994, 103), 0.005, 4.2), 0.30, 0.01)
    mix(buf, env_exp(osc_sine(0.22, 155.0, 48.0), 0.003, 14.0), 0.52, 0.0)
    return _finish(buf, 0.58, 0.28, 1.35)


def gen_spell_flame_nova() -> list[float]:
    buf = make_buf(1.48)
    mix(buf, _swell(bp(noise_pink(0.11, 201), 420.0, 1.5), 0.85, 2.0), 0.42, 0.0)
    mix(buf, saturate(env_exp(osc_sine(0.72, 118.0, 29.0), 0.005, 4.8), 2.2), 0.88, 0.07)
    mix(buf, lp(env_exp(osc_saw(0.85, 88.0, 44.0), 0.01, 4.0), 340.0, 1.2), 0.38, 0.08)
    mix(buf, env_adsr(lp(noise_brown(1.25, 202), 520.0, 0.9), 0.015, 0.25, 0.32, 0.78), 0.95, 0.07)
    mix(buf, env_adsr(bp(noise_pink(1.15, 203), 1080.0, 0.95), 0.012, 0.22, 0.25, 0.68), 0.68, 0.075)
    mix(buf, env_exp(hp(noise_white(0.52, 204), 2200.0), 0.006, 9.5), 0.36, 0.07)
    rng = random.Random(205)
    for k in range(14):
        pop = env_exp(bp(noise_white(0.045, 210 + k), rng.uniform(1800.0, 4800.0), 3.2), 0.002, 42.0)
        mix(buf, pop, rng.uniform(0.16, 0.34), 0.14 + rng.uniform(0.0, 0.82))
    return _finish(buf, 0.68, 0.30, 1.85, 12, 0.25)


def gen_spell_phantom_step() -> list[float]:
    buf = make_buf(0.76)
    mix(buf, _swell(bp(noise_pink(0.32, 301), 980.0, 2.4), 0.35, 1.4), 0.72, 0.0)
    mix(buf, _swell(bp(noise_white(0.46, 302), 2150.0, 3.0), 0.26, 1.6), 0.42, 0.04)
    mix(buf, env_exp(osc_sine(0.26, 190.0, 62.0), 0.01, 10.5), 0.48, 0.02)
    mix(buf, hp(_swell(osc_fm(0.58, 523.2, 261.6, 1.1, 784.0), 0.22, 1.5), 300.0), 0.30, 0.03)
    mix(buf, _lfo(_swell(osc_sine(0.62, 622.2, 933.3), 0.28, 1.6), 13.0, 0.45), 0.24, 0.05)
    return _finish(buf, 0.64, 0.34, 0.0, 12, 0.20)


def gen_spell_moon_judgment() -> list[float]:
    buf, hit = make_buf(1.88), 0.28
    mix(buf, _swell(osc_fm(0.32, 240.0, 120.0, 1.8, 920.0), 0.92, 2.2), 0.38, 0.0)
    mix(buf, _swell(bp(noise_pink(0.30, 401), 1150.0, 2.5), 0.90, 2.0), 0.30, 0.0)
    mix(buf, env_exp(hp(noise_white(0.28, 402), 900.0), 0.001, 16.0), 0.95, hit)
    mix(buf, env_exp(saturate(osc_fm(0.42, 1850.0, 195.0, 5.5, 160.0), 2.4), 0.002, 8.2), 0.56, hit)
    mix(buf, env_exp(saturate(osc_sine(0.95, 108.0, 25.0), 2.2), 0.004, 3.6), 0.92, hit)
    thunder = env_adsr(lp(noise_brown(1.52, 403), 310.0, 0.85), 0.012, 0.30, 0.34, 0.95)
    mix(buf, _lfo(thunder, 5.2, 0.35), 0.85, hit + 0.01)
    mix(buf, env_exp(osc_fm(1.35, 311.1, 466.2, 1.5, 304.0), 0.006, 2.6), 0.28, hit + 0.01)
    mix(buf, env_exp(karplus_strong(1.15, 622.2, 0.996, 404), 0.008, 2.8), 0.22, hit + 0.02)
    return _finish(buf, 0.78, 0.34, 1.65)


# --- 3 WEATHER & STORM SFX ---

def gen_weather_rain_loop() -> list[float]:
    raw = 4.35
    buf = make_buf(raw)
    body = hp(lp(noise_pink(raw, 501), 3300.0, 0.7), 260.0)
    mist = bp(noise_white(raw, 502), 5100.0, 1.1)
    canopy = lp(noise_brown(raw, 503), 360.0, 0.7)
    mix(buf, _lfo(body, 0.46, 0.14, 0.2), 0.66, 0.0)
    mix(buf, _lfo(mist, 0.69, 0.18, 1.4), 0.26, 0.0)
    mix(buf, _lfo(canopy, 0.23, 0.16, 2.1), 0.42, 0.0)
    rng = random.Random(504)
    for k in range(88):
        t = rng.uniform(0.02, raw - 0.06)
        if k % 3 == 0:
            d = env_exp(osc_sine(0.032, rng.uniform(950.0, 1750.0), rng.uniform(1450.0, 2600.0)), 0.002, 75.0)
            mix(buf, d, rng.uniform(0.04, 0.10), t)
        else:
            p = env_exp(bp(noise_white(0.026, 520 + k), rng.uniform(2400.0, 5800.0), 2.6), 0.002, 85.0)
            mix(buf, p, rng.uniform(0.06, 0.14), t)
    return ps1_grit(make_seamless_loop(buf, crossfade_sec=0.55), bits=13, crush_mix=0.14)


def gen_weather_thunder_1() -> list[float]:
    buf = make_buf(3.25)
    mix(buf, env_exp(bp(noise_pink(0.32, 601), 620.0, 1.1), 0.015, 9.5), 0.45, 0.08)
    ra = lp(noise_brown(2.95, 602), 185.0, 0.75)
    rb = lp(noise_pink(2.75, 603), 310.0, 0.8)
    mix(buf, _lfo(_swell(ra, 0.22, 1.3), 1.45, 0.45, 0.3), 1.05, 0.08)
    mix(buf, _lfo(_swell(rb, 0.32, 1.5), 2.30, 0.52, 1.8), 0.55, 0.22)
    mix(buf, _swell(lp(osc_sine(2.6, 52.0, 31.0), 110.0), 0.24, 1.4), 0.34, 0.12)
    return _finish(buf, 0.86, 0.38, 1.45, 12, 0.18)


def gen_weather_thunder_2() -> list[float]:
    buf = make_buf(3.40)
    mix(buf, env_exp(bp(noise_white(0.24, 621), 1900.0, 0.9), 0.001, 17.0), 0.92, 0.01)
    mix(buf, env_exp(bp(noise_white(0.30, 622), 1250.0, 0.85), 0.002, 12.0), 0.78, 0.065)
    mix(buf, env_exp(saturate(osc_sine(0.75, 96.0, 24.0), 2.3), 0.003, 4.2), 0.88, 0.03)
    roar = env_adsr(lp(noise_brown(3.25, 623), 260.0, 0.85), 0.015, 0.45, 0.42, 2.15)
    mid = env_adsr(lp(noise_pink(2.45, 624), 680.0, 0.9), 0.01, 0.32, 0.24, 1.65)
    mix(buf, _lfo(roar, 1.85, 0.42, 0.6), 1.0, 0.03)
    mix(buf, _lfo(mid, 3.10, 0.48, 2.2), 0.56, 0.04)
    return _finish(buf, 0.88, 0.36, 1.70, 12, 0.20)


# --- 4 DESTRUCTIBLE PROPS ---

def gen_smash_crate() -> list[float]:
    buf, rng = make_buf(0.74), random.Random(701)
    mix(buf, saturate(env_exp(osc_sine(0.16, 150.0, 56.0), 0.002, 18.0), 1.7), 0.72, 0.0)
    for k in range(8):
        t = 0.005 + k * 0.022 + rng.uniform(0.0, 0.018)
        g = max(0.18, 0.62 - k * 0.055)
        mix(buf, env_exp(bp(noise_white(0.075, 710 + k), rng.uniform(950.0, 2600.0), 2.1), 0.001, 34.0), g, t)
        mix(buf, env_exp(osc_tri(0.09, rng.uniform(210.0, 440.0), rng.uniform(130.0, 240.0)), 0.002, 28.0), g * 0.65, t)
    for k in range(5):
        t = 0.24 + k * 0.075 + rng.uniform(0.0, 0.03)
        mix(buf, env_exp(bp(noise_pink(0.055, 730 + k), rng.uniform(680.0, 1550.0), 3.2), 0.002, 42.0), 0.28 - k * 0.04, t)
    return _finish(buf, 0.42, 0.18, 1.35)


def gen_smash_barrel() -> list[float]:
    buf, rng = make_buf(0.84), random.Random(751)
    mix(buf, saturate(env_exp(osc_sine(0.26, 126.0, 52.0), 0.002, 11.5), 1.85), 0.84, 0.0)
    mix(buf, env_exp(osc_tri(0.20, 205.0, 138.0), 0.003, 15.0), 0.44, 0.0)
    for k in range(7):
        t = 0.01 + k * 0.028 + rng.uniform(0.0, 0.016)
        mix(buf, env_exp(bp(noise_pink(0.085, 760 + k), rng.uniform(720.0, 2100.0), 1.9), 0.001, 28.0), 0.56 - k * 0.05, t)
    mix(buf, hp(env_exp(osc_fm(0.55, 690.0, 1118.0, 1.7, 682.0), 0.002, 6.2), 400.0), 0.34, 0.018)
    mix(buf, env_exp(karplus_strong(0.48, 1085.0, 0.992, 770), 0.002, 7.5), 0.28, 0.14)
    return _finish(buf, 0.48, 0.22, 1.40)


def gen_smash_urn() -> list[float]:
    dur, rng = 0.78, random.Random(801)
    buf = make_buf(dur)
    mix(buf, env_exp(osc_sine(0.09, 520.0, 310.0), 0.001, 32.0), 0.55, 0.0)
    mix(buf, env_exp(hp(noise_white(0.09, 802), 1800.0), 0.001, 26.0), 0.78, 0.0)
    for k in range(14):
        t = 0.012 + (k ** 1.35) * 0.016 + rng.uniform(0.0, 0.018)
        if t >= dur - 0.05:
            continue
        f1 = rng.uniform(1950.0, 5200.0)
        amp = max(0.10, 0.36 * (1.0 - k / 16.0))
        mix(buf, env_exp(osc_fm(0.09, f1, f1 * 1.47, 0.9), 0.001, rng.uniform(28.0, 52.0)), amp, t)
        mix(buf, env_exp(bp(noise_white(0.04, 810 + k), f1, 3.8), 0.001, 55.0), amp * 0.7, t)
    return _finish(buf, 0.52, 0.24, 0.0, 12, 0.20)


def gen_smash_bones() -> list[float]:
    dur, rng = 0.76, random.Random(851)
    buf = make_buf(dur)
    mix(buf, env_exp(bp(noise_white(0.11, 852), 1650.0, 1.5), 0.001, 24.0), 0.68, 0.0)
    for k in range(13):
        t = 0.008 + (k ** 1.28) * 0.019 + rng.uniform(0.0, 0.022)
        if t >= dur - 0.05:
            continue
        f = rng.uniform(580.0, 1780.0)
        amp = max(0.12, 0.44 * (1.0 - k / 15.0))
        mix(buf, env_exp(osc_tri(0.065, f, f * 0.86), 0.001, rng.uniform(36.0, 58.0)), amp, t)
        mix(buf, env_exp(bp(noise_pink(0.045, 860 + k), f * 1.3, 4.5), 0.001, 48.0), amp * 0.85, t)
    return _finish(buf, 0.46, 0.22)


# --- 3 WORLD & COMBAT ACCENTS ---

def gen_forge_anvil() -> list[float]:
    buf = make_buf(1.56)
    mix(buf, saturate(env_exp(osc_sine(0.14, 195.0, 68.0), 0.001, 22.0), 1.9), 0.65, 0.0)
    mix(buf, env_exp(hp(noise_white(0.08, 901), 2600.0), 0.001, 34.0), 0.52, 0.0)
    for f, a, d in [(742.0, 0.46, 2.3), (1588.0, 0.42, 2.9), (2445.0, 0.34, 3.6), (3610.0, 0.24, 4.5), (4920.0, 0.16, 5.8)]:
        mix(buf, env_exp(osc_sine(1.48, f, f * 0.997), 0.0015, d), a, 0.0)
    mix(buf, env_exp(osc_fm(0.85, 1180.0, 1795.0, 1.6), 0.001, 5.2), 0.28, 0.0)
    mix(buf, env_exp(karplus_strong(1.15, 1484.0, 0.996, 902), 0.002, 3.5), 0.20, 0.003)
    return _finish(buf, 0.58, 0.28, 1.25, 12, 0.18)


def gen_npc_whisper() -> list[float]:
    buf = make_buf(1.46)
    syls = [
        (0.04, 0.36, 620.0, 1480.0, 2650.0, 0.65),
        (0.42, 0.44, 540.0, 1680.0, 2890.0, 0.80),
        (0.88, 0.48, 490.0, 1340.0, 2420.0, 0.58),
    ]
    for i, (st, sd, f1, f2, f3, amp) in enumerate(syls):
        src = noise_pink(sd, 930 + i)
        syl = make_buf(sd)
        mix(syl, bp(src, f1, 5.2), 0.55, 0.0)
        mix(syl, bp(src, f2, 6.0), 0.72, 0.0)
        mix(syl, bp(noise_white(sd, 940 + i), f3, 4.5), 0.38, 0.0)
        mix(buf, _swell(syl, 0.36, 1.6), amp, st)
    mix(buf, _lfo(_swell(osc_sine(1.25, 196.0, 174.6), 0.42, 1.8), 4.8, 0.35), 0.14, 0.08)
    mix(buf, _swell(osc_tri(1.15, 293.6, 261.6), 0.48, 2.0), 0.09, 0.14)
    return _finish(buf, 0.76, 0.44, 0.0, 12, 0.16)


def gen_riposte_boom() -> list[float]:
    buf = make_buf(1.38)
    mix(buf, env_exp(hp(noise_white(0.14, 961), 1600.0), 0.001, 24.0), 0.68, 0.0)
    mix(buf, env_exp(osc_fm(0.32, 1240.0, 1890.0, 2.4, 720.0), 0.001, 10.5), 0.46, 0.0)
    mix(buf, env_exp(bp(noise_pink(0.18, 962), 680.0, 1.4), 0.002, 18.0), 0.62, 0.012)
    mix(buf, env_exp(saturate(osc_sine(0.95, 112.0, 27.0), 2.5), 0.004, 3.4), 0.96, 0.025)
    mix(buf, env_exp(lp(osc_saw(1.10, 73.42, 71.5), 320.0, 1.2), 0.015, 2.6), 0.48, 0.035)
    mix(buf, env_exp(osc_fm(1.15, 110.0, 220.0, 1.3, 108.5), 0.012, 2.8), 0.34, 0.035)
    mix(buf, env_adsr(lp(noise_brown(1.15, 963), 240.0, 0.9), 0.01, 0.25, 0.25, 0.72), 0.56, 0.03)
    return _finish(buf, 0.74, 0.32, 1.75)


GENERATORS = [
    ("spell_crescent.wav", gen_spell_crescent, 0.88),
    ("spell_flame_nova.wav", gen_spell_flame_nova, 0.90),
    ("spell_phantom_step.wav", gen_spell_phantom_step, 0.86),
    ("spell_moon_judgment.wav", gen_spell_moon_judgment, 0.90),
    ("weather_rain_loop.wav", gen_weather_rain_loop, 0.72),
    ("weather_thunder_1.wav", gen_weather_thunder_1, 0.88),
    ("weather_thunder_2.wav", gen_weather_thunder_2, 0.90),
    ("smash_crate.wav", gen_smash_crate, 0.88),
    ("smash_barrel.wav", gen_smash_barrel, 0.88),
    ("smash_urn.wav", gen_smash_urn, 0.86),
    ("smash_bones.wav", gen_smash_bones, 0.86),
    ("forge_anvil.wav", gen_forge_anvil, 0.88),
    ("npc_whisper.wav", gen_npc_whisper, 0.84),
    ("riposte_boom.wav", gen_riposte_boom, 0.90),
]


def generate_all() -> list[str]:
    return [write_wav(name, fn(), peak=peak) for name, fn, peak in GENERATORS]


if __name__ == "__main__":
    files = generate_all()
    print(f"[SFX:expansion] Generated {len(files)} mono 22.05kHz WAV files:")
    for path in files:
        print(f"  - {os.path.basename(path)} ({os.path.getsize(path):,} bytes)")
