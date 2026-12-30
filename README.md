# ELDERMIRE: NIGHT OF ASH

A sprawling web-based **PS1/PS2 dark-forest exploration & action-RPG** built with **TypeScript**, **Three.js**, **Web Audio**, and **Sculta (`sculta-3d`)** low-poly 3D modeling.

You awaken in the Lantern Clearing as **The Ancient Cursed Knight**, bound by a forgotten oath to shatter the **Three Elder Seals** scattered across Eldermire and confront **The Ashen Sovereign** atop the Obsidian Citadel.

## Running the Game

```bash
npm install
npm run dev
```

Or build for production:

```bash
npm run build
npm run preview
```

## Controls

| Action | Binding |
|---|---|
| Move | `W` `A` `S` `D` |
| Camera Orbit | Click canvas to lock Mouse (or `Left` / `Right` arrows) |
| Light Attack (3-hit combo) | `Left Click` |
| Heavy Attack / Weapon Art | `Right Click` |
| Guard / Timed Parry | `F` or `C` |
| Dodge Roll (with i-frames) | `Space` |
| Sprint | `Shift` |
| Target Lock-On | `Q` or `Middle Click` |
| Interact / Loot / Shrine / Seal | `E` |
| Swap Primary / Secondary Weapon | `X` or `Mouse Wheel` |
| Quick Consumables | `1` / `H` (Crimson Draught), `2` (Moondew Tonic), `3` (Ember Resin), `4` (Frost Oil), `5` (Soul Vessel), `6` (Homeward Cinder) |
| Inventory, Equipment & Level-Up | `I` or `Tab` |
| Fog-of-War Parchment Map & Fast Travel | `M` |
| Toggle Third-Person / First-Person (*King's Field* view) | `V` |
| Pause & PS1/PS2 Visual Settings | `Esc` or `P` |

## World & Features

- **Authentic PS1/PS2 Visual Pipeline**: Low-res internal render buffer (`PS1 270p`, `PS2 400p`, `Crisp 720p`), clip-space GTE vertex snapping, 4×4 Bayer ordered dithering, color-depth quantization, CRT scanlines, procedural nearest-neighbor pixel textures, and exponential night fog.
- **Sprawling 520×520 Continuous Open World (7 Seamless Biomes)**:
  1. **The Lantern Clearing** — Sanctuary Hearth & starter ruins
  2. **Whispering Pines & Gallows Road** — The Hanged Chapel (*Vaelor, the Gallows Butcher*)
  3. **The Moss-Drowned Ruins** — Sunken Colonnade, Crypt & First Elder Seal
  4. **Blackwater Marsh** — Boardwalks, bog water & Witches' Stone Circle (*Mire-Lord Gorgath*)
  5. **The Moonlit Barrows** — Graveyard Ridge, Barrow of the Forgotten King (*Ser Aldric*) & Second Elder Seal
  6. **Briar Hollow & Fungal Deep** — Bioluminescent deep & World-Root Shrine (*Briar-Heart Ancient*) & Third Elder Seal
  7. **The Obsidian Citadel** — Bridge of Cinders & Coliseum Throne (*The Ashen Sovereign*, multi-phase boss)
- **Arsenal, Relics & Progression**:
  - **20 handcrafted weapons** across 6 classes (`dagger`, `sword`, `axe`, `polearm`, `greatsword`, `scythe`) plus procedural prefix/rarity enemy drops, stat comparisons, and Soul XP salvaging.
  - **12 passive relics**, **6 consumables**, **12 ancient Lore Monoliths**, and **4 attributes** (`VIT`, `STR`, `DEX`, `END`).
  - **LocalStorage Save System** + Fog-of-War Parchment Map with Fast Travel between kindled Sanctuary Shrines.
- **Procedural Dark-Forest Web Audio Engine**: Biome-reactive ambient wind & minor drones, war-drum boss music, surface footsteps, metallic parry *CLANG*s, and PS1 RPG chimes.

## 3D Asset Pipeline (Sculta & Blender)

- Hero low-poly `.glb` models in `public/models/` are built from parametric `.sculta` scripts in `models_src/` using `sculta-3d`:
  ```bash
  for f in models_src/*.sculta; do
    npx -y sculta-3d eval --scene --out "public/models/$(basename "$f" .sculta).glb" "$f"
  done
  ```
- An optional Blender Python generator is also included at `scripts/generate_blender_models.py`.
