// Shader-driven water effects (no simulation).
//  - sdf:   signed distance to the island coastline, rebuilt only when the tile layout changes
//           (every frame only while a tile is rising).
//  - boats: up to MAX_BOATS boats -> analytic Kelvin wakes in the water shader.
//  - rings: up to MAX_RINGS splash rings (rising tiles, whale breaches) that expand and fade.

import { createTarget, bindTarget } from './gl.js';
import { MAX_TILES, MAX_BOATS, MAX_RINGS } from './shaders.js';

const RING_LIFE = 4.5;

export class WaterFx {
  constructor(ctx, shaders, { size = 160, res = 384, origin = [-80, -80] } = {}) {
    this.gl = ctx.gl;
    this.shaders = shaders;
    this.rect = [origin[0], origin[1], size, 0];
    this.sdf = createTarget(ctx, res, res, { color: 'r16f' });
    this.emptyVao = this.gl.createVertexArray();
    this.tileData = new Float32Array(MAX_TILES * 4);
    this.boatData = new Float32Array(MAX_BOATS * 4);
    this.ringData = new Float32Array(MAX_RINGS * 4);
    this.boatCount = 0;
    this.rings = [];
  }

  // tiles: [{ x, z, r }] where r = coastline inradius (0 when submerged).
  updateCoast(tiles) {
    const gl = this.gl;
    const n = Math.min(tiles.length, MAX_TILES);
    this.tileData.fill(0);
    for (let i = 0; i < n; i++) this.tileData.set([tiles[i].x, tiles[i].z, tiles[i].r, 0], i * 4);
    bindTarget(gl, this.sdf);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    this.shaders.sdf.use().v4a('uRect', this.rect).v4a('uTiles', this.tileData).i('uTileCount', n);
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
