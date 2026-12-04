// Tile geometry for the grown island. Each tile is built twice: a detailed mesh for nearby chunks
// and a light one (flat top, plain walls, big shapes only) for far ones. Stone walls are only
// built where a side can be seen: down to the seabed on coasts, down to the neighbour on cliffs.
//
// Kinds: square (7-hex plaza with the statue), market, harbour, millground (lumber camp),
// town (villages that grow with known words), orchard (lesson trees), wild (biome land).
// Orchard trees are not baked in: the island instances them from the slots returned here.

import { MeshBuilder, MAT, addBox, addBlob, addTube, vary, mix3, stamp, rotY } from '../engine/meshBuilder.js';
import { noise2 } from '../engine/noise.js';
import { v3 } from '../engine/math.js';
import { HEX_R, HEX_IN, BED, hexCorner } from './hex.js';
import { BIOMES, dirVec } from './worldmap.js';
import * as P from './props.js';
import * as P2 from './buildings.js';
import * as F from './flora.js';

const TAU = Math.PI * 2;
const STONE = [0.55, 0.6, 0.6];
const UNDER = [0.36, 0.5, 0.46];
const FRONT = Math.PI / 4;
const ROOFS = [[0.78, 0.32, 0.24], [0.27, 0.55, 0.55], [0.38, 0.38, 0.62], [0.82, 0.55, 0.22], [0.55, 0.32, 0.5], [0.28, 0.48, 0.68]];

export function mulberry(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------- walls, tops, skirts
// Stone blocks along one side of the hex between y0 and y1. Deep underwater parts are one plain quad.
function sideWall(ctx, side, y0, y1) {
  const { mb, lite, rand } = ctx;
  const a = hexCorner(side), b = hexCorner(side + 1);
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const e = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
  const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const ml = Math.hypot(mid[0], mid[1]);
  const n = [mid[0] / ml, mid[1] / ml];
  const ry = Math.atan2(-e[1], e[0]);
  const flatTo = Math.max(y0, -1.4);
  const quad = (target, ya, yb, col) => target.quad([a[0] * 1.0, ya, a[1]], [b[0], ya, b[1]], [b[0], yb, b[1]], [a[0], yb, a[1]], col, MAT.STONE, { n: [n[0], 0, n[1]] });
  if (y0 < flatTo) quad(mb, y0, flatTo, UNDER);
  quad(lite, y0, y1, mix3(STONE, UNDER, y0 < 0 ? 0.3 : 0));
  let y = y1;
  while (y > flatTo + 0.05) {
    const rh = Math.min(y - flatTo, 0.42 + rand() * 0.22);
    let t = -rand() * 0.4;
    while (t < len) {
      const bw = 0.75 + rand() * 0.7;
      const t0 = Math.max(t, 0), t1 = Math.min(t + bw, len);
      if (t1 - t0 > 0.15) {
        const c = (t0 + t1) / 2, out = -0.24 + rand() * 0.09;
        const center = [a[0] + e[0] * c + n[0] * out, y - rh / 2, a[1] + e[1] * c + n[1] * out];
        const col = vary(mix3(STONE, UNDER, Math.min(1, Math.max(0, -y / 4))), rand, 0.1);
        addBox(mb, center, [t1 - t0 - 0.05, rh - 0.05, 0.5], col, MAT.STONE, { ry, bevel: 0.07, ao: 1, aoBottom: 0.7 });
      }
      t += bw;
    }
    y -= rh;
  }
}

function hexTop(mb, y, col, mat, { n = 7, lip = 0.16, seed = 0, noiseAmp = 0.05 } = {}) {
  const corners = [0, 1, 2, 3, 4, 5, 6].map((i) => hexCorner(i));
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
    const cv = col.map((c) => c * (1 - k * 0.12));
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

function skirtSide(ctx, side) {
  const { mb, lite, rand } = ctx;
  const rIn = HEX_R * 0.98, rOut = HEX_R + 1.1;
  const c0 = hexCorner(side), c1 = hexCorner(side + 1);
  for (let s = 0; s < 4; s++) {
    const t0 = s / 4, t1 = (s + 1) / 4;
    const p = (t, r) => { const x = c0[0] + (c1[0] - c0[0]) * t, z = c0[1] + (c1[1] - c0[1]) * t; const k = r / HEX_R; return [x * k, 0, z * k]; };
    const a = p(t0, rIn), b = p(t1, rIn), c = p(t1, rOut), d = p(t0, rOut);
    a[1] = b[1] = 0.22; c[1] = d[1] = -0.7;
    const col = vary([0.86, 0.79, 0.6], rand, 0.04);
    mb.quad(a, d, c, b, col, MAT.SAND);
    if (s === 0) { const A = p(0, rIn), B = p(1, rIn), C = p(1, rOut), D = p(0, rOut); A[1] = B[1] = 0.22; C[1] = D[1] = -0.7; lite.quad(A, D, C, B, col, MAT.SAND); }
  }
  for (let i = 0; i < 2; i++) {
    const t = rand();
    const x = c0[0] + (c1[0] - c0[0]) * t, z = c0[1] + (c1[1] - c0[1]) * t;
    stamp(mb, proto('srock' + i, () => P.rock(mulberry(200 + i))), x * 1.07, -0.15, z * 1.07, rand() * TAU, 0.6 + rand() * 0.9);
  }
}

// ---------------------------------------------------------------- shared helpers
const PROTOS = new Map();
function proto(name, make) {
  if (!PROTOS.has(name)) PROTOS.set(name, make());
  return PROTOS.get(name);
}
const LITE = new Map();
function liteProto(name, make) { if (!LITE.has(name)) LITE.set(name, make()); return LITE.get(name); }
const litePine = () => liteProto('pine', () => { const mb = new MeshBuilder(); addBlob(mb, () => 0.5, [0, 1.8, 0], 1.1, P.PAL.pine, MAT.LEAF, { subdiv: 0, squash: 1.8, jitter: 0 }); return mb; });
const liteRound = (col) => liteProto('round' + col, () => { const mb = new MeshBuilder(); mb.append(F.liteTree('mango', 8, false).mb); return mb; });

function inAvoid(ctx, x, z, r = 0) {
  if (Math.hypot(x, z) > 4.25) return true;
  for (const [ax, az, ar] of ctx.avoid) if (Math.hypot(x - ax, z - az) < ar + r) return true;
  for (const seg of ctx.rivers) if (segDist(x, z, seg) < 0.9 + r) return true;
  return false;
}
function segDist(x, z, [ax, az, bx, bz]) {
  const dx = bx - ax, dz = bz - az;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - ax - dx * t, z - az - dz * t);
}
function spot(ctx, r = 0.4, tries = 20, minR = 0, maxR = 4.0) {
  for (let i = 0; i < tries; i++) {
    const a = ctx.rand() * TAU, d = minR + Math.sqrt(ctx.rand()) * (maxR - minR);
    const x = Math.sin(a) * d, z = Math.cos(a) * d;
    if (!inAvoid(ctx, x, z, r)) return [x, z];
  }
  return null;
}

export function placeDecor(ctx, kind, x, z, s = 1) {
  const { mb, lite, rand } = ctx;
  const y = ctx.top;
  const ry = rand() * TAU;
  const variant = Math.floor(rand() * 3);
  const sc = s * (0.85 + rand() * 0.3);
  switch (kind) {
    case 'pine': stamp(mb, proto('pine' + variant, () => P.pine(mulberry(11 + variant), 1)), x, y - 0.05, z, ry, sc * 0.9); stamp(lite, litePine(), x, y, z, 0, sc * 0.9); break;
    case 'bush': stamp(mb, proto('bush' + variant, () => P.bush(mulberry(21 + variant))), x, y, z, ry, sc * 0.8); break;
    case 'fern': stamp(mb, proto('fern' + variant, () => P.fern(mulberry(31 + variant))), x, y, z, ry, sc); break;
    case 'grass': stamp(mb, proto('grass' + variant, () => P.grassClump(mulberry(41 + variant))), x, y - 0.03, z, ry, sc); break;
    case 'flowers': stamp(mb, proto('flowers' + variant, () => P.flowers(mulberry(51 + variant), [[1, 0.97, 0.92], [1, 0.85, 0.35], [0.8, 0.6, 1]][variant])), x, y - 0.02, z, ry, s); break;
    case 'mushrooms': stamp(mb, proto('mush' + variant, () => P.mushrooms(mulberry(61 + variant))), x, y - 0.02, z, ry, s); break;
    case 'rock': stamp(mb, proto('rock' + variant, () => P.rock(mulberry(71 + variant))), x, y - 0.1, z, ry, s * (0.3 + rand() * 0.5)); break;
    case 'boulder': { const p = proto('rock' + variant, () => P.rock(mulberry(71 + variant))); stamp(mb, p, x, y - 0.2, z, ry, s * (1.0 + rand() * 0.8)); stamp(lite, p, x, y - 0.2, z, ry, s * 1.3); break; }
    case 'redtree': stamp(mb, proto('red' + variant, () => P.broadleaf(mulberry(81 + variant), [0.8, 0.3, 0.26], 1).mb), x, y - 0.05, z, ry, sc); stamp(lite, liteRound('r'), x, y, z, 0, sc * 0.8); break;
    case 'greentree': stamp(mb, proto('green' + variant, () => P.broadleaf(mulberry(91 + variant), [0.34, 0.58, 0.27], 1).mb), x, y - 0.05, z, ry, sc); stamp(lite, liteRound('g'), x, y, z, 0, sc * 0.8); break;
    case 'palm': stamp(mb, proto('palm' + variant, () => F.coconutPalm(mulberry(101 + variant), 1.1).mb), x, y - 0.05, z, ry, sc); stamp(lite, liteProto('palm', () => F.liteTree('palm', 9, false).mb), x, y, z, 0, sc * 1.4); break;
    case 'banana': stamp(mb, proto('banana' + variant, () => F.banana(mulberry(111 + variant))), x, y, z, ry, sc); break;
    case 'bamboo': stamp(mb, proto('bamboo' + variant, () => F.bamboo(mulberry(121 + variant))), x, y, z, ry, sc); stamp(lite, litePine(), x, y, z, 0, sc * 0.6); break;
    case 'teak': stamp(mb, proto('teak' + variant, () => F.teak(mulberry(131 + variant))), x, y - 0.05, z, ry, sc); stamp(lite, liteRound('g'), x, y, z, 0, sc * 1.1); break;
    case 'silveroak': stamp(mb, proto('oak' + variant, () => F.silverOak(mulberry(141 + variant))), x, y - 0.05, z, ry, sc); stamp(lite, litePine(), x, y, z, 0, sc * 0.9); break;
    case 'tamarind': { const t = proto('tam' + variant, () => F.speciesTree('tamarind', 11, mulberry(151 + variant)).mb); stamp(mb, t, x, y - 0.05, z, ry, sc * 0.95); stamp(lite, liteRound('t'), x, y, z, 0, sc); break; }
    case 'haystack': stamp(mb, proto('hay', () => F.haystack(mulberry(5))), x, y, z, ry, sc); stamp(lite, proto('hay', () => F.haystack(mulberry(5))), x, y, z, ry, sc); break;
    case 'termite': stamp(mb, proto('termite' + variant, () => F.termiteMound(mulberry(161 + variant))), x, y, z, ry, sc); break;
    case 'pots': stamp(mb, proto('pots', () => F.waterPots(mulberry(7))), x, y, z, ry, 1); break;
    case 'clothes': stamp(mb, proto('clothes' + variant, () => F.clothesline(mulberry(171 + variant))), x, y, z, ry, 1); break;
    case 'cart': stamp(mb, proto('cart', () => F.bullockCart(mulberry(8))), x, y, z, ry, 1); stamp(lite, proto('cart', () => F.bullockCart(mulberry(8))), x, y, z, ry, 1); break;
    case 'scarecrow': stamp(mb, proto('scare', () => F.scarecrow(mulberry(9))), x, y, z, ry, 1); break;
  }
}

function scatter(ctx, n, kinds, { minR = 0, maxR = 4.1, r = 0.3 } = {}) {
  for (let i = 0; i < n; i++) {
    const p = spot(ctx, r, 6, minR, maxR);
    if (!p) continue;
    placeDecor(ctx, kinds[Math.floor(ctx.rand() * kinds.length)], p[0], p[1]);
  }
}
function both(ctx, protoMb, x, y, z, ry = 0, s = 1) { stamp(ctx.mb, protoMb, x, y, z, ry, s); stamp(ctx.lite, protoMb, x, y, z, ry, s); }

function lantern(ctx, x, z, ry = 0, shore = false) {
  const lp = proto('lantern', () => P.lanternPost(mulberry(5)));
  stamp(ctx.mb, lp.mb, x, ctx.top - 1 + 1, z, ry);
  const l = rotY(lp.light, ry);
  ctx.lights.push({ pos: [x + l[0], ctx.top + l[1], z + l[2]], color: [1, 0.7, 0.36], intensity: 2.2, radius: 4.2, kind: 'lantern', shore });
}
function brazier(ctx, x, z) {
  const b = proto('brazier', () => P.brazier(mulberry(6)));
  stamp(ctx.mb, b.mb, x, ctx.top, z);
  ctx.lights.push({ pos: [x, ctx.top + b.light[1], z], color: [1, 0.6, 0.25], intensity: 3.2, radius: 6.5, kind: 'fire' });
  ctx.emitters.push({ type: 'ember', pos: [x, ctx.top + 1.0, z] });
}
function cottage(ctx, x, z, ry, roof) {
  const c = P.cottage(ctx.rand, roof);
  both(ctx, c.mb, x, ctx.top - 0.05, z, ry);
  const w = (p) => { const r = rotY(p, ry); return [x + r[0], ctx.top + r[1], z + r[2]]; };
  ctx.emitters.push({ type: 'smoke', pos: w(c.chimney) });
  ctx.lights.push({ pos: w(c.lantern), color: [1, 0.72, 0.38], intensity: 1.6, radius: 3.5, kind: 'lantern' });
  ctx.lights.push({ pos: w(c.window), color: [1, 0.66, 0.32], intensity: 1.2, radius: 4.5, kind: 'window' });
  ctx.avoid.push([x, z, 2.0]);
}
function indianHouse(ctx, x, z, ry, variant, s = 0.78) {
  const h = F.villageHouse(ctx.rand, variant);
  both(ctx, h.mb, x, ctx.top, z, ry, s);
  const w = (p) => { const r = rotY(p.map((v) => v * s), ry); return [x + r[0], ctx.top + r[1], z + r[2]]; };
  if (h.chimney) ctx.emitters.push({ type: 'smoke', pos: w(h.chimney) });
  ctx.lights.push({ pos: w(h.window), color: [1, 0.66, 0.32], intensity: 1.2, radius: 4.2, kind: 'window' });
  ctx.avoid.push([x, z, 1.5]);
  return w(h.door);
}
function pavers(ctx, cx, cz, rad, count) {
  const { mb, rand } = ctx;
  for (let i = 0; i < count; i++) {
    const a = rand() * TAU, r = Math.sqrt(rand()) * rad;
    const w = 0.45 + rand() * 0.3;
    addBox(mb, [cx + Math.sin(a) * r, ctx.top - 0.02, cz + Math.cos(a) * r], [w, 0.12, w * (0.8 + rand() * 0.4)], vary([0.6, 0.64, 0.64], rand, 0.1), MAT.PAVER, { ry: rand() * TAU, bevel: 0.05 });
  }
}
function pathStrip(ctx, pts, width, col = [0.55, 0.42, 0.3]) {
  const { mb, rand } = ctx;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
    const steps = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.5);
    for (let s = 0; s < steps; s++) {
      const t = (s + 0.5) / steps;
      const x = ax + (bx - ax) * t + (rand() - 0.5) * 0.15, z = az + (bz - az) * t + (rand() - 0.5) * 0.15;
      addBlob(mb, rand, [x, ctx.top - 0.01, z], width * (0.8 + rand() * 0.3), vary(col, rand, 0.06), MAT.DIRT, { subdiv: 1, squash: 0.08, jitter: 0.1, normalCenter: [x, ctx.top - 20, z] });
    }
  }
}
function animals(ctx, list) { for (const [type, n] of list) if (n > 0) ctx.animals.push({ type, n }); }

// Rivers: a channel from the centre to each inflow / outflow edge, with a waterfall where the
// water drops to a lower tile or the sea.
function riverWork(ctx) {
  const c = ctx.def.cell;
  if (!c?.river) return;
  const edges = [...(c.riverIn || []), ...(c.riverOut != null ? [c.riverOut] : [])];
  const { mb, lite, rand } = ctx;
  const y = ctx.top + 0.03;
  const water = [0.2, 0.52, 0.56];
  for (const i of edges) {
    const d = dirVec(i);
    const ex = d[0] * HEX_IN, ez = d[1] * HEX_IN;
    ctx.rivers.push([0, 0, ex, ez]);
    const side = [-d[1], d[0]], w = 0.65;
    for (const target of [mb, lite]) {
      target.quad([-side[0] * w, y, -side[1] * w], [ex - side[0] * w, y, ez - side[1] * w], [ex + side[0] * w, y, ez + side[1] * w], [side[0] * w, y, side[1] * w], water, MAT.WATER, { n: [0, 1, 0] });
      target.tri([-side[0] * w, y, -side[1] * w], [side[0] * w, y, side[1] * w], [-d[0] * w, y, -d[1] * w], water, MAT.WATER, { n: [0, 1, 0] });
    }
    for (let k = 0; k < 6; k++) {
      const t = rand(), s = (rand() < 0.5 ? -1 : 1) * (w + 0.15);
      stamp(mb, proto('srock' + (k % 2), () => P.rock(mulberry(200 + k))), ex * t + side[0] * s, ctx.top - 0.05, ez * t + side[1] * s, rand() * TAU, 0.35 + rand() * 0.3);
    }
    if (i === c.riverOut) {
      const wall = ctx.def.walls[i];
      if (wall) {
        const yb = wall.type === 'sea' ? 0.02 : wall.to + 0.04;
        const o = 0.32;
        for (const target of [mb, lite]) target.quad([ex + d[0] * o - side[0] * w, yb, ez + d[1] * o - side[1] * w], [ex + d[0] * o + side[0] * w, yb, ez + d[1] * o + side[1] * w], [ex + side[0] * w, y, ez + side[1] * w], [ex - side[0] * w, y, ez - side[1] * w], [0.55, 0.78, 0.82], MAT.WATER, { n: [d[0], 0, d[1]] });
        ctx.emitters.push({ type: 'mist', pos: [ex + d[0] * 0.6, yb + 0.1, ez + d[1] * 0.6] });
      }
    }
  }
}

// Biome dressing for the rim of any tile (and the whole of a wild tile).
function biomeDecor(ctx, amount) {
  const b = ctx.def.cell?.biome || 'meadow';
  const n = Math.round(amount);
  const S = (k, kinds, o) => scatter(ctx, Math.round(n * k), kinds, o);
  switch (b) {
    case 'palm': S(0.35, ['palm'], { r: 0.8 }); S(0.25, ['banana', 'bush']); S(0.6, ['grass', 'flowers']); break;
    case 'delta': S(0.25, ['palm', 'banana'], { r: 0.8 }); S(0.7, ['grass', 'flowers']); break;
    case 'lotus': S(0.2, ['greentree', 'banana'], { r: 0.8 }); S(0.8, ['grass', 'flowers', 'fern']); break;
    case 'meadow': S(0.12, ['greentree', 'tamarind'], { r: 1.0 }); S(0.9, ['grass', 'flowers', 'flowers', 'rock']); break;
    case 'paddy': S(0.08, ['palm', 'greentree'], { r: 0.8 }); S(0.7, ['grass', 'flowers']); break;
    case 'redearth': S(0.15, ['tamarind'], { r: 1.0 }); S(0.4, ['bush', 'rock', 'termite']); S(0.4, ['grass']); break;
    case 'teak': S(0.35, ['teak', 'bamboo'], { r: 0.9 }); S(0.6, ['fern', 'bush', 'mushrooms']); break;
    case 'coffee': S(0.2, ['silveroak'], { r: 0.8 }); S(0.6, ['fern', 'bush', 'grass']); break;
    case 'highland': S(0.3, ['pine'], { r: 0.9 }); S(0.3, ['boulder'], { r: 0.8 }); S(0.5, ['rock', 'grass', 'fern']); break;
  }
}

// ---------------------------------------------------------------- tile kinds
const CONTENT = {
  square(ctx) {
    // The statue and the word mosaic are built by statue.js; the square is plain paving here.
    const { def } = ctx;
    if (def.part !== 'center') {
      const out = def.out || [0, 1];
      const ox = out[0] * 3.6, oz = out[1] * 3.6;
      lantern(ctx, ox - out[1] * 1.6, oz + out[0] * 1.6, 0);
      lantern(ctx, ox + out[1] * 1.6, oz - out[0] * 1.6, 0);
      stamp(ctx.mb, P.bench(ctx.rand), ox * 1.05, ctx.top, oz * 1.05, Math.atan2(out[0], out[1]) + Math.PI / 2);
      for (const s of [-1, 1]) placeDecor(ctx, 'greentree', ox * 1.1 + s * out[1] * 2.6, oz * 1.1 - s * out[0] * 2.6, 0.75);
    }
  },
  market(ctx) {
    const cloths = [[0.85, 0.3, 0.24], [0.25, 0.55, 0.6], [0.95, 0.72, 0.25], [0.55, 0.32, 0.55], [0.4, 0.62, 0.3]];
    [[-1.7, -1.1, 0.4], [1.4, -1.9, -0.2], [0.2, 1.5, 0.9], [-2.4, 1.2, 1.4], [2.5, 0.6, -0.9]].forEach(([x, z, ry], i) => { both(ctx, P.stall(ctx.rand, cloths[i]), x, ctx.top, z, ry + FRONT); ctx.avoid.push([x, z, 1.2]); });
    pavers(ctx, 0, 0, 3.0, 46);
    for (const [x, z] of [[2.6, -1.6], [2.9, -1.0], [-0.6, -3.1]]) stamp(ctx.mb, P.crate(ctx.rand, 0.45 + ctx.rand() * 0.2), x, ctx.top, z, ctx.rand());
    placeDecor(ctx, 'pots', -0.9, 0.2);
    placeDecor(ctx, 'cart', -2.8, -2.3);
    lantern(ctx, 0.9, -0.2, 2.5);
    brazier(ctx, -0.4, 2.9);
    ctx.anchors.board = [0.9, 0.9];
    both(ctx, P.noticeBoard(ctx.rand), 0.9, ctx.top, 0.9, FRONT);
    ctx.avoid.push([0.9, 0.9, 0.9]);
    animals(ctx, [['cow', 1], ['chicken', 2], ['dog', 1]]);
    ctx.people = 4;
    biomeDecor(ctx, 10);
  },
  harbour(ctx) {
    const { mb, rand, def } = ctx;
    const [dx, dz] = def.dockDir;
    const ang = Math.atan2(dx, dz);
    const start = [dx * (HEX_IN - 0.4), dz * (HEX_IN - 0.4)];
    const dk = P.dock(6, rand);
    both(ctx, dk.mb, start[0], 0, start[1], ang);
    const l = rotY(dk.light, ang);
    ctx.lights.push({ pos: [start[0] + l[0], l[1], start[1] + l[2]], color: [1, 0.72, 0.38], intensity: 2.6, radius: 6, kind: 'lantern', shore: true });
    ctx.avoid.push([start[0], start[1], 1.8]);
    cottage(ctx, -1.6, -1.5, FRONT + 0.3, ROOFS[5]);
    for (const [x, z] of [[1.0, -0.4], [1.5, 0.1], [1.2, 0.6]]) stamp(mb, P.crate(rand, 0.5), x, ctx.top, z, rand());
    stamp(mb, F.fishingRack(rand), -0.4, ctx.top, 1.6, ang + Math.PI / 2);
    ctx.moorings.push({ pos: v3.add([start[0], 0, start[1]], rotY([1.3, 0, 3.6], ang)), ry: ang });
    const w = def.world;
    if (w?.builds.pier) {
      const a2 = ang + 1.05, s2 = [Math.sin(a2) * (HEX_IN - 0.4), Math.cos(a2) * (HEX_IN - 0.4)];
      both(ctx, P.dock(4.5, rand).mb, s2[0], 0, s2[1], a2);
      ctx.moorings.push({ pos: v3.add([s2[0], 0, s2[1]], rotY([-1.2, 0, 3.0], a2)), ry: a2 + 0.2 });
      ctx.avoid.push([s2[0], s2[1], 1.6]);
    }
    if (w?.builds.lighthouse) {
      const lh = P2.lighthouse(rand);
      // On the side away from the lumber camp, so it never blocks the chopping yard.
      const away = def.campDir ? Math.atan2(-def.campDir[0], -def.campDir[1]) : ang - 1.05;
      const a3 = Math.abs(Math.atan2(Math.sin(away - ang), Math.cos(away - ang))) < 0.6 ? ang + 1.6 : away;
      const x = Math.sin(a3) * 3.0, z = Math.cos(a3) * 3.0;
      both(ctx, lh.mb, x, ctx.top - 0.1, z, 0.3);
      ctx.lights.push({ pos: [x, ctx.top + lh.lamp[1], z], color: [1, 0.8, 0.5], intensity: 2.2, radius: 11, kind: 'lighthouse', shore: true });
      ctx.avoid.push([x, z, 1.8]);
    }
    animals(ctx, [['dog', 1], ['chicken', 1]]);
    ctx.people = 2;
    biomeDecor(ctx, 14);
  },
  millground(ctx) {
    const { mb, rand, def } = ctx;
    for (let i = 0; i < 22; i++) {
      const a = rand() * TAU, r = Math.sqrt(rand()) * 3.4;
      const x = Math.sin(a) * r, z = Math.cos(a) * r;
      addBlob(mb, rand, [x, ctx.top - 0.02, z], 0.5 + rand() * 0.5, vary(def.part === 'saw' ? [0.62, 0.5, 0.36] : [0.52, 0.4, 0.28], rand, 0.08), MAT.DIRT, { subdiv: 1, squash: 0.05, jitter: 0.1, normalCenter: [x, ctx.top - 30, z] });
    }
    ctx.people = 1;
    scatter(ctx, 14, ['grass', 'rock', 'fern'], { minR: 3.9 });
  },
  town(ctx) {
    const { rand, def } = ctx;
    const n = Math.min(7, def.houses || 6);
    const spots = [[0, -2.9], [2.5, -1.45], [2.5, 1.45], [0, 2.9], [-2.5, 1.45], [-2.5, -1.45], [-1.2, 0]];
    pavers(ctx, 0.6, 0, 1.0, 12);
    if (def.starter) stamp(ctx.mb, P.well(rand), 0.8, ctx.top, 0, 0.3);
    else placeDecor(ctx, 'tamarind', 0.8, 0, 0.8);
    ctx.avoid.push([0.8, 0, 1.1]);
    const mill = def.starter && def.world?.builds.windmill;
    const free = mill ? spots.filter((_, i) => i !== 4) : spots;
    for (let i = 0; i < Math.min(n, free.length); i++) {
      const [x, z] = free[i];
      const face = Math.atan2(0.8 - x, -z);
      const door = indianHouse(ctx, x, z, face, (i + def.q * 3 + def.r) % 4);
      pathStrip(ctx, [[door[0], door[2]], [x * 0.3, z * 0.3]], 0.3);
    }
    ctx.anchors.sleep = [[0.9, 1.4], [1.6, 1.0], [-1.2, 0.9], [0.4, -1.6], [-1.6, -0.4], [1.9, 2.0], [-0.4, 1.9], [2.6, -0.8]];
    if (def.starter && def.world?.builds.windmill) {
      const wm = P2.windmillTower(rand);
      const x = -2.6, z = 1.6, ry = FRONT;
      both(ctx, wm.mb, x, ctx.top - 0.05, z, ry);
      const hub = rotY(wm.hub, ry);
      ctx.anchors.windmill = { pos: [x + hub[0], ctx.top + hub[1], z + hub[2]], ry };
    }
    const deco = ['clothes', 'pots', 'haystack', 'cart'];
    for (let i = 0; i < 3; i++) { const p = spot(ctx, 0.9, 12, 1.2, 3.8); if (p) placeDecor(ctx, deco[(i + def.q + def.r) & 3], p[0], p[1]); }
    lantern(ctx, 1.4, 1.6, 0.4);
    animals(ctx, [['chicken', 3], ['dog', 1], ['goat', rand() < 0.5 ? 1 : 0]]);
    ctx.people = 6;
    biomeDecor(ctx, 10);
  },
  orchard(ctx) {
    const { rand, def } = ctx;
    if (def.part === 0) {
      // The teacher's house and the lesson's landmark sit at the back of the first tile.
      const hx = -2.1, hz = -2.1;
      cottage(ctx, hx, hz, FRONT, ROOFS[(def.lessonIndex || 0) % ROOFS.length]);
      ctx.anchors.house = [hx, hz];
      const lm = def.landmark;
      const lx = 1.4, lz = -2.6;
      if (lm === 'temple') { const t = F.temple(rand); both(ctx, t.mb, lx, ctx.top, lz, FRONT, 0.75); ctx.lights.push({ pos: [lx, ctx.top + t.lamp[1] * 0.75, lz], color: [1, 0.75, 0.4], intensity: 1.6, radius: 4, kind: 'lantern' }); ctx.avoid.push([lx, lz, 2.0]); }
      else if (lm === 'stepwell') { both(ctx, F.stepwell(rand), lx, ctx.top, lz, FRONT, 0.7); ctx.avoid.push([lx, lz, 1.6]); }
      else if (lm === 'shrine') { const s = F.shrine(rand); both(ctx, s.mb, lx, ctx.top, lz, FRONT); ctx.lights.push({ pos: [lx + 0.3, ctx.top + 0.35, lz + 0.3], color: [1, 0.6, 0.25], intensity: 1.4, radius: 3, kind: 'fire' }); ctx.avoid.push([lx, lz, 1.2]); }
      else { const t = F.speciesTree('banyan', 12, mulberry(9)); both(ctx, t.mb, lx, ctx.top - 0.05, lz, 0, 1.25); ctx.avoid.push([lx, lz, 2.2]); }
      pathStrip(ctx, [[hx + 0.9, hz + 1.3], [0.3, 0.3], [2.5, 2.6]], 0.4);
      ctx.rivers.push([hx + 0.9, hz + 1.3, 0.3, 0.3], [0.3, 0.3, 2.5, 2.6]);
      lantern(ctx, hx + 1.9, hz + 1.1, 0.6);
    }
    ctx.slots = orchardSlots(ctx, def.part === 0 ? 16 : 24);
    animals(ctx, ['palm', 'meadow', 'redearth'].includes(def.cell?.biome) ? [['goat', 1]] : [['chicken', 1]]);
    ctx.people = 2;
    biomeDecor(ctx, 8);
  },
  wild(ctx) {
    const { rand, def } = ctx;
    const b = def.cell?.biome || 'meadow';
    const amt = 34;
    if (b === 'paddy' || b === 'delta') {
      const plots = [[-1.6, -1.2], [1.4, -1.4], [-1.4, 1.5], [1.6, 1.3]];
      for (const [x, z] of plots) { if (inAvoid(ctx, x, z, 1.4)) continue; both(ctx, F.paddyPlot(rand, 2.6, 2.2, (def.q + def.r) % 4 === 0), x, ctx.top, z, FRONT + (rand() - 0.5) * 0.1); ctx.avoid.push([x, z, 1.5]); }
      const p = spot(ctx, 0.4); if (p) placeDecor(ctx, 'scarecrow', p[0], p[1]);
      animals(ctx, [['egret', 4], ['duck', 2]]);
    } else if (b === 'lotus') {
      const ponds = [[-0.8, -0.6, 1.7], [1.9, 1.5, 1.1]];
      for (const [x, z, r] of ponds) { if (inAvoid(ctx, x, z, r)) continue; both(ctx, F.lotusPond(rand, r), x, ctx.top, z, rand() * TAU); ctx.avoid.push([x, z, r + 0.4]); }
      animals(ctx, [['duck', 4], ['egret', 2]]);
    } else if (b === 'coffee') {
      for (let z = -3; z <= 3; z += 1.3) { const len = 2 * Math.sqrt(Math.max(0, 14 - z * z)) - 1.5; if (len < 1) continue; stamp(ctx.mb, F.coffeeRow(rand, len), 0, ctx.top, z, 0.15); stamp(ctx.lite, F.coffeeRow(rand, len), 0, ctx.top, z, 0.15); ctx.avoid.push([0, z, 0.5]); }
      animals(ctx, [['goat', 1]]);
    } else if (b === 'meadow') {
      for (let i = 0; i < 2; i++) { const p = spot(ctx, 0.9); if (p) placeDecor(ctx, 'haystack', p[0], p[1]); }
      animals(ctx, [['cow', 2], ['goat', 3]]);
    } else if (b === 'redearth') animals(ctx, [['goat', 4]]);
    else if (b === 'palm') { const p = spot(ctx, 1); if (p) both(ctx, F.fishingRack(rand), p[0], ctx.top, p[1], rand() * TAU); animals(ctx, [['chicken', 2], ['dog', 1]]); }
    else if (b === 'highland') animals(ctx, [['goat', 2]]);
  },
  // Dungeon islets (real-world sources). def.part: gate | ruin | shrine; def.dungeon: live state
  // ({ key, cleared, chambers, total }); def.face: angle toward the main island.
  dungeon(ctx) {
    const { rand, def } = ctx;
    const D = def.dungeon || { key: false, cleared: 0, total: 10, done: false };
    const face = def.face || 0;
    const GS = def.part === 'gate' ? 1.3 : 1;   // the gateway is built at 1:1 and stamped larger
    const W = (x, y, z) => { const p = rotY([x * GS, y * GS, z * GS], face); return [p[0], ctx.top + p[1], p[2]]; };
    ctx.people = 0;
    if (def.part === 'gate') {
      const mb = new MeshBuilder();
      const granite = [0.7, 0.63, 0.57], dark = [0.52, 0.46, 0.42];
      // The cave hill behind the gate, and the dark mouth the doors close over.
      for (const [x, z, s] of [[0, -2.3, 2.3], [-1.9, -1.6, 1.5], [1.9, -1.7, 1.6], [0.9, -3.1, 1.7], [-1.0, -3.0, 1.6]]) stamp(mb, proto('rock' + (Math.abs(x * 3) | 0) % 3, () => P.rock(mulberry(71 + (Math.abs(x * 3) | 0) % 3))), x, -0.3, z, rand() * TAU, s * 1.6);
      addBox(mb, [0, 1.25, -0.55], [2.2, 2.5, 0.6], [0.04, 0.035, 0.03]);
      // Kakatiya-style gateway: two pillars, brackets, a lintel and a crest.
      for (const sx of [-1.3, 1.3]) {
        addBox(mb, [sx, 0.2, 0], [0.95, 0.4, 0.95], dark, MAT.STONE, { bevel: 0.06 });
        addBox(mb, [sx, 1.85, 0], [0.62, 2.9, 0.62], granite, MAT.STONE, { bevel: 0.05 });
        for (const y of [0.9, 1.9, 2.8]) addBox(mb, [sx, y, 0], [0.7, 0.14, 0.7], dark, MAT.STONE);
        addBox(mb, [sx, 3.42, 0], [0.86, 0.26, 0.86], granite, MAT.STONE, { bevel: 0.05 });
        addBox(mb, [sx * 0.78, 3.05, 0], [0.5, 0.16, 0.36], granite, MAT.STONE, { rx: 0, ry: 0 });
      }
      addBox(mb, [0, 3.72, 0], [3.6, 0.36, 0.7], granite, MAT.STONE, { bevel: 0.06 });
      addBox(mb, [0, 3.98, 0], [3.2, 0.16, 0.6], dark, MAT.STONE);
      for (let i = -2; i <= 2; i++) addBox(mb, [i * 0.7, 4.25 - Math.abs(i) * 0.08, 0], [0.32, 0.42 - Math.abs(i) * 0.06, 0.3], granite, MAT.STONE, { ry: Math.PI / 4 });
      addBlob(mb, rand, [0, 4.7, 0], 0.28, granite, MAT.STONE, { subdiv: 1, squash: 1.4, jitter: 0.02 });
      // Doors: shut and studded until the key is forged, then swung in on a warm glow.
      const wood = [0.35, 0.22, 0.13];
      for (const s of [-1, 1]) {
        const hinge = [s * 0.98, 0, 0.05];
        const ang = D.key ? s * 1.35 : 0;
        const c = [hinge[0] - s * Math.cos(ang) * 0.5, 1.25, hinge[2] - Math.sin(Math.abs(ang)) * 0.5];
        addBox(mb, c, [0.98, 2.45, 0.12], wood, MAT.WOOD, { ry: -ang });
        if (!D.key) for (const y of [0.5, 1.2, 1.9]) for (const k of [0.25, 0.7]) addBox(mb, [s * (0.98 - k), y, 0.13], [0.07, 0.07, 0.05], [0.25, 0.25, 0.27], MAT.STONE);
      }
      if (D.key) {
        // Firelight spilling from inside: bright low down, fading up into the dark.
        for (let b = 0; b < 12; b++) { const k = Math.exp(-b * 0.32); addBox(mb, [0, 0.1 + b * 0.2, -0.18], [1.75, 0.2, 0.04], [0.62 * k, 0.3 * k, 0.1 * k], MAT.GLOW); }
        ctx.lights.push({ pos: W(0, 1.3, 0.4), color: [1, 0.55, 0.25], intensity: 2.4, radius: 5.5, kind: 'fire' });
      }
      // One torch per chamber, in an arc before the gate; each lights when its chamber is cleared.
      const n = D.total || 10;
      for (let i = 0; i < n; i++) {
        const a = -1.25 + (2.5 * i) / Math.max(1, n - 1);
        const x = Math.sin(a) * 2.6, z = 0.75 + Math.cos(a) * 1.75;
        addTube(mb, [x, 0, z], [x, 0.85, z], 0.05, 0.04, 6, [0.3, 0.22, 0.15], MAT.WOOD);
        addTube(mb, [x, 0.85, z], [x, 1.0, z], 0.07, 0.11, 6, [0.25, 0.25, 0.27], MAT.STONE);
        if (i < D.cleared) {
          addBlob(mb, rand, [x, 1.1, z], 0.09, [1.0, 0.7, 0.3], MAT.GLOW, { subdiv: 1, squash: 1.5, jitter: 0 });
          ctx.lights.push({ pos: W(x, 1.2, z), color: [1, 0.6, 0.25], intensity: 1.1, radius: 2.6, kind: 'fire' });
          ctx.emitters.push({ type: 'ember', pos: W(x, 1.15, z) });
        }
      }
      both(ctx, mb, 0, ctx.top, 0, face, GS);
      for (const sx of [-1.95, 1.95]) { const p = W(sx, 0, 0.55); brazier(ctx, p[0], p[2]); }
      ctx.avoid.push([0, 0, 4.3]);
      pathStrip(ctx, [W(0, 0, 0.5), W(0, 0, 3.2)].map((p) => [p[0], p[2]]), 0.5, [0.5, 0.47, 0.42]);
      scatter(ctx, 10, ['rock', 'fern', 'grass']);
    } else if (def.part === 'ruin') {
      // Broken pillars and an inscribed stone: the chronicle's ruins.
      const granite = [0.66, 0.6, 0.55];
      for (const [x, z, h] of [[-1.6, -0.8, 2.4], [-0.2, -1.6, 1.1], [1.3, -0.6, 1.8], [0.4, 1.2, 0.6]]) {
        addBox(ctx.mb, [x, ctx.top + h / 2, z], [0.5, h, 0.5], vary(granite, rand, 0.05), MAT.STONE, { bevel: 0.05, ry: rand() });
        addBox(ctx.lite, [x, ctx.top + h / 2, z], [0.5, h, 0.5], granite, MAT.STONE);
        ctx.avoid.push([x, z, 0.6]);
      }
      addBox(ctx.mb, [0.3, ctx.top + 0.25, 0.1], [2.4, 0.4, 0.5], granite, MAT.STONE, { ry: 0.5, rx: 0.15, bevel: 0.05 });
      // The stele: a tall slab with carved lines.
      const sx = 1.8, sz = 1.4;
      addBox(ctx.mb, [sx, ctx.top + 0.95, sz], [0.9, 1.9, 0.22], [0.5, 0.5, 0.48], MAT.STONE, { ry: face, bevel: 0.04 });
      for (let i = 0; i < 6; i++) { const o = rotY([0, 0, 0.12], face); addBox(ctx.mb, [sx + o[0], ctx.top + 0.5 + i * 0.22, sz + o[2]], [0.62, 0.04, 0.02], [0.2, 0.2, 0.2], MAT.STONE, { ry: face }); }
      ctx.avoid.push([sx, sz, 0.8], [0.3, 0.1, 1.3]);
      const t = F.speciesTree('banyan', 12, mulberry(31));
      both(ctx, t.mb, -1.9, ctx.top - 0.05, 1.7, 1.1, 0.95);
      ctx.avoid.push([-1.9, 1.7, 2.0]);
      scatter(ctx, 16, ['rock', 'grass', 'fern', 'bush']);
      animals(ctx, [['egret', 2]]);
    } else {
      // The shrine: a pedestal that holds the key once forged, and a banner for a cleared dungeon.
      const ped = [0.6, 0.56, 0.5];
      addBox(ctx.mb, [0, ctx.top + 0.4, 0], [0.9, 0.8, 0.9], ped, MAT.STONE, { bevel: 0.06, ry: face });
      addBox(ctx.mb, [0, ctx.top + 0.85, 0], [1.1, 0.12, 1.1], ped, MAT.STONE, { ry: face });
      addBox(ctx.lite, [0, ctx.top + 0.45, 0], [1.0, 0.9, 1.0], ped, MAT.STONE, { ry: face });
      if (D.key) {
        addTube(ctx.mb, [0, ctx.top + 1.0, 0], [0, ctx.top + 1.5, 0], 0.04, 0.04, 6, [0.95, 0.72, 0.25], MAT.GLOW);
        addBlob(ctx.mb, rand, [0, ctx.top + 1.62, 0], 0.13, [0.95, 0.72, 0.25], MAT.GLOW, { subdiv: 1, jitter: 0 });
        ctx.lights.push({ pos: [0, ctx.top + 1.6, 0], color: [1, 0.78, 0.35], intensity: 1.4, radius: 3, kind: 'lantern' });
      }
      ctx.avoid.push([0, 0, 0.9]);
      const bx = 1.6, bz = -1.2;
      addTube(ctx.mb, [bx, ctx.top, bz], [bx, ctx.top + 3.4, bz], 0.06, 0.05, 6, [0.35, 0.25, 0.16], MAT.WOOD);
      const cloth = D.done ? [0.95, 0.72, 0.22] : [0.66, 0.2, 0.18];
      const f = rotY([0.9, 0, 0], face);
      ctx.mb.quad([bx, ctx.top + 3.3, bz], [bx + f[0], ctx.top + 3.2, bz + f[2]], [bx + f[0], ctx.top + 2.5, bz + f[2]], [bx, ctx.top + 2.4, bz], cloth, MAT.CLOTH, { n: rotY([0, 0, 1], face) });
      ctx.avoid.push([bx, bz, 0.5]);
      scatter(ctx, 4, ['palm'], { r: 0.9, minR: 1.6 });
      scatter(ctx, 14, ['grass', 'rock', 'flowers']);
    }
  },
};

// Tree slots for an orchard tile, in one of four layouts chosen by the tile's seed.
function orchardSlots(ctx, max) {
  const { rand } = ctx;
  const layout = ['rows', 'scatter', 'ring', 'terraces'][Math.floor(rand() * 4)];
  ctx.layout = layout;
  const out = [];
  const tryAdd = (x, z) => { if (out.length < max && !inAvoid(ctx, x, z, 0.45) && !out.some(([a, b]) => Math.hypot(a - x, b - z) < 1.05)) out.push([x, z]); };
  if (layout === 'ring') {
    placeDecor(ctx, 'tamarind', 0, 0, 0.8);
    ctx.avoid.push([0, 0, 1.2]);
    for (const [r, n] of [[1.9, 8], [3.1, 13], [4.0, 16]]) for (let i = 0; i < n; i++) { const a = (i / n) * TAU + r; tryAdd(Math.sin(a) * r, Math.cos(a) * r); }
  } else {
    const s = layout === 'terraces' ? 1.15 : 1.25;
    const rows = [];
    for (let b = -4; b <= 4; b++) for (let a = -4; a <= 4; a++) {
      let x, z;
      if (layout === 'scatter') { x = s * (a + b * 0.5) + (rand() - 0.5) * 0.5; z = s * b * 0.866 + (rand() - 0.5) * 0.5; }
      else { const lx = a * s, lz = b * s * (layout === 'terraces' ? 1.3 : 1); const r = rotY([lx, 0, lz], FRONT + (layout === 'terraces' ? 0.3 : 0)); x = r[0]; z = r[2]; }
      rows.push([x, z]);
    }
    rows.sort((p, q) => Math.hypot(...p) - Math.hypot(...q));
    for (const [x, z] of rows) tryAdd(x, z);
  }
  return out;
}

// Build one tile. def: { q, r, kind, cell, top, walls[6], world, part, ... }.
export function buildTile(def) {
  const rand = mulberry(Math.abs(def.q * 73856093 ^ def.r * 19349663) + 17);
  const mb = new MeshBuilder(), lite = new MeshBuilder();
  const top = def.top;
  const ctx = { mb, lite, rand, def, top, lights: [], emitters: [], moorings: [], slots: [], anchors: {}, avoid: [], rivers: [], animals: [], people: 1, npcHome: null };
  // Walls only where a side is visible.
  for (let i = 0; i < 6; i++) {
    const w = def.walls[i];
    if (!w) continue;
    if (w.type === 'sea') { sideWall(ctx, i, BED - 0.5, top - 0.1); skirtSide(ctx, i); }
    else sideWall(ctx, i, w.to - 0.2, top - 0.1);
  }
  const biome = BIOMES[def.cell?.biome] || BIOMES.meadow;
  let ground = def.kind === 'square' ? [0.6, 0.62, 0.6] : def.kind === 'market' ? [0.5, 0.56, 0.36] : biome.ground;
  if (def.kind === 'millground') ground = [0.4, 0.52, 0.25];
  if (def.kind === 'dungeon') ground = def.part === 'shrine' ? [0.5, 0.58, 0.32] : def.part === 'ruin' ? [0.46, 0.5, 0.34] : [0.5, 0.48, 0.42];
  ground = vary(ground, rand, 0.04);
  const mat = def.kind === 'square' ? MAT.PAVER : def.kind === 'dungeon' && def.part === 'gate' ? MAT.DIRT : MAT.GRASS;
  hexTop(mb, top, ground, mat, { seed: def.q * 3.1 + def.r * 7.7 });
  hexTop(lite, top, ground, mat, { n: 2, lip: 0.12, noiseAmp: 0 });
  riverWork(ctx);
  (CONTENT[def.kind] || CONTENT.wild)(ctx);
  // One waterside lantern per coastal tile, so the sea catches reflections at night.
  const seaSide = def.walls.findIndex((w) => w?.type === 'sea');
  if (seaSide >= 0 && def.kind !== 'harbour' && def.kind !== 'square') {
    const d = dirVec(seaSide);
    const x = d[0] * 3.9, z = d[1] * 3.9;
    if (!inAvoid(ctx, x, z, 0.3)) lantern(ctx, x, z, Math.atan2(d[0], d[1]), true);
  }
  return ctx;
}

// ---------------------------------------------------------------- the submerged board
// Cheap columns for unraised land (shallows) and the sea floor around the island.
export function buildSeabedColumn(mb, rand, x, z, topY, shallows) {
  const col = shallows ? (rand() < 0.4 ? [0.66, 0.64, 0.5] : [0.42, 0.56, 0.42]) : rand() < 0.35 ? [0.62, 0.62, 0.5] : [0.4, 0.52, 0.4];
  const corners = [0, 1, 2, 3, 4, 5].map((i) => hexCorner(i, HEX_R * 0.97));
  for (let i = 0; i < 6; i++) {
    const a = corners[i], b = corners[(i + 1) % 6];
    mb.tri([x, topY, z], [x + b[0], topY - 0.2, z + b[1]], [x + a[0], topY - 0.2, z + a[1]], col, shallows ? MAT.SAND : MAT.MOSS, { n: [0, 1, 0] });
    mb.quad([x + a[0], BED - 0.3, z + a[1]], [x + b[0], BED - 0.3, z + b[1]], [x + b[0], topY - 0.2, z + b[1]], [x + a[0], topY - 0.2, z + a[1]], [0.45, 0.55, 0.52], MAT.STONE);
  }
  const n = rand() < 0.6 ? 1 + Math.floor(rand() * 2) : 0;
  for (let i = 0; i < n; i++) {
    const a = rand() * TAU, r = rand() * 3.4;
    if (rand() < 0.5) stamp(mb, proto('srock' + (i % 2), () => P.rock(mulberry(200 + i))), x + Math.sin(a) * r, topY - 0.15, z + Math.cos(a) * r, rand() * TAU, 0.8 + rand());
    else seaweed(mb, rand, x + Math.sin(a) * r, topY - 0.1, z + Math.cos(a) * r);
  }
}

export function seaweed(mb, rand, x, y, z) {
  const blades = 3 + Math.floor(rand() * 3);
  const col = rand() < 0.5 ? [0.3, 0.55, 0.3] : [0.55, 0.45, 0.2];
  for (let i = 0; i < blades; i++) {
    const a = rand() * TAU, h = 0.6 + rand() * 1.2;
    const bx = x + Math.cos(a) * 0.2, bz = z + Math.sin(a) * 0.2;
    for (let s = 0; s < 3; s++) {
      const t0 = s / 3, t1 = (s + 1) / 3, w0 = 0.09 * (1 - t0), w1 = 0.09 * (1 - t1);
      const ox0 = Math.sin(t0 * 3 + a) * 0.15, ox1 = Math.sin(t1 * 3 + a) * 0.15;
      mb.quad([bx - w0 + ox0, y + h * t0, bz], [bx + w0 + ox0, y + h * t0, bz], [bx + w1 + ox1, y + h * t1, bz], [bx - w1 + ox1, y + h * t1, bz], col, MAT.LEAF, { n: [0, 0, 1], sw: [t0 * 3, t0 * 3, t1 * 3, t1 * 3] });
    }
  }
}
