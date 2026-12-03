# Telugu Isle: visual prototype

A visual-style prototype for **Telugu Quest · The Island** (see `Spec v3`). It is written in raw WebGL2, with no libraries and no build step. It covers the look and feel only: the island board, the tile zoom and its scale, the stylized ocean, the growth stages and the ambient life. The study mechanics are not implemented.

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

**Ocean**
- **Clear-water look.** The submerged hex board stays visible: stepped seabed columns, rocks, seaweed and ruined pillars. Colour shifts from turquoise in the shallows through teal to deep blue as depth grows (from the depth buffer), with refraction and animated caustics.
- **Surface sparkle.** Little white sparkle dashes, after the second reference image.
- **Coastline foam.** The foam is computed from a **signed-distance field of the island**, rebuilt whenever tiles change. It has a hugging line, lapping bands and a crackle network.
- **GPU wave simulation.** A 512² wave equation runs on the GPU, and the island acts as a reflective obstacle. Boats, whale breaches, swells and rising tiles push impulses into it. Waves bounce off the coast, and the foam they generate shows on the surface.
- **Stylized boat wakes.** Two sailboats loop the island. Each leaves a lacy V of foam that drifts outward and fades.
- **Rising tiles.** New tiles rise out of the sea with a splash ring, spray particles and churned foam. The shoreline reshapes immediately.

**Lighting and ambience**
- Time of day follows the real clock, including moonlit nights.
- Lanterns, braziers, windows and elder trees flicker on at dusk.
- Drifting cloud shadows, soft shadows and back-lit foliage.
- Gulls (whose shadows cross the island), a breaching whale, chimney smoke, fireflies at night, and light motes and sun shafts by day.
- Tilt-shift and bloom for the "miniature board" feel.

## Layout

```
src/main.js           bootstrap, camera (overview <-> tile zoom), picking, placement, HUD, frame loop
src/engine/           gl helpers, mesh builder, shaders, renderer, water sim, particles
src/world/hex.js      hex math (HEX_R, TOP, axial <-> world)
src/world/tiles.js    tile geometry (masonry, tops, skirt), per-kind content, seabed columns
src/world/props.js    procedural models incl. stageTree(stage) for the 14 growth stages
src/world/island.js   tile state, rise animation, seabed board, coastline for the sim
src/world/ambient.js  boats + wakes, gulls, whale, villagers, fireflies
src/world/sky.js      time-of-day palette (incl. water colours)
```

## Notes for agents

- **Adding a tile kind.** Add a function to `CONTENT` in `tiles.js`. Push lights with `kind: 'lantern' | 'fire' | 'window' | 'elder' | 'monolith'`, and emitters with `type: 'smoke' | 'ember'`.
- **Pushing the water.** `sim.splat(x, z, radius, dHeight, dVelocity, foam, ring)`.
- **Debugging the water.** Set `isle.renderer.settings.waterDebug` to:
  - `1`: foam
  - `2`: depth
  - `3`: refraction
  - `4`: coast SDF
  - `5`: transmittance
- **Debug handle.** `window.isle` exposes `zoomIn(tile)`, `place(q, r)`, `setTime(h)`, `island`, `sim` and `cam`.
