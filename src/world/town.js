// The lumber camp (three hexes on the coast): the mill house, a water wheel in the sea, the
// chopping yard where a woodcutter splits a log for every shadowing rep, cord stacks of split
// logs that show your logs, the barn storehouse, a wheelbarrow run, plus the windmill and the
// raid crabs on the shore. Static parts are baked in world space; moving parts get a matrix.

import { createMesh, deleteMesh, updateMesh } from '../engine/gl.js';
import { MeshBuilder, MAT, addBox, addTube, addBlob, stamp, rotY, vary } from '../engine/meshBuilder.js';
import { mat4, v3 } from '../engine/math.js';
import * as P from './props.js';
import * as B from './buildings.js';
import { mulberry } from './tiles.js';
import { HEX_IN, DIRS, key, hexPos } from './hex.js';
import { dirVec } from './worldmap.js';

const TAU = Math.PI * 2;
const FRONT = Math.PI / 4;
const LAYERS_PER_STACK = 8;
const TOP = 1.0; // the camp is on flat land at sea level

// Logs -> visible cord-stack layers. One layer per 10 logs at first, compressing at high totals.
export function layersFor(wood, cap) {
  const lin = Math.min(cap * 0.55, wood / 10);
  if (wood / 10 <= lin) return Math.floor(lin);
  const extra = (wood - lin * 10) / 10;
  return Math.min(cap, Math.floor(lin + (cap - lin) * (1 - Math.exp(-extra / (cap * 3)))));
}

export class Town {
  constructor(gl, island, particles, fx, mill) {
    this.gl = gl;
    this.island = island;
    this.particles = particles;
    this.fx = fx;
    const pos = (k) => { const [q, r] = k.split(',').map(Number); return hexPos(q, r); };
    const ps = [mill.yard, mill.saw, mill.house].map(pos);
    this.C = [(ps[0][0] + ps[1][0] + ps[2][0]) / 3, (ps[0][1] + ps[1][1] + ps[2][1]) / 3];
    const rel = (k) => { const p = pos(k); return [p[0] - this.C[0], p[1] - this.C[1]]; };
    const sea = dirVec(mill.sea);
    this.frames = {
      yard: { o: rel(mill.yard), ry: FRONT },
      wheel: { o: rel(mill.saw), ry: Math.atan2(sea[0], sea[1]) },   // local +z points out to sea
      chop: { o: rel(mill.saw), ry: FRONT },                          // the chopping yard faces the camera
      house: { o: rel(mill.house), ry: FRONT },
    };
    const r = mulberry(4242);
    this.mesh = {
      wheel: createMesh(gl, B.waterWheel(r).toFloat32()),
      half: createMesh(gl, B.halfLogMesh().toFloat32()),
      log: createMesh(gl, B.roundLog(r).toFloat32()),
      axe: createMesh(gl, B.axe().toFloat32()),
      cutter: createMesh(gl, P.villager(r, [0.55, 0.3, 0.22]).toFloat32()),
      barrow: createMesh(gl, B.wheelbarrow(r).toFloat32()),
      pusher: createMesh(gl, P.villager(r, [0.45, 0.6, 0.35]).toFloat32()),
      crab: createMesh(gl, B.crab(mulberry(5)).toFloat32()),
      leech: createMesh(gl, B.crab(mulberry(6), [0.62, 0.2, 0.32]).toFloat32()),
      sails: createMesh(gl, B.windmillSails(r).toFloat32()),
    };
    // The wheel sits just off the saw tile's sea edge.
    this.wheelPos = this.W('wheel', 0, 0.75, HEX_IN + 1.75);
    this.blockPos = this.W('chop', 0, TOP, 0.6);
    this.barnDoor = this.W('yard', 0, TOP + 0.6, -0.2);
    this.slots = this.makeSlots();
    this.cap = this.slots.length * LAYERS_PER_STACK;
    this.shown = 0;
    this.target = 0;
    this.storeCrates = 0;
    this.flights = [];
    this.spawnFrom = null;
    this.hold = 0;
    this.chops = [];
    this.swing = { t: 1, idle: 2 };
    this.split = 0;
    this.angles = { wheel: 0, sails: 0 };
    this.crabs = [];
    this.time = 0;
    this.levels = null;
    this.buildStatic({ saw: 0, store: 0 });
    this.rebuildYard();
  }

  W(frame, x, y, z) {
    const f = this.frames[frame], p = rotY([x, 0, z], f.ry);
    return [this.C[0] + f.o[0] + p[0], y, this.C[1] + f.o[1] + p[2]];
  }
  stampIn(mb, frame, proto, x, y, z, ry = 0, s = 1) {
    const w = this.W(frame, x, 0, z);
    stamp(mb, proto, w[0], y, w[2], this.frames[frame].ry + ry, s);
  }
  center() { return [this.C[0], TOP, this.C[1]]; }
  sawFocus() { return this.W('chop', 0.4, TOP, 0.8); }

  makeSlots() {
    const out = [];
    const add = (frame, list) => list.forEach(([x, z], i) => out.push({ pos: this.W(frame, x, TOP, z), ry: this.frames[frame].ry + ((i * 0.37) % 0.2) - 0.1 }));
    // The first stacks rise beside the chopping block, then the yard fills, then around the mill house.
    add('chop', [[1.9, 0.3], [-2.0, -0.1], [1.4, 2.3], [-1.0, 2.6], [2.9, 1.4]]);
    add('yard', [[-1.95, 0.55], [-0.65, 0.55], [0.65, 0.55], [1.95, 0.55], [-1.95, 1.85], [-0.65, 1.85], [0.65, 1.85], [1.95, 1.85], [-0.65, 3.1], [0.65, 3.1]]);
    add('chop', [[-0.65, -2.5], [0.65, -2.5], [0, -3.5]]);
    add('house', [[-3.0, 0.9], [-3.0, -0.6], [-1.0, 2.7], [0.3, 2.9], [1.6, 2.6]]);
    return out;
  }
  slotTop(i) {
    const s = this.slots[Math.min(this.slots.length - 1, Math.floor(i / LAYERS_PER_STACK))];
    return [s.pos[0], TOP + (i % LAYERS_PER_STACK) * 0.22 + 0.12, s.pos[2]];
  }

  // ---------------------------------------------------------------- static structure
  buildStatic(levels) {
    if (this.levels && this.levels.saw === levels.saw && this.levels.store === levels.store) return;
    this.levels = { saw: levels.saw, store: levels.store };
    const mb = new MeshBuilder();
    const rand = mulberry(777);
    this.lights = [];
    this.emitters = [];
    const light = (p, intensity = 2.2, radius = 4.2, kind = 'lantern', shore = false) => this.lights.push({ pos: p, color: [1, 0.7, 0.36], intensity, radius, kind, shore });
    const dark = P.PAL.woodDark, wood = P.PAL.wood;

    // Mill house with a pennant per axe level.
    const ch = P.cottage(rand, [0.32, 0.42, 0.55], { w: 4.4, d: 3.4, h: 2.3 });
    this.stampIn(mb, 'house', ch.mb, 0, TOP - 0.05, -0.4);
    const hw = (p) => { const q = rotY(p, this.frames.house.ry); const o = this.W('house', 0, 0, -0.4); return [o[0] + q[0], TOP + p[1], o[2] + q[2]]; };
    this.emitters.push({ type: 'smoke', pos: hw(ch.chimney) });
    light(hw(ch.lantern), 1.8, 3.8);
    this.lights.push({ pos: hw(ch.window), color: [1, 0.66, 0.32], intensity: 1.4, radius: 5, kind: 'window' });
    const flags = new MeshBuilder();
    const cols = [[0.85, 0.3, 0.24], [0.95, 0.72, 0.25], [0.25, 0.6, 0.62], [0.55, 0.32, 0.6], [0.4, 0.62, 0.3]];
    for (let i = 0; i < Math.min(9, levels.saw); i++) B.pennant(flags, -2.0 + i * 0.5, ch.height + 0.05, 0, cols[i % cols.length]);
    this.stampIn(mb, 'house', flags, 0, TOP - 0.05, -0.4);
    this.stampIn(mb, 'house', P.logPile(rand), 2.9, TOP, 0.2, 0, 1.5);
    this.stampIn(mb, 'house', P.logPile(rand), 3.1, TOP, -1.6, 0.3, 1.3);

    // Chopping yard: a big block, a pile of rounds waiting to be split, a lean-to and a sawhorse.
    const cy = new MeshBuilder();
    addTube(cy, [0, 0, 0.6], [0, 0.45, 0.6], 0.42, 0.38, 10, P.PAL.bark, MAT.BARK, { aoA: 0.5 });
    addTube(cy, [0, 0.45, 0.6], [0, 0.451, 0.6], 0.38, 0.38, 10, [0.86, 0.7, 0.5], MAT.PLAIN);
    for (let i = 0; i < 7; i++) { const a = rand() * TAU, d = 0.6 + rand() * 0.5; addBox(cy, [Math.cos(a) * d, 0.02, 0.6 + Math.sin(a) * d], [0.18, 0.04, 0.08], [0.88, 0.72, 0.5], MAT.PLAIN, { ry: rand() * TAU }); }
    for (let i = 0; i < 6; i++) cy.append(B.roundLog(rand, 0.4, 0.16), (p) => [p[0] - 1.4 - (i % 3) * 0.38, p[1], p[2] + 1.0 + Math.floor(i / 3) * 0.38]);
    for (const x of [-2.2, 2.2]) addBox(cy, [x, 1.25, -0.9], [0.18, 2.5, 0.18], dark, MAT.WOOD, { bevel: 0.03 });
    for (let i = 0; i < 9; i++) addBox(cy, [-2.0 + i * 0.5, 0.95, -1.0], [0.48, 1.9, 0.08], vary(wood, rand, 0.1), MAT.WOOD);
    cy.quad([-2.5, 2.2, -0.2], [2.5, 2.2, -0.2], [2.5, 2.6, -1.4], [-2.5, 2.6, -1.4], [0.5, 0.36, 0.26], MAT.ROOF, { n: v3.norm([0, 1, 0.33]) });
    cy.quad([-2.5, 2.1, -0.2], [-2.5, 2.5, -1.4], [2.5, 2.5, -1.4], [2.5, 2.1, -0.2], [0.3, 0.22, 0.16], MAT.PLAIN, { n: [0, -1, 0] });
    for (const [x, y] of [[-1.6, 1.4], [-1.1, 1.2], [1.2, 1.3]]) addBox(cy, [x, y, -0.92], [0.06, 0.6, 0.04], [0.6, 0.45, 0.3], MAT.PLAIN, { ry: 0.1 });
    for (const [x, z, r] of [[0.2, 0.9, 0.9], [0.9, 1.5, 0.45]]) addBlob(cy, rand, [x, 0.0, z], r, [0.8, 0.66, 0.46], MAT.DIRT, { subdiv: 1, squash: 0.08, jitter: 0.2, normalCenter: [x, -20, z] });
    this.stampIn(mb, 'chop', cy, 0, TOP, 0);
    const lp = this.W('chop', 2.2, TOP + 1.9, -0.75);
    light(lp, 2.0, 4.5, 'lantern', true);
    addBox(mb, lp, [0.16, 0.22, 0.16], P.PAL.lamp, MAT.GLOW);

    // Water wheel in the sea: supports, a walkway out to it.
    const ww = new MeshBuilder();
    const wz = HEX_IN + 1.75;
    for (const x of [-0.62, 0.62]) {
      addBox(ww, [x, -1.0 - TOP, wz], [0.24, 3.8, 0.24], dark, MAT.WOOD);
      addBlob(ww, rand, [x, -1.9 - TOP, wz], 0.55, P.PAL.stone, MAT.STONE, { subdiv: 1, squash: 0.8, normalMode: 'flat' });
    }
    addBox(ww, [0, 0.75 - TOP + 0.05, wz], [1.5, 0.2, 0.2], dark, MAT.WOOD);
    addBox(ww, [1.05, -0.08, wz - 1.0], [0.8, 0.1, 2.6], wood, MAT.WOOD, { bevel: 0.02 });
    for (const z of [wz - 2.1, wz - 1.0, wz + 0.1]) addBox(ww, [1.42, 0.3, z], [0.06, 0.7, 0.06], dark, MAT.WOOD);
    addBox(ww, [1.42, 0.62, wz - 1.0], [0.05, 0.05, 2.3], dark, MAT.WOOD);
    addTube(ww, [0.7, 0.75 - TOP, wz], [0.95, 0.75 - TOP, wz], 0.06, 0.06, 6, P.PAL.metal, MAT.PLAIN);
    this.stampIn(mb, 'wheel', ww, 0, TOP, 0);

    // Yard: the barn storehouse (grows lean-tos), a fence, lanterns.
    const bn = B.barn(rand, levels.store);
    this.stampIn(mb, 'yard', bn.mb, 0, TOP - 0.05, -2.2);
    light(this.W('yard', bn.lantern[0], TOP + bn.lantern[1], -2.2 + bn.lantern[2]), 1.8, 4);
    this.stampIn(mb, 'yard', P.fence(3.6, rand), 3.4, TOP, 0.6, Math.PI / 2);
    this.stampIn(mb, 'yard', P.lanternPost(rand).mb, 2.9, TOP, 2.6);
    light(this.W('yard', 2.9, TOP + 1.6, 2.6), 2.0, 4.5, 'lantern', true);

    this.staticMesh = updateMesh(this.gl, this.staticMesh, mb.toFloat32());
  }

  rebuildYard() {
    const mb = new MeshBuilder();
    const rand = mulberry(31);
    for (let i = 0; i < this.shown; i++) {
      const s = this.slots[Math.floor(i / LAYERS_PER_STACK)], layer = i % LAYERS_PER_STACK;
      B.splitLogLayer(mb, rand, s.pos[0], TOP + layer * 0.22, s.pos[2], s.ry, layer);
    }
    for (let i = 0; i < this.storeCrates; i++) {
      const x = -1.2 + (i % 4) * 0.62, z = -0.45, y = TOP + Math.floor(i / 4) * 0.5;
      const p = this.W('yard', x, 0, z);
      addBox(mb, [p[0], y + 0.25, p[2]], [0.5, 0.5, 0.5], vary(i % 3 ? [0.62, 0.44, 0.28] : [0.72, 0.58, 0.36], rand, 0.08), MAT.WOOD, { ry: this.frames.yard.ry + (rand() - 0.5) * 0.3, bevel: 0.03, aoBottom: 0.6 });
    }
    if (!mb.count) mb.tri([0, -60, 0], [0.01, -60, 0], [0, -60, 0.01], [0, 0, 0], MAT.PLAIN);
    this.yardMesh = updateMesh(this.gl, this.yardMesh, mb.toFloat32());
    this.yardDirty = false;
  }

  // ---------------------------------------------------------------- reacting to the game
  setWood(wood) {
    const t = layersFor(wood, this.cap);
    if (t < this.shown) { this.shown = t; this.yardDirty = true; }
    this.target = t;
  }
  setStore(fill) {
    const n = Math.round(Math.max(0, Math.min(1, fill)) * 8);
    if (n !== this.storeCrates) { this.storeCrates = n; this.yardDirty = true; }
  }
  // A shadowing rep: the woodcutter swings and splits a round.
  chop() { this.chops.push(1); this.hold = Math.max(this.hold, 0.45); }
  from(pos, hold = 0) { this.spawnFrom = { pos, until: this.time + 2.5 }; this.hold = Math.max(this.hold, hold); }
  spend(fromLayers, site) {
    const n = Math.min(14, fromLayers - this.shown);
    for (let i = 0; i < n; i++) this.flights.push({ from: this.slotTop(this.shown + i), to: site, t: -i * 0.05, dur: 1.1, land: false });
  }
  setCrabs(list) { this.crabWant = list; }

  // Shore spots nearest the harbour town, where raid crabs wash up.
  shoreSpots() {
    const n = this.island.order.length;
    if (this.spots && this.spotsN === n) return this.spots;
    this.spotsN = n;
    const spots = [];
    const h = this.island.order.find((t) => t.kind === 'harbour') || this.island.order[0];
    for (const t of this.island.order) {
      if (t.rise) continue;
      DIRS.forEach(([dq, dr], i) => {
        if (this.island.tiles.has(key(t.q + dq, t.r + dr))) return;
        const d = dirVec(i);
        const p = [t.x + d[0] * (HEX_IN + 0.9), -0.05, t.z + d[1] * (HEX_IN + 0.9)];
        if (Math.hypot(p[0] - this.wheelPos[0], p[2] - this.wheelPos[2]) < 4) return;
        if (t.kind === 'harbour' && t.dockDir && d[0] * t.dockDir[0] + d[1] * t.dockDir[1] > 0.8) return;
        spots.push({ pos: p, dir: [d[0], 0, d[1]], dist: Math.hypot(p[0] - h.x, p[2] - h.z) });
      });
    }
    spots.sort((a, b) => a.dist - b.dist);
    this.spots = spots;
    return spots;
  }

  // ---------------------------------------------------------------- per frame
  update(dt, time, env) {
    this.time = time;
    const out = [{ mesh: this.staticMesh }];
    const { particles } = this;
    this.angles.wheel += dt * 0.7;
    out.push({ mesh: this.mesh.wheel, model: mat4.chain(mat4.translation(...this.wheelPos), mat4.rotationY(this.frames.wheel.ry), mat4.rotationX(this.angles.wheel)) });
    if (Math.random() < dt * 2.5) particles.splash(this.wheelPos[0] + (Math.random() - 0.5) * 0.6, this.wheelPos[2] + (Math.random() - 0.5) * 0.6, 3, 0.5);
    if ((this.wheelRing = (this.wheelRing || 0) - dt) <= 0) { this.fx.ring(this.wheelPos[0], this.wheelPos[2], 1.6); this.wheelRing = 1.6; }

    // The woodcutter: an idle swing every few seconds, a quick one for every rep.
    const S = this.swing;
    if (S.t >= 1) {
      S.idle -= dt;
      if (this.chops.length) { this.chops.shift(); S.t = 0; S.fast = true; }
      else if (S.idle <= 0) { S.t = 0; S.fast = false; S.idle = 2.6 + Math.random() * 2; }
    } else {
      const before = S.t;
      S.t = Math.min(1, S.t + dt / (S.fast ? 0.42 : 0.9));
      if (before < 0.55 && S.t >= 0.55) this.strike(S.fast);
    }
    const k = S.t;
    const ang = k < 0.45 ? -0.2 - 1.9 * Math.sin((k / 0.45) * Math.PI / 2) : k < 0.55 ? -2.1 + 4.0 * ((k - 0.45) / 0.1) : 1.9 - 2.1 * ((k - 0.55) / 0.45);
    const cutter = this.W('chop', 0, TOP, -0.15);
    const ry = this.frames.chop.ry;
    out.push({ mesh: this.mesh.cutter, model: mat4.chain(mat4.translation(...cutter), mat4.rotationY(ry)) });
    out.push({ mesh: this.mesh.axe, model: mat4.chain(mat4.translation(cutter[0], TOP + 0.72, cutter[2]), mat4.rotationY(ry), mat4.translation(0.2, 0, 0.05), mat4.rotationX(ang)) });
    this.split = Math.max(0, this.split - dt);
    if (this.split <= 0) out.push({ mesh: this.mesh.log, model: mat4.translation(this.blockPos[0], TOP + 0.45, this.blockPos[2]) });

    // Split logs fly toward the next free layer; the stack grows when each lands.
    this.hold = Math.max(0, this.hold - dt);
    const inflight = this.flights.filter((f) => f.land).length;
    if (this.hold <= 0 && this.shown + inflight < this.target && (this.spawnT = (this.spawnT || 0) - dt) <= 0) {
      const from = this.spawnFrom && this.spawnFrom.until > time ? this.spawnFrom.pos : this.barnDoor;
      this.flights.push({ from, to: this.slotTop(this.shown + inflight), t: 0, dur: 0.75 + Math.random() * 0.2, land: true });
      this.spawnT = this.target - this.shown > 30 ? 0.03 : 0.07;
    }
    for (let i = this.flights.length - 1; i >= 0; i--) {
      const f = this.flights[i];
      f.t += dt / f.dur;
      if (f.t < 0) continue;
      const kk = Math.min(1, f.t), e = kk * kk * (3 - 2 * kk);
      const p = v3.lerp(f.from, f.to, e);
      p[1] += Math.sin(Math.PI * kk) * (1.6 + v3.len(v3.sub(f.to, f.from)) * 0.15);
      out.push({ mesh: this.mesh.half, model: mat4.chain(mat4.translation(...p), mat4.rotationY(kk * 4 + i), mat4.rotationX(Math.sin(kk * 6) * 1.2)) });
      if (kk >= 1) {
        this.flights.splice(i, 1);
        if (f.land) {
          if (this.shown < this.target) { this.shown++; this.yardDirty = true; }
          if (Math.random() < 0.5) for (let n = 0; n < 4; n++) particles.add('alpha', { kind: 'dust', x: f.to[0], y: f.to[1] + 0.1, z: f.to[2], vx: (Math.random() - 0.5) * 1.2, vy: 0.4 + Math.random() * 0.6, vz: (Math.random() - 0.5) * 1.2, max: 0.6, size: 0.05 });
        } else for (let n = 0; n < 8; n++) particles.add('glow', { kind: 'spark', x: f.to[0] + (Math.random() - 0.5), y: f.to[1] + Math.random(), z: f.to[2] + (Math.random() - 0.5), vy: 0.8 + Math.random(), max: 0.9, size: 0.06 });
      }
    }
    if (this.target - this.shown > 60 && !this.flights.length) { this.shown = this.target - 20; this.yardDirty = true; }
    if (this.yardDirty) this.rebuildYard();
    out.push({ mesh: this.yardMesh });

    // Wheelbarrow run from the chopping yard to the barn.
    const a = this.W('chop', 0.4, TOP, 2.6), b = this.W('yard', -2.6, TOP, 1.2);
    const cyc = (time * 0.09) % 2, kb = cyc < 1 ? cyc : 2 - cyc, eb = kb * kb * (3 - 2 * kb);
    const bp = v3.lerp(a, b, eb), dir = v3.norm(cyc < 1 ? v3.sub(b, a) : v3.sub(a, b));
    const head = Math.atan2(dir[0], dir[2]), bob = Math.abs(Math.sin(time * 7)) * 0.03;
    out.push({ mesh: this.mesh.barrow, model: mat4.chain(mat4.translation(bp[0], TOP + bob, bp[2]), mat4.rotationY(head)) });
    out.push({ mesh: this.mesh.pusher, model: mat4.chain(mat4.translation(bp[0] - dir[0] * 0.95, TOP + bob, bp[2] - dir[2] * 0.95), mat4.rotationY(head)) });

    const vil = this.island.order.find((t) => t.anchors?.windmill);
    if (vil) {
      this.angles.sails += dt * (0.5 + env.wind * 1.5);
      const w = vil.anchors.windmill;
      out.push({ mesh: this.mesh.sails, model: mat4.chain(mat4.translation(vil.x + w.pos[0], w.pos[1], vil.z + w.pos[2]), mat4.rotationY(w.ry), mat4.rotationZ(this.angles.sails)) });
    }
    this.updateCrabs(dt, time, out);
    return out;
  }

  strike(fast) {
    this.split = 0.6;
    const p = [this.blockPos[0], TOP + 0.6, this.blockPos[2]];
    for (let n = 0; n < (fast ? 14 : 6); n++) this.particles.add('alpha', { kind: 'dust', x: p[0], y: p[1], z: p[2], vx: (Math.random() - 0.5) * 2.2, vy: 1 + Math.random() * 1.6, vz: (Math.random() - 0.5) * 2.2, max: 0.7 + Math.random() * 0.4, size: 0.05 + Math.random() * 0.04 });
    if (fast) { this.hold = 0; this.from(p); }
  }

  updateCrabs(dt, time, out) {
    const want = this.crabWant || [];
    const spots = this.shoreSpots();
    const n = Math.min(want.length, 16, spots.length);
    while (this.crabs.filter((c) => !c.gone).length < n) {
      const used = new Set(this.crabs.filter((c) => !c.gone).map((c) => c.spot));
      const spot = spots.findIndex((_, i) => !used.has(i));
      if (spot < 0) break;
      this.crabs.push({ spot, t: 0, gone: false, leech: false, ph: Math.random() * 10 });
      this.particles.splash(spots[spot].pos[0], spots[spot].pos[2], 12, 0.7);
    }
    const alive = this.crabs.filter((c) => !c.gone);
    while (alive.length > n) {
      const c = alive.pop();
      c.gone = true; c.t = 1;
      const s = spots[c.spot];
      if (!s) continue;
      for (let i = 0; i < 18; i++) this.particles.add('glow', { kind: 'poof', x: s.pos[0] + (Math.random() - 0.5) * 0.6, y: 0.3 + Math.random() * 0.4, z: s.pos[2] + (Math.random() - 0.5) * 0.6, vx: (Math.random() - 0.5) * 1.5, vy: 0.6 + Math.random() * 1.2, vz: (Math.random() - 0.5) * 1.5, max: 0.9 + Math.random() * 0.4, size: 0.09 });
      this.particles.splash(s.pos[0], s.pos[2], 14, 0.8);
      this.from([s.pos[0], 0.4, s.pos[2]], 0.15);
    }
    alive.forEach((c, i) => (c.leech = !!want[i]?.leech));
    for (let i = this.crabs.length - 1; i >= 0; i--) {
      const c = this.crabs[i], s = spots[c.spot];
      c.t = c.gone ? c.t - dt * 2.5 : Math.min(1, c.t + dt * 1.2);
      if ((c.gone && c.t <= 0) || !s) { this.crabs.splice(i, 1); continue; }
      const side = [-s.dir[2], 0, s.dir[0]];
      const sway = Math.sin(time * 1.3 + c.ph) * 0.35;
      const y = s.pos[1] - (1 - c.t) * 0.9 + Math.abs(Math.sin(time * 5 + c.ph)) * 0.04;
      const sc = (c.leech ? 1.7 : 1.2) * (c.gone ? 1 + (1 - c.t) * 0.4 : 1);
      const face = Math.atan2(s.dir[0], s.dir[2]);
      out.push({ mesh: c.leech ? this.mesh.leech : this.mesh.crab, model: mat4.chain(mat4.translation(s.pos[0] + side[0] * sway, y, s.pos[2] + side[2] * sway), mat4.rotationY(face + Math.sin(time * 2 + c.ph) * 0.15), [sc, 0, 0, 0, 0, sc, 0, 0, 0, 0, sc, 0, 0, 0, 0, 1]) });
    }
  }
}
