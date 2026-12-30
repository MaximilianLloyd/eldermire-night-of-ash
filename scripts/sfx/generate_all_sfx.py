"""
ELDERMIRE: NIGHT OF ASH — Master Python SFX Library Generator
Runs all 4 procedural DSP generators to produce the full mono 22.05kHz WAV library
in public/sfx/ ready for HRTF 3D geospaced spatial audio playback.
"""

import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)

import gen_foley
import gen_combat
import gen_creatures
import gen_world_ui
import gen_expansion_sfx


def main() -> None:
    t0 = time.perf_counter()
    outputs: list[str] = []
    for name, mod in [
        ("foley", gen_foley),
        ("combat", gen_combat),
        ("creatures", gen_creatures),
        ("world_ui", gen_world_ui),
        ("expansion", gen_expansion_sfx),
    ]:
        t_mod = time.perf_counter()
        files = mod.generate_all()
        outputs.extend(files)
        print(f"[SFX:{name}] generated {len(files)} wavs in {(time.perf_counter() - t_mod):.2f}s")
    print(f"[SFX] Total: {len(outputs)} mono 22.05kHz WAV files in {(time.perf_counter() - t0):.2f}s")


if __name__ == "__main__":
    main()
