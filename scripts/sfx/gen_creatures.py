"""Procedural PS1/PS2 dark-fantasy bestiary, boss & spell SFX generator
for ELDERMIRE: NIGHT OF ASH.

Generates 15 distinct mono `.wav` files in `public/sfx/` optimized for crisp
3D HRTF spatialization in the game engine.

Thin orchestrator barrel re-exporting generators from `creatures_regular`,
`creatures_heavy`, `creatures_boss`, `creatures_magic`, and `creatures_utils`.
"""

from __future__ import annotations

import os
import sys
from typing import Callable

_THIS_DIR = os.path.dirname(os.path.abspath(__file__))
if _THIS_DIR not in sys.path:
    sys.path.insert(0, _THIS_DIR)

from creatures_boss import (  # noqa: E402, F401
    gen_boss_phase2,
    gen_boss_roar,
    gen_boss_shockwave,
)
from creatures_heavy import (  # noqa: E402, F401
    gen_clang_drowned,
    gen_enemy_death_bone,
    gen_enemy_death_flesh,
    gen_rumble_golem,
)
from creatures_magic import (  # noqa: E402, F401
    gen_projectile_impact,
    gen_projectile_soul,
    gen_projectile_venom,
)
from creatures_regular import (  # noqa: E402, F401
    gen_growl_hollow,
    gen_growl_hound,
    gen_gurgle_mire,
    gen_rattle_skeleton,
    gen_wail_wraith,
)
from creatures_utils import (  # noqa: E402, F401
    TAU,
    _apply_curve_env,
    _bp,
    _bubble_pop,
    _clamp_freq,
    _declick_and_finish,
    _env_adsr,
    _env_exp,
    _formant_bank,
    _glottal_voice,
    _hp,
    _interp_curve,
    _karplus,
    _lp,
    _mix,
    _modal_ping,
    _new_buf,
    _norm,
    _osc,
    _osc_fm,
    _ps1_blend,
    _reverb,
    _sat,
    _save,
    _svf_sweep,
    _swept_fm,
    _swept_sine,
)
from dsp import OUT_DIR  # noqa: E402

CREATURE_GENERATORS: list[tuple[str, Callable[[], list[float]], float]] = [
    ("growl_hollow.wav", gen_growl_hollow, 0.88),
    ("growl_hound.wav", gen_growl_hound, 0.88),
    ("rattle_skeleton.wav", gen_rattle_skeleton, 0.86),
    ("wail_wraith.wav", gen_wail_wraith, 0.86),
    ("gurgle_mire.wav", gen_gurgle_mire, 0.88),
    ("clang_drowned.wav", gen_clang_drowned, 0.88),
    ("rumble_golem.wav", gen_rumble_golem, 0.88),
    ("enemy_death_flesh.wav", gen_enemy_death_flesh, 0.88),
    ("enemy_death_bone.wav", gen_enemy_death_bone, 0.88),
    ("boss_roar.wav", gen_boss_roar, 0.90),
    ("boss_phase2.wav", gen_boss_phase2, 0.90),
    ("boss_shockwave.wav", gen_boss_shockwave, 0.90),
    ("projectile_soul.wav", gen_projectile_soul, 0.86),
    ("projectile_venom.wav", gen_projectile_venom, 0.86),
    ("projectile_impact.wav", gen_projectile_impact, 0.88),
]


def generate_all() -> list[str]:
    """Generate all 15 mono bestiary, boss & spell SFX into `public/sfx/`."""
    os.makedirs(str(OUT_DIR), exist_ok=True)
    generated: list[str] = []
    for filename, builder, peak in CREATURE_GENERATORS:
        buf = builder()
        path = _save(filename, buf, peak=peak)
        generated.append(path)
    return generated


if __name__ == "__main__":
    paths = generate_all()
    print(f"Generated {len(paths)} creature/boss/spell SFX:")
    for p in paths:
        print(f"  - {p}")
