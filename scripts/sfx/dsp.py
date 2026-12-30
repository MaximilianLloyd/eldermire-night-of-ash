"""Pure-Python DSP audio synthesis library for ELDERMIRE: NIGHT OF ASH.

Targets crisp PS1/PS2 retro audio fidelity: 22050 Hz, 16-bit mono PCM WAV
(mono is required for Web Audio PannerNode HRTF 3D spatialization).

Thin barrel re-exporting all synthesis primitives from `dsp_core` and `dsp_fx`.
"""

from __future__ import annotations

import os
import sys

_HERE = os.path.dirname(os.path.abspath(__file__))
if _HERE not in sys.path:
    sys.path.insert(0, _HERE)

from dsp_core import (  # noqa: E402, F401
    OUT_DIR,
    SAMPLE_RATE,
    _freq_sweep_params,
    _num_samples,
    _poly_blep,
    env_adsr,
    env_exp,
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
)
from dsp_fx import (  # noqa: E402, F401
    _biquad_process,
    biquad_bandpass,
    biquad_highpass,
    biquad_lowpass,
    karplus_strong,
    make_seamless_loop,
    ps1_grit,
    reverb_dark,
    saturate,
    write_wav,
)

__all__ = [
    "SAMPLE_RATE",
    "OUT_DIR",
    "make_buf",
    "mix",
    "normalize",
    "env_adsr",
    "env_exp",
    "osc_sine",
    "osc_tri",
    "osc_saw",
    "osc_square",
    "osc_fm",
    "noise_white",
    "noise_pink",
    "noise_brown",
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
