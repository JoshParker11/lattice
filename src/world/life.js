// Island life, instanced: villagers (one visible person per handful of words, up to a few
// hundred), napping villagers by the cottages, and animals on every tile that asked for them.
// Agents near the camera wander; distant ones hold still. Each mesh type is one instanced draw.

import { createMesh, createInstanced, updateInstances, INSTANCE_FLOATS } from '../engine/gl.js';
import { hexPos, pixelToHex, HEX_R } from './hex.js';
import { mulberry } from './tiles.js';
import { villager } from './props.js';
import { animalMesh, ANIMALS, sariVillager, lyingVillager } from './flora.js';

const TAU = Math.PI * 2;
const SPEED = { person: 0.75, cow: 0.25, goat: 0.4, chicken: 0.5, duck: 0.3, egret: 0.2, dog: 0.9 };
export const MAX_PEOPLE = 360;

export class Life {
  constructor(gl, island) {
    this.gl = gl;
    this.island = island;
    const r = mulberry(77);
    const people = [[0.3, 0.5, 0.65], [0.75, 0.35, 0.3], [0.45, 0.6, 0.35], [0.95, 0.95, 0.92], [0.85, 0.65, 0.3]].map((c) => villager(r, c));
    const saris = [[0.85, 0.2, 0.4], [0.95, 0.62, 0.15], [0.2, 0.55, 0.55], [0.55, 0.25, 0.6]].map((c) => sariVillager(r, c));
    this.kinds = [...people, ...saris].map((mb) => ({ mesh: createMesh(gl, mb.toFloat32()) }));
    this.lying = createMesh(gl, lyingVillager(people[0]).toFloat32());
    this.animalMeshes = Object.fromEntries(ANIMALS.map((a) => [a, createMesh(gl, animalMesh(a).toFloat32())]));
    this.batches = new Map();
    this.people = [];
    this.animals = [];
    this.want = 0;
    this.sleepers = 0;
    this.sig = '';
  }

  batch(name, mesh) {
    if (!this.batches.has(name)) this.batches.set(name, { inst: createInstanced(this.gl, mesh), data: new Float32Array(64 * INSTANCE_FLOATS), n: 0 });
    return this.batches.get(name);
  }

  // Visible crowd size for a population: grows quickly at first, then with the square root.
  setPopulation(awake, napping) {
    this.want = Math.min(MAX_PEOPLE, Math.round(8 + Math.sqrt(Math.max(0, awake)) * 3.6));
    this.sleepers = Math.min(24, napping);
  }

  homes() {
    const list = this.island.order.filter((t) => !t.rise && (t.peopleWeight || 0) > 0);
    const total = list.reduce((a, t) => a + t.peopleWeight, 0);
    return { list, total };
  }
  pickHome(rand) {
    const { list, total } = this.homesCache;
    let x = rand() * total;
    for (const t of list) { x -= t.peopleWeight; if (x <= 0) return t; }
    return list[list.length - 1];
  }
  agent(home, type, rand, kindIndex = 0, at = null) {
    const p = at || this.randomIn(home, rand);
    return { home, type, k: kindIndex, x: p[0], z: p[1], goal: this.randomIn(home, rand), wait: rand() * 3, head: rand() * TAU, ph: rand() * 10, rand };
  }
  randomIn(t, rand) { const a = rand() * TAU, d = Math.sqrt(rand()) * 3.3; return [t.x + Math.sin(a) * d, t.z + Math.cos(a) * d]; }

  // Re-seed animals whenever the set of tiles changes.
  syncAnimals() {
    const sig = this.island.order.filter((t) => !t.rise).length;
    if (sig === this.sig) return;
    this.sig = sig;
    this.homesCache = this.homes();
    const rand = mulberry(5150);
    this.animals = [];
    for (const t of this.island.order) {
      if (t.rise) continue;
      for (const { type, n } of t.animalSpec || []) for (let i = 0; i < n; i++) this.animals.push(this.agent(t, type, mulberry(t.q * 977 + t.r * 131 + i * 17 + type.length)));
    }
    for (const p of this.people) if (!this.island.tiles.has(p.home.key)) p.home = this.pickHome(rand);
  }

  // New villagers walk in from the harbour.
  arrive(n = 1) {
    const h = this.island.order.find((t) => t.kind === 'harbour');
    if (!h || !this.homesCache) return;
    const rand = mulberry(Date.now() & 0xffff);
    for (let i = 0; i < n && this.people.length < MAX_PEOPLE; i++) {
      const home = this.pickHome(rand);
      const a = this.agent(home, 'person', rand, Math.floor(rand() * this.kinds.length), [h.x + (rand() - 0.5) * 2, h.z + (rand() - 0.5) * 2]);
      a.goal = [home.x, home.z];
      a.wait = 0;
      this.people.push(a);
    }
  }

  update(dt, time, near) {
    this.syncAnimals();
    if (!this.homesCache?.list.length) return [];
    const rand = mulberry(Math.floor(time * 10));
    while (this.people.length < this.want) this.people.push(this.agent(this.pickHome(rand), 'person', mulberry(this.people.length * 7919 + 3), this.people.length % this.kinds.length));
    if (this.people.length > this.want) this.people.length = this.want;
    for (const b of this.batches.values()) b.n = 0;
    const push = (name, mesh, x, y, z, ry, s = 1) => {
      const b = this.batch(name, mesh);
      if ((b.n + 1) * INSTANCE_FLOATS > b.data.length) { const d = new Float32Array(b.data.length * 2); d.set(b.data); b.data = d; }
      b.data.set([x, y, z, ry, s, 0, 0, 0], b.n * INSTANCE_FLOATS);
      b.n++;
    };
    const step = (a) => {
      if (Math.hypot(a.x - near[0], a.z - near[2]) > 110) return false;
      if (a.wait > 0) { a.wait -= dt; return false; }
      const dx = a.goal[0] - a.x, dz = a.goal[1] - a.z, d = Math.hypot(dx, dz);
      if (d < 0.2) { a.goal = this.randomIn(a.home, a.rand); a.wait = 1 + a.rand() * (a.type === 'person' ? 4 : 6); return false; }
      const sp = (SPEED[a.type] || 0.5) * dt;
      a.x += (dx / d) * sp; a.z += (dz / d) * sp;
      a.head = Math.atan2(dx, dz);
      return true;
    };
    const yAt = (a) => {
      if (Math.hypot(a.x - a.home.x, a.z - a.home.z) < HEX_R * 0.86) return a.home.top;
      const h = pixelToHex(a.x, a.z), t = this.island.get(h.q, h.r);
      return t ? t.top : a.home.top;
    };
    for (const a of this.people) {
      const moving = step(a);
      const hop = moving ? Math.abs(Math.sin(time * 6 + a.ph)) * 0.05 : 0;
      push('p' + a.k, this.kinds[a.k].mesh, a.x, yAt(a) + hop, a.z, a.head);
    }
    for (const a of this.animals) {
      const moving = step(a);
      const bob = moving ? Math.abs(Math.sin(time * 8 + a.ph)) * 0.03 : a.type === 'cow' || a.type === 'goat' ? 0 : Math.max(0, Math.sin(time * 3 + a.ph)) * 0.02;
      const peck = !moving && (a.type === 'chicken' || a.type === 'egret') ? Math.sin(time * 4 + a.ph) * 0.15 : 0;
      push(a.type, this.animalMeshes[a.type], a.x, a.home.top + bob, a.z, a.head + peck);
    }
    // Napping villagers lie by the cottages until their words are reviewed.
    const towns = this.island.order.filter((t) => t.anchors?.sleep && !t.rise);
    for (let i = 0; i < this.sleepers && towns.length; i++) {
      const t = towns[i % towns.length], sp = t.anchors.sleep[Math.floor(i / towns.length) % t.anchors.sleep.length];
      push('lying', this.lying, t.x + sp[0], t.top, t.z + sp[1], i * 1.3);
    }
    this.sleepSpots = towns.length ? Array.from({ length: Math.min(this.sleepers, 8) }, (_, i) => { const t = towns[i % towns.length], sp = t.anchors.sleep[Math.floor(i / towns.length) % t.anchors.sleep.length]; return [t.x + sp[0], t.top, t.z + sp[1]]; }) : [];
    const out = [];
    for (const b of this.batches.values()) {
      updateInstances(this.gl, b.inst, b.data, b.n);
      if (b.n) out.push({ inst: b.inst });
    }
    return out;
  }
}
