// Ambient life: sailboats leaving stylized wakes in the water sim, a moored rowboat, gulls whose
// shadows cross the island, a whale that breaches now and then, villagers, fireflies and motes.

import { createMesh } from '../engine/gl.js';
import { mat4 } from '../engine/math.js';
import * as P from './props.js';
import { mulberry } from './tiles.js';
import { TOP } from './hex.js';

const TAU = Math.PI * 2;

export class Ambient {
  constructor(gl) {
    this.gl = gl;
    const r = mulberry(99);
    this.meshes = {
      sail: [P.sailboat(r, [0.2, 0.5, 0.55]), P.sailboat(r, [0.78, 0.3, 0.24])].map((m) => createMesh(gl, m.toFloat32())),
      row: createMesh(gl, P.rowboat(r).toFloat32()),
      whale: createMesh(gl, P.whale().toFloat32()),
      npc: [[0.3, 0.5, 0.65], [0.75, 0.35, 0.3], [0.45, 0.6, 0.35], [0.6, 0.45, 0.7]].map((c) => createMesh(gl, P.villager(r, c).toFloat32())),
    };
    const g = P.gullParts();
    this.meshes.gull = { body: createMesh(gl, g.body.toFloat32()), wingL: createMesh(gl, g.wingL.toFloat32()), wingR: createMesh(gl, g.wingR.toFloat32()) };
    this.boats = [
      { mesh: this.meshes.sail[0], ang: 0.4, dir: 1, ring: 9, speed: 3.4 },
      { mesh: this.meshes.sail[1], ang: 3.4, dir: -1, ring: 17, speed: 4.0 },
    ];
    this.lights = [];
    this.gulls = Array.from({ length: 7 }, (_, i) => ({ ph: i * 0.9, r: 0.55 + (i % 4) * 0.22, h: 9 + (i % 3) * 1.6, sp: (0.16 + (i % 2) * 0.05) * (i % 3 ? 1 : -1) }));
    this.whale = { t: -1, next: 8, x: 0, z: 0, ry: 0 };
    this.ringR = null;
  }

  update(dt, time, ctx) {
    const { island, water, particles, env } = ctx;
    this.lights = [];
    const wakeBoats = [];
    const c = island.center(), IR = island.radius();
    this.ringR = this.ringR === null ? IR : this.ringR + (IR - this.ringR) * Math.min(1, dt * 0.5);
    const out = [];

    // Sailboats on elliptical loops around the island.
    for (const b of this.boats) {
      const R = this.ringR + b.ring;
      b.ang += (b.dir * b.speed * (1 + env.wind * 0.6) * dt) / R;
      const x = c[0] + Math.cos(b.ang) * R, z = c[2] + Math.sin(b.ang) * R * 0.85;
      const vx = -Math.sin(b.ang) * b.dir, vz = Math.cos(b.ang) * 0.85 * b.dir;
      const vl = Math.hypot(vx, vz), fx = vx / vl, fz = vz / vl;
      const heading = Math.atan2(fx, fz);
      const roll = Math.sin(time * 1.1 + b.ang) * (0.05 + env.wind * 0.08) + 0.08 * b.dir * 0.5, pitch = Math.sin(time * 1.6 + b.ring) * 0.025;
      const bob = Math.sin(time * 1.7 + b.ring) * 0.05 - 0.12;
      b.model = mat4.chain(mat4.translation(x, bob, z), mat4.rotationY(heading), mat4.rotationZ(roll), mat4.rotationX(pitch));
      out.push({ mesh: b.mesh, model: b.model });

      wakeBoats.push({ x, z, fx, fz });
      if (env.lampK > 0.05) {
        const lp = [x - fx * 1.25, 1.35 + bob, z - fz * 1.25];
        this.lights.push({ pos: lp, color: [1, 0.7, 0.36], intensity: 2.4, radius: 4, kind: 'lantern', seed: b.ring, shore: true });
      }
    }
    water.setBoats(wakeBoats);

    // Moored rowboats at harbours.
    for (const t of island.order)
      for (const m of t.moorings || []) {
        const bob = Math.sin(time * 1.4 + m.pos[0]) * 0.04 - 0.1;
        out.push({ mesh: this.meshes.row, model: mat4.chain(mat4.translation(t.x + m.pos[0], bob, t.z + m.pos[2]), mat4.rotationY(m.ry), mat4.rotationZ(Math.sin(time * 1.2) * 0.05)) });
      }

    // Villagers wander near their house.
    let vi = 0;
    for (const t of island.order) {
      if (!t.npcHome || t.rise) continue;
      const ph = time * 0.35 + t.q * 1.7 + t.r;
      const x = t.x + t.npcHome[0] + Math.cos(ph) * 0.9, z = t.z + t.npcHome[1] + Math.sin(ph * 1.3) * 0.6;
      const dx = -Math.sin(ph) * 0.9, dz = Math.cos(ph * 1.3) * 0.78;
      const hop = Math.abs(Math.sin(time * 6 + vi)) * 0.05;
      out.push({ mesh: this.meshes.npc[vi++ % this.meshes.npc.length], model: mat4.chain(mat4.translation(x, TOP + hop + t.yOff, z), mat4.rotationY(Math.atan2(dx, dz))) });
    }

    // Gulls.
    for (const [i, g] of this.gulls.entries()) {
      const a = time * g.sp + g.ph, r = this.ringR * g.r + Math.sin(time * 0.3 + i) * 2;
      const x = c[0] + Math.cos(a) * r, z = c[2] + Math.sin(a) * r, y = g.h + Math.sin(time * 0.9 + i) * 0.5;
      const head = Math.atan2(-Math.sin(a) * Math.sign(g.sp), Math.cos(a) * Math.sign(g.sp));
      const base = mat4.chain(mat4.translation(x, y, z), mat4.rotationY(head), mat4.rotationZ(-0.3 * Math.sign(g.sp)));
      const flap = Math.sin(time * (6 + i * 0.4) + i) * 0.55;
      const gm = this.meshes.gull;
      out.push({ mesh: gm.body, model: base }, { mesh: gm.wingL, model: mat4.chain(base, mat4.rotationZ(flap)) }, { mesh: gm.wingR, model: mat4.chain(base, mat4.rotationZ(-flap)) });
    }

    // Whale breach.
    const w = this.whale;
    w.next -= dt;
    if (w.t < 0 && w.next <= 0) {
      const a = Math.random() * TAU, R = this.ringR + 10 + Math.random() * 10;
      w.x = c[0] + Math.cos(a) * R; w.z = c[2] + Math.sin(a) * R; w.ry = a + Math.PI / 2 + (Math.random() - 0.5);
      w.t = 0; w.splashed = [false, false];
    }
    if (w.t >= 0) {
      w.t += dt / 3.4;
      const k = w.t;
      const fx = Math.sin(w.ry), fz = Math.cos(w.ry);
      const along = (k - 0.5) * 7;
      const y = -3.2 + Math.sin(Math.PI * Math.min(1, k)) * 4.6;
      const pitch = -(k - 0.5) * 2.2;
      out.push({ mesh: this.meshes.whale, model: mat4.chain(mat4.translation(w.x + fx * along, y, w.z + fz * along), mat4.rotationY(w.ry), mat4.rotationX(pitch)) });
      if (k > 0.18 && !w.splashed[0]) {
        w.splashed[0] = true;
        const sx = w.x + fx * along, sz = w.z + fz * along;
        water.ring(sx, sz, 3);
        particles.splash(sx, sz, 60, 1.3);
      }
      if (k > 0.82 && !w.splashed[1]) {
        w.splashed[1] = true;
        const sx = w.x + fx * along, sz = w.z + fz * along;
        water.ring(sx, sz, 4.5);
        particles.splash(sx, sz, 100, 1.7);
      }
      if (k >= 1) { w.t = -1; w.next = 22 + Math.random() * 18; }
    }

    // Fireflies at night over the grass; motes drifting in the sunbeams by day.
    if (env.night > 0.3 && particles.count('firefly') < 90 * env.night && Math.random() < dt * 40) {
      const t = island.order[Math.floor(Math.random() * island.order.length)];
      const a = Math.random() * TAU, r = Math.random() * 4;
      particles.add('glow', { kind: 'firefly', x: t.x + Math.sin(a) * r, y: (t.top || TOP) + 0.4 + Math.random() * 1.4, z: t.z + Math.cos(a) * r, max: 5 + Math.random() * 5, size: 0.06 });
    }
    if (env.night < 0.2 && particles.count('mote') < 60 && Math.random() < dt * 14) {
      const tgt = ctx.target;
      particles.add('glow', { kind: 'mote', x: tgt[0] + (Math.random() - 0.5) * 24, y: (tgt[1] || TOP) + 1 + Math.random() * 5, z: tgt[2] + (Math.random() - 0.5) * 24, max: 6 + Math.random() * 4, size: 0.05 });
    }
    return out;
  }
}
