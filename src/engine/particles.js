// CPU-simulated soft billboard particles (linear HDR colors).
// 'alpha' batch: chimney smoke, mist. 'glow' batch (additive): fireflies, embers, spray, dust motes.

import { noise2 } from './noise.js';

const FLOATS = 8;
const MAX = 4096;
const R = Math.random;

export class Particles {
  constructor(gl) {
    this.gl = gl;
    this.lists = { alpha: [], glow: [] };
    this.data = { alpha: new Float32Array(MAX * FLOATS), glow: new Float32Array(MAX * FLOATS) };
    this.counts = { alpha: 0, glow: 0 };
    this.vaos = {};
    for (const kind of ['alpha', 'glow']) {
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      const qb = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, qb);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      const ib = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, ib);
      gl.bufferData(gl.ARRAY_BUFFER, this.data[kind].byteLength, gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 4, gl.FLOAT, false, FLOATS * 4, 0);
      gl.vertexAttribDivisor(1, 1);
      gl.enableVertexAttribArray(2);
      gl.vertexAttribPointer(2, 4, gl.FLOAT, false, FLOATS * 4, 16);
      gl.vertexAttribDivisor(2, 1);
      gl.bindVertexArray(null);
      this.vaos[kind] = { vao, buf: ib };
    }
  }

  add(batch, p) {
    const l = this.lists[batch];
    if (l.length < MAX) l.push({ life: 0, vx: 0, vy: 0, vz: 0, seed: R() * 100, ...p });
  }

  count(kind) {
    let n = 0;
    for (const p of this.lists.glow) if (p.kind === kind) n++;
    for (const p of this.lists.alpha) if (p.kind === kind) n++;
    return n;
  }

  smoke(pos, rate, dt) {
    if (R() < rate * dt) this.add('alpha', { kind: 'smoke', x: pos[0] + (R() - 0.5) * 0.08, y: pos[1], z: pos[2] + (R() - 0.5) * 0.08, vy: 0.35 + R() * 0.15, max: 4 + R() * 2, size: 0.18 });
  }

  splash(x, z, n, power = 1) {
    for (let i = 0; i < n; i++) {
      const a = R() * 6.283, sp = (0.5 + R() * 1.6) * power;
      this.add('alpha', { kind: 'spray', x: x + Math.cos(a) * 0.3 * power, y: 0.05, z: z + Math.sin(a) * 0.3 * power, vx: Math.cos(a) * sp, vy: (2 + R() * 3.5) * power, vz: Math.sin(a) * sp, max: 0.6 + R() * 0.6, size: 0.05 + R() * 0.08 });
    }
  }

  update(dt, time, env) {
    const light = [env.ambSky[0] * 1.6 + env.keyColor[0] * 0.5, env.ambSky[1] * 1.6 + env.keyColor[1] * 0.5, env.ambSky[2] * 1.6 + env.keyColor[2] * 0.5];
    for (const batch of ['alpha', 'glow']) {
      const list = this.lists[batch], out = this.data[batch];
      let n = 0;
      for (let i = list.length - 1; i >= 0; i--) {
        const p = list[i];
        p.life += dt;
        if (p.life >= p.max || (p.kind === 'spray' && p.y < -0.1)) { list[i] = list[list.length - 1]; list.pop(); continue; }
        const t = p.life / p.max;
        let size = p.size, r, g, b, a = 1;
        if (p.kind === 'smoke') {
          p.vx += (0.12 + noise2(p.seed, time * 0.5) * 0.1) * dt;
          size = p.size * (1 + t * 4);
          r = light[0] * 0.55 + 0.03; g = light[1] * 0.55 + 0.03; b = light[2] * 0.6 + 0.04;
          a = 0.45 * Math.sin(Math.PI * Math.min(1, t * 1.3)) * (1 - t);
        } else if (p.kind === 'spray') {
          p.vy -= 9.5 * dt;
          r = Math.min(1.2, light[0] * 0.8 + 0.08); g = Math.min(1.25, light[1] * 0.85 + 0.1); b = Math.min(1.3, light[2] * 0.9 + 0.12);
          a = 0.85 * (1 - t);
        } else if (p.kind === 'firefly') {
          p.vx = noise2(p.seed, time * 0.4) * 0.5;
          p.vz = noise2(p.seed + 5, time * 0.4) * 0.5;
          p.vy = noise2(p.seed + 9, time * 0.5) * 0.25;
          const pulse = Math.max(0, Math.sin(time * 2 + p.seed * 3)) ** 2;
          const fade = Math.min(1, t * 5, (1 - t) * 5);
          r = 2.6 * pulse * fade; g = 4.0 * pulse * fade; b = 0.8 * pulse * fade;
        } else if (p.kind === 'mote') {
          p.vx = 0.05 + noise2(p.seed, time * 0.2) * 0.08;
          p.vy = noise2(p.seed + 3, time * 0.2) * 0.05;
          const k = Math.sin(Math.PI * t) * 0.35;
          r = env.keyColor[0] * k; g = env.keyColor[1] * k; b = env.keyColor[2] * k;
        } else if (p.kind === 'ember') {
          p.vx += noise2(p.seed, time) * dt;
          const k = (1 - t) * 3;
          r = 1.0 * k; g = 0.45 * k; b = 0.1 * k;
        } else if (p.kind === 'dust') { // sawdust and wood chips, lit like the scene
          p.vy -= 3.5 * dt; p.vx *= 1 - dt * 1.5; p.vz *= 1 - dt * 1.5;
          r = light[0] * 0.62; g = light[1] * 0.5; b = light[2] * 0.32;
          a = 0.9 * (1 - t);
        } else if (p.kind === 'poof') { // a raid monster vanishing
          p.vy -= 0.6 * dt; p.vx *= 1 - dt * 2; p.vz *= 1 - dt * 2;
          size = p.size * (1 + t * 2);
          const k = (1 - t) * 1.6;
          r = 0.75 * k; g = 0.45 * k; b = 1.0 * k;
        } else if (p.kind === 'spark') { // rewards: gold glints
          p.vy -= 0.5 * dt;
          const k = Math.sin(Math.PI * t) * 2.4;
          r = 1.0 * k; g = 0.78 * k; b = 0.35 * k;
        } else if (p.kind === 'sleep') { // drowsy wisps over napping villagers
          p.vx = Math.sin(time * 2 + p.seed) * 0.15;
          const k = Math.sin(Math.PI * t) * 0.5;
          r = 0.6 * k; g = 0.7 * k; b = 1.0 * k;
        } else { r = g = b = 0; a = 0; }
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
        if (n >= MAX) continue;
        const o = n * FLOATS;
        out[o] = p.x; out[o + 1] = p.y; out[o + 2] = p.z; out[o + 3] = size;
        out[o + 4] = r; out[o + 5] = g; out[o + 6] = b; out[o + 7] = a;
        n++;
      }
      this.counts[batch] = n;
      if (n) {
        this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.vaos[batch].buf);
        this.gl.bufferSubData(this.gl.ARRAY_BUFFER, 0, out, 0, n * FLOATS);
      }
    }
  }

  batches() { return [{ kind: 'alpha', additive: false }, { kind: 'glow', additive: true }]; }

  draw(batch) {
    const n = this.counts[batch.kind];
    if (!n) return;
    this.gl.bindVertexArray(this.vaos[batch.kind].vao);
    this.gl.drawArraysInstanced(this.gl.TRIANGLES, 0, 6, n);
  }
}
