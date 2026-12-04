// The great square: a ten-tier statue that fills toward 10,000 known words (one tier per 1,000,
// rune rings lighting as it climbs), and a mosaic of 100 rosettes of 100 tiles around it, one
// tile per known word, so every new word is visible somewhere on the island.

import { createMesh, updateMesh } from '../engine/gl.js';
import { MeshBuilder, MAT, addBox, addTube, addBlob, vary } from '../engine/meshBuilder.js';
import { HEX_R } from './hex.js';
import { mulberry } from './tiles.js';
import { PAL } from './props.js';

const TAU = Math.PI * 2;
export const WORD_GOAL = 10000;
const TIERS = 10, TIER_H = 0.95, BASE_H = 1.0;
const ROSETTE_R = 0.7;
const PALETTES = [
  [[0.85, 0.32, 0.25], [0.97, 0.75, 0.3]], [[0.2, 0.52, 0.6], [0.55, 0.82, 0.8]], [[0.4, 0.62, 0.28], [0.9, 0.85, 0.45]],
  [[0.55, 0.32, 0.6], [0.95, 0.6, 0.7]], [[0.92, 0.55, 0.2], [0.98, 0.92, 0.75]],
];

export class Square {
  constructor(gl, center, top) {
    this.gl = gl;
    this.c = center;
    this.top = top;
    this.tiers = -1;
    this.count = -1;
    // Rosette centres in four rings around the statue.
    this.rosettes = [];
    for (const [r, n] of [[4.6, 18], [6.15, 24], [7.7, 30], [9.25, 28]])
      for (let i = 0; i < n; i++) { const a = (i / n) * TAU + r * 0.37; this.rosettes.push([center[0] + Math.cos(a) * r, center[2] + Math.sin(a) * r, a]); }
    this.lights = [];
    this.buildSockets();
  }

  // Lit height for the statue's rune rings (shader uniform uMonolith).
  litHeight(known) { return this.top + BASE_H + Math.min(TIERS, known / 1000) * TIER_H; }
  height() { return this.top + BASE_H + TIERS * TIER_H + 1.4; }

  buildStatue(known) {
    const tiers = Math.min(TIERS, Math.floor(known / 1000));
    if (tiers === this.tiers && this.statue) return false;
    this.tiers = tiers;
    const mb = new MeshBuilder();
    const rand = mulberry(42);
    const [x, , z] = this.c, y0 = this.top;
    addBox(mb, [x, y0 + 0.15, z], [4.6, 0.3, 4.6], PAL.stone, MAT.STONE, { bevel: 0.08 });
    addBox(mb, [x, y0 + 0.45, z], [3.8, 0.3, 3.8], PAL.stone, MAT.STONE, { bevel: 0.07 });
    addBox(mb, [x, y0 + 0.78, z], [3.0, 0.36, 3.0], [0.6, 0.6, 0.58], MAT.STONE, { bevel: 0.07 });
    for (let i = 0; i < TIERS; i++) {
      const w = 2.2 - i * 0.15, y = y0 + BASE_H + i * TIER_H;
      addBox(mb, [x, y + TIER_H / 2, z], [w, TIER_H - 0.04, w], vary([0.58, 0.62, 0.64], rand, 0.03), MAT.CRYSTAL, { bevel: 0.07, ry: i * 0.06 });
      // A gold band marks each finished thousand.
      const done = i < tiers;
      addBox(mb, [x, y + TIER_H - 0.02, z], [w + 0.12, 0.08, w + 0.12], done ? [1.0, 0.78, 0.32] : [0.45, 0.45, 0.46], done ? MAT.GLOW : MAT.STONE, { ry: i * 0.06 });
    }
    const top = y0 + BASE_H + TIERS * TIER_H;
    addTube(mb, [x, top, z], [x, top + 1.2, z], 0.5, 0.05, 8, tiers >= TIERS ? [1, 0.85, 0.4] : [0.6, 0.62, 0.64], tiers >= TIERS ? MAT.GLOW : MAT.CRYSTAL);
    addBlob(mb, rand, [x, top + 1.3, z], 0.22, [0.55, 0.9, 1.0], MAT.GLOW, { subdiv: 1, jitter: 0 });
    this.statue = updateMesh(this.gl, this.statue, mb.toFloat32());
    this.lights = [{ pos: [x, top + 1.3, z], color: [0.45, 0.85, 1.0], intensity: 3.5, radius: 10, kind: 'monolith' }];
    return true;
  }

  // Dark empty sockets for all 100 rosettes (static).
  buildSockets() {
    const mb = new MeshBuilder();
    const y = this.top + 0.012;
    for (const [rx, rz] of this.rosettes) {
      const n = 16;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU, b = ((i + 1) / n) * TAU;
        mb.tri([rx, y, rz], [rx + Math.cos(b) * (ROSETTE_R + 0.08), y, rz + Math.sin(b) * (ROSETTE_R + 0.08)], [rx + Math.cos(a) * (ROSETTE_R + 0.08), y, rz + Math.sin(a) * (ROSETTE_R + 0.08)], [0.5, 0.48, 0.45], MAT.PLAIN, { n: [0, 1, 0] });
      }
    }
    this.sockets = createMesh(this.gl, mb.toFloat32());
  }

  // One small glazed tile per known word, filling rosette by rosette in a sunflower spiral.
  buildMosaic(known) {
    const n = Math.min(WORD_GOAL, known);
    if (n === this.count) return false;
    this.count = n;
    const mb = new MeshBuilder();
    const y = this.top + 0.03, s = 0.062;
    for (let k = 0; k < n; k++) {
      const ri = Math.floor(k / 100), i = k % 100;
      const [rx, rz, ra] = this.rosettes[ri];
      const pal = PALETTES[ri % PALETTES.length];
      const a = i * 2.39996 + ra, d = ROSETTE_R * Math.sqrt((i + 0.5) / 100);
      const cx = rx + Math.cos(a) * d, cz = rz + Math.sin(a) * d;
      const col = i < 8 ? [0.98, 0.95, 0.86] : (Math.floor(i / 23) % 2 ? pal[0] : pal[1]);
      const c = Math.cos(a), sn = Math.sin(a);
      const P = (u, v) => [cx + c * u - sn * v, y, cz + sn * u + c * v];
      mb.quad(P(-s, -s), P(-s, s), P(s, s), P(s, -s), col, MAT.PLAIN, { n: [0, 1, 0] });
    }
    if (!mb.count) mb.tri([0, -60, 0], [0.01, -60, 0], [0, -60, 0.01], [0, 0, 0], MAT.PLAIN);
    this.mosaic = updateMesh(this.gl, this.mosaic, mb.toFloat32());
    return true;
  }

  drawables() {
    const b = [this.c[0], this.top + 4, this.c[2], 16];
    return [{ mesh: this.statue, bounds: b }, { mesh: this.sockets, bounds: b, noShadow: true }, { mesh: this.mosaic, bounds: b, noShadow: true }];
  }
}
