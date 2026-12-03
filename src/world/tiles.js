// Tile geometry: masonry hex columns, painted grass tops with a soft lip, sandy skirts,
// and the per-kind content (plaza monolith, market, workshop, harbour, board, lesson groves).
// Everything is built in tile-local space; y = TOP is the walkable top surface.

import { MeshBuilder, MAT, addBox, addBlob, vary, mix3, stamp, rotY } from '../engine/meshBuilder.js';
import { noise2 } from '../engine/noise.js';
import { v3 } from '../engine/math.js';
import { HEX_R, HEX_IN, TOP, BED, hexCorner } from './hex.js';
import * as P from './props.js';
import * as P2 from './buildings.js';

const TAU = Math.PI * 2;
const STONE = [0.55, 0.6, 0.6];
const UNDER = [0.36, 0.5, 0.46];

// Stacked stone blocks around a hex column from y0 to y1. Bigger, plainer blocks deeper down.
export function masonry(mb, rand, y0, y1, { rad = HEX_R, tone = STONE, cheap = false } = {}) {
  for (let side = 0; side < 6; side++) {
    const a = hexCorner(side, rad), b = hexCorner(side + 1, rad);
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const e = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
    const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const ml = Math.hypot(mid[0], mid[1]);
    const n = [mid[0] / ml, mid[1] / ml];
    const ry = Math.atan2(-e[1], e[0]);
    let y = y1;
    while (y > y0 + 0.05) {
      const deep = y < -2;
      const rh = Math.min(y - y0, cheap || deep ? 0.9 + rand() * 0.5 : 0.42 + rand() * 0.22);
      let t = -rand() * 0.4;
      while (t < len) {
        const bw = (cheap || deep ? 1.4 + rand() * 1.0 : 0.75 + rand() * 0.7);
        const t0 = Math.max(t, 0), t1 = Math.min(t + bw, len);
        if (t1 - t0 > 0.15) {
          const c = (t0 + t1) / 2, out = -0.24 + rand() * 0.09;
          const center = [a[0] + e[0] * c + n[0] * out, y - rh / 2, a[1] + e[1] * c + n[1] * out];
          const depthK = Math.min(1, Math.max(0, -y / 4));
          const col = vary(mix3(tone, UNDER, depthK), rand, 0.1);
          addBox(mb, center, [t1 - t0 - 0.05, rh - 0.05, 0.5], col, MAT.STONE,
            { ry, bevel: deep || cheap ? 0 : 0.07, ao: 1, aoBottom: deep ? 0.8 : 0.7 });
        }
        t += bw;
      }
      y -= rh;
    }
  }
}

// Hex top surface: subdivided fan, gentle noise, rounded lip at the rim.
export function hexTop(mb, rand, y, col, mat, { n = 7, rad = HEX_R, lip = 0.16, seed = 0, noiseAmp = 0.05 } = {}) {
  const corners = [0, 1, 2, 3, 4, 5, 6].map((i) => hexCorner(i, rad));
  const point = (i, a, b) => {
    const c0 = corners[i], c1 = corners[i + 1];
    let x = (c0[0] * a + c1[0] * b) / n, z = (c0[1] * a + c1[1] * b) / n;
    const ring = a + b;
    let h = y + noise2(x * 0.4 + seed, z * 0.4, 5) * noiseAmp;
    let k = 0;
    if (ring === n) { h = y - lip; x *= 1.015; z *= 1.015; k = 1; }
    else if (ring === n - 1) { h = y - lip * 0.18; k = 0.35; }
    const l = Math.hypot(x, z) || 1;
    const nr = v3.norm([(x / l) * k * 1.3, 1, (z / l) * k * 1.3]);
    const shade = 1 - k * 0.12;
    const cv = col.map((c) => c * shade);
    return { p: [x, h, z], n: nr, c: cv, ao: 1 - k * 0.25 };
  };
  for (let i = 0; i < 6; i++)
    for (let a = 0; a < n; a++)
      for (let b = 0; a + b < n; b++) {
        const v0 = point(i, a, b), v1 = point(i, a + 1, b), v2 = point(i, a, b + 1);
        for (const v of [v0, v1, v2]) mb.vert(v.p, v.n, v.c, mat, 0, v.ao);
        if (a + b < n - 1) {
          const v3_ = point(i, a + 1, b + 1);
          for (const v of [v1, v3_, v2]) mb.vert(v.p, v.n, v.c, mat, 0, v.ao);
        }
      }
}

// Sand/pebble skirt where the column meets the water.
function skirt(mb, rand) {
  const rIn = HEX_R * 0.98, rOut = HEX_R + 1.1;
  for (let i = 0; i < 6; i++) {
    const segs = 4;
    for (let s = 0; s < segs; s++) {
      const t0 = s / segs, t1 = (s + 1) / segs;
      const c0 = hexCorner(i), c1 = hexCorner(i + 1);
      const p = (t, r) => { const x = c0[0] + (c1[0] - c0[0]) * t, z = c0[1] + (c1[1] - c0[1]) * t; const k = r / HEX_R; return [x * k, 0, z * k]; };
      const a = p(t0, rIn), b = p(t1, rIn), c = p(t1, rOut), d = p(t0, rOut);
      a[1] = b[1] = 0.22; c[1] = d[1] = -0.7;
      mb.quad(a, d, c, b, vary([0.86, 0.79, 0.6], rand, 0.04), MAT.SAND);
    }
  }
}

// ---------------------------------------------------------------- decoration helpers
function scatterRim(ctx, count, kinds, { minR = 3.7, maxR = 4.35, backOnly = false, avoid = [] } = {}) {
  const { mb, rand } = ctx;
  for (let i = 0; i < count; i++) {
    const a = rand() * TAU, r = minR + rand() * (maxR - minR);
    const x = Math.sin(a) * r, z = Math.cos(a) * r;
    if (backOnly && x + z > -1.5) continue;
    if (avoid.some(([ax, az, ar]) => Math.hypot(x - ax, z - az) < ar)) continue;
    const kind = kinds[Math.floor(rand() * kinds.length)];
    placeDecor(ctx, kind, x, z);
  }
}

const PROTOS = new Map();
function proto(name, make) {
  if (!PROTOS.has(name)) PROTOS.set(name, make());
  return PROTOS.get(name);
}

export function placeDecor(ctx, kind, x, z, s = 1) {
  const { mb, rand } = ctx;
  const ry = rand() * TAU, y = TOP;
  const variant = Math.floor(rand() * 3);
  switch (kind) {
    case 'pine': stamp(mb, proto('pine' + variant, () => P.pine(mulberry(11 + variant), 1)), x, y - 0.05, z, ry, s * (0.75 + rand() * 0.45)); break;
    case 'bush': stamp(mb, proto('bush' + variant, () => P.bush(mulberry(21 + variant))), x, y, z, ry, s * (0.7 + rand() * 0.6)); break;
    case 'fern': stamp(mb, proto('fern' + variant, () => P.fern(mulberry(31 + variant))), x, y, z, ry, s * (0.8 + rand() * 0.5)); break;
    case 'grass': stamp(mb, proto('grass' + variant, () => P.grassClump(mulberry(41 + variant))), x, y - 0.03, z, ry, s * (0.9 + rand() * 0.6)); break;
    case 'flowers': stamp(mb, proto('flowers' + variant, () => P.flowers(mulberry(51 + variant), [[1, 0.97, 0.92], [1, 0.85, 0.35], [0.8, 0.6, 1]][variant])), x, y - 0.02, z, ry, s); break;
    case 'mushrooms': stamp(mb, proto('mush' + variant, () => P.mushrooms(mulberry(61 + variant))), x, y - 0.02, z, ry, s); break;
    case 'rock': stamp(mb, proto('rock' + variant, () => P.rock(mulberry(71 + variant))), x, y - 0.1, z, ry, s * (0.3 + rand() * 0.5)); break;
    case 'redtree': stamp(mb, proto('red' + variant, () => P.broadleaf(mulberry(81 + variant), [0.8, 0.3, 0.26], 1).mb), x, y - 0.05, z, ry, s * (0.9 + rand() * 0.25)); break;
    case 'greentree': stamp(mb, proto('green' + variant, () => P.broadleaf(mulberry(91 + variant), [0.34, 0.58, 0.27], 1).mb), x, y - 0.05, z, ry, s * (0.85 + rand() * 0.3)); break;
  }
}

export function mulberry(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pavers(ctx, cx, cz, rad, count) {
  const { mb, rand } = ctx;
  for (let i = 0; i < count; i++) {
    const a = rand() * TAU, r = Math.sqrt(rand()) * rad;
    const x = cx + Math.sin(a) * r, z = cz + Math.cos(a) * r;
    const w = 0.45 + rand() * 0.3;
    addBox(mb, [x, TOP - 0.02, z], [w, 0.12, w * (0.8 + rand() * 0.4)], vary([0.6, 0.64, 0.64], rand, 0.1), MAT.PAVER, { ry: rand() * TAU, bevel: 0.05 });
  }
}

function pathStrip(ctx, pts, width, mat = MAT.DIRT, col = [0.55, 0.42, 0.3]) {
  const { mb, rand } = ctx;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
    const steps = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.5);
    for (let s = 0; s < steps; s++) {
      const t = (s + 0.5) / steps;
      const x = ax + (bx - ax) * t + (rand() - 0.5) * 0.15, z = az + (bz - az) * t + (rand() - 0.5) * 0.15;
      addBlob(mb, rand, [x, TOP - 0.01, z], width * (0.8 + rand() * 0.3), vary(col, rand, 0.06), mat, { subdiv: 1, squash: 0.08, jitter: 0.1, normalMode: 'cluster' });
    }
  }
}

function lantern(ctx, x, z, ry = 0, shore = false) {
  const lp = proto('lantern', () => P.lanternPost(mulberry(5)));
  stamp(ctx.mb, lp.mb, x, TOP, z, ry);
  const l = rotY(lp.light, ry);
  ctx.lights.push({ pos: [x + l[0], TOP + l[1], z + l[2]], color: [1, 0.7, 0.36], intensity: 2.2, radius: 4.2, kind: 'lantern', shore });
}

function brazier(ctx, x, z) {
  const b = proto('brazier', () => P.brazier(mulberry(6)));
  stamp(ctx.mb, b.mb, x, TOP, z);
  ctx.lights.push({ pos: [x, TOP + b.light[1], z], color: [1, 0.6, 0.25], intensity: 3.2, radius: 6.5, kind: 'fire' });
  ctx.emitters.push({ type: 'ember', pos: [x, TOP + 1.0, z] });
}

function house(ctx, x, z, ry, roof) {
  const c = P.cottage(ctx.rand, roof);
  stamp(ctx.mb, c.mb, x, TOP - 0.05, z, ry);
  const w = (p) => { const r = rotY(p, ry); return [x + r[0], TOP + r[1], z + r[2]]; };
  ctx.emitters.push({ type: 'smoke', pos: w(c.chimney) });
  ctx.lights.push({ pos: w(c.lantern), color: [1, 0.72, 0.38], intensity: 1.6, radius: 3.5, kind: 'lantern' });
  ctx.lights.push({ pos: w(c.window), color: [1, 0.66, 0.32], intensity: 1.2, radius: 4.5, kind: 'window' });
  return c;
}

// ---------------------------------------------------------------- content per tile kind
const ROOFS = [[0.78, 0.32, 0.24], [0.27, 0.55, 0.55], [0.38, 0.38, 0.62], [0.82, 0.55, 0.22], [0.55, 0.32, 0.5], [0.28, 0.48, 0.68]];
const FRONT = Math.PI / 4; // rotation that faces the camera (camera sits toward +x +z)

const CONTENT = {
  plaza(ctx) {
    const m = proto('monolith', () => P.monolith(mulberry(3)));
    stamp(ctx.mb, m.mb, 0, TOP - 0.05, 0, 0.3);
    ctx.lights.push({ pos: [0, TOP + m.light[1], 0], color: [0.45, 0.85, 1.0], intensity: 3.5, radius: 8, kind: 'monolith' });
    pavers(ctx, 0, 0, 2.6, 46);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + Math.PI / 6;
      pathStrip(ctx, [[Math.sin(a) * 2.4, Math.cos(a) * 2.4], [Math.sin(a) * 4.2, Math.cos(a) * 4.2]], 0.35, MAT.PAVER, [0.6, 0.63, 0.63]);
    }
    for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU + 0.2; lantern(ctx, Math.sin(a) * 2.9, Math.cos(a) * 2.9, -a); }
    stamp(ctx.mb, P.bench(ctx.rand), 2.2, TOP, -1.2, 1.2);
    stamp(ctx.mb, P.bench(ctx.rand), -1.4, TOP, 2.1, 0.5);
    for (const [x, z] of [[-3.2, -1.2], [1.0, 3.3], [3.3, 1.0]]) for (let k = 0; k < 4; k++) placeDecor(ctx, 'flowers', x + (ctx.rand() - 0.5) * 0.8, z + (ctx.rand() - 0.5) * 0.8);
    placeDecor(ctx, 'redtree', -2.6, -2.6, 1.05);
    const w = ctx.def.world;
    if (w?.builds.lanterns) for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU + Math.PI / 6 + 0.2; lantern(ctx, Math.sin(a) * 3.75, Math.cos(a) * 3.75, -a); }
    if ((w?.milestones || 0) >= 1) {
      const top = [0, TOP + 4.6, 0];
      for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU + 0.2; P2.bunting(ctx.mb, top, [Math.sin(a) * 2.9, TOP + 1.9, Math.cos(a) * 2.9], 0.35); }
    }
    if ((w?.milestones || 0) >= 3) for (const a of [0.9, 2.6, 4.4]) brazier(ctx, Math.sin(a) * 3.6, Math.cos(a) * 3.6);
    scatterRim(ctx, 30, ['grass', 'flowers', 'fern', 'rock', 'bush'], { avoid: [[0, 0, 3.0]] });
  },
  market(ctx) {
    const cloths = [[0.85, 0.3, 0.24], [0.25, 0.55, 0.6], [0.95, 0.72, 0.25]];
    [[-1.6, -1.0, 0.4], [1.4, -1.8, -0.2], [0.2, 1.4, 0.9]].forEach(([x, z, ry], i) => stamp(ctx.mb, P.stall(ctx.rand, cloths[i]), x, TOP, z, ry + FRONT));
    pavers(ctx, 0, 0, 3.0, 40);
    for (const [x, z] of [[2.4, 0.6], [2.8, 1.3], [-2.6, 1.2]]) stamp(ctx.mb, P.crate(ctx.rand, 0.45 + ctx.rand() * 0.2), x, TOP, z, ctx.rand());
    for (const [x, z] of [[-0.9, -2.9], [-0.4, -3.1]]) stamp(ctx.mb, P.barrel(ctx.rand), x, TOP, z);
    lantern(ctx, 2.6, -1.0, 2.5);
    brazier(ctx, -2.4, 2.4);
    scatterRim(ctx, 28, ['grass', 'flowers', 'bush', 'rock', 'fern']);
    scatterRim(ctx, 6, ['pine', 'greentree'], { backOnly: true });
  },
  workshop(ctx) {
    const { mb, rand } = ctx;
    const wood = [0.55, 0.38, 0.25];
    const sx = -1.3, sz = -1.3;
    for (const [dx, dz] of [[-1.3, -0.9], [1.3, -0.9], [-1.3, 0.9], [1.3, 0.9]]) addBox(mb, [sx + dx, TOP + 1.0, sz + dz], [0.16, 2.0, 0.16], P.PAL.woodDark, MAT.WOOD, { bevel: 0.03 });
    mb.quad([sx - 1.6, TOP + 1.9, sz + 1.3], [sx + 1.6, TOP + 1.9, sz + 1.3], [sx + 1.6, TOP + 2.5, sz - 1.3], [sx - 1.6, TOP + 2.5, sz - 1.3], [0.45, 0.3, 0.22], MAT.ROOF, { n: v3.norm([0, 1, 0.23]) });
    addBox(mb, [sx, TOP + 0.45, sz - 0.4], [2.2, 0.12, 0.7], wood, MAT.WOOD, { bevel: 0.03 });
    for (const x of [-0.9, 0.9]) addBox(mb, [sx + x, TOP + 0.2, sz - 0.4], [0.12, 0.4, 0.6], P.PAL.woodDark, MAT.WOOD);
    stamp(mb, P.logPile(rand), 1.6, TOP, -1.5, 0.3);
    stamp(mb, P.logPile(rand), 2.2, TOP, 0.4, 1.2);
    stamp(mb, P.stumpAxe(rand), 0.6, TOP, 1.2, 0.8);
    for (let i = 0; i < 10; i++) addBox(mb, [0.6 + (rand() - 0.5) * 1.6, TOP + 0.02, 1.2 + (rand() - 0.5) * 1.6], [0.16, 0.04, 0.08], [0.85, 0.7, 0.5], MAT.PLAIN, { ry: rand() * TAU });
    lantern(ctx, -0.2, 0.4, 0.8);
    pathStrip(ctx, [[0.6, 1.2], [2.4, 2.6]], 0.45);
    scatterRim(ctx, 26, ['grass', 'fern', 'rock', 'mushrooms', 'bush']);
    scatterRim(ctx, 7, ['pine'], { backOnly: true });
  },
  harbour(ctx) {
    const { mb, rand } = ctx;
    const [dx, dz] = ctx.def.dockDir;
    const ang = Math.atan2(dx, dz);
    const start = [dx * (HEX_IN - 0.4), dz * (HEX_IN - 0.4)];
    const dk = P.dock(6, rand);
    stamp(mb, dk.mb, start[0], 0, start[1], ang);
    const l = rotY(dk.light, ang);
    ctx.lights.push({ pos: [start[0] + l[0], l[1], start[1] + l[2]], color: [1, 0.72, 0.38], intensity: 2.6, radius: 6, kind: 'lantern', shore: true });
    house(ctx, -1.6, -1.5, FRONT + 0.3, ROOFS[5]);
    for (const [x, z] of [[1.0, -0.4], [1.5, 0.1], [1.2, 0.6]]) stamp(mb, P.crate(rand, 0.5), x, TOP, z, rand());
    stamp(mb, P.barrel(rand), 0.4, TOP, 1.4);
    pathStrip(ctx, [[-0.6, -0.4], [start[0] * 0.8, start[1] * 0.8]], 0.5);
    ctx.moorings.push({ pos: v3.add([start[0], 0, start[1]], rotY([1.3, 0, 3.6], ang)), ry: ang });
    const w = ctx.def.world;
    const avoid = [[start[0], start[1], 1.6]];
    if (w?.builds.pier) {
      const a2 = ang + 1.05, s2 = [Math.sin(a2) * (HEX_IN - 0.4), Math.cos(a2) * (HEX_IN - 0.4)];
      const d2 = P.dock(4.5, rand);
      stamp(mb, d2.mb, s2[0], 0, s2[1], a2);
      ctx.moorings.push({ pos: v3.add([s2[0], 0, s2[1]], rotY([-1.2, 0, 3.0], a2)), ry: a2 + 0.2 });
      for (let i = 0; i < 3; i++) stamp(mb, P.barrel(rand), s2[0] * 0.7 + (i - 1) * 0.5, TOP, s2[1] * 0.7 + 0.4, 0);
      avoid.push([s2[0], s2[1], 1.6]);
    }
    if (w?.builds.lighthouse) {
      const lh = P2.lighthouse(rand);
      const x = 3.0, z = 1.4;
      stamp(mb, lh.mb, x, TOP - 0.1, z, 0.3);
      ctx.lights.push({ pos: [x, TOP + lh.lamp[1], z], color: [1, 0.8, 0.5], intensity: 2.2, radius: 11, kind: 'lighthouse', shore: true });
      ctx.anchors.lighthouse = [x, TOP + lh.lamp[1], z];
      avoid.push([x, z, 1.8]);
    }
    scatterRim(ctx, 24, ['grass', 'rock', 'fern', 'flowers'], { avoid });
    scatterRim(ctx, 4, ['pine'], { backOnly: true });
  },
  board(ctx) {
    stamp(ctx.mb, P.noticeBoard(ctx.rand), 0.3, TOP, 0.2, FRONT);
    pavers(ctx, 0.3, 0.6, 1.6, 14);
    stamp(ctx.mb, P.bench(ctx.rand), -1.2, TOP, 1.6, FRONT);
    stamp(ctx.mb, P.well(ctx.rand), 2.2, TOP, -1.4, 0.4);
    lantern(ctx, 1.6, 1.4, 1.0);
    placeDecor(ctx, 'redtree', -2.4, -1.6, 1.2);
    placeDecor(ctx, 'greentree', 0.6, -3.0, 1.0);
    scatterRim(ctx, 28, ['grass', 'flowers', 'fern', 'rock', 'mushrooms']);
  },
  lesson(ctx) {
    const { def } = ctx;
    const hx = -2.1, hz = -2.1;
    house(ctx, hx, hz, FRONT, ROOFS[def.idx % ROOFS.length]);
    ctx.npcHome = [hx + 1.6, hz + 1.6];
    const door = [hx + 0.9, hz + 1.3];
    const pathPts = [door, [0.2, 0.3], [2.2, 2.3], [3.3, 2.9]];
    pathStrip(ctx, pathPts, 0.42);
    // One tree per sentence set, large enough to read from the overview.
    const spots = [[1.9, -1.4], [-1.4, 1.9], [2.7, 0.6], [0.6, 2.7], [-0.4, -0.2]];
    ctx.trees = def.trees.slice(0, spots.length);
    ctx.trees.forEach((tr, i) => {
      const [x, z] = spots[i];
      const t = P.stageTree(tr.stage, mulberry(def.idx * 100 + i * 7 + 1), tr.withered);
      const ry = (i * 2.399) % TAU;
      const s = LESSON_TREE_SCALE;
      stamp(ctx.mb, t.mb, x, TOP - 0.03, z, ry, s);
      for (const L of t.lights) {
        const l = rotY(L.pos, ry).map((v) => v * s);
        ctx.lights.push({ ...L, pos: [x + l[0], TOP + l[1], z + l[2]] });
      }
      tr.pos = [x, z];
      tr.height = t.height * s;
      for (let k = 0; k < 5; k++) { const a = ctx.rand() * TAU; placeDecor(ctx, k % 2 ? 'flowers' : 'grass', x + Math.sin(a) * 1.1, z + Math.cos(a) * 1.1); }
    });
    lantern(ctx, door[0] + 1.0, door[1] - 0.2, 0.6);
    stamp(ctx.mb, P.bench(ctx.rand), 0.9, TOP, 0.9, FRONT + 0.4);
    scatterRim(ctx, 30, ['grass', 'flowers', 'fern', 'rock', 'mushrooms'], { minR: 3.9, maxR: 4.4 });
    scatterRim(ctx, 6, ['pine', 'bush'], { backOnly: true, minR: 3.6 });
  },
  village(ctx) {
    const { mb, rand, def } = ctx;
    const w = def.world;
    const spots = [[-2.3, -2.0, 0], [1.4, -2.7, 4], [-2.9, 1.0, 2], [2.8, 0.4, 1], [0.3, 2.9, 3], [-0.5, -3.4, 5], [2.6, -2.0, 0], [-2.0, 2.6, 2]];
    const n = Math.min(spots.length, 2 + (w?.builds.cottage || 0));
    pavers(ctx, 0, 0, 1.3, 16);
    stamp(mb, P.well(rand), 0, TOP, 0, 0.3);
    for (let i = 0; i < n; i++) {
      const [x, z, roof] = spots[i];
      house(ctx, x, z, FRONT + Math.atan2(-x, -z) * 0.25, ROOFS[roof]);
      pathStrip(ctx, [[x * 0.6, z * 0.6], [x * 0.25, z * 0.25]], 0.35);
    }
    ctx.anchors.sleep = [[0.9, 1.4], [1.6, 1.0], [-1.2, 0.9], [0.4, -1.6], [-1.6, -0.4], [1.9, 2.0], [-0.4, 1.9], [2.6, -0.8]];
    if (w?.builds.windmill) {
      const wm = P2.windmillTower(rand);
      const x = -3.0, z = 2.4, ry = FRONT;
      stamp(mb, wm.mb, x, TOP - 0.05, z, ry);
      const hub = rotY(wm.hub, ry);
      ctx.anchors.windmill = { pos: [x + hub[0], TOP + hub[1], z + hub[2]], ry };
    }
    lantern(ctx, 1.4, 1.6, 0.4);
    scatterRim(ctx, 24, ['grass', 'flowers', 'bush', 'rock'], { minR: 3.9 });
    scatterRim(ctx, 4, ['greentree', 'pine'], { backOnly: true });
  },
  forest(ctx) {
    const { mb, rand } = ctx;
    for (let i = 0; i < 26; i++) {
      const a = rand() * TAU, r = 0.8 + Math.sqrt(rand()) * 3.2;
      placeDecor(ctx, rand() < 0.7 ? 'pine' : 'greentree', Math.sin(a) * r, Math.cos(a) * r, 1.05);
    }
    for (const [x, z] of [[1.6, 1.2], [0.4, 2.4], [2.6, 0.2]]) stamp(mb, P.stumpAxe(rand), x, TOP, z, rand() * TAU);
    stamp(mb, P.logPile(rand), 1.2, TOP, -0.2, FRONT);
    scatterRim(ctx, 30, ['fern', 'mushrooms', 'grass', 'rock', 'bush'], { minR: 2.5, maxR: 4.4 });
  },
  millground(ctx) {
    const { mb, rand, def } = ctx;
    // Trodden earth and sawdust; the mill itself is one structure spanning three tiles.
    for (let i = 0; i < 26; i++) {
      const a = rand() * TAU, r = Math.sqrt(rand()) * 3.4;
      addBlob(mb, rand, [Math.sin(a) * r, TOP - 0.02, Math.cos(a) * r], 0.5 + rand() * 0.5, vary(def.part === 'saw' ? [0.62, 0.5, 0.36] : [0.52, 0.4, 0.28], rand, 0.08), MAT.DIRT, { subdiv: 1, squash: 0.05, jitter: 0.1, normalCenter: [Math.sin(a) * r, TOP - 30, Math.cos(a) * r] });
    }
    scatterRim(ctx, 18, ['grass', 'rock', 'fern'], { minR: 4.0, maxR: 4.4 });
  },
};

const LESSON_TREE_SCALE = 1.25;

const TOPS = { plaza: [0.42, 0.58, 0.26], market: [0.44, 0.6, 0.25], workshop: [0.36, 0.52, 0.24], harbour: [0.46, 0.6, 0.28], board: [0.38, 0.56, 0.24], lesson: [0.34, 0.56, 0.23], village: [0.42, 0.6, 0.26], forest: [0.3, 0.48, 0.22], millground: [0.4, 0.52, 0.25] };

// Build one tile: returns mesh data plus lights/emitters/tree slots/anchors in tile-local space.
export function buildTile(def) {
  const rand = mulberry(Math.abs(def.q * 73856093 ^ def.r * 19349663) + 17);
  const mb = new MeshBuilder();
  const ctx = { mb, rand, def, lights: [], emitters: [], moorings: [], slots: [], trees: [], npcHome: null, anchors: {} };
  masonry(mb, rand, BED - 0.5, TOP - 0.1);
  skirt(mb, rand);
  const top = vary(TOPS[def.kind] || TOPS.lesson, rand, 0.04);
  hexTop(mb, rand, TOP, top, MAT.GRASS, { seed: def.q * 3.1 + def.r * 7.7 });
  // A few shoreline rocks on the skirt.
  for (let i = 0; i < 9; i++) {
    const side = Math.floor(rand() * 6), t = rand();
    const c0 = hexCorner(side, HEX_R + 0.35), c1 = hexCorner(side + 1, HEX_R + 0.35);
    stamp(mb, proto('srock' + (i % 3), () => P.rock(mulberry(200 + i))), c0[0] + (c1[0] - c0[0]) * t, -0.15, c0[1] + (c1[1] - c0[1]) * t, rand() * TAU, 0.6 + rand() * 0.9);
  }
  (CONTENT[def.kind] || CONTENT.lesson)(ctx);
  // One waterside lantern per tile, on a seaward edge, so the sea catches reflections at night.
  if (def.kind !== 'harbour') {
    const a = Math.PI / 6 + Math.floor(rand() * 6) * (Math.PI / 3);
    lantern(ctx, Math.sin(a) * 4.25, Math.cos(a) * 4.25, a + Math.PI / 2, true);
  }
  return ctx;
}

// ---------------------------------------------------------------- submerged hex board
export function buildSeabedColumn(mb, rand, x, z, topY) {
  const local = new MeshBuilder();
  masonry(local, rand, BED - 0.3, topY - 0.05, { cheap: true, tone: [0.5, 0.58, 0.56] });
  const sandy = rand() < 0.35;
  hexTop(local, rand, topY, sandy ? [0.62, 0.62, 0.5] : [0.4, 0.52, 0.4], sandy ? MAT.SAND : MAT.MOSS, { n: 4, lip: 0.25, noiseAmp: 0.15 });
  const n = 2 + Math.floor(rand() * 4);
  for (let i = 0; i < n; i++) {
    const a = rand() * TAU, r = rand() * 3.6;
    const px = Math.sin(a) * r, pz = Math.cos(a) * r;
    if (rand() < 0.5) stamp(local, proto('srock' + (i % 3), () => P.rock(mulberry(200 + i))), px, topY - 0.1, pz, rand() * TAU, 0.8 + rand() * 1.4);
    else seaweed(local, rand, px, topY, pz);
  }
  if (rand() < 0.15) { // ruined pillar
    const h = 1 + rand() * 2.5;
    addBox(local, [1.2, topY + h / 2, -0.8], [0.8, h, 0.8], [0.58, 0.62, 0.6], MAT.STONE, { bevel: 0.1, ry: rand() });
  }
  mb.append(local, (p) => [p[0] + x, p[1], p[2] + z]);
}

export function seaweed(mb, rand, x, y, z) {
  const blades = 4 + Math.floor(rand() * 4);
  const col = rand() < 0.5 ? [0.3, 0.55, 0.3] : [0.55, 0.45, 0.2];
  for (let i = 0; i < blades; i++) {
    const a = rand() * TAU, h = 0.8 + rand() * 1.6;
    const bx = x + Math.cos(a) * 0.2, bz = z + Math.sin(a) * 0.2;
    const seg = 4;
    for (let s = 0; s < seg; s++) {
      const t0 = s / seg, t1 = (s + 1) / seg, w0 = 0.09 * (1 - t0), w1 = 0.09 * (1 - t1);
      const ox0 = Math.sin(t0 * 3 + a) * 0.15, ox1 = Math.sin(t1 * 3 + a) * 0.15;
      mb.quad([bx - w0 + ox0, y + h * t0, bz], [bx + w0 + ox0, y + h * t0, bz], [bx + w1 + ox1, y + h * t1, bz], [bx - w1 + ox1, y + h * t1, bz], col, MAT.LEAF, { n: [0, 0, 1], sw: [t0 * 3, t0 * 3, t1 * 3, t1 * 3] });
    }
  }
}

