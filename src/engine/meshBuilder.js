// Geometry builder with explicit normals, per-vertex material ids, wind sway and baked AO.
// Flat-shaded parts (stone, wood) use face normals; foliage uses "cluster" normals that point
// away from a shared center, which gives the soft painted look of stylized trees.

import { v3 } from './math.js';
import { VERTEX_FLOATS } from './gl.js';

export const MAT = {
  PLAIN: 0, GRASS: 1, STONE: 2, WOOD: 3, ROOF: 4, PLASTER: 5, WINDOW: 6, LEAF: 7, SAND: 8, DIRT: 9,
  GLOW: 10, BARK: 11, PAVER: 12, SEABED: 13, CLOTH: 14, MOSS: 15, CRYSTAL: 16, BLADE: 17, WATER: 18,
};

export class MeshBuilder {
  constructor() { this.v = []; }

  vert(p, n, col, mat, sway = 0, ao = 1) {
    this.v.push(p[0], p[1], p[2], n[0], n[1], n[2], col[0], col[1], col[2], mat, sway, ao);
  }

  // Flat triangle. opts: { sw: [a,b,c] sway, ao: [a,b,c], cols: [c0,c1,c2], n: shared normal override }
  tri(a, b, c, col, mat = 0, opts = {}) {
    const n = opts.n || v3.norm(v3.cross(v3.sub(b, a), v3.sub(c, a)));
    const sw = opts.sw || [0, 0, 0], ao = opts.ao || [1, 1, 1], cols = opts.cols;
    this.vert(a, n, cols ? cols[0] : col, mat, sw[0], ao[0]);
    this.vert(b, n, cols ? cols[1] : col, mat, sw[1], ao[1]);
    this.vert(c, n, cols ? cols[2] : col, mat, sw[2], ao[2]);
  }

  // Quad a-b-c-d (counter-clockwise when viewed from the front).
  quad(a, b, c, d, col, mat = 0, opts = {}) {
    const sw = opts.sw || [0, 0, 0, 0], ao = opts.ao || [1, 1, 1, 1];
    const n = opts.n || v3.norm(v3.cross(v3.sub(b, a), v3.sub(d, a)));
    this.tri(a, b, c, col, mat, { n, sw: [sw[0], sw[1], sw[2]], ao: [ao[0], ao[1], ao[2]] });
    this.tri(a, c, d, col, mat, { n, sw: [sw[0], sw[2], sw[3]], ao: [ao[0], ao[2], ao[3]] });
  }

  // Triangle with per-vertex normals (smooth shading).
  triN(a, b, c, na, nb, nc, col, mat, sw = [0, 0, 0], ao = [1, 1, 1]) {
    this.vert(a, na, col, mat, sw[0], ao[0]);
    this.vert(b, nb, col, mat, sw[1], ao[1]);
    this.vert(c, nc, col, mat, sw[2], ao[2]);
  }

  append(other, xf = null, nxf = null) {
    const o = other.v;
    for (let i = 0; i < o.length; i += VERTEX_FLOATS) {
      const p = xf ? xf([o[i], o[i + 1], o[i + 2]]) : [o[i], o[i + 1], o[i + 2]];
      const n = nxf ? nxf([o[i + 3], o[i + 4], o[i + 5]]) : [o[i + 3], o[i + 4], o[i + 5]];
      this.v.push(p[0], p[1], p[2], n[0], n[1], n[2], o[i + 6], o[i + 7], o[i + 8], o[i + 9], o[i + 10], o[i + 11]);
    }
    return this;
  }

  get count() { return this.v.length / VERTEX_FLOATS; }
  toFloat32() { return new Float32Array(this.v); }
}

export const vary = (col, rand, amt) => {
  const k = 1 + (rand() - 0.5) * 2 * amt;
  return [col[0] * k, col[1] * k, col[2] * k];
};
export const hueVary = (col, rand, amt) => [col[0] * (1 + (rand() - 0.5) * amt), col[1] * (1 + (rand() - 0.5) * amt), col[2] * (1 + (rand() - 0.5) * amt)];
export const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const rotY = (p, ang) => {
  const c = Math.cos(ang), s = Math.sin(ang);
  return [c * p[0] + s * p[2], p[1], -s * p[0] + c * p[2]];
};

// Transform pair for append(): rotate about Y, uniform scale, translate.
export function placeXf(x, y, z, ry = 0, s = 1) {
  return [
    (p) => { const r = rotY([p[0] * s, p[1] * s, p[2] * s], ry); return [r[0] + x, r[1] + y, r[2] + z]; },
    (n) => rotY(n, ry),
  ];
}
export function stamp(mb, proto, x, y, z, ry = 0, s = 1) {
  const [xf, nxf] = placeXf(x, y, z, ry, s);
  mb.append(proto, xf, nxf);
}

// Box with optional chamfer on the top edges (gives the chunky hand-made stone look).
export function addBox(mb, center, size, col, mat = 0, { ry = 0, bevel = 0, top = null, topMat = null, sway = 0, ao = 1, aoBottom = 1, rx = 0 } = {}) {
  const [hx, hy, hz] = [size[0] / 2, size[1] / 2, size[2] / 2];
  const b = Math.min(bevel, hx * 0.45, hz * 0.45, hy * 0.9);
  const P = (x, y, z) => {
    let p = [x, y, z];
    if (rx) { const c = Math.cos(rx), s = Math.sin(rx); p = [p[0], c * p[1] - s * p[2], s * p[1] + c * p[2]]; }
    const r = rotY(p, ry);
    return [center[0] + r[0], center[1] + r[1], center[2] + r[2]];
  };
  const aoS = [aoBottom, aoBottom, ao, ao];
  const swS = [0, 0, sway, sway];
  const tc = top || col, tm = topMat ?? mat;
  if (!b) {
    const v = [P(-hx, -hy, -hz), P(hx, -hy, -hz), P(hx, hy, -hz), P(-hx, hy, -hz), P(-hx, -hy, hz), P(hx, -hy, hz), P(hx, hy, hz), P(-hx, hy, hz)];
    mb.quad(v[1], v[0], v[3], v[2], col, mat, { sw: swS, ao: aoS });
    mb.quad(v[4], v[5], v[6], v[7], col, mat, { sw: swS, ao: aoS });
    mb.quad(v[0], v[4], v[7], v[3], col, mat, { sw: swS, ao: aoS });
    mb.quad(v[5], v[1], v[2], v[6], col, mat, { sw: swS, ao: aoS });
    mb.quad(v[7], v[6], v[2], v[3], tc, tm, { sw: [sway, sway, sway, sway], ao: [ao, ao, ao, ao] });
    return;
  }
  const yb = hy - b;
  // Sides up to the bevel line
  const s = [P(-hx, -hy, -hz), P(hx, -hy, -hz), P(hx, yb, -hz), P(-hx, yb, -hz), P(-hx, -hy, hz), P(hx, -hy, hz), P(hx, yb, hz), P(-hx, yb, hz)];
  mb.quad(s[1], s[0], s[3], s[2], col, mat, { sw: swS, ao: aoS });
  mb.quad(s[4], s[5], s[6], s[7], col, mat, { sw: swS, ao: aoS });
  mb.quad(s[0], s[4], s[7], s[3], col, mat, { sw: swS, ao: aoS });
  mb.quad(s[5], s[1], s[2], s[6], col, mat, { sw: swS, ao: aoS });
  // Top inset face
  const t = [P(-hx + b, hy, -hz + b), P(hx - b, hy, -hz + b), P(hx - b, hy, hz - b), P(-hx + b, hy, hz - b)];
  const swT = [sway, sway, sway, sway], aoT = [ao, ao, ao, ao];
  mb.quad(t[3], t[2], t[1], t[0], tc, tm, { sw: swT, ao: aoT });
  const bc = tc.map((c) => c * 1.08);
  mb.quad(s[2], s[3], t[0], t[1], bc, tm, { sw: swT, ao: aoT });
  mb.quad(s[7], s[6], t[2], t[3], bc, tm, { sw: swT, ao: aoT });
  mb.quad(s[3], s[7], t[3], t[0], bc, tm, { sw: swT, ao: aoT });
  mb.quad(s[6], s[2], t[1], t[2], bc, tm, { sw: swT, ao: aoT });
}

// Tapered tube a -> b. smooth: per-vertex radial normals.
export function addTube(mb, a, b, ra, rb, sides, col, mat = 0, { swayA = 0, swayB = 0, caps = true, smooth = true, aoA = 1, aoB = 1, colB = null } = {}) {
  const axis = v3.norm(v3.sub(b, a));
  const ref = Math.abs(axis[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const u = v3.norm(v3.cross(axis, ref));
  const w = v3.cross(axis, u);
  const dir = (k) => {
    const t = (k / sides) * Math.PI * 2;
    return v3.add(v3.scale(u, Math.cos(t)), v3.scale(w, Math.sin(t)));
  };
  const cB = colB || col;
  for (let k = 0; k < sides; k++) {
    const d0 = dir(k), d1 = dir(k + 1);
    const p0 = v3.add(a, v3.scale(d0, ra)), p1 = v3.add(a, v3.scale(d1, ra));
    const q0 = v3.add(b, v3.scale(d0, rb)), q1 = v3.add(b, v3.scale(d1, rb));
    if (smooth) {
      mb.vert(p0, d0, col, mat, swayA, aoA); mb.vert(p1, d1, col, mat, swayA, aoA); mb.vert(q1, d1, cB, mat, swayB, aoB);
      mb.vert(p0, d0, col, mat, swayA, aoA); mb.vert(q1, d1, cB, mat, swayB, aoB); mb.vert(q0, d0, cB, mat, swayB, aoB);
    } else {
      mb.quad(p0, p1, q1, q0, col, mat, { sw: [swayA, swayA, swayB, swayB], ao: [aoA, aoA, aoB, aoB] });
    }
    if (caps && rb > 0) mb.tri(b, q0, q1, cB, mat, { n: axis, sw: [swayB, swayB, swayB], ao: [aoB, aoB, aoB] });
  }
}

export function icosphere(subdiv = 1) {
  const t = (1 + Math.sqrt(5)) / 2;
  const verts = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t],
                 [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map(v3.norm);
  let faces = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6],
               [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  for (let s = 0; s < subdiv; s++) {
    const cache = new Map();
    const mid = (a, b) => {
      const key = a < b ? `${a}_${b}` : `${b}_${a}`;
      if (!cache.has(key)) { cache.set(key, verts.length); verts.push(v3.norm(v3.scale(v3.add(verts[a], verts[b]), 0.5))); }
      return cache.get(key);
    };
    const nf = [];
    for (const [a, b, c] of faces) {
      const ab = mid(a, b), bc = mid(b, c), ca = mid(c, a);
      nf.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]);
    }
    faces = nf;
  }
  return { verts, faces };
}

// Jittered blob. normalMode: 'flat' (faceted rock) or 'cluster' (normals from `normalCenter`).
export function addBlob(mb, rand, center, radius, col, mat, {
  subdiv = 1, jitter = 0.15, squash = 1, flatBottom = false, normalMode = 'cluster', normalCenter = null,
  swayFn = null, aoFn = null, colVar = 0.06, colFn = null, sx = 1, sz = 1,
} = {}) {
  const { verts, faces } = icosphere(subdiv);
  const vs = verts.map((v) => {
    const k = 1 + (rand() - 0.5) * 2 * jitter;
    let y = v[1] * squash;
    if (flatBottom && y < -0.3 * squash) y = -0.3 * squash + (y + 0.3 * squash) * 0.15;
    return [center[0] + v[0] * radius * k * sx, center[1] + y * radius * k, center[2] + v[2] * radius * k * sz];
  });
  const nc = normalCenter || center;
  for (const [i, j, k] of faces) {
    const a = vs[i], b = vs[j], c = vs[k];
    const fc = colFn ? colFn(v3.scale(v3.add(v3.add(a, b), c), 1 / 3)) : vary(col, rand, colVar);
    const sw = swayFn ? [swayFn(a), swayFn(b), swayFn(c)] : [0, 0, 0];
    const ao = aoFn ? [aoFn(a), aoFn(b), aoFn(c)] : [1, 1, 1];
    if (normalMode === 'flat') {
      let n = v3.norm(v3.cross(v3.sub(b, a), v3.sub(c, a)));
      const cen = v3.scale(v3.add(v3.add(a, b), c), 1 / 3);
      if (v3.dot(n, v3.sub(cen, center)) < 0) n = v3.scale(n, -1);
      mb.triN(a, b, c, n, n, n, fc, mat, sw, ao);
    } else {
      const nf = (p) => v3.norm(v3.add(v3.norm(v3.sub(p, nc)), [0, 0.35, 0]));
      mb.triN(a, b, c, nf(a), nf(b), nf(c), fc, mat, sw, ao);
    }
  }
}
