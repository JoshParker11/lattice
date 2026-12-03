# Telugu Isle: visual prototype

A visual-style prototype for **Telugu Quest · The Island** (see `Spec v3`). It is written in raw WebGL2, with no libraries and no build step. It covers the look and feel only: the island board, the tile zoom and its scale, the stylized shader-only ocean, weather, the growth stages and the ambient life. The study mechanics are not implemented.

## Run

```powershell
./serve.ps1        # no-cache dev server on http://localhost:8125/
```

**Controls**
- Tap a tile to zoom in; use **Back to island** (or **Esc**) to return.
- **Drag** to pan.
- **Wheel** or **pinch** to zoom.
- **Right-drag** or **Q**/**E** to rotate.
- **H** hides the UI.

The panel follows your real clock by default. Its time presets let you preview dawn, day, golden hour, dusk and night. **Add lesson tile** raises a new hex out of the sea.

## What's in it

**Island board**
- Pointy-top hex tiles with a 5 m radius, built as masonry columns. The grass tops have soft lips, and a sandy skirt sits at the waterline.
- Tile kinds from the spec: the plaza with the **monolith**, whose rune rings light with words known; the word market; the workshop; the harbour with a dock and a moored rowboat; the notice board; and lesson tiles.

**Lesson tiles**
- Each has an NPC cottage with a wandering villager, a path, and a hidden grid of tree slots.
- There is one numbered tree per sentence set, procedurally built for all **14 growth stages**: mound with a number stake, seed, sprout, seedling, sapling with a support stake, through blossoms, fruit, birdhouse, roots and swing to the glowing elder tree.

**Ocean (shader-only, no simulation)**
- **Clear-water look.** The submerged hex board stays visible: stepped seabed columns, rocks, seaweed and ruined pillars. Colour shifts from turquoise in the shallows through teal to deep blue as depth grows (from the depth buffer), with refraction and animated caustics.
- **Coastline foam** comes from a signed-distance field of the island. It is a tiny render pass, rebuilt only when the tile layout changes (and each frame while a tile is rising).
- **Boat wakes** are analytic Kelvin wakes computed in the water shader from each boat's position and heading: two lacy foam arms, transverse ripples and a frothy trail. Nothing is simulated or stored.
- **Splash rings** (rising tiles, whale breaches, the Splash! button) are expanding, fading foam rings, passed to the shader as a short uniform list.
- **Lights on the water.** At night each light adds a glint and a shimmering reflection streak. Waterside lanterns, the dock lamp and boat lanterns get priority in the light budget.
- **Bloom** uses a soft-knee threshold above lit white, so foam, sails and spray don't glow; only real light sources do.

**Weather** (panel buttons; values ease smoothly between presets)

| Preset | What changes |
| --- | --- |
| Clear | Sun, cloud shadows, sparkles |
| Cloudy | Overcast, greyed palette, lamps come on early |
| Windy | Faster boats, choppier water, whitecaps, wider surf |
| Rain | Screen-space rain layers, ripple rings on the water, wet darkened surfaces |
| Storm | Dark slate palette, heavy slanted rain, whitecaps, lightning |
| Fog | Sea-fog banks that roll around the island and hug the water |
| Snow | Drifting flakes; snow slowly settles on roofs, grass and trees, and melts when the weather changes |

**Performance:** frame cost went from 3.0 ms to 1.9 ms on High (RTX 5070, 1024×768, render plus GPU sync), and 1.3 ms on Mobile quality. The GPU work alone is about 0.5 ms (shown in the HUD when the browser exposes the GPU timer). **Mobile quality** renders at 75% resolution with no MSAA, a 1024² shadow map, 4 shadow taps and a 3-level bloom.

**Lighting and ambience**
- Time of day follows the real clock, including moonlit nights.
- Lanterns, braziers, windows and elder trees flicker on at dusk.
- Drifting cloud shadows, soft shadows and back-lit foliage.
- Gulls, a breaching whale, chimney smoke, fireflies at night, light motes and sun shafts by day.
- Tilt-shift for the "miniature board" feel.

## Layout

```
src/main.js           bootstrap, camera (overview <-> tile zoom), picking, placement, HUD, frame loop
src/engine/           gl helpers, mesh builder, shaders, renderer (quality presets), waterFx, particles
src/world/hex.js      hex math (HEX_R, TOP, axial <-> world)
src/world/tiles.js    tile geometry (masonry, tops, skirt), per-kind content, seabed columns
src/world/props.js    procedural models incl. stageTree(stage) for the 14 growth stages
src/world/island.js   tile state, rise animation, seabed board, coastline for the sim
src/world/ambient.js  boats + wakes, gulls, whale, villagers, fireflies
src/world/sky.js      time-of-day + weather palette (WEATHER presets)
```

## Notes for agents

- **Adding a tile kind.** Add a function to `CONTENT` in `tiles.js`. Push lights with `kind: 'lantern' | 'fire' | 'window' | 'elder' | 'monolith'`, and emitters with `type: 'smoke' | 'ember'`.
- **Water effects.** `isle.fx.ring(x, z, size)` adds a splash ring; boats are passed with `fx.setBoats([{ x, z, fx, fz }])`.
- **Weather.** `isle.setWeather('storm')`; presets live in `WEATHER` in `sky.js`.
- **Debugging the water.** Set `isle.renderer.settings.waterDebug` to:
  - `1`: foam
  - `2`: depth
  - `3`: refraction
  - `4`: coast SDF
  - `5`: transmittance
- **Debug handle.** `window.isle` exposes `zoomIn(tile)`, `place(q, r)`, `setTime(h)`, `setWeather(name)`, `island`, `fx`, `renderer` and `cam`.

## Parchment UI kit

The study-screen UI prototype (lessons, review cards, tree card, tip book, letters) lives in [ui/](ui/README.md). Open `/ui/` on the dev server.

