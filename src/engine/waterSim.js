// GPU water simulation.
//  - sdf:   signed distance (world units) to the island coastline; rebuilt whenever tiles move.
//  - sim:   ping-pong RGBA16F textures holding (height, velocity, foam). A damped 2D wave equation
//           with the island as a reflective obstacle, so wakes and splashes bounce off the shore.
//  - splat: impulses (boat bows, wake foam, rising tiles, whale breaches) are drawn additively
//           as instanced blobs/rings into the sim after each step.

import { createTarget, bindTarget } from './gl.js';
import { MAX_TILES } from './shaders.js';

const MAX_SPLATS = 1024;
const SPLAT_FLOATS = 8;

export class WaterSim {
  constructor(ctx, shaders, { size = 144, res = 512, origin = [-72, -72] } = {}) {
    this.ctx = ctx;
    const gl = (this.gl = ctx.gl);
    this.shaders = shaders;
    this.res = res;
    this.rect = [origin[0], origin[1], size, 1 / res];
    this.a = createTarget(ctx, res, res, { color: 'rgba16f' });
    this.b = createTarget(ctx, res, res, { color: 'rgba16f' });
    this.sdf = createTarget(ctx, res, res, { color: 'r16f' });
    for (const t of [this.a, this.b]) {
      bindTarget(gl, t);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
    this.emptyVao = gl.createVertexArray();
    this.splats = new Float32Array(MAX_SPLATS * SPLAT_FLOATS);
    this.splatCount = 0;
    this.tileData = new Float32Array(MAX_TILES * 4);

    this.splatVao = gl.createVertexArray();
    gl.bindVertexArray(this.splatVao);
    const qb = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, qb);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.splatBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.splatBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.splats.byteLength, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, SPLAT_FLOATS * 4, 0);
    gl.vertexAttribDivisor(1, 1);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, SPLAT_FLOATS * 4, 16);
    gl.vertexAttribDivisor(2, 1);
    gl.bindVertexArray(null);
    this.acc = 0;
  }

  get current() { return this.a; }

  // Gaussian blob (ring = false) or expanding-ring stamp (ring = true).
  splat(x, z, radius, dh, dv = 0, foam = 0, ring = false) {
    if (this.splatCount >= MAX_SPLATS) return;
    const o = this.splatCount++ * SPLAT_FLOATS;
    this.splats.set([x, z, radius, ring ? 1 : 0, dh, dv, foam, 0], o);
  }

  // tiles: [{ x, z, r }] where r = coastline inradius (0 when submerged).
  updateCoast(tiles) {
    const gl = this.gl;
    const n = Math.min(tiles.length, MAX_TILES);
    this.tileData.fill(0);
    for (let i = 0; i < n; i++) this.tileData.set([tiles[i].x, tiles[i].z, tiles[i].r, 0], i * 4);
    bindTarget(gl, this.sdf);
    const s = this.shaders.sdf.use();
    s.v4a('uSimRect', this.rect).v4a('uTiles', this.tileData).i('uTileCount', n);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(this.emptyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  // Fixed 60 Hz steps; splats are applied once, after the first step of this frame.
  step(dt) {
    const gl = this.gl;
    this.acc = Math.min(this.acc + dt, 3 / 60);
    let steps = 0;
    gl.disable(gl.DEPTH_TEST);
    while (this.acc >= 1 / 60) {
      this.acc -= 1 / 60;
      bindTarget(gl, this.b);
      gl.disable(gl.BLEND);
      const s = this.shaders.sim.use();
      s.tex('uPrev', 0, this.a.color).tex('uSdf', 1, this.sdf.color)
        .v2('uTexel', [1 / this.res, 1 / this.res]).f('uC2', 0.11).f('uDamp', 0.9975).f('uFoamDecay', 0.972);
      gl.bindVertexArray(this.emptyVao);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      [this.a, this.b] = [this.b, this.a];
      if (steps++ === 0 && this.splatCount) this.applySplats();
    }
  }

  applySplats() {
    const gl = this.gl;
    bindTarget(gl, this.a);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    const s = this.shaders.splat.use();
    s.v4a('uSimRect', this.rect);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.splatBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.splats, 0, this.splatCount * SPLAT_FLOATS);
    gl.bindVertexArray(this.splatVao);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, this.splatCount);
    gl.disable(gl.BLEND);
    this.splatCount = 0;
  }
}
