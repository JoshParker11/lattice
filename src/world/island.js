// Island state: tiles on the hex board, the submerged hex board around them, rising animations,
// and everything the renderer/sim need each frame (meshes, lights, emitters, coastline).

import { createMesh, deleteMesh } from '../engine/gl.js';
import { MeshBuilder } from '../engine/meshBuilder.js';
import { mat4 } from '../engine/math.js';
import { noise2 } from '../engine/noise.js';
import { HEX_R, HEX_IN, TOP, BED, DIRS, key, hexPos, hexDistance } from './hex.js';
import { buildTile, buildSeabedColumn, mulberry } from './tiles.js';

const SEABED_RINGS = 4;

export class Island {
  constructor(gl) {
    this.gl = gl;
    this.tiles = new Map();
    this.order = [];
    this.coastDirty = true;
    this.seabed = null;
    this.floor = null;
    this.events = [];   // { type: 'emerge', x, z } consumed by main loop
    this.buildFloor();
  }

  // Flat ocean floor far below everything else.
  buildFloor() {
    const mb = new MeshBuilder();
    const S = 400, N = 8;
    for (let i = 0; i < N; i++)
      for (let j = 0; j < N; j++) {
        const x0 = -S + (2 * S * i) / N, x1 = -S + (2 * S * (i + 1)) / N, z0 = -S + (2 * S * j) / N, z1 = -S + (2 * S * (j + 1)) / N;
        mb.quad([x0, BED, z1], [x1, BED, z1], [x1, BED, z0], [x0, BED, z0], [0.78, 0.74, 0.58], 13, { n: [0, 1, 0] });
      }
    this.floor = createMesh(this.gl, mb.toFloat32());
  }

  add(def, { animate = false } = {}) {
    const [x, z] = hexPos(def.q, def.r);
    const t = { ...def, x, z, yOff: 0, rise: null, model: mat4.translation(x, 0, z), wasAbove: true };
    if (animate) {
      const start = this.seabedTop(def.q, def.r) ?? BED + 1;
      t.yOff = start - TOP;
      t.rise = { t: 0, from: t.yOff };
      t.wasAbove = false;
      t.model = mat4.translation(x, t.yOff, z);
    }
    this.tiles.set(key(def.q, def.r), t);
    this.order.push(t);
    this.rebuildTile(t);
    this.rebuildSeabed();
    this.coastDirty = true;
    return t;
  }

  rebuildTile(t) {
    const built = buildTile(t);
    deleteMesh(this.gl, t.mesh);
    t.mesh = createMesh(this.gl, built.mb.toFloat32());
    t.lights = built.lights;
    t.emitters = built.emitters;
    t.moorings = built.moorings;
    t.npcHome = built.npcHome;
    t.anchors = built.anchors;
    if (built.trees.length) t.trees = built.trees.concat(t.trees.slice(built.trees.length));
  }

  get(q, r) { return this.tiles.get(key(q, r)); }

  center() {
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

  // Free hex positions next to the island (where a new lesson tile can go).
  frontier(reserved = new Set()) {
    const out = new Map();
    for (const t of this.order)
      for (const [dq, dr] of DIRS) {
        const q = t.q + dq, r = t.r + dr, k = key(q, r);
        if (!this.tiles.has(k) && !reserved.has(k)) out.set(k, { q, r });
      }
    return [...out.values()];
  }

  // Height of the submerged column at (q, r), or null if there is none (deep water).
  seabedTop(q, r) {
    let d = Infinity;
    for (const t of this.order) d = Math.min(d, hexDistance(q, r, t.q, t.r));
    if (d > SEABED_RINGS) return null;
    const n = noise2(q * 0.9 + 3.1, r * 0.9 - 1.7, 77);
    const top = -1.5 - (d - 1) * 1.7 + n * 0.6;
    return top < BED + 0.7 ? null : Math.round(top * 4) / 4;
  }

  rebuildSeabed() {
    const mb = new MeshBuilder();
    const seen = new Set();
    for (const t of this.order)
      for (let dq = -SEABED_RINGS; dq <= SEABED_RINGS; dq++)
        for (let dr = -SEABED_RINGS; dr <= SEABED_RINGS; dr++) {
          const q = t.q + dq, r = t.r + dr, k = key(q, r);
          if (seen.has(k) || this.tiles.has(k)) continue;
          seen.add(k);
          const top = this.seabedTop(q, r);
          if (top === null) continue;
          const [x, z] = hexPos(q, r);
          buildSeabedColumn(mb, mulberry(Math.abs(q * 92821 ^ r * 68917) + 3), x, z, top);
        }
    deleteMesh(this.gl, this.seabed);
    this.seabed = createMesh(this.gl, mb.toFloat32());
  }

  // Animate rising tiles. Emits an 'emerge' event when a tile breaks the surface.
  update(dt) {
    for (const t of this.order) {
      if (!t.rise) continue;
      t.rise.t = Math.min(1, t.rise.t + dt / 2.6);
      const k = t.rise.t;
      const e = 1 + 2.4 * Math.pow(k - 1, 3) + 1.4 * Math.pow(k - 1, 2); // ease-out with a little overshoot
      t.yOff = t.rise.from * (1 - e);
      if (k >= 1) { t.yOff = 0; t.rise = null; }
      t.model = mat4.translation(t.x, t.yOff, t.z);
      const above = TOP + t.yOff > 0.05;
      if (above && !t.wasAbove) this.events.push({ type: 'emerge', x: t.x, z: t.z });
      t.wasAbove = above;
      this.coastDirty = true;
    }
  }

  // For the coastline SDF: inradius at the waterline (0 while still submerged).
  coast() {
    return this.order.map((t) => {
      const top = TOP + t.yOff;
      const k = Math.max(0, Math.min(1, top / TOP));
      return { x: t.x, z: t.z, r: k > 0.02 ? (HEX_IN + 0.55) * (0.75 + 0.25 * k) : 0 };
    });
  }

  // World-space lights/emitters (tile-local + tile offset).
  worldLights() {
    const out = [];
    for (const t of this.order) for (const L of t.lights) out.push({ ...L, pos: [L.pos[0] + t.x, L.pos[1] + t.yOff, L.pos[2] + t.z], seed: (L.pos[0] * 13 + L.pos[2] * 7) % 50 });
    return out;
  }

  worldEmitters() {
    const out = [];
    for (const t of this.order) if (!t.rise) for (const e of t.emitters) out.push({ ...e, pos: [e.pos[0] + t.x, e.pos[1] + t.yOff, e.pos[2] + t.z] });
    return out;
  }

  drawables() {
    const out = [{ mesh: this.floor, noShadow: true }, { mesh: this.seabed }];
    for (const t of this.order) out.push({ mesh: t.mesh, model: t.model });
    return out;
  }
}
