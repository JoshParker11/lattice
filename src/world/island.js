// The island at scale: raised tiles on the planned world map, baked into chunk meshes with two
// levels of detail, a submerged board showing the land still to come, instanced lesson trees,
// rising animations, and the coastline mask for the water.
//
// Chunks: tiles are grouped by axial coordinates (CHUNK x CHUNK). Changing a tile only rebuilds
// its chunk, a few chunks per frame at most, so the island can grow to hundreds of tiles.

import { createMesh, deleteMesh, updateMesh, createInstanced, updateInstances, deleteInstanced, VERTEX_FLOATS } from '../engine/gl.js';
import { MeshBuilder, MAT } from '../engine/meshBuilder.js';
import { mat4 } from '../engine/math.js';
import { noise2, hash2 } from '../engine/noise.js';
import { HEX_R, HEX_IN, BED, DIRS, key, hexPos, hexDistance } from './hex.js';
import { topOf } from './worldmap.js';
import { buildTile, buildSeabedColumn, mulberry } from './tiles.js';
import { speciesTree, liteTree } from './flora.js';

const CHUNK = 5;
const SEA_RINGS = 3;
const TREE_SCALE = 0.72;
const concat = (arrs) => {
  let n = 0;
  for (const a of arrs) n += a.length;
  const out = new Float32Array(n);
  let o = 0;
  for (const a of arrs) { out.set(a, o); o += a.length; }
  return out;
};
const chunkOf = (q, r) => `${Math.floor((q + 64) / CHUNK)},${Math.floor((r + 64) / CHUNK)}`;

export class Island {
  constructor(gl, world) {
    this.gl = gl;
    this.world = world;
    this.tiles = new Map();
    this.order = [];
    this.chunks = new Map();
    this.coastDirty = true;
    this.events = [];
    this.protos = new Map();
    this.detailRange = 85;
    this.buildFloor();
    this.buildSeabedChunks();
  }

  buildFloor() {
    const mb = new MeshBuilder();
    const S = 600, N = 8;
    for (let i = 0; i < N; i++)
      for (let j = 0; j < N; j++) {
        const x0 = -S + (2 * S * i) / N, x1 = -S + (2 * S * (i + 1)) / N, z0 = -S + (2 * S * j) / N, z1 = -S + (2 * S * (j + 1)) / N;
        mb.quad([x0, BED, z1], [x1, BED, z1], [x1, BED, z0], [x0, BED, z0], [0.78, 0.74, 0.58], MAT.SEABED, { n: [0, 1, 0] });
      }
    this.floor = createMesh(this.gl, mb.toFloat32());
  }

  chunk(ck) {
    if (!this.chunks.has(ck)) this.chunks.set(ck, { key: ck, tiles: new Set(), sea: [], dirty: true, seaDirty: true, treesDirty: true, detail: null, lite: null, seabed: null, trees: new Map(), bounds: null });
    return this.chunks.get(ck);
  }

  // Every planning cell that is not raised, plus a few rings of open sea, belongs to a seabed chunk.
  buildSeabedChunks() {
    const seen = new Set();
    for (const c of this.world.cells.values())
      for (let dq = -SEA_RINGS; dq <= SEA_RINGS; dq++)
        for (let dr = -SEA_RINGS; dr <= SEA_RINGS; dr++) {
          if (Math.abs(dq + dr) > SEA_RINGS) continue;
          const q = c.q + dq, r = c.r + dr, k = key(q, r);
          if (seen.has(k)) continue;
          seen.add(k);
          this.chunk(chunkOf(q, r)).sea.push({ q, r, k });
        }
  }

  seabedTop(q, r) {
    const c = this.world.cells.get(key(q, r));
    if (c) return -0.75 - c.elev * 0.04 + noise2(q * 0.9, r * 0.9, 3) * 0.15;
    let d = Infinity;
    for (const [dq, dr] of DIRS) if (this.world.cells.has(key(q + dq, r + dr))) d = 1;
    if (d > 1) {
      // distance to the land mask, approximated with a small search
      for (let rad = 2; rad <= SEA_RINGS && d > rad; rad++)
        for (let a = -rad; a <= rad && d > rad; a++) for (let b = -rad; b <= rad; b++) if (Math.abs(a + b) <= rad && this.world.cells.has(key(q + a, r + b))) { d = Math.min(d, hexDistance(0, 0, a, b)); }
    }
    const top = -1.6 - (d - 1) * 1.9 + noise2(q * 0.9 + 3.1, r * 0.9 - 1.7, 77) * 0.6;
    return top < BED + 0.7 ? null : Math.round(top * 4) / 4;
  }

  // ---------------------------------------------------------------- tiles
  wallsFor(q, r, top) {
    return DIRS.map(([dq, dr]) => {
      const n = this.tiles.get(key(q + dq, r + dr));
      if (!n || n.rise) return { type: 'sea' };
      return n.top < top - 0.05 ? { type: 'drop', to: n.top } : null;
    });
  }

  // def: { q, r, kind, ... }. The cell's elevation decides the height.
  raise(def, { animate = false, bulk = false } = {}) {
    const k = key(def.q, def.r);
    if (this.tiles.has(k)) return this.tiles.get(k);
    const cell = this.world.cells.get(k);
    const [x, z] = hexPos(def.q, def.r);
    const top = topOf(cell?.elev || 0);
    const t = { ...def, key: k, cell, x, z, top, yOff: 0, rise: null, wasAbove: true, model: mat4.translation(x, 0, z), trees: def.trees || [], slots: [], lights: [], emitters: [], moorings: [] };
    if (animate) { t.yOff = -top - 1.2; t.rise = { t: 0, from: t.yOff }; t.wasAbove = false; t.model = mat4.translation(x, t.yOff, z); }
    this.tiles.set(k, t);
    this.order.push(t);
    if (bulk) { (this.pending ||= []).push(t); return t; }
    this.build(t);
    const ch = this.chunk(chunkOf(def.q, def.r));
    ch.tiles.add(t);
    ch.dirty = ch.seaDirty = ch.treesDirty = true;
    // Neighbours lose (or gain) walls on the shared sides.
    for (const [dq, dr] of DIRS) { const n = this.tiles.get(key(def.q + dq, def.r + dr)); if (n) this.rebuildTile(n); }
    this.coastDirty = true;
    return t;
  }

  // Build everything raised in bulk once, plus the old neighbours whose walls changed.
  finishBulk() {
    const list = this.pending || [];
    this.pending = [];
    if (!list.length) return;
    const touched = new Set(list);
    for (const t of list) for (const [dq, dr] of DIRS) { const n = this.tiles.get(key(t.q + dq, t.r + dr)); if (n && !n.rise) touched.add(n); }
    for (const t of touched) {
      this.build(t);
      const ch = this.chunk(chunkOf(t.q, t.r));
      ch.tiles.add(t);
      ch.dirty = ch.seaDirty = ch.treesDirty = true;
    }
    this.coastDirty = true;
  }

  build(t) {
    t.walls = this.wallsFor(t.q, t.r, t.top);
    const built = buildTile(t);
    t.detailData = built.mb.toFloat32();
    t.liteData = built.lite.toFloat32();
    t.lights = built.lights;
    t.emitters = built.emitters;
    t.moorings = built.moorings;
    t.slots = built.slots || [];
    t.anchors = built.anchors;
    t.animalSpec = built.animals;
    t.peopleWeight = built.people;
    t.layout = built.layout;
    if (t.rise) { deleteMesh(this.gl, t.riseMesh); t.riseMesh = createMesh(this.gl, t.detailData); }
  }

  rebuildTile(t) {
    this.build(t);
    const ch = this.chunk(chunkOf(t.q, t.r));
    ch.dirty = ch.treesDirty = true;
  }

  setTrees(t, trees) {
    t.trees = trees;
    this.chunk(chunkOf(t.q, t.r)).treesDirty = true;
  }

  get(q, r) { return this.tiles.get(key(q, r)); }
  center() {
    if (!this.order.length) return [0, 0, 0];
    let x = 0, z = 0;
    for (const t of this.order) { x += t.x; z += t.z; }
    return [x / this.order.length, 0, z / this.order.length];
  }
  radius() {
    const c = this.center();
    let r = 0;
    for (const t of this.order) r = Math.max(r, Math.hypot(t.x - c[0], t.z - c[2]));
    return r + HEX_R;
  }

  // ---------------------------------------------------------------- chunk meshes
  rebuildChunk(ch) {
    const gl = this.gl;
    if (ch.dirty) {
      const ts = [...ch.tiles].filter((t) => !t.rise);
      const xf = (data, t) => { const out = new Float32Array(data); for (let i = 0; i < out.length; i += VERTEX_FLOATS) { out[i] += t.x; out[i + 2] += t.z; } return out; };
      ch.detail = updateMesh(gl, ch.detail, concat(ts.map((t) => xf(t.detailData, t))));
      ch.lite = updateMesh(gl, ch.lite, concat(ts.map((t) => xf(t.liteData, t))));
      ch.bounds = boundsOf(ts.map((t) => [t.x, t.top, t.z]), HEX_R + 3);
      ch.dirty = false;
    }
    if (ch.seaDirty) {
      const mb = new MeshBuilder();
      for (const s of ch.sea) {
        if (this.tiles.has(s.k)) continue;
        const top = this.seabedTop(s.q, s.r);
        if (top === null) continue;
        const [x, z] = hexPos(s.q, s.r);
        buildSeabedColumn(mb, mulberry(Math.abs(s.q * 92821 ^ s.r * 68917) + 3), x, z, top, this.world.cells.has(s.k));
      }
      ch.seabed = updateMesh(gl, ch.seabed, mb.toFloat32());
      ch.seaBounds = boundsOf(ch.sea.map((s) => { const [x, z] = hexPos(s.q, s.r); return [x, -3, z]; }), HEX_R + 2);
      ch.seaDirty = false;
    }
    if (ch.treesDirty) { this.rebuildTrees(ch); ch.treesDirty = false; }
  }

  // Instanced lesson trees: one batch per (species, stage, withered) in each chunk, in two LODs.
  proto(species, stage, withered, lite) {
    const k = `${species}|${stage}|${withered ? 1 : 0}|${lite ? 1 : 0}`;
    if (!this.protos.has(k)) {
      const t = lite ? liteTree(species, stage, withered) : speciesTree(species, stage, mulberry(stage * 31 + species.length * 7 + (withered ? 5 : 0)), withered);
      this.protos.set(k, { mesh: createMesh(this.gl, t.mb.toFloat32()), height: t.height, lights: t.lights || [] });
    }
    return this.protos.get(k);
  }
  rebuildTrees(ch) {
    for (const b of ch.trees.values()) { deleteInstanced(this.gl, b.detail); deleteInstanced(this.gl, b.lite); }
    ch.trees = new Map();
    ch.treeLights = [];
    const groups = new Map();
    for (const t of ch.tiles) {
      if (t.rise) continue;
      t.trees.forEach((tr, i) => {
        const s = t.slots[i];
        if (!s) return;
        const k = `${tr.species}|${tr.stage}|${tr.withered ? 1 : 0}`;
        if (!groups.has(k)) groups.set(k, { tr, list: [] });
        const ry = (hash2(t.q * 31 + i, t.r, 9) * Math.PI * 2);
        const sc = TREE_SCALE * (0.92 + hash2(i, t.q + t.r, 4) * 0.16);
        groups.get(k).list.push(t.x + s[0], t.top - 0.03, t.z + s[1], ry, sc, 0, 0, 0);
        const p = this.proto(tr.species, tr.stage, tr.withered, false);
        tr.pos = s; tr.height = p.height * sc; tr.tile = t;
        for (const L of p.lights) ch.treeLights.push({ ...L, pos: [t.x + s[0] + L.pos[0] * sc, t.top + L.pos[1] * sc, t.z + s[1] + L.pos[2] * sc] });
      });
    }
    for (const [k, g] of groups) {
      const data = new Float32Array(g.list);
      ch.trees.set(k, {
        detail: createInstanced(this.gl, this.proto(g.tr.species, g.tr.stage, g.tr.withered, false).mesh, data),
        lite: createInstanced(this.gl, this.proto(g.tr.species, g.tr.stage, g.tr.withered, true).mesh, data),
      });
    }
  }

  // ---------------------------------------------------------------- per frame
  update(dt, budget = 3) {
    for (const t of this.order) {
      if (!t.rise) continue;
      t.rise.t = Math.min(1, t.rise.t + dt / 2.6);
      const k = t.rise.t;
      const e = 1 + 2.4 * Math.pow(k - 1, 3) + 1.4 * Math.pow(k - 1, 2);
      t.yOff = t.rise.from * (1 - e);
      t.model = mat4.translation(t.x, t.yOff, t.z);
      const above = t.top + t.yOff > 0.05;
      if (above && !t.wasAbove) this.events.push({ type: 'emerge', x: t.x, z: t.z });
      t.wasAbove = above;
      this.coastDirty = true;
      if (k >= 1) {
        t.yOff = 0; t.rise = null; t.model = mat4.translation(t.x, 0, t.z);
        deleteMesh(this.gl, t.riseMesh); t.riseMesh = null;
        for (const [dq, dr] of DIRS) { const n = this.tiles.get(key(t.q + dq, t.r + dr)); if (n && !n.rise) this.rebuildTile(n); }
        this.build(t);
        const ch = this.chunk(chunkOf(t.q, t.r));
        ch.dirty = ch.treesDirty = true;
      }
    }
    let n = 0;
    for (const ch of this.chunks.values()) {
      if (!(ch.dirty || ch.seaDirty || ch.treesDirty)) continue;
      this.rebuildChunk(ch);
      if (++n >= budget) break;
    }
  }
  flush() { for (const ch of this.chunks.values()) if (ch.dirty || ch.seaDirty || ch.treesDirty) this.rebuildChunk(ch); }

  coast() {
    return this.order.map((t) => {
      const top = t.top + t.yOff;
      const k = Math.max(0, Math.min(1, top / Math.max(1, t.top)));
      return { q: t.q, r: t.r, ir: k > 0.02 ? (HEX_IN + 0.55) * (0.75 + 0.25 * k) : 0 };
    });
  }

  // Lights and emitters near a point (the full island would blow the light budget).
  worldLights(near, range = 70) {
    const out = [];
    for (const t of this.order) {
      if (Math.hypot(t.x - near[0], t.z - near[2]) > range) continue;
      for (const L of t.lights) out.push({ ...L, pos: [L.pos[0] + t.x, L.pos[1] + t.yOff, L.pos[2] + t.z], seed: (L.pos[0] * 13 + L.pos[2] * 7) % 50 });
    }
    for (const ch of this.chunks.values()) for (const L of ch.treeLights || []) if (Math.hypot(L.pos[0] - near[0], L.pos[2] - near[2]) < range) out.push(L);
    return out;
  }
  worldEmitters(near, range = 55) {
    const out = [];
    for (const t of this.order) {
      if (t.rise || Math.hypot(t.x - near[0], t.z - near[2]) > range) continue;
      for (const e of t.emitters) out.push({ ...e, pos: [e.pos[0] + t.x, e.pos[1] + t.yOff, e.pos[2] + t.z] });
    }
    return out;
  }

  drawables(camPos) {
    const out = [{ mesh: this.floor, noShadow: true }];
    for (const ch of this.chunks.values()) {
      if (ch.seabed?.count) out.push({ mesh: ch.seabed, bounds: ch.seaBounds, noShadow: true });
      if (!ch.bounds) continue;
      const near = Math.hypot(ch.bounds[0] - camPos[0], ch.bounds[1] - camPos[1], ch.bounds[2] - camPos[2]) - ch.bounds[3] < this.detailRange;
      out.push({ mesh: near ? ch.detail : ch.lite, bounds: ch.bounds });
      for (const b of ch.trees.values()) out.push({ inst: near ? b.detail : b.lite, bounds: ch.bounds });
    }
    for (const t of this.order) if (t.rise && t.riseMesh) out.push({ mesh: t.riseMesh, model: t.model });
    return out;
  }
}

function boundsOf(pts, pad) {
  if (!pts.length) return null;
  let x = 0, y = 0, z = 0;
  for (const p of pts) { x += p[0]; y += p[1]; z += p[2]; }
  x /= pts.length; y /= pts.length; z /= pts.length;
  let r = 0;
  for (const p of pts) r = Math.max(r, Math.hypot(p[0] - x, p[1] - y, p[2] - z));
  return [x, y, z, r + pad];
}
