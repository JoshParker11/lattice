// Shader-driven water effects (no simulation).
//  - sdf:   signed distance to the island coastline. Rebuilt only when the raised tiles change
//           (every frame only while a tile is rising), from a small mask texture of raised hexes,
//           so the cost does not grow with the island.
//  - boats: up to MAX_BOATS boats -> analytic Kelvin wakes in the water shader.
//  - rings: up to MAX_RINGS splash rings (rising tiles, whale breaches) that expand and fade.

import { createTarget, bindTarget } from './gl.js';
import { MAX_BOATS, MAX_RINGS } from './shaders.js';

const RING_LIFE = 4.5;
const MASK = 64, OFF = 32;

export class WaterFx {
  constructor(ctx, shaders, { rect = [-160, -160, 320], res = 1024 } = {}) {
    const gl = (this.gl = ctx.gl);
    this.shaders = shaders;
    this.rect = [rect[0], rect[1], rect[2], 0];
    this.sdf = createTarget(ctx, res, res, { color: 'r16f' });
    this.emptyVao = gl.createVertexArray();
    this.maskData = new Float32Array(MASK * MASK);
    this.mask = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.mask);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, MASK, MASK, 0, gl.RED, gl.FLOAT, this.maskData);
    for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.NEAREST);
    this.boatData = new Float32Array(MAX_BOATS * 4);
    this.ringData = new Float32Array(MAX_RINGS * 4);
    this.boatCount = 0;
    this.rings = [];
  }

  // tiles: [{ q, r, ir }] where ir = coastline inradius at the waterline (0 when submerged).
  updateCoast(tiles) {
    const gl = this.gl;
    this.maskData.fill(0);
    for (const t of tiles) {
      const x = t.q + OFF, y = t.r + OFF;
      if (x >= 0 && y >= 0 && x < MASK && y < MASK) this.maskData[y * MASK + x] = t.ir;
    }
    gl.bindTexture(gl.TEXTURE_2D, this.mask);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, MASK, MASK, gl.RED, gl.FLOAT, this.maskData);
    bindTarget(gl, this.sdf);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    this.shaders.sdf.use().v4a('uRect', this.rect).tex('uMask', 0, this.mask);
    gl.bindVertexArray(this.emptyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  // boats: [{ x, z, fx, fz }] (forward direction normalized)
  setBoats(boats) {
    this.boatCount = Math.min(boats.length, MAX_BOATS);
    for (let i = 0; i < this.boatCount; i++) this.boatData.set([boats[i].x, boats[i].z, boats[i].fx, boats[i].fz], i * 4);
  }

  ring(x, z, size) {
    this.rings.push({ x, z, size, age: 0 });
    if (this.rings.length > MAX_RINGS) this.rings.shift();
  }

  update(dt) {
    for (const r of this.rings) r.age += dt;
    this.rings = this.rings.filter((r) => r.age < RING_LIFE);
    this.ringData.fill(0);
    this.rings.forEach((r, i) => this.ringData.set([r.x, r.z, r.age, r.size], i * 4));
  }
}
