"""Procedural PS1/PS2 dark-fantasy foley & locomotion SFX generator
for ELDERMIRE: NIGHT OF ASH (Ancient Cursed Knight).

Produces 16 crisp, punchy, tactile 22050 Hz `.wav` assets in `public/sfx/`:
  - Footsteps (dirt, grass, stone, water, wood x2 variations each)
  - Armor & locomotion (armor_clink, roll_start, roll_land, jump_hop,
    land_heavy, water_wade)

Thin orchestrator barrel re-exporting generators from `foley_steps`,
`foley_move`, and `foley_utils`.
"""

from __future__ import annotations

import os
import sys

_HERE = os.path.dirname(os.path.abspath(__file__))
if _HERE not in sys.path:
    sys.path.insert(0, _HERE)

from dsp import OUT_DIR, write_wav  # noqa: E402
from foley_move import (  # noqa: E402, F401
    _gen_armor_clink,
    _gen_jump_hop,
    _gen_land_heavy,
    _gen_roll_land,
    _gen_roll_start,
    _gen_water_wade,
)
from foley_steps import (  # noqa: E402, F401
    _gen_footstep_dirt,
    _gen_footstep_grass,
    _gen_footstep_stone,
    _gen_footstep_water,
    _gen_footstep_wood,
)
from foley_utils import (  # noqa: E402, F401
    _env_bell,
    _fade_edges,
    _finalize,
    _fit_length,
    _make_chainmail_jangle,
    _make_droplet_bloop,
    _make_gravel_grains,
    _make_plate_knock,
    _make_wood_creak,
    _norm,
    _swept_bandpass,
)


def generate_all() -> list[str]:
    """Synthesize and write all 16 foley & locomotion WAV files into public/sfx/."""
    os.makedirs(OUT_DIR, exist_ok=True)
    specs: list[tuple[str, list[float]]] = [
        ("footstep_dirt_1.wav", _gen_footstep_dirt(1)),
        ("footstep_dirt_2.wav", _gen_footstep_dirt(2)),
        ("footstep_grass_1.wav", _gen_footstep_grass(1)),
        ("footstep_grass_2.wav", _gen_footstep_grass(2)),
        ("footstep_stone_1.wav", _gen_footstep_stone(1)),
        ("footstep_stone_2.wav", _gen_footstep_stone(2)),
        ("footstep_water_1.wav", _gen_footstep_water(1)),
        ("footstep_water_2.wav", _gen_footstep_water(2)),
        ("footstep_wood_1.wav", _gen_footstep_wood(1)),
        ("footstep_wood_2.wav", _gen_footstep_wood(2)),
        ("armor_clink.wav", _gen_armor_clink()),
        ("roll_start.wav", _gen_roll_start()),
        ("roll_land.wav", _gen_roll_land()),
        ("jump_hop.wav", _gen_jump_hop()),
        ("land_heavy.wav", _gen_land_heavy()),
        ("water_wade.wav", _gen_water_wade()),
    ]
    paths: list[str] = []
    for filename, samples in specs:
        out_path = write_wav(filename, samples, peak=0.88)
        paths.append(out_path)
    return paths


if __name__ == "__main__":
    written = generate_all()
    print(f"[gen_foley] generated {len(written)} foley SFX in {OUT_DIR}")
