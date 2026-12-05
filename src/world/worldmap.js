// The whole island, planned up front: a fixed hex map sized for ~10,000 words of learning.
// Topography, biomes and rivers are static (seeded); which cells are raised, and what goes on
// them (lesson orchards, towns, wild land), is decided as you learn and persisted by the game.
//
// Unraised land sits as shallows just under the sea, so the future island shows through the water.

import { hexPos, hexDistance, DIRS, key, HEX_R } from './hex.js';
import { fbm, hash2 } from '../engine/noise.js';

export const MAP_R = 17;                         // hex radius of the planning area
export const FRONT = [Math.SQRT1_2, Math.SQRT1_2]; // toward the default camera (+x +z)
export const LEVEL_H = 1.15;                       // metres per elevation level
export const topOf = (elev) => 1.0 + elev * LEVEL_H;

const DIR_VEC = DIRS.map(([dq, dr]) => { const [x, z] = hexPos(dq, dr); const l = Math.hypot(x, z); return [x / l, z / l]; });
export const dirVec = (i) => DIR_VEC[i];

export const BIOMES = {
  palm:     { name: 'Palm shore',     ground: [0.52, 0.62, 0.3],  sand: true },
  lotus:    { name: 'Lotus ponds',    ground: [0.38, 0.6, 0.3] },
  meadow:   { name: 'Meadow',         ground: [0.42, 0.6, 0.26] },
  paddy:    { name: 'Paddy terraces', ground: [0.46, 0.64, 0.24] },
  redearth: { name: 'Red earth',      ground: [0.62, 0.5, 0.3] },
  teak:     { name: 'Teak forest',    ground: [0.32, 0.48, 0.22] },
  coffee:   { name: 'Coffee hills',   ground: [0.3, 0.5, 0.24] },
  highland: { name: 'Highlands',      ground: [0.44, 0.5, 0.36] },
  delta:    { name: 'River delta',    ground: [0.44, 0.62, 0.28] },
};

// opts.radius: hex radius of the planning area (one lesson island is much smaller than the
// prototype's 10k-word map); opts.isles: how many dungeon islets to place offshore.
export function buildWorld(seed = 13, { radius = MAP_R, isles: isleCount = 3 } = {}) {
  const cells = new Map();
  const R = radius;
  const k = R / MAP_R; // coastline noise scales with the island
  // 1. Land mask: a noisy blob, flood-filled from the centre so it is one island.
  const cand = new Map();
  for (let q = -R - 1; q <= R + 1; q++)
    for (let r = -R - 1; r <= R + 1; r++) {
      const d = hexDistance(q, r, 0, 0);
      if (d > R) continue;
      const [x, z] = hexPos(q, r);
      const ang = Math.atan2(z, x);
      const edge = (12.9 + fbm(Math.cos(ang) * 1.6 + 5, Math.sin(ang) * 1.6 - 3, 3, seed) * 4.2 + fbm(x * 0.02, z * 0.02, 2, seed + 9) * 1.6) * k;
      if (d <= edge) cand.set(key(q, r), { q, r, x, z });
    }
  const stack = [key(0, 0)];
  while (stack.length) {
    const k = stack.pop();
    if (cells.has(k) || !cand.has(k)) continue;
    const c = cand.get(k);
    cells.set(k, { ...c, key: k });
    for (const [dq, dr] of DIRS) stack.push(key(c.q + dq, c.r + dr));
  }
  const land = (q, r) => cells.get(key(q, r));
  // 2. Distance to the sea (in hexes).
  for (const c of cells.values()) c.coast = 99;
  let frontier = [...cells.values()].filter((c) => DIRS.some(([dq, dr]) => !land(c.q + dq, c.r + dr)));
  frontier.forEach((c) => (c.coast = 0));
  for (let d = 1; frontier.length; d++) {
    const next = [];
    for (const c of frontier) for (const [dq, dr] of DIRS) { const n = land(c.q + dq, c.r + dr); if (n && n.coast > d) { n.coast = d; next.push(n); } }
    frontier = next;
  }
  // 3. Elevation: mountains toward the back of the view, low country toward the front coast.
  const span = R * HEX_R * Math.sqrt(3);
  for (const c of cells.values()) {
    const back = -(c.x * FRONT[0] + c.z * FRONT[1]) / span;
    let e = 0.5 + back * 1.0 + fbm(c.x * 0.028 + 3, c.z * 0.028 - 7, 4, seed + 1) * 0.6;
    e = Math.max(0, e) * Math.min(1, (c.coast + 0.5) / 3.5);
    c.elev = Math.max(0, Math.min(5, Math.round(e * 5)));
  }
  // 4. Starter town on the front coast (flat), chosen before smoothing so it stays at sea level.
  const starter = pickStarter(cells, land);
  for (const k of starter.flat) { const c = cells.get(k); c.elev = 0; c.fixed = true; }
  for (let it = 0; it < 4; it++)
    for (const c of cells.values())
      for (const [dq, dr] of DIRS) {
        const n = land(c.q + dq, c.r + dr);
        if (n && n.elev > c.elev + 1 && !n.fixed) n.elev = c.elev + 1;
      }
  // 5. Moisture and rivers.
  for (const c of cells.values()) c.moist = 0.5 + fbm(c.x * 0.035 - 11, c.z * 0.035 + 4, 3, seed + 2) * 0.6 + (c.coast <= 1 ? 0.08 : 0);
  starter.rivers = carveRivers(cells, land, starter, seed);
  for (const c of cells.values()) if (c.river) for (const [dq, dr] of DIRS) { const n = land(c.q + dq, c.r + dr); if (n) n.moist += 0.12; }
  // 6. Biomes.
  for (const c of cells.values()) {
    const m = c.moist, e = c.elev;
    let b;
    if (e >= 4) b = 'highland';
    else if (e === 3) b = m > 0.55 ? 'coffee' : 'teak';
    else if (e >= 1) b = m > 0.66 ? 'paddy' : m > 0.42 ? 'meadow' : 'redearth';
    else b = c.river && c.coast === 0 ? 'delta' : c.coast <= 1 && m < 0.62 ? 'palm' : m > 0.64 ? 'lotus' : 'meadow';
    c.biome = b;
    // Growth order: the island spreads out from the harbour town, uphill last.
    const [ax, az] = hexPos(starter.anchor.q, starter.anchor.r);
    c.prio = Math.hypot(c.x - ax, c.z - az) / (HEX_R * 1.6) + e * 0.35 + hash2(c.q, c.r, seed + 5) * 1.2;
  }
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  const isles = isleCount ? offshoreSites(cells, starter, isleCount) : [];
  const pts = [...cells.values()].map((c) => [c.x, c.z]).concat(isles.flatMap((s) => s.tiles.map((t) => hexPos(t.q, t.r))));
  for (const [x, z] of pts) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z); }
  const pad = HEX_R * 5;
  const size = Math.max(maxX - minX, maxZ - minZ) + pad * 2;
  return { cells, starter, seed, isles, rect: [(minX + maxX) / 2 - size / 2, (minZ + maxZ) / 2 - size / 2, size] };
}

// Islets off the coast for dungeons (real-world sources): three hexes each, two hexes of open
// water from any planned land so the island can never grow into them, near the starter town and
// off to the left of the default view, spread around the coast.
function offshoreSites(cells, starter, n) {
  const LEFT = [-FRONT[1], FRONT[0]];
  const minDist = (q, r) => { let d = Infinity; for (const c of cells.values()) { const h = hexDistance(q, r, c.q, c.r); if (h < d) d = h; if (d < 3) return d; } return d; };
  const [hx, hz] = hexPos(...starter.harbour.key.split(',').map(Number));
  const out = [];
  const cand = [];
  for (let q = -28; q <= 28; q++) for (let r = -28; r <= 28; r++) {
    if (cells.has(key(q, r))) continue;
    const [x, z] = hexPos(q, r);
    const d = Math.hypot(x - hx, z - hz);
    if (d > HEX_R * 22) continue;
    for (let a = 0; a < 6; a++) {
      const b = (a + 1) % 6;
      const tri = [[q, r], [q + DIRS[a][0], r + DIRS[a][1]], [q + DIRS[b][0], r + DIRS[b][1]]];
      if (tri.some(([tq, tr]) => Math.abs(tq) > 29 || Math.abs(tr) > 29 || minDist(tq, tr) < 3)) continue;
      cand.push({ q, r, a, b, tri, x, z, s: d / HEX_R - 0.35 * ((x - hx) * LEFT[0] + (z - hz) * LEFT[1]) / HEX_R });
      break;
    }
  }
  cand.sort((u, v) => u.s - v.s);
  for (const c of cand) {
    if (out.length >= n) break;
    if (out.some((o) => hexDistance(o.q, o.r, c.q, c.r) < 7)) continue;
    out.push({ q: c.q, r: c.r, tiles: c.tri.map(([q, r], i) => ({ q, r, key: key(q, r), part: ['gate', 'ruin', 'shrine'][i] })) });
  }
  return out;
}

function pickStarter(cells, land) {
  const all = [...cells.values()];
  const dotF = (c) => c.x * FRONT[0] + c.z * FRONT[1];
  // Square: a cell three hexes in from the front coast, with all six neighbours on land.
  const anchor = all.filter((c) => c.coast === 3 && DIRS.every(([dq, dr]) => land(c.q + dq, c.r + dr))).sort((a, b) => dotF(b) - dotF(a))[0];
  const square = [anchor.key, ...DIRS.map(([dq, dr]) => key(anchor.q + dq, anchor.r + dr))];
  const used = new Set(square);
  const near = (c) => hexDistance(c.q, c.r, anchor.q, anchor.r);
  // Harbour: the nearest coastal cell, dock toward the open sea in front.
  const seaDirs = (c) => DIRS.map((d, i) => i).filter((i) => !land(c.q + DIRS[i][0], c.r + DIRS[i][1]));
  const harbourCell = all.filter((c) => c.coast === 0 && !used.has(c.key)).sort((a, b) => near(a) - near(b) || dotF(b) - dotF(a))[0];
  const dock = seaDirs(harbourCell).sort((i, j) => (DIR_VEC[j][0] * FRONT[0] + DIR_VEC[j][1] * FRONT[1]) - (DIR_VEC[i][0] * FRONT[0] + DIR_VEC[i][1] * FRONT[1]))[0];
  used.add(harbourCell.key);
  // Lumber camp: three mutually adjacent cells, the saw cell on a coast whose sea edge runs across
  // the view so the water wheel faces the camera.
  let mill = null;
  const coastal = all.filter((c) => c.coast === 0 && !used.has(c.key)).sort((a, b) => near(a) - near(b));
  outer: for (const s of coastal) {
    if (near(s) > 6) break;
    for (const i of seaDirs(s)) {
      const v = DIR_VEC[i];
      if (Math.abs(v[0] * FRONT[0] + v[1] * FRONT[1]) > 0.55) continue;
      for (let a = 0; a < 6; a++) {
        const A = land(s.q + DIRS[a][0], s.r + DIRS[a][1]), Bc = land(s.q + DIRS[(a + 1) % 6][0], s.r + DIRS[(a + 1) % 6][1]);
        const n1 = A, n2 = Bc;
        if (!n1 || !n2 || used.has(n1.key) || used.has(n2.key)) continue;
        if (hexDistance(n1.q, n1.r, n2.q, n2.r) !== 1) continue;
        const [house, yard] = dotF(n1) < dotF(n2) ? [n1, n2] : [n2, n1];
        mill = { saw: s.key, yard: yard.key, house: house.key, sea: i };
        break outer;
      }
    }
  }
  [mill.saw, mill.yard, mill.house].forEach((k) => used.add(k));
  // Market, village, first lesson orchard and a wild tile around the square.
  const ring = [...used].flatMap((k) => { const c = cells.get(k); return DIRS.map(([dq, dr]) => land(c.q + dq, c.r + dr)); })
    .filter((c) => c && !used.has(c.key)).filter((c, i, arr) => arr.indexOf(c) === i).sort((a, b) => near(a) - near(b) || dotF(b) - dotF(a));
  const take = (pred = () => true) => { const c = ring.find((x) => !used.has(x.key) && pred(x)); used.add(c.key); return c.key; };
  const market = take((c) => hexDistance(c.q, c.r, harbourCell.q, harbourCell.r) <= 2);
  const village = take();
  const lesson1 = take();
  const wild = take();
  const flat = [...square, harbourCell.key, mill.saw, mill.yard, mill.house, market, village];
  return { anchor: { q: anchor.q, r: anchor.r, key: anchor.key }, square, harbour: { key: harbourCell.key, dock }, mill, market, village, lesson1, wild, flat };
}

function carveRivers(cells, land, starter, seed) {
  const avoid = new Set([...starter.flat]);
  const sources = [...cells.values()].filter((c) => c.elev >= 4).sort((a, b) => hash2(a.q, a.r, seed + 3) - hash2(b.q, b.r, seed + 3));
  const picked = [];
  for (const s of sources) {
    if (picked.length >= 3) break;
    if (picked.some((p) => hexDistance(p.q, p.r, s.q, s.r) < 7)) continue;
    picked.push(s);
  }
  const rivers = [];
  for (const src of picked) {
    const path = [src];
    const seen = new Set([src.key]);
    let c = src, ok = false;
    for (let step = 0; step < 40; step++) {
      // Reaching the sea ends the river.
      const sea = DIRS.findIndex(([dq, dr]) => !land(c.q + dq, c.r + dr));
      if (sea >= 0 && c.elev === 0) { c.riverOut = sea; ok = true; break; }
      let best = null, bestS = Infinity;
      DIRS.forEach(([dq, dr], i) => {
        const n = land(c.q + dq, c.r + dr);
        if (!n || seen.has(n.key) || avoid.has(n.key) || n.elev > c.elev) return;
        const s = n.elev * 10 + n.coast + hash2(n.q, n.r, seed + 4) * 2.5;
        if (s < bestS) { bestS = s; best = { n, i }; }
      });
      if (!best) break;
      c.riverOut = best.i;
      seen.add(best.n.key);
      path.push(best.n);
      c = best.n;
    }
    if (!ok) { path.forEach((p) => delete p.riverOut); continue; }
    path.forEach((p, i) => {
      p.river = true;
      if (i > 0) { const prev = path[i - 1]; p.riverIn = (p.riverIn || []).concat(DIRS.findIndex(([dq, dr]) => prev.q === p.q + dq && prev.r === p.r + dr)); }
    });
    rivers.push(path.map((p) => p.key));
  }
  return rivers;
}

// Choose the next cell to raise. kind: 'orchard' | 'town' | 'wild'; near: a key to stay next to.
export function allocate(world, raised, kind, near = null) {
  const best = { c: null, s: Infinity };
  const nearC = near ? world.cells.get(near) : null;
  for (const k of raised) {
    const c = world.cells.get(k);
    for (const [dq, dr] of DIRS) {
      const n = world.cells.get(key(c.q + dq, c.r + dr));
      if (!n || raised.has(n.key)) continue;
      let s = n.prio;
      if (nearC) s += hexDistance(n.q, n.r, nearC.q, nearC.r) * 0.9;
      if (kind === 'town') s += n.elev * 0.6 + (n.biome === 'highland' ? 3 : 0);
      if (kind === 'wild') s -= n.elev * 0.25 + (n.river ? 0.5 : 0);
      if (kind === 'orchard') s += Math.abs(n.elev - 1.5) * 0.15;
      if (s < best.s) { best.s = s; best.c = n; }
    }
  }
  return best.c?.key || null;
}

// For the planner: how many land cells, and how the 10k-word budget fits.
export function capacity(world) {
  return { land: world.cells.size };
}
