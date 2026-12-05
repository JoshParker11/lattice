// Which tile goes where on one island, from the island model (src/game/islands.ts).
//
// Home: the totem square, the harbour, and villages that grow with the Known total.
// Lesson island: the harbour, the lumber camp (shadowing), the market (sorting, production, the
// quest board), orchards holding the set's sentence trees (TREES_PER_TILE each, spread out),
// villages for its words, and wild land everywhere else. Every land cell is raised.

import { DIRS, hexPos, key } from '../world/hex.js';
import { allocate, buildWorld } from '../world/worldmap.js';

export const TREES_PER_TILE = 6;
const LANDMARKS = ['temple', 'stepwell', 'shrine', 'banyan'];

/** A world for the island; a few seeds are tried in case a coastline leaves no room for the town. */
export function islandWorld(model) {
  for (let i = 0; i < 12; i++) {
    try {
      return buildWorld(model.seed + i * 7919, { radius: model.radius + (i >= 6 ? 1 : 0), isles: 0 });
    } catch {
      /* try the next seed */
    }
  }
  throw new Error(`Could not lay out the island ${model.id}`);
}

/** Tile definitions (without geometry) for every land cell. */
export function layoutTiles(world, model) {
  const st = world.starter;
  const used = new Set();
  const out = [];
  const add = (k, def) => {
    if (!k || used.has(k)) return false;
    used.add(k);
    const [q, r] = k.split(',').map(Number);
    out.push({ q, r, ...def });
    return true;
  };
  const a = world.cells.get(st.anchor.key);

  add(st.harbour.key, { kind: 'harbour', dock: st.harbour.dock });

  if (model.kind === 'home') {
    add(a.key, { kind: 'square', part: 'center' });
    DIRS.forEach(([dq, dr]) => {
      const [x, z] = hexPos(dq, dr);
      const l = Math.hypot(x, z);
      add(key(a.q + dq, a.r + dr), { kind: 'square', part: 'ring', out: [x / l, z / l] });
    });
    add(st.village, { kind: 'town', starter: true, houses: 3 });
    // A village for every 50 Known words (up to 6), on the mill cells and around the square.
    const towns = Math.min(6, Math.floor(model.known / 50));
    for (const k of [st.mill.saw, st.mill.yard, st.mill.house, st.market].slice(0, towns)) add(k, { kind: 'town', houses: 5 })
    for (let i = 4; i < towns; i++) add(allocate(world, used, 'town', st.anchor.key), { kind: 'town', houses: 5 });
  } else {
    add(st.mill.saw, { kind: 'millground', part: 'saw' });
    add(st.mill.yard, { kind: 'millground', part: 'yard' });
    add(st.mill.house, { kind: 'millground', part: 'house' });
    add(st.market, { kind: 'market' });
    add(st.village, { kind: 'town', starter: true, houses: 3 });
    // Orchards: the square's seven cells first (the island's heart), then outward.
    const n = Math.max(1, Math.ceil(model.trees.length / TREES_PER_TILE));
    const lm = LANDMARKS[model.seed % LANDMARKS.length];
    const orchardKeys = [a.key, ...DIRS.map(([dq, dr]) => key(a.q + dq, a.r + dr))];
    let part = 0;
    for (const k of orchardKeys) {
      if (part >= n) break;
      if (add(k, { kind: 'orchard', part, landmark: lm, lessonIndex: model.seed })) part++;
    }
    while (part < n) {
      const k = allocate(world, used, 'orchard', a.key);
      if (!k) break;
      add(k, { kind: 'orchard', part, landmark: lm, lessonIndex: model.seed });
      part++;
    }
    // One more village for every 15 villagers.
    const towns = Math.floor((model.awake + model.napping) / 15);
    for (let i = 0; i < towns; i++) add(allocate(world, used, 'town', st.village), { kind: 'town', houses: 4 + (i % 3) });
  }
  for (const k of world.cells.keys()) add(k, { kind: 'wild' });

  // Orchard tiles get their trees in order: tile part p holds trees [p*6, p*6+6).
  for (const t of out) if (t.kind === 'orchard') t.treeKeys = model.trees.slice(t.part * TREES_PER_TILE, (t.part + 1) * TREES_PER_TILE).map((x) => x.key);
  return out;
}
