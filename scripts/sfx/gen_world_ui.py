"""ELDERMIRE: NIGHT OF ASH — World Ambience, Wildlife, Interactables & Gothic UI SFX Generator.

Generates 26 mono PS1/PS2 dark-fantasy 22050 Hz 16-bit PCM .wav assets in public/sfx/:
  - 4 seamless 3D spatial environmental loops (3.5s-3.8s)
  - 4 geospaced distant nocturnal forest wildlife & ruin cues
  - 18 world interactables, loot chimes, consumables & gothic PS1 UI/fanfare SFX

Thin orchestrator barrel re-exporting generators from `world_loops`,
`world_wildlife`, `world_interact`, `world_ui_events`, and `world_utils`.
"""

from __future__ import annotations

import os
import sys
from typing import Callable

_HERE = os.path.dirname(os.path.abspath(__file__))
if _HERE not in sys.path:
    sys.path.insert(0, _HERE)

from dsp import OUT_DIR, SAMPLE_RATE, write_wav  # noqa: E402
from world_interact import (  # noqa: E402, F401
    gen_chest_open,
    gen_level_up,
    gen_monolith_hum,
    gen_pickup_common,
    gen_pickup_legendary,
    gen_pickup_rare,
    gen_seal_break,
    gen_shrine_kindle,
    gen_soul_absorb,
)
from world_loops import (  # noqa: E402, F401
    gen_loop_forest_wind,
    gen_loop_marsh_water,
    gen_loop_seal_hum,
    gen_loop_shrine_fire,
)
from world_ui_events import (  # noqa: E402, F401
    gen_consumable_drink,
    gen_consumable_homeward,
    gen_consumable_oil,
    gen_consumable_soul,
    gen_player_death,
    gen_ui_click,
    gen_ui_equip,
    gen_ui_open,
    gen_victory_fanfare,
)
from world_utils import (  # noqa: E402, F401
    NYQUIST_SAFE,
    TAU,
    _add_echo_taps,
    _apply_points,
    _brass_ensemble,
    _contour_osc,
    _crystal_chime,
    _fade_tail,
    _gothic_bell,
    _organ_chord,
    _sweeping_bandpass,
)
from world_wildlife import (  # noqa: E402, F401
    gen_ambient_bell,
    gen_ambient_crow,
    gen_ambient_owl,
    gen_ambient_wolf,
)

GENERATORS: list[tuple[str, Callable[[], list[float]], float]] = [
    # 4 Seamless 3D Spatial Loops
    ("loop_shrine_fire.wav", gen_loop_shrine_fire, 0.86),
    ("loop_seal_hum.wav", gen_loop_seal_hum, 0.84),
    ("loop_marsh_water.wav", gen_loop_marsh_water, 0.84),
    ("loop_forest_wind.wav", gen_loop_forest_wind, 0.82),
    # 4 Geospaced Distant Forest Wildlife / Ruin Cues
    ("ambient_owl.wav", gen_ambient_owl, 0.86),
    ("ambient_wolf.wav", gen_ambient_wolf, 0.86),
    ("ambient_bell.wav", gen_ambient_bell, 0.88),
    ("ambient_crow.wav", gen_ambient_crow, 0.86),
    # 18 World Interactables, Loot, Consumables & Gothic PS1 UI SFX
    ("shrine_kindle.wav", gen_shrine_kindle, 0.88),
    ("seal_break.wav", gen_seal_break, 0.90),
    ("chest_open.wav", gen_chest_open, 0.88),
    ("monolith_hum.wav", gen_monolith_hum, 0.86),
    ("pickup_common.wav", gen_pickup_common, 0.86),
    ("pickup_rare.wav", gen_pickup_rare, 0.88),
    ("pickup_legendary.wav", gen_pickup_legendary, 0.90),
    ("soul_absorb.wav", gen_soul_absorb, 0.86),
    ("level_up.wav", gen_level_up, 0.90),
    ("consumable_drink.wav", gen_consumable_drink, 0.88),
    ("consumable_oil.wav", gen_consumable_oil, 0.88),
    ("consumable_soul.wav", gen_consumable_soul, 0.88),
    ("consumable_homeward.wav", gen_consumable_homeward, 0.88),
    ("ui_click.wav", gen_ui_click, 0.84),
    ("ui_equip.wav", gen_ui_equip, 0.88),
    ("ui_open.wav", gen_ui_open, 0.84),
    ("player_death.wav", gen_player_death, 0.90),
    ("victory_fanfare.wav", gen_victory_fanfare, 0.90),
]


def generate_all() -> list[str]:
    """Generate all 26 world ambience, wildlife, interactable & UI .wav files."""
    written: list[str] = []
    for filename, fn, peak in GENERATORS:
        buf = fn()
        if not filename.startswith("loop_"):
            buf = _fade_tail(buf, fade_sec=0.04 if len(buf) > SAMPLE_RATE * 0.3 else 0.012)
        path = write_wav(filename, buf, peak=peak)
        written.append(path)
    return written


if __name__ == "__main__":
    paths = generate_all()
    print(f"[gen_world_ui] Generated {len(paths)} WAV files in {OUT_DIR}")
