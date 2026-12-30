#!/usr/bin/env python3
"""
ELDERMIRE: NIGHT OF ASH — PS1/PS2 Melee Combat & Weapon SFX Generator.

Synthesizes 17 punchy, visceral, unmistakably distinct combat `.wav` assets
into `public/sfx/` using pure-Python DSP helpers from `scripts/sfx/dsp.py`.

Thin orchestrator barrel re-exporting generators from `combat_swings`,
`combat_impacts`, `combat_defense`, and `combat_utils`.
"""

from __future__ import annotations

import os
import sys
from typing import Callable

_THIS_DIR = os.path.dirname(os.path.abspath(__file__))
if _THIS_DIR not in sys.path:
    sys.path.insert(0, _THIS_DIR)

from combat_defense import (  # noqa: E402, F401
    gen_guard_break,
    gen_parry_clang,
    gen_poise_break,
    gen_shield_block,
    gen_weapon_swap,
)
from combat_impacts import (  # noqa: E402, F401
    gen_hit_bone,
    gen_hit_crit,
    gen_hit_flesh,
    gen_hit_heavy,
    gen_player_hit,
)
from combat_swings import (  # noqa: E402, F401
    gen_swing_axe,
    gen_swing_dagger,
    gen_swing_greatsword,
    gen_swing_heavy,
    gen_swing_polearm,
    gen_swing_scythe,
    gen_swing_sword,
)
from combat_utils import (  # noqa: E402, F401
    NYQUIST_SAFE,
    TWO_PI,
    _arc_osc,
    _bell_stack,
    _clamp_freq,
    _dc_block,
    _finish,
    _fm_decay,
    _interp_freq,
    _norm_layer,
    _sweep_bp,
    _sweep_lp,
    _tremolo_grit,
    _whoosh_env,
)
from dsp import OUT_DIR  # noqa: E402

GENERATORS: list[Callable[[], str]] = [
    gen_swing_dagger,
    gen_swing_sword,
    gen_swing_axe,
    gen_swing_polearm,
    gen_swing_greatsword,
    gen_swing_scythe,
    gen_swing_heavy,
    gen_hit_flesh,
    gen_hit_bone,
    gen_hit_heavy,
    gen_hit_crit,
    gen_player_hit,
    gen_parry_clang,
    gen_shield_block,
    gen_guard_break,
    gen_poise_break,
    gen_weapon_swap,
]


def generate_all() -> list[str]:
    """Generate all 17 combat & weapon SFX `.wav` files into `public/sfx/`."""
    os.makedirs(OUT_DIR, exist_ok=True)
    paths: list[str] = []
    for gen in GENERATORS:
        paths.append(gen())
    return paths


if __name__ == "__main__":
    generated = generate_all()
    print(f"Generated {len(generated)} combat SFX files:")
    for p in generated:
        print(f"  - {p}")
