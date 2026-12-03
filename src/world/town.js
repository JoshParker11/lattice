// The living economy on the island: the three-hex lumber mill (water wheel, saw, log feed),
// the plank yard whose stacks show your wood, the storehouse, planks flying between them,
// raid crabs on the shore, villagers (awake ones walk, napping ones sleep by the cottages),
// the wheelbarrow run and the windmill.
//
// Static geometry is baked in world space; moving parts get a model matrix each frame.

import { createMesh, deleteMesh } from '../engine/gl.js';
import { MeshBuilder, MAT, addBox, addTube, addBlob, stamp, rotY, vary } from '../engine/meshBuilder.js';
import { mat4, v3 } from '../engine/math.js';
import * as P from './props.js';
import * as B from './buildings.js';
import { mulberry } from './tiles.js';
import { HEX_IN, TOP, DIRS, key, hexPos } from './hex.js';

const TAU = Math.PI * 2;
const FRONT = Math.PI / 4;
export const MILL_HEXES = { yard: [0, -1], saw: [-1, 0], house: [-1, -1] };
const LAYERS_PER_STACK = 8;

// Wood -> visible plank layers. One layer per 10 wood at first, then it compresses so the yard
// never overflows but spending is always visible.
export function layersFor(wood, cap) {
  const lin = Math.min(cap * 0.55, wood / 10);
  if (wood / 10 <= lin) return Math.floor(lin);
  const extra = (wood - lin * 10) / 10;
  return Math.min(cap, Math.floor(lin + (cap - lin) * (1 - Math.exp(-extra / (cap * 3)))));
}

export class Town {
  constructor(gl, island, particles, fx) {
    this.gl = gl;
    this.island = island;
    this.particles = particles;
    this.fx = fx;
    const ps = Object.values(MILL_HEXES).map(([q, r]) => hexPos(q, r));
    this.C = [(ps[0][0] + ps[1][0] + ps[2][0]) / 3, (ps[0][1] + ps[1][1] + ps[2][1]) / 3];
    const rel = (q, r) => { const p = hexPos(q, r); return [p[0] - this.C[0], p[1] - this.C[1]]; };
    this.frames = {
      yard: { o: rel(...MILL_HEXES.yard), ry: FRONT },
      saw: { o: rel(...MILL_HEXES.saw), ry: -Math.PI / 6 },     // the water wheel's frame (faces the shore)
      shed: { o: rel(...MILL_HEXES.saw), ry: FRONT },            // the saw bench faces the camera
      house: { o: rel(...MILL_HEXES.house), ry: FRONT },
    };
    const r = mulberry(4242);
    this.mesh = {
      wheel: createMesh(gl, B.waterWheel(r).toFloat32()),
      blade: createMesh(gl, B.sawBlade().toFloat32()),
      log: createMesh(gl, B.logMesh(r).toFloat32()),
      plank: createMesh(gl, B.plankMesh().toFloat32()),
      barrow: createMesh(gl, B.wheelbarrow(r).toFloat32()),
      crab: createMesh(gl, B.crab(mulberry(5)).toFloat32()),
      leech: createMesh(gl, B.crab(mulberry(6), [0.62, 0.2, 0.32]).toFloat32()),
      sails: createMesh(gl, B.windmillSails(r).toFloat32()),
      people: [[0.3, 0.5, 0.65], [0.75, 0.35, 0.3], [0.45, 0.6, 0.35], [0.6, 0.45, 0.7], [0.85, 0.65, 0.3]].map((c) => createMesh(gl, P.villager(r, c).toFloat32())),
    };
    this.wheelPos = this.W('saw', 0, 0.75, 6.0);
    this.bladePos = this.W('shed', 0, TOP + 0.85, 0.6);
    this.barnDoor = this.W('yard', 0, TOP + 0.6, -0.2);
    this.slots = this.makeSlots();
    this.cap = this.slots.length * LAYERS_PER_STACK;
    this.shown = 0;
    this.target = 0;
    this.storeCrates = 0;
    this.flights = [];
    this.spawnFrom = null;
    this.hold = 0;
    this.logs = [];
    this.boost = 0;
    this.angles = { wheel: 0, blade: 0, sails: 0 };
    this.crabs = [];
    this.walkers = [];
    this.sleepers = 0;
    this.time = 0;
    this.levels = null;
    this.buildStatic({ saw: 0, store: 0 });
    this.rebuildYard();
  }

  // Frame-local point -> world.
  W(frame, x, y, z) {
    const f = this.frames[frame], p = rotY([x, 0, z], f.ry);
    return [this.C[0] + f.o[0] + p[0], y, this.C[1] + f.o[1] + p[2]];
  }
  stampIn(mb, frame, proto, x, y, z, ry = 0, s = 1) {
    const w = this.W(frame, x, 0, z);
    stamp(mb, proto, w[0], y, w[2], this.frames[frame].ry + ry, s);
  }
  center() { return [this.C[0], TOP, this.C[1]]; }
  sawFocus() { return this.W('shed', -0.2, TOP, 0.4); }

  makeSlots() {
    const out = [];
    const add = (frame, list) => list.forEach(([x, z], i) => out.push({ pos: this.W(frame, x, TOP, z), ry: this.frames[frame].ry + ((i * 0.37) % 0.2) - 0.1 }));
    // The first stacks rise right beside the saw, then the yard fills, then around the mill house.
    add('shed', [[2.9, 0.3], [2.9, -1.0], [2.3, 2.2], [1.1, 2.9]]);
    add('yard', [[-1.95, 0.55], [-0.65, 0.55], [0.65, 0.55], [1.95, 0.55], [-1.95, 1.85], [-0.65, 1.85], [0.65, 1.85], [1.95, 1.85], [-0.65, 3.1], [0.65, 3.1]]);
    add('shed', [[-1.3, -2.2], [0.0, -2.2], [1.3, -2.2], [-0.65, -3.3], [0.65, -3.3]]);
    add('house', [[-3.0, 0.9], [-3.0, -0.6], [-1.0, 2.7], [0.3, 2.9], [1.6, 2.6]]);
    return out;
  }
  slotTop(i) {
    const s = this.slots[Math.min(this.slots.length - 1, Math.floor(i / LAYERS_PER_STACK))];
    const layer = i % LAYERS_PER_STACK;
    return [s.pos[0], TOP + layer * 0.1 + 0.05, s.pos[2]];
  }

  // ---------------------------------------------------------------- static structure
  buildStatic(levels) {
    if (this.levels && this.levels.saw === levels.saw && this.levels.store === levels.store) return;
    this.levels = { ...levels };
    const mb = new MeshBuilder();
    const rand = mulberry(777);
    this.lights = [];
    this.emitters = [];
    const light = (p, intensity = 2.2, radius = 4.2, kind = 'lantern', shore = false) => this.lights.push({ pos: p, color: [1, 0.7, 0.36], intensity, radius, kind, shore });

    // Mill house: a big timber-framed cottage with a hoist, a log pile and a pennant per saw level.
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
    this.stampIn(mb, 'house', P.barrel(rand), -2.6, TOP, 1.9);

    // Saw bench: open to the camera so every log can be seen going through the blade, with a
    // lean-to and plank wall behind it.
    const dark = P.PAL.woodDark, wood = P.PAL.wood;
    const shed = new MeshBuilder();
    addBox(shed, [0, 0.85, 0.6], [4.2, 0.12, 0.75], wood, MAT.WOOD, { bevel: 0.02 });
    for (const x of [-1.8, -0.6, 0.6, 1.8]) for (const z of [0.3, 0.9]) addBox(shed, [x, 0.4, z], [0.12, 0.8, 0.12], dark, MAT.WOOD);
    addBox(shed, [0, 0.5, 0.6], [0.9, 0.5, 0.5], [0.34, 0.34, 0.36], MAT.PLAIN, { bevel: 0.04 });
    for (const x of [-1.7, -0.9]) addTube(shed, [x, 0.95, 0.25], [x, 0.95, 0.95], 0.07, 0.07, 8, [0.4, 0.4, 0.42], MAT.PLAIN);
    for (const x of [-2.2, 2.2]) addBox(shed, [x, 1.25, -0.9], [0.18, 2.5, 0.18], dark, MAT.WOOD, { bevel: 0.03 });
    for (let i = 0; i < 9; i++) addBox(shed, [-2.0 + i * 0.5, 0.95, -1.0], [0.48, 1.9, 0.08], vary(wood, rand, 0.1), MAT.WOOD);
    shed.quad([-2.5, 2.2, -0.2], [2.5, 2.2, -0.2], [2.5, 2.6, -1.4], [-2.5, 2.6, -1.4], [0.5, 0.36, 0.26], MAT.ROOF, { n: v3.norm([0, 1, 0.33]) });
    shed.quad([-2.5, 2.1, -0.2], [-2.5, 2.5, -1.4], [2.5, 2.5, -1.4], [2.5, 2.1, -0.2], [0.3, 0.22, 0.16], MAT.PLAIN, { n: [0, -1, 0] });
    for (const [x, y] of [[-1.6, 1.4], [-1.1, 1.2], [1.2, 1.3]]) addBox(shed, [x, y, -0.92], [0.5, 0.06, 0.04], [0.55, 0.56, 0.6], MAT.PLAIN, { ry: 0.1 });
    for (const [x, z, r] of [[0.2, 0.9, 0.7], [0.9, 1.5, 0.45], [-0.4, 1.4, 0.35]]) addBlob(shed, rand, [x, 0.0, z], r, [0.8, 0.66, 0.46], MAT.DIRT, { subdiv: 1, squash: 0.1, jitter: 0.2, normalCenter: [x, -20, z] });
    this.stampIn(mb, 'shed', shed, 0, TOP, 0);
    this.stampIn(mb, 'shed', P.logPile(rand), -3.0, TOP, 0.4, Math.PI / 2, 1.3);
    this.stampIn(mb, 'shed', P.stumpAxe(rand), -2.3, TOP, 2.1, 0.4);
    const lp = this.W('shed', 2.2, TOP + 1.9, -0.75);
    light(lp, 2.0, 4.5, 'lantern', true);
    addBox(mb, lp, [0.16, 0.22, 0.16], P.PAL.lamp, MAT.GLOW);

    // Water wheel on the shore: supports in the water, a walkway out to it, and a drive rope to the saw.
    const ww = new MeshBuilder();
    for (const x of [-0.62, 0.62]) {
      addBox(ww, [x, -1.0 - TOP, 6.0], [0.24, 3.8, 0.24], dark, MAT.WOOD);
      addBlob(ww, rand, [x, -1.9 - TOP, 6.0], 0.55, P.PAL.stone, MAT.STONE, { subdiv: 1, squash: 0.8, normalMode: 'flat' });
    }
    addBox(ww, [0, 0.75 - TOP + 0.05, 6.0], [1.5, 0.2, 0.2], dark, MAT.WOOD);
    addBox(ww, [1.05, -0.08, 5.0], [0.8, 0.1, 2.6], wood, MAT.WOOD, { bevel: 0.02 });
    for (const z of [3.9, 5.0, 6.1]) addBox(ww, [1.42, 0.3, z], [0.06, 0.7, 0.06], dark, MAT.WOOD);
    addBox(ww, [1.42, 0.62, 5.0], [0.05, 0.05, 2.3], dark, MAT.WOOD);
    addTube(ww, [0.7, 0.75 - TOP, 6.0], [0.95, 0.75 - TOP, 6.0], 0.06, 0.06, 6, P.PAL.metal, MAT.PLAIN);
    addBox(ww, [0.95, 0.2, 4.2], [0.5, 0.55, 0.5], [0.45, 0.36, 0.26], MAT.WOOD, { bevel: 0.04 });
    addTube(ww, [0.95, 0.75 - TOP, 6.0], [0.95, 0.35, 4.3], 0.035, 0.035, 5, [0.2, 0.16, 0.12], MAT.PLAIN, { caps: false });
    this.stampIn(mb, 'saw', ww, 0, TOP, 0);
    const gear = this.W('saw', 0.95, TOP + 0.4, 4.1), hub = this.W('shed', 0, TOP + 0.55, 0.85);
    const mid = [(gear[0] + hub[0]) / 2, TOP + 1.6, (gear[2] + hub[2]) / 2];
    addTube(mb, gear, mid, 0.03, 0.03, 5, [0.2, 0.16, 0.12], MAT.PLAIN, { caps: false });
    addTube(mb, mid, hub, 0.03, 0.03, 5, [0.2, 0.16, 0.12], MAT.PLAIN, { caps: false });
    for (const p of [mid]) addBox(mb, p, [0.12, 3.2, 0.12], dark, MAT.WOOD, { ry: 0.3 });

    // Yard: the barn storehouse (grows lean-tos), a fence, lanterns.
    const bn = B.barn(rand, levels.store);
    this.stampIn(mb, 'yard', bn.mb, 0, TOP - 0.05, -2.2);
    light(this.W('yard', bn.lantern[0], TOP + bn.lantern[1], -2.2 + bn.lantern[2]), 1.8, 4);
    this.stampIn(mb, 'yard', P.fence(3.6, rand), 3.4, TOP, 0.6, Math.PI / 2);
    this.stampIn(mb, 'yard', P.lanternPost(rand).mb, 2.9, TOP, 2.6);
    light(this.W('yard', 2.9, TOP + 1.6, 2.6), 2.0, 4.5, 'lantern', true);
    this.stampIn(mb, 'yard', P.crate(rand, 0.5), 2.8, TOP, -0.8, 0.3);

    const data = mb.toFloat32();
    deleteMesh(this.gl, this.staticMesh);
    this.staticMesh = createMesh(this.gl, data);
  }

  // Plank stacks + storehouse crates (rebuilt when the counts change).
  rebuildYard() {
    const mb = new MeshBuilder();
    const rand = mulberry(31);
    for (let i = 0; i < this.shown; i++) {
      const s = this.slots[Math.floor(i / LAYERS_PER_STACK)];
      plankAt(mb, rand, s, i % LAYERS_PER_STACK);
    }
    for (let i = 0; i < this.storeCrates; i++) {
      const x = -1.2 + (i % 4) * 0.62, z = -0.45, y = TOP + Math.floor(i / 4) * 0.5;
      const p = this.W('yard', x, 0, z);
      addBox(mb, [p[0], y + 0.25, p[2]], [0.5, 0.5, 0.5], vary(i % 3 ? [0.62, 0.44, 0.28] : [0.72, 0.58, 0.36], rand, 0.08), MAT.WOOD, { ry: this.frames.yard.ry + (rand() - 0.5) * 0.3, bevel: 0.03, aoBottom: 0.6 });
    }
    if (!mb.count) addBox(mb, [this.C[0], -50, this.C[1]], [0.01, 0.01, 0.01], [0, 0, 0]);
    deleteMesh(this.gl, this.yardMesh);
    this.yardMesh = createMesh(this.gl, mb.toFloat32());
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
  // A chop: a log rides through the saw, then planks fly to the stacks.
  chop() { this.logs.push({ t: 0 }); this.boost = Math.min(3, this.boost + 1.2); this.hold = Math.max(this.hold, 0.9); }
  from(pos, hold = 0) { this.spawnFrom = { pos, until: this.time + 2.5 }; this.hold = Math.max(this.hold, hold); }
  // Spending: planks leave the stacks for the building site.
  spend(fromLayers, site) {
    const n = Math.min(14, fromLayers - this.shown);
    for (let i = 0; i < n; i++) this.flights.push({ from: this.slotTop(this.shown + i), to: site, t: -i * 0.05, dur: 1.1, land: false });
  }
  setCrabs(list) { this.crabWant = list; }
  setVillagers(awake, napping) { this.awake = Math.min(28, awake); this.sleepers = Math.min(8, napping); }
  arrive(n = 1) {
    const h = this.island.order.find((t) => t.kind === 'harbour');
    if (!h?.moorings?.length) return;
    const m = h.moorings[0].pos;
    for (let i = 0; i < n; i++) this.walkers.push(this.newWalker([h.x + m[0] * 0.75, h.z + m[2] * 0.75], h));
  }

  shoreSpots(camDir) {
    if (this.spots) return this.spots;
    const spots = [];
    for (const t of this.island.order)
      for (const [dq, dr] of DIRS) {
        if (this.island.tiles.has(key(t.q + dq, t.r + dr))) continue;
        const n = hexPos(t.q + dq, t.r + dr), d = v3.norm([n[0] - t.x, 0, n[1] - t.z]);
        const p = [t.x + d[0] * (HEX_IN + 0.9), -0.05, t.z + d[2] * (HEX_IN + 0.9)];
        if (Math.hypot(p[0] - this.wheelPos[0], p[2] - this.wheelPos[2]) < 4) continue;
        if (t.kind === 'harbour' && v3.dot(d, [t.dockDir?.[0] || 0, 0, t.dockDir?.[1] || 0]) > 0.8) continue;
        spots.push({ pos: p, dir: d, vis: v3.dot(d, camDir) });
      }
    spots.sort((a, b) => b.vis - a.vis);
    this.spots = spots;
    return spots;
  }

  newWalker(at, tile = null) {
    const zones = this.island.order.filter((t) => ['plaza', 'village', 'lesson', 'harbour', 'millground'].includes(t.kind) && !(t.part === 'house'));
    const pick = () => { const z = zones[Math.floor(Math.random() * zones.length)]; const a = Math.random() * TAU, r = 0.8 + Math.random() * 2.6; return [z.x + Math.sin(a) * r, z.z + Math.cos(a) * r]; };
    const p = at || pick();
    return { x: p[0], z: p[1], goal: pick(), pick, wait: Math.random() * 2, mesh: Math.floor(Math.random() * 5), ph: Math.random() * 10, fresh: !!at };
  }

  // ---------------------------------------------------------------- per frame
  update(dt, time, env, camDir) {
    this.time = time;
    const out = [{ mesh: this.staticMesh }];
    const { particles } = this;

    // Wheel, saw and drive. The saw races briefly after every chop.
    this.boost = Math.max(0, this.boost - dt * 0.8);
    this.angles.wheel += dt * (0.7 + this.boost * 0.5);
    this.angles.blade += dt * (5 + this.boost * 14);
    out.push({ mesh: this.mesh.wheel, model: mat4.chain(mat4.translation(...this.wheelPos), mat4.rotationY(this.frames.saw.ry), mat4.rotationX(this.angles.wheel)) });
    out.push({ mesh: this.mesh.blade, model: mat4.chain(mat4.translation(...this.bladePos), mat4.rotationY(this.frames.shed.ry), mat4.rotationZ(-this.angles.blade)) });
    if (Math.random() < dt * 2.5) particles.splash(this.wheelPos[0] + (Math.random() - 0.5) * 0.6, this.wheelPos[2] + (Math.random() - 0.5) * 0.6, 3, 0.5);
    if ((this.wheelRing = (this.wheelRing || 0) - dt) <= 0) { this.fx.ring(this.wheelPos[0], this.wheelPos[2], 1.6); this.wheelRing = 1.6; }

    // Logs through the saw.
    this.hold = Math.max(0, this.hold - dt);
    for (let i = this.logs.length - 1; i >= 0; i--) {
      const L = this.logs[i];
      L.t += dt / 0.9;
      const x = -2.2 + Math.min(1, L.t) * 2.2;
      const p = this.W('shed', x, TOP + 1.13, 0.6);
      out.push({ mesh: this.mesh.log, model: mat4.chain(mat4.translation(...p), mat4.rotationY(this.frames.shed.ry)) });
      if (L.t > 0.35) for (let k = 0; k < 3; k++) particles.add('alpha', { kind: 'dust', x: this.bladePos[0], y: this.bladePos[1] + 0.1, z: this.bladePos[2], vx: (Math.random() - 0.5) * 1.5, vy: 0.8 + Math.random() * 1.4, vz: (Math.random() - 0.5) * 1.5, max: 0.8 + Math.random() * 0.6, size: 0.04 + Math.random() * 0.04 });
      if (L.t >= 1) { this.logs.splice(i, 1); this.from(this.W('shed', 0.8, TOP + 1.0, 0.6)); }
    }
    if (!this.logs.length && this.hold > 0.2) this.hold = 0.2;

    // Planks fly toward the next free layer; the stack grows when each lands.
    const inflight = this.flights.filter((f) => f.land !== false).length;
    if (this.hold <= 0 && this.shown + inflight < this.target && (this.spawnT = (this.spawnT || 0) - dt) <= 0) {
      const from = this.spawnFrom && this.spawnFrom.until > time ? this.spawnFrom.pos : this.barnDoor;
      this.flights.push({ from, to: this.slotTop(this.shown + inflight), t: 0, dur: 0.8 + Math.random() * 0.2, land: true });
      this.spawnT = this.target - this.shown > 30 ? 0.03 : 0.07;
    }
    for (let i = this.flights.length - 1; i >= 0; i--) {
      const f = this.flights[i];
      f.t += dt / f.dur;
      if (f.t < 0) continue;
      const k = Math.min(1, f.t), e = k * k * (3 - 2 * k);
      const p = v3.lerp(f.from, f.to, e);
      p[1] += Math.sin(Math.PI * k) * (2.2 + v3.len(v3.sub(f.to, f.from)) * 0.15);
      out.push({ mesh: this.mesh.plank, model: mat4.chain(mat4.translation(...p), mat4.rotationY(k * 5 + i), mat4.rotationZ(Math.sin(k * 6) * 0.4)) });
      if (k >= 1) {
        this.flights.splice(i, 1);
        if (f.land) {
          if (this.shown < this.target) { this.shown++; this.yardDirty = true; }
          if (Math.random() < 0.5) for (let n = 0; n < 4; n++) particles.add('alpha', { kind: 'dust', x: f.to[0], y: f.to[1] + 0.1, z: f.to[2], vx: (Math.random() - 0.5) * 1.2, vy: 0.4 + Math.random() * 0.6, vz: (Math.random() - 0.5) * 1.2, max: 0.6, size: 0.05 });
        } else for (let n = 0; n < 8; n++) particles.add('glow', { kind: 'spark', x: f.to[0] + (Math.random() - 0.5), y: f.to[1] + Math.random(), z: f.to[2] + (Math.random() - 0.5), vy: 0.8 + Math.random(), max: 0.9, size: 0.06 });
      }
    }
    // If far behind (e.g. a big collect), snap most of the way so the yard is never stale.
    if (this.target - this.shown > 60 && !this.flights.length) { this.shown = this.target - 20; this.yardDirty = true; }
    if (this.yardDirty) this.rebuildYard();
    out.push({ mesh: this.yardMesh });

    // Wheelbarrow run from the saw to the yard.
    const a = this.W('shed', 0.2, TOP, 2.4), b = this.W('yard', -2.6, TOP, 1.2);
    const cyc = (time * 0.09) % 2, k = cyc < 1 ? cyc : 2 - cyc, e = k * k * (3 - 2 * k);
    const bp = v3.lerp(a, b, e), dir = v3.norm(cyc < 1 ? v3.sub(b, a) : v3.sub(a, b));
    const head = Math.atan2(dir[0], dir[2]);
    const bob = Math.abs(Math.sin(time * 7)) * 0.03;
    out.push({ mesh: this.mesh.barrow, model: mat4.chain(mat4.translation(bp[0], TOP + bob, bp[2]), mat4.rotationY(head)) });
    out.push({ mesh: this.mesh.people[2], model: mat4.chain(mat4.translation(bp[0] - dir[0] * 0.95, TOP + bob, bp[2] - dir[2] * 0.95), mat4.rotationY(head)) });

    // Windmill sails.
    const vil = this.island.order.find((t) => t.kind === 'village');
    if (vil?.anchors?.windmill) {
      this.angles.sails += dt * (0.5 + env.wind * 1.5);
      const w = vil.anchors.windmill;
      out.push({ mesh: this.mesh.sails, model: mat4.chain(mat4.translation(vil.x + w.pos[0], w.pos[1], vil.z + w.pos[2]), mat4.rotationY(w.ry), mat4.rotationZ(this.angles.sails)) });
    }

    this.updateCrabs(dt, time, camDir, out);
    this.updateVillagers(dt, time, vil, out);
    return out;
  }

  updateCrabs(dt, time, camDir, out) {
    const want = this.crabWant || [];
    const spots = this.shoreSpots(camDir);
    const n = Math.min(want.length, 14, spots.length);
    while (this.crabs.filter((c) => !c.gone).length < n) {
      const used = new Set(this.crabs.filter((c) => !c.gone).map((c) => c.spot));
      const spot = spots.findIndex((_, i) => !used.has(i));
      if (spot < 0) break;
      const s = spots[spot];
      this.crabs.push({ spot, t: 0, gone: false, leech: false, ph: Math.random() * 10 });
      this.particles.splash(s.pos[0], s.pos[2], 12, 0.7);
    }
    const alive = this.crabs.filter((c) => !c.gone);
    while (alive.length > n) {
      const c = alive.pop();
      c.gone = true; c.t = 1;
      const s = spots[c.spot];
      for (let i = 0; i < 18; i++) this.particles.add('glow', { kind: 'poof', x: s.pos[0] + (Math.random() - 0.5) * 0.6, y: 0.3 + Math.random() * 0.4, z: s.pos[2] + (Math.random() - 0.5) * 0.6, vx: (Math.random() - 0.5) * 1.5, vy: 0.6 + Math.random() * 1.2, vz: (Math.random() - 0.5) * 1.5, max: 0.9 + Math.random() * 0.4, size: 0.09 });
      this.particles.splash(s.pos[0], s.pos[2], 14, 0.8);
      this.from([s.pos[0], 0.4, s.pos[2]], 0.15);
    }
    alive.forEach((c, i) => (c.leech = !!want[i]?.leech));
    for (let i = this.crabs.length - 1; i >= 0; i--) {
      const c = this.crabs[i], s = spots[c.spot];
      c.t = c.gone ? c.t - dt * 2.5 : Math.min(1, c.t + dt * 1.2);
      if (c.gone && c.t <= 0) { this.crabs.splice(i, 1); continue; }
      const side = [-s.dir[2], 0, s.dir[0]];
      const sway = Math.sin(time * 1.3 + c.ph) * 0.35;
      const y = s.pos[1] - (1 - c.t) * 0.9 + Math.abs(Math.sin(time * 5 + c.ph)) * 0.04;
      const sc = (c.leech ? 1.7 : 1.2) * (c.gone ? 1 + (1 - c.t) * 0.4 : 1);
      const face = Math.atan2(-s.dir[0], -s.dir[2]) + Math.PI;
      out.push({ mesh: c.leech ? this.mesh.leech : this.mesh.crab, model: mat4.chain(mat4.translation(s.pos[0] + side[0] * sway, y, s.pos[2] + side[2] * sway), mat4.rotationY(face + Math.sin(time * 2 + c.ph) * 0.15), [sc, 0, 0, 0, 0, sc, 0, 0, 0, 0, sc, 0, 0, 0, 0, 1]) });
    }
  }

  updateVillagers(dt, time, vil, out) {
    const want = this.awake || 0;
    while (this.walkers.length < want) this.walkers.push(this.newWalker());
    while (this.walkers.length > want) this.walkers.pop();
    for (const w of this.walkers) {
      if (w.wait > 0) { w.wait -= dt; } else {
        const dx = w.goal[0] - w.x, dz = w.goal[1] - w.z, d = Math.hypot(dx, dz);
        if (d < 0.2) { w.goal = w.pick(); w.wait = 1 + Math.random() * 4; } else {
          const sp = 0.75 * dt;
          w.x += (dx / d) * sp; w.z += (dz / d) * sp; w.head = Math.atan2(dx, dz);
        }
      }
      const hop = w.wait > 0 ? 0 : Math.abs(Math.sin(time * 6 + w.ph)) * 0.05;
      out.push({ mesh: this.mesh.people[w.mesh], model: mat4.chain(mat4.translation(w.x, TOP + hop, w.z), mat4.rotationY(w.head || 0)) });
    }
    // Napping villagers lie by the cottages until their word is reviewed.
    const spots = vil?.anchors?.sleep || [];
    for (let i = 0; i < Math.min(this.sleepers, spots.length); i++) {
      const [x, z] = spots[i];
      const breathe = 1 + Math.sin(time * 1.6 + i) * 0.03;
      out.push({ mesh: this.mesh.people[i % 5], model: mat4.chain(mat4.translation(vil.x + x, TOP + 0.2, vil.z + z), mat4.rotationY(i * 1.3), mat4.rotationX(-Math.PI / 2), [breathe, 0, 0, 0, 0, 1, 0, 0, 0, 0, breathe, 0, 0, 0, 0, 1]) });
      if (Math.random() < dt * 0.8) this.particles.add('glow', { kind: 'sleep', x: vil.x + x, y: TOP + 0.5, z: vil.z + z, vx: 0.1, vy: 0.35, max: 2.2, size: 0.07 });
    }
  }
}

function plankAt(mb, rand, slot, layer) {
  B.plankLayer(mb, rand, slot.pos[0], TOP + layer * 0.1, slot.pos[2], slot.ry, layer);
}
