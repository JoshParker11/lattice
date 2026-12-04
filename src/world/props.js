// Procedural stylized models in local space (y = 0 is the ground, ~1 unit = 1 m). Colors are sRGB.
// Foliage uses cluster normals (soft painted shading); stone and wood are faceted and chunky.

import { MeshBuilder, MAT, addBox, addTube, addBlob, vary, mix3, rotY } from '../engine/meshBuilder.js';
import { v3, lerp } from '../engine/math.js';

const TAU = Math.PI * 2;
const clamp01 = (x) => Math.max(0, Math.min(1, x));

export const PAL = {
  bark: [0.42, 0.29, 0.22], wood: [0.6, 0.42, 0.28], woodDark: [0.36, 0.25, 0.18], stone: [0.42, 0.47, 0.48],
  stoneWarm: [0.52, 0.5, 0.46], pine: [0.16, 0.4, 0.34], pineTip: [0.32, 0.58, 0.4], leaf: [0.3, 0.56, 0.26],
  red: [0.78, 0.26, 0.22], pink: [0.96, 0.62, 0.7], gold: [0.93, 0.7, 0.24], plaster: [0.93, 0.88, 0.76],
  dirt: [0.5, 0.38, 0.26], grass: [0.36, 0.6, 0.27], metal: [0.2, 0.2, 0.22], lamp: [1.0, 0.78, 0.42],
};

// ---------------------------------------------------------------- foliage
export function pine(rand, s = 1) {
  const mb = new MeshBuilder();
  addTube(mb, [0, -0.1, 0], [0, 1.4 * s, 0], 0.16 * s, 0.09 * s, 6, PAL.bark, MAT.BARK, { aoA: 0.5 });
  const tiers = 5;
  const H = 4.2 * s;
  for (let k = 0; k < tiers; k++) {
    const t = k / (tiers - 1);
    const y = lerp(0.75, 3.1, t) * s, rad = lerp(1.35, 0.45, t) * s * (0.92 + rand() * 0.16), h = lerp(1.15, 0.95, t) * s;
    const n = 8, rot = rand() * TAU;
    const apex = [0, k === tiers - 1 ? H : y + h, 0];
    const nc = [0, y - 0.25 * s, 0];
    const base = mix3(PAL.pine, PAL.pineTip, t * 0.5), tipC = mix3(PAL.pineTip, [0.45, 0.66, 0.42], t * 0.4);
    const sw = (p) => clamp01(p[1] / H) * 0.9;
    const tips = [], valleys = [];
    for (let i = 0; i < n; i++) {
      const a = rot + (i / n) * TAU, a2 = a + TAU / n / 2;
      const r = rad * (0.9 + rand() * 0.2);
      tips.push([Math.cos(a) * r, y - 0.32 * s, Math.sin(a) * r]);
      valleys.push([Math.cos(a2) * r * 0.62, y - 0.05 * s, Math.sin(a2) * r * 0.62]);
    }
    const nrm = (p) => v3.norm(v3.add(v3.norm(v3.sub(p, nc)), [0, 0.6, 0]));
    for (let i = 0; i < n; i++) {
      const tp = tips[i], vl = valleys[i], tn = tips[(i + 1) % n];
      const ao = 0.75 + 0.25 * t;
      mb.vert(apex, nrm(apex), vary(base, rand, 0.05), MAT.LEAF, sw(apex), 1);
      mb.vert(tp, nrm(tp), tipC, MAT.LEAF, sw(tp), ao);
      mb.vert(vl, nrm(vl), base, MAT.LEAF, sw(vl), ao * 0.8);
      mb.vert(apex, nrm(apex), vary(base, rand, 0.05), MAT.LEAF, sw(apex), 1);
      mb.vert(vl, nrm(vl), base, MAT.LEAF, sw(vl), ao * 0.8);
      mb.vert(tn, nrm(tn), tipC, MAT.LEAF, sw(tn), ao);
      const under = [0, y + 0.05 * s, 0], dn = [0, -1, 0], dark = base.map((c) => c * 0.55);
      mb.vert(tp, dn, dark, MAT.LEAF, sw(tp), 0.5); mb.vert(under, dn, dark, MAT.LEAF, sw(under), 0.4); mb.vert(tn, dn, dark, MAT.LEAF, sw(tn), 0.5);
    }
  }
  return mb;
}

// Round deciduous tree. leaf: sRGB crown color.
export function broadleaf(rand, leaf, s = 1, { blossom = null } = {}) {
  const mb = new MeshBuilder();
  const th = 1.7 * s;
  addTube(mb, [0, -0.1, 0], [0.08 * s, th, 0], 0.2 * s, 0.11 * s, 7, PAL.bark, MAT.BARK, { aoA: 0.5 });
  for (let i = 0; i < 3; i++) {
    const a = rand() * TAU;
    addTube(mb, [0.05 * s, th * 0.75, 0], [Math.cos(a) * 0.8 * s, th + 0.45 * s, Math.sin(a) * 0.8 * s], 0.07 * s, 0.04 * s, 5, PAL.bark, MAT.BARK, { swayB: 0.3 });
  }
  const cc = [0, th + 0.9 * s, 0];
  const sw = (p) => clamp01((p[1] - th * 0.6) / (2.2 * s)) * 0.8;
  const ao = (p) => 0.55 + 0.45 * clamp01((p[1] - th) / (1.8 * s));
  const blobs = [[0, 0, 0, 1.05]];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + rand() * 0.5;
    blobs.push([Math.cos(a) * 0.72, (rand() - 0.45) * 0.6, Math.sin(a) * 0.72, 0.55 + rand() * 0.3]);
  }
  blobs.push([0, 0.75, 0, 0.6]);
  for (const [x, y, z, r] of blobs) {
    const c = [cc[0] + x * s, cc[1] + y * s, cc[2] + z * s];
    addBlob(mb, rand, c, r * s, leaf, MAT.LEAF, { normalCenter: cc, swayFn: sw, aoFn: ao, jitter: 0.12, colVar: 0.08, squash: 0.85 });
  }
  if (blossom) {
    for (let i = 0; i < 26; i++) {
      const a = rand() * TAU, e = rand() * 1.2 - 0.2;
      const p = [cc[0] + Math.cos(a) * Math.cos(e) * 1.25 * s, cc[1] + Math.sin(e) * 1.0 * s, cc[2] + Math.sin(a) * Math.cos(e) * 1.25 * s];
      addBlob(mb, rand, p, 0.09 * s, blossom, MAT.PLAIN, { subdiv: 0, swayFn: sw, normalCenter: cc });
    }
  }
  return { mb, crownTop: cc[1] + 1.2 * s, crown: cc };
}

export function bush(rand, col = PAL.leaf, s = 1) {
  const mb = new MeshBuilder();
  const cc = [0, 0.3 * s, 0];
  const n = 3 + Math.floor(rand() * 2);
  for (let i = 0; i < n; i++) {
    const a = rand() * TAU, r = i ? 0.3 * s : 0;
    addBlob(mb, rand, [Math.cos(a) * r, 0.32 * s, Math.sin(a) * r], (0.35 + rand() * 0.15) * s, col, MAT.LEAF,
      { normalCenter: cc, flatBottom: true, swayFn: (p) => clamp01(p[1] / s) * 0.5, aoFn: (p) => 0.5 + 0.5 * clamp01(p[1] / (0.7 * s)) });
  }
  return mb;
}

export function fern(rand, s = 1) {
  const mb = new MeshBuilder();
  const fronds = 7;
  const col = [0.24, 0.5, 0.22], tip = [0.45, 0.68, 0.3];
  for (let f = 0; f < fronds; f++) {
    const a = (f / fronds) * TAU + rand() * 0.5;
    const len = (0.7 + rand() * 0.35) * s, hgt = (0.35 + rand() * 0.2) * s;
    const dir = [Math.cos(a), 0, Math.sin(a)], side = [-Math.sin(a), 0, Math.cos(a)];
    const seg = 7;
    const P = (t) => [dir[0] * len * t, Math.sin(t * Math.PI * 0.85) * hgt + 0.02, dir[2] * len * t];
    for (let i = 0; i < seg; i++) {
      const t0 = i / seg, t1 = (i + 1) / seg;
      const p0 = P(t0), p1 = P(t1);
      const w = 0.16 * s * (1 - t0 * 0.85);
      const c = mix3(col, tip, t1);
      const n = v3.norm([dir[0] * 0.3, 1, dir[2] * 0.3]);
      for (const sd of [-1, 1]) {
        const leafTip = v3.add(v3.lerp(p0, p1, 0.6), v3.add(v3.scale(side, sd * w), [0, -0.04 * s, 0]));
        mb.vert(p0, n, c, MAT.LEAF, t0, 0.6 + 0.4 * t0);
        mb.vert(p1, n, c, MAT.LEAF, t1, 0.6 + 0.4 * t1);
        mb.vert(leafTip, n, c, MAT.LEAF, t1, 0.8);
      }
    }
  }
  return mb;
}

export function grassClump(rand, col = [0.4, 0.66, 0.3], s = 1, blades = 7) {
  const mb = new MeshBuilder();
  const base = col.map((c) => c * 0.6), tipC = col.map((c) => Math.min(1, c * 1.25));
  for (let i = 0; i < blades; i++) {
    const a = rand() * TAU, h = (0.3 + rand() * 0.35) * s, lean = (0.08 + rand() * 0.15) * s;
    const ox = Math.cos(a) * 0.08 * s, oz = Math.sin(a) * 0.08 * s, px = -Math.sin(a) * 0.035 * s, pz = Math.cos(a) * 0.035 * s;
    mb.tri([ox - px, 0, oz - pz], [ox + px, 0, oz + pz], [ox + Math.cos(a) * lean, h, oz + Math.sin(a) * lean], col, MAT.BLADE,
      { sw: [0, 0, 1], ao: [0.5, 0.5, 1], cols: [base, base, tipC] });
  }
  return mb;
}

export function flowers(rand, petal = [1, 0.97, 0.92], s = 1) {
  const mb = grassClump(rand, [0.38, 0.62, 0.28], s * 0.8, 5);
  for (let i = 0; i < 3; i++) {
    const x = (rand() - 0.5) * 0.3 * s, z = (rand() - 0.5) * 0.3 * s, h = (0.3 + rand() * 0.15) * s;
    addTube(mb, [x, 0, z], [x, h, z], 0.012 * s, 0.01 * s, 3, [0.3, 0.52, 0.22], MAT.PLAIN, { swayB: 0.8, caps: false });
    const c = [x, h, z];
    for (let k = 0; k < 5; k++) {
      const a0 = (k / 5) * TAU, a1 = a0 + 0.9;
      mb.tri(c, [x + Math.cos(a0) * 0.07 * s, h + 0.01, z + Math.sin(a0) * 0.07 * s], [x + Math.cos(a1) * 0.07 * s, h + 0.01, z + Math.sin(a1) * 0.07 * s], petal, MAT.PLAIN, { n: [0, 1, 0], sw: [0.8, 0.8, 0.8] });
    }
    addBox(mb, [x, h + 0.015, z], [0.035 * s, 0.03 * s, 0.035 * s], [1, 0.8, 0.25], MAT.PLAIN, { sway: 0.8 });
  }
  return mb;
}

export function mushrooms(rand, s = 1) {
  const mb = new MeshBuilder();
  const n = 2 + Math.floor(rand() * 3);
  for (let i = 0; i < n; i++) {
    const x = (rand() - 0.5) * 0.35 * s, z = (rand() - 0.5) * 0.35 * s, h = (0.12 + rand() * 0.18) * s, r = (0.08 + rand() * 0.07) * s;
    addTube(mb, [x, 0, z], [x, h, z], r * 0.35, r * 0.3, 6, [0.92, 0.88, 0.8], MAT.PLAIN, { caps: false });
    addBlob(mb, rand, [x, h, z], r, [0.86, 0.72, 0.56], MAT.PLAIN, { subdiv: 1, squash: 0.55, flatBottom: true, jitter: 0.05 });
  }
  return mb;
}

export function rock(rand, s = 1, { col = PAL.stone, squash = 0.7 } = {}) {
  const mb = new MeshBuilder();
  addBlob(mb, rand, [0, 0.18 * s, 0], 0.5 * s, col, MAT.STONE, { subdiv: 0, jitter: 0.28, squash, flatBottom: true, normalMode: 'flat', colVar: 0.08 });
  return mb;
}

// ---------------------------------------------------------------- lights & small props
export function lanternPost(rand) {
  const mb = new MeshBuilder();
  addBox(mb, [0, 0.85, 0], [0.16, 1.7, 0.16], PAL.woodDark, MAT.WOOD, { bevel: 0.03 });
  addBox(mb, [0.25, 1.62, 0], [0.62, 0.1, 0.1], PAL.woodDark, MAT.WOOD, { bevel: 0.02 });
  addBox(mb, [0.48, 1.3, 0], [0.22, 0.28, 0.22], PAL.lamp, MAT.GLOW);
  addBox(mb, [0.48, 1.47, 0], [0.3, 0.06, 0.3], PAL.metal, MAT.PLAIN);
  addBox(mb, [0.48, 1.14, 0], [0.26, 0.05, 0.26], PAL.metal, MAT.PLAIN);
  for (const [dx, dz] of [[-0.11, -0.11], [0.11, -0.11], [-0.11, 0.11], [0.11, 0.11]]) addBox(mb, [0.48 + dx, 1.3, dz], [0.03, 0.32, 0.03], PAL.metal, MAT.PLAIN);
  addTube(mb, [0.48, 1.5, 0], [0.48, 1.62, 0], 0.012, 0.012, 3, PAL.metal, MAT.PLAIN);
  return { mb, light: [0.48, 1.3, 0] };
}

export function brazier(rand) {
  const mb = new MeshBuilder();
  addBox(mb, [0, 0.25, 0], [0.7, 0.5, 0.7], PAL.stone, MAT.STONE, { bevel: 0.08 });
  addBox(mb, [0, 0.62, 0], [0.5, 0.24, 0.5], PAL.stone, MAT.STONE, { bevel: 0.06 });
  addTube(mb, [0, 0.72, 0], [0, 0.85, 0], 0.18, 0.28, 8, PAL.metal, MAT.PLAIN, { caps: false });
  addBlob(mb, rand, [0, 0.86, 0], 0.22, [1.0, 0.72, 0.3], MAT.GLOW, { subdiv: 1, squash: 0.6, jitter: 0.05 });
  return { mb, light: [0, 1.05, 0] };
}

export function fence(len, rand) {
  const mb = new MeshBuilder();
  const posts = Math.max(1, Math.round(len / 0.9));
  for (let i = 0; i <= posts; i++) {
    const x = (i / posts) * len;
    addBox(mb, [x, 0.4, 0], [0.12, 0.8 + rand() * 0.15, 0.12], vary(PAL.wood, rand, 0.1), MAT.WOOD, { bevel: 0.03, aoBottom: 0.5 });
  }
  for (const y of [0.35, 0.65]) addBox(mb, [len / 2, y, 0], [len, 0.07, 0.05], vary(PAL.wood, rand, 0.08), MAT.WOOD, { ry: (rand() - 0.5) * 0.03 });
  return mb;
}

export function crate(rand, s = 0.5) {
  const mb = new MeshBuilder();
  addBox(mb, [0, s / 2, 0], [s, s, s], vary(PAL.wood, rand, 0.1), MAT.WOOD, { bevel: 0.03, aoBottom: 0.5 });
  return mb;
}

export function barrel(rand) {
  const mb = new MeshBuilder();
  addTube(mb, [0, 0, 0], [0, 0.32, 0], 0.22, 0.26, 10, PAL.wood, MAT.WOOD, { caps: false, aoA: 0.5 });
  addTube(mb, [0, 0.32, 0], [0, 0.64, 0], 0.26, 0.22, 10, PAL.wood, MAT.WOOD);
  addTube(mb, [0, 0.29, 0], [0, 0.35, 0], 0.27, 0.27, 10, PAL.metal, MAT.PLAIN, { caps: false });
  return mb;
}

export function logPile(rand) {
  const mb = new MeshBuilder();
  for (let row = 0; row < 3; row++)
    for (let i = 0; i < 4 - row; i++) {
      const x = (i - (3 - row) / 2) * 0.27, y = 0.13 + row * 0.22;
      addTube(mb, [x, y, -0.5], [x, y, 0.5], 0.13, 0.13, 7, vary([0.5, 0.33, 0.22], rand, 0.1), MAT.BARK, { caps: false, smooth: true, aoA: 0.7, aoB: 0.7 });
      for (const z of [-0.5, 0.5]) addTube(mb, [x, y, z], [x, y, z + (z > 0 ? 0.001 : -0.001)], 0.13, 0.12, 7, [0.85, 0.7, 0.5], MAT.PLAIN);
    }
  return mb;
}

export function stumpAxe(rand) {
  const mb = new MeshBuilder();
  addTube(mb, [0, 0, 0], [0, 0.45, 0], 0.34, 0.3, 9, PAL.bark, MAT.BARK, { aoA: 0.5 });
  addTube(mb, [0, 0.45, 0], [0, 0.451, 0], 0.3, 0.3, 9, [0.86, 0.7, 0.5], MAT.PLAIN);
  addTube(mb, [0.05, 0.45, 0], [0.4, 1.0, 0.1], 0.03, 0.03, 5, PAL.wood, MAT.WOOD);
  addBox(mb, [0.07, 0.5, 0], [0.22, 0.14, 0.04], [0.7, 0.72, 0.75], MAT.PLAIN, { ry: 0.25 });
  return mb;
}

export function bench(rand) {
  const mb = new MeshBuilder();
  addBox(mb, [0, 0.42, 0], [1.4, 0.1, 0.4], PAL.wood, MAT.WOOD, { bevel: 0.03 });
  for (const x of [-0.55, 0.55]) addBox(mb, [x, 0.2, 0], [0.24, 0.4, 0.36], PAL.stone, MAT.STONE, { bevel: 0.04 });
  return mb;
}

export function well(rand) {
  const mb = new MeshBuilder();
  for (let k = 0; k < 10; k++) {
    const a = (k / 10) * TAU;
    addBox(mb, [Math.cos(a) * 0.6, 0.3, Math.sin(a) * 0.6], [0.42, 0.6, 0.28], vary(PAL.stone, rand, 0.1), MAT.STONE, { ry: -a + Math.PI / 2, bevel: 0.05 });
  }
  addTube(mb, [0, 0.4, 0], [0, 0.41, 0], 0.5, 0.5, 10, [0.15, 0.3, 0.36], MAT.PLAIN);
  for (const x of [-0.62, 0.62]) addBox(mb, [x, 0.95, 0], [0.12, 1.3, 0.12], PAL.woodDark, MAT.WOOD);
  for (const sd of [-1, 1]) mb.quad([-0.85, 1.55, sd * 0.6], [0.85, 1.55, sd * 0.6], [0.85, 1.95, 0], [-0.85, 1.95, 0], PAL.red, MAT.ROOF, sd > 0 ? {} : { n: v3.norm([0, 0.83, -0.55]) });
  addTube(mb, [-0.62, 1.3, 0], [0.62, 1.3, 0], 0.05, 0.05, 6, PAL.wood, MAT.WOOD);
  addBox(mb, [0, 1.0, 0], [0.2, 0.22, 0.2], PAL.wood, MAT.WOOD);
  return mb;
}

// ---------------------------------------------------------------- buildings
// Cottage, door faces local +z. Returns geometry plus anchor points.
export function cottage(rand, roofCol, { w = 2.6, d = 2.2, h = 1.45 } = {}) {
  const mb = new MeshBuilder();
  const F = 0.35;
  addBox(mb, [0, F / 2 - 0.05, 0], [w + 0.25, F + 0.1, d + 0.25], PAL.stoneWarm, MAT.STONE, { bevel: 0.06, aoBottom: 0.45 });
  addBox(mb, [0, F + h / 2, 0], [w, h, d], vary(PAL.plaster, rand, 0.03), MAT.PLASTER, { aoBottom: 0.6 });
  const beam = PAL.woodDark;
  for (const x of [-w / 2, w / 2]) for (const z of [-d / 2, d / 2]) addBox(mb, [x, F + h / 2, z], [0.14, h, 0.14], beam, MAT.WOOD);
  for (const z of [d / 2 + 0.02, -d / 2 - 0.02]) addBox(mb, [0, F + h - 0.05, z], [w, 0.1, 0.06], beam, MAT.WOOD);
  for (const x of [w / 2 + 0.02, -w / 2 - 0.02]) addBox(mb, [x, F + h - 0.05, 0], [0.06, 0.1, d], beam, MAT.WOOD);
  addBox(mb, [-w / 4 - 0.2, F + h / 2, d / 2 + 0.02], [0.08, h, 0.05], beam, MAT.WOOD);
  // Gables
  const top = F + h, ridge = top + d * 0.62;
  for (const x of [-w / 2, w / 2]) mb.tri([x, top, d / 2], [x, top, -d / 2], [x, ridge, 0], PAL.plaster, MAT.PLASTER, { n: [Math.sign(x), 0, 0] });
  // Roof slabs (thick, overhanging)
  const oh = 0.32, th = 0.14;
  for (const sd of [-1, 1]) {
    const ez = sd * (d / 2 + oh), ey = top - oh * 0.62 * 1.1;
    const x0 = -w / 2 - oh, x1 = w / 2 + oh;
    const n = v3.norm([0, d / 2, sd * (ridge - top)]);
    const rc = vary(roofCol, rand, 0.05);
    mb.quad([x0, ey, ez], [x1, ey, ez], [x1, ridge + 0.05, 0], [x0, ridge + 0.05, 0], rc, MAT.ROOF, { n });
    const dk = rc.map((c) => c * 0.55);
    mb.quad([x0, ey - th, ez], [x1, ey - th, ez], [x1, ey, ez], [x0, ey, ez], dk, MAT.PLAIN, { n: [0, 0, sd] });
    for (const x of [x0, x1]) mb.tri([x, ey, ez], [x, ridge + 0.05, 0], [x, ey - th, ez], dk, MAT.PLAIN, { n: [Math.sign(x), 0, 0] });
    mb.quad([x0, ey - th, ez], [x1, ey - th, ez], [x1, ridge - th, 0], [x0, ridge - th, 0], dk, MAT.PLAIN, { n: [0, -1, 0] });
  }
  addBox(mb, [0, ridge + 0.07, 0], [w + oh * 2 + 0.05, 0.12, 0.18], roofCol.map((c) => c * 0.75), MAT.PLAIN);
  // Chimney
  const chim = [w * 0.28, ridge + 0.55, -d * 0.2];
  addBox(mb, [chim[0], ridge - 0.1, chim[2]], [0.42, 1.3, 0.42], PAL.stoneWarm, MAT.STONE, { bevel: 0.04 });
  addBox(mb, [chim[0], ridge + 0.58, chim[2]], [0.52, 0.1, 0.52], [0.4, 0.4, 0.42], MAT.STONE);
  // Door, step, windows, lantern
  addBox(mb, [0.35, F + 0.55, d / 2 + 0.03], [0.55, 1.1, 0.06], [0.42, 0.26, 0.16], MAT.WOOD);
  addBox(mb, [0.35, 0.12, d / 2 + 0.32], [0.8, 0.24, 0.45], PAL.stone, MAT.STONE, { bevel: 0.04 });
  const glass = [1.0, 0.76, 0.42];
  addBox(mb, [-0.65, F + 0.85, d / 2 + 0.02], [0.5, 0.5, 0.04], glass, MAT.WINDOW);
  addBox(mb, [-0.65, F + 0.57, d / 2 + 0.08], [0.6, 0.06, 0.14], PAL.woodDark, MAT.WOOD);
  addBox(mb, [w / 2 + 0.02, F + 0.85, 0], [0.04, 0.5, 0.5], glass, MAT.WINDOW);
  addBox(mb, [-w / 2 - 0.02, F + 0.85, 0.2], [0.04, 0.5, 0.5], glass, MAT.WINDOW);
  addBox(mb, [0, top + 0.45, d / 2 + 0.01], [0.38, 0.38, 0.04], glass, MAT.WINDOW);
  addBox(mb, [0.82, F + 1.15, d / 2 + 0.12], [0.14, 0.2, 0.14], PAL.lamp, MAT.GLOW);
  // Flower box
  for (let i = 0; i < 4; i++) addBlob(mb, rand, [-0.65 + (i - 1.5) * 0.13, F + 0.66, d / 2 + 0.1], 0.07, i % 2 ? [0.95, 0.4, 0.45] : [0.4, 0.66, 0.3], MAT.LEAF, { subdiv: 0 });
  return { mb, chimney: chim, lantern: [0.82, F + 1.15, d / 2 + 0.3], window: [0, F + 0.9, d / 2 + 0.9], height: ridge };
}

export function stall(rand, cloth) {
  const mb = new MeshBuilder();
  for (const x of [-0.75, 0.75]) for (const z of [-0.45, 0.45]) addBox(mb, [x, z > 0 ? 0.7 : 0.85, z], [0.08, z > 0 ? 1.4 : 1.7, 0.08], PAL.woodDark, MAT.WOOD);
  addBox(mb, [0, 0.42, 0.25], [1.6, 0.84, 0.45], PAL.wood, MAT.WOOD, { bevel: 0.03, aoBottom: 0.5 });
  mb.quad([-0.95, 1.38, 0.75], [0.95, 1.38, 0.75], [0.95, 1.75, -0.55], [-0.95, 1.75, -0.55], cloth, MAT.CLOTH, { sw: [0.25, 0.25, 0.1, 0.1] });
  const goods = [[0.9, 0.3, 0.2], [0.95, 0.65, 0.2], [0.5, 0.75, 0.3], [0.95, 0.85, 0.4], [0.62, 0.35, 0.6]];
  for (let i = 0; i < 3; i++) {
    const x = -0.5 + i * 0.5, g = goods[Math.floor(rand() * goods.length)];
    addBox(mb, [x, 0.9, 0.25], [0.42, 0.12, 0.34], PAL.woodDark, MAT.WOOD);
    for (let k = 0; k < 5; k++) addBlob(mb, rand, [x + (rand() - 0.5) * 0.28, 1.0, 0.25 + (rand() - 0.5) * 0.2], 0.07, vary(g, rand, 0.1), MAT.PLAIN, { subdiv: 0 });
  }
  return mb;
}

export function noticeBoard(rand) {
  const mb = new MeshBuilder();
  for (const x of [-0.65, 0.65]) addBox(mb, [x, 0.8, 0], [0.12, 1.6, 0.12], PAL.woodDark, MAT.WOOD, { bevel: 0.03 });
  addBox(mb, [0, 1.0, 0], [1.3, 0.85, 0.08], PAL.wood, MAT.WOOD, { bevel: 0.02 });
  const papers = [[1, 0.97, 0.88], [0.98, 0.9, 0.7], [0.95, 0.95, 0.95]];
  for (let i = 0; i < 5; i++) addBox(mb, [-0.42 + i * 0.21, 0.95 + (rand() - 0.5) * 0.3, 0.05], [0.16, 0.2, 0.01], papers[i % 3], MAT.PLAIN, { ry: (rand() - 0.5) * 0.1 });
  for (const sd of [-1, 1]) mb.quad([-0.8, 1.55, sd * 0.25], [0.8, 1.55, sd * 0.25], [0.8, 1.75, 0], [-0.8, 1.75, 0], PAL.red, MAT.ROOF, { n: v3.norm([0, 1, sd * 0.8]) });
  return mb;
}

// Centre monolith: carved obelisk on stepped base; rune rings light up as words-known grows.
export function monolith(rand) {
  const mb = new MeshBuilder();
  addBox(mb, [0, 0.15, 0], [2.4, 0.3, 2.4], PAL.stone, MAT.STONE, { bevel: 0.08 });
  addBox(mb, [0, 0.42, 0], [1.7, 0.26, 1.7], PAL.stone, MAT.STONE, { bevel: 0.07 });
  const segs = 5;
  for (let i = 0; i < segs; i++) {
    const w = 0.95 - i * 0.1;
    addBox(mb, [0, 0.55 + i * 0.62 + 0.31, 0], [w, 0.62, w], vary([0.58, 0.62, 0.64], rand, 0.04), MAT.CRYSTAL, { bevel: 0.07, ry: i * 0.08 });
  }
  const top = 0.55 + segs * 0.62;
  addTube(mb, [0, top, 0], [0, top + 0.6, 0], 0.32, 0.0, 4, [0.6, 0.63, 0.66], MAT.CRYSTAL, { smooth: false });
  addBlob(mb, rand, [0, top + 0.95, 0], 0.18, [0.6, 0.95, 1.0], MAT.GLOW, { subdiv: 1, jitter: 0 });
  return { mb, light: [0, top + 0.9, 0], top };
}

export function dock(len, rand) {
  const mb = new MeshBuilder();
  for (let z = 0; z < len; z += 0.32) addBox(mb, [0, 0.66, z + 0.15], [1.3, 0.08, 0.28], vary(PAL.wood, rand, 0.12), MAT.WOOD, { ry: (rand() - 0.5) * 0.04 });
  for (let z = 0.3; z <= len; z += 1.5)
    for (const x of [-0.6, 0.6]) addTube(mb, [x, -3, z], [x, 0.95, z], 0.1, 0.09, 6, PAL.woodDark, MAT.WOOD);
  const lp = lanternPost(rand);
  mb.append(lp.mb, (p) => [p[0] - 0.6, p[1] + 0.7, p[2] + len - 0.3]);
  return { mb, light: [lp.light[0] - 0.6, lp.light[1] + 0.7, lp.light[2] + len - 0.3] };
}

// ---------------------------------------------------------------- boats & creatures (local +z = forward)
export function rowboat(rand) {
  const mb = new MeshBuilder();
  const hull = [0.5, 0.32, 0.2];
  const L = 1.9, W = 0.75;
  const ring = (y, k) => {
    const pts = [];
    for (let i = 0; i <= 10; i++) {
      const t = i / 10, z = (t - 0.5) * L * k;
      const w = Math.sin(t * Math.PI) ** 0.6 * W / 2 * k;
      pts.push([w, y, z]);
    }
    return pts;
  };
  const top = ring(0.32, 1), bot = ring(0.0, 0.82);
  for (const sd of [-1, 1])
    for (let i = 0; i < 10; i++) {
      const a = [top[i][0] * sd, top[i][1], top[i][2]], b = [top[i + 1][0] * sd, top[i + 1][1], top[i + 1][2]];
      const c = [bot[i + 1][0] * sd, bot[i + 1][1], bot[i + 1][2]], d = [bot[i][0] * sd, bot[i][1], bot[i][2]];
      const n = v3.norm([sd, -0.4, 0]);
      mb.quad(a, b, c, d, vary(hull, rand, 0.05), MAT.WOOD, { n });
      mb.quad(a, b, c, d, hull.map((x) => x * 0.7), MAT.WOOD, { n: v3.scale(n, -1) });
    }
  for (let i = 0; i < 10; i++) mb.quad([bot[i][0], 0.02, bot[i][2]], [bot[i + 1][0], 0.02, bot[i + 1][2]], [-bot[i + 1][0], 0.02, bot[i + 1][2]], [-bot[i][0], 0.02, bot[i][2]], hull.map((x) => x * 0.8), MAT.WOOD, { n: [0, 1, 0] });
  addBox(mb, [0, 0.22, 0.1], [W * 0.85, 0.05, 0.25], PAL.wood, MAT.WOOD);
  addBox(mb, [0, 0.22, -0.55], [W * 0.6, 0.05, 0.22], PAL.wood, MAT.WOOD);
  for (const sd of [-1, 1]) addTube(mb, [sd * 0.3, 0.3, 0.1], [sd * 1.1, -0.05, -0.4], 0.025, 0.025, 4, PAL.wood, MAT.WOOD);
  return mb;
}

export function sailboat(rand, accent) {
  const mb = new MeshBuilder();
  const hull = [0.95, 0.92, 0.85];
  const L = 3.2, W = 1.15;
  const sec = (y, k) => {
    const pts = [];
    for (let i = 0; i <= 12; i++) {
      const t = i / 12, z = (t - 0.45) * L * k;
      const w = (t < 0.7 ? Math.sin((t / 0.7) * Math.PI / 2) : Math.cos(((t - 0.7) / 0.3) * Math.PI / 2) ** 0.7) * W / 2 * k;
      pts.push([w, y, z]);
    }
    return pts;
  };
  const top = sec(0.55, 1), mid = sec(0.25, 0.92), bot = sec(-0.2, 0.6);
  for (const sd of [-1, 1])
    for (let i = 0; i < 12; i++) {
      const P = (p) => [p[0] * sd, p[1], p[2]];
      mb.quad(P(top[i]), P(top[i + 1]), P(mid[i + 1]), P(mid[i]), hull, MAT.PLAIN, { n: [sd, 0.2, 0] });
      mb.quad(P(mid[i]), P(mid[i + 1]), P(bot[i + 1]), P(bot[i]), accent, MAT.PLAIN, { n: [sd, -0.6, 0] });
    }
  for (let i = 0; i < 12; i++) mb.quad([top[i][0], 0.5, top[i][2]], [top[i + 1][0], 0.5, top[i + 1][2]], [-top[i + 1][0], 0.5, top[i + 1][2]], [-top[i][0], 0.5, top[i][2]], PAL.wood, MAT.WOOD, { n: [0, 1, 0] });
  addBox(mb, [0, 0.75, -0.4], [0.6, 0.45, 0.8], PAL.wood, MAT.WOOD, { bevel: 0.03 });
  addTube(mb, [0, 0.5, 0.25], [0, 4.0, 0.25], 0.06, 0.045, 6, PAL.woodDark, MAT.WOOD);
  const sail = [0.97, 0.94, 0.86];
  const sw = [0, 0.3, 0.6];
  for (let i = 0; i < 6; i++) {
    const t0 = i / 6, t1 = (i + 1) / 6;
    const y0 = lerp(0.9, 3.85, t0), y1 = lerp(0.9, 3.85, t1);
    const w0 = lerp(1.7, 0.05, t0), w1 = lerp(1.7, 0.05, t1);
    const bulge = (t) => Math.sin(t * Math.PI) * 0.0 + 0.25 * (1 - t);
    const a = [0, y0, 0.2], b = [bulge(t0), y0, 0.2 - w0], c = [bulge(t1), y1, 0.2 - w1], d = [0, y1, 0.2];
    const c2 = i % 3 === 1 ? accent : sail;
    mb.quad(a, b, c, d, c2, MAT.CLOTH, { n: [1, 0, 0], sw: [0, sw[1], sw[1], 0] });
    mb.quad(a, b, c, d, c2.map((x) => x * 0.85), MAT.CLOTH, { n: [-1, 0, 0], sw: [0, sw[1], sw[1], 0] });
  }
  addTube(mb, [0, 0.95, 0.2], [0, 0.95, -1.55], 0.04, 0.04, 5, PAL.woodDark, MAT.WOOD);
  return mb;
}

export function gullParts() {
  const body = new MeshBuilder(), wingL = new MeshBuilder(), wingR = new MeshBuilder();
  const white = [0.97, 0.97, 0.97], grey = [0.75, 0.78, 0.82];
  addBlob(body, Math.random, [0, 0, 0], 0.12, white, MAT.PLAIN, { subdiv: 1, sx: 0.8, sz: 1.9, squash: 0.8, jitter: 0, normalMode: 'cluster' });
  addBox(body, [0, 0.02, 0.24], [0.04, 0.03, 0.08], [0.95, 0.7, 0.2], MAT.PLAIN);
  const wing = (mb, sd) => {
    mb.tri([0, 0, 0.08], [sd * 0.55, 0.0, -0.02], [0, 0, -0.08], white, MAT.PLAIN, { n: [0, 1, 0] });
    mb.tri([sd * 0.55, 0.0, -0.02], [sd * 0.75, 0.0, -0.1], [sd * 0.4, 0, -0.08], grey, MAT.PLAIN, { n: [0, 1, 0] });
  };
  wing(wingL, 1);
  wing(wingR, -1);
  return { body, wingL, wingR };
}

export function whale() {
  const mb = new MeshBuilder();
  const dark = [0.2, 0.27, 0.36], belly = [0.86, 0.9, 0.92];
  addBlob(mb, Math.random, [0, 0, 0], 1.0, dark, MAT.PLAIN, { subdiv: 2, sx: 0.75, sz: 2.6, squash: 0.6, jitter: 0.02, colFn: (p) => (p[1] < -0.2 ? belly : dark) });
  for (const sd of [-1, 1]) addBox(mb, [sd * 1.0, -0.25, 0.9], [1.1, 0.06, 0.45], dark, MAT.PLAIN, { ry: sd * 0.5 });
  for (const sd of [-1, 1]) {
    const a = [0, 0.05, -2.4], b = [sd * 1.2, 0.15, -3.2], c = [sd * 0.2, 0.05, -2.9];
    mb.tri(a, b, c, dark, MAT.PLAIN, { n: [0, 1, 0] });
    mb.tri(a, c, b, dark, MAT.PLAIN, { n: [0, -1, 0] });
  }
  return mb;
}

export function villager(rand, shirt) {
  const mb = new MeshBuilder();
  const skin = [0.86, 0.64, 0.48];
  addTube(mb, [0, 0, 0], [0, 0.72, 0], 0.2, 0.16, 8, shirt, MAT.CLOTH, { aoA: 0.5 });
  addBlob(mb, rand, [0, 0.9, 0], 0.17, skin, MAT.PLAIN, { subdiv: 1, jitter: 0 });
  addBlob(mb, rand, [0, 0.97, -0.02], 0.175, [0.3, 0.2, 0.14], MAT.PLAIN, { subdiv: 1, jitter: 0, squash: 0.7, flatBottom: true });
  addBox(mb, [-0.06, 0.92, 0.155], [0.035, 0.05, 0.02], [0.1, 0.08, 0.1], MAT.PLAIN);
  addBox(mb, [0.06, 0.92, 0.155], [0.035, 0.05, 0.02], [0.1, 0.08, 0.1], MAT.PLAIN);
  return mb;
}

// ---------------------------------------------------------------- lesson trees by growth stage (0..13)
export const STAGES = ['Mound', 'Seed', 'Sprout', 'Seedling', 'Sapling', 'Young tree', 'Tree', 'Shade tree', 'Flowering', 'Fruiting', 'Nesting', 'Old tree', 'Grand tree', 'Elder tree'];
export const STAGE_PCT = ['not started', 'first review', '2%', '5%', '10%', '20%', '30%', '40%', '50%', '60%', '70%', '80%', '90%', '100%'];

export function stageTree(stage, rand, withered = false, sp = {}) {
  const mb = new MeshBuilder();
  const lights = [];
  const soil = stage >= 1 ? [0.36, 0.25, 0.17] : [0.5, 0.36, 0.24];
  // A neglected tree droops toward straw colours; it keeps its stage.
  const dry = (c) => (withered ? mix3(c, [0.62, 0.5, 0.26], 0.6) : c);
  const leafC = dry([0.42, 0.7, 0.3]);
  if (stage <= 4) addBlob(mb, rand, [0, 0, 0], 0.38, soil, MAT.DIRT, { subdiv: 1, squash: 0.32, flatBottom: true, jitter: 0.08, normalMode: 'cluster' });
  if (stage === 0) addBox(mb, [0.3, 0.3, 0], [0.06, 0.6, 0.06], [0.75, 0.6, 0.4], MAT.WOOD);
  if (stage === 1) addBlob(mb, rand, [0, 0.12, 0], 0.07, [0.85, 0.7, 0.45], MAT.PLAIN, { subdiv: 0, squash: 0.7 });
  const leafPair = (y, len, rot, col) => {
    for (const sd of [-1, 1]) {
      const d = rotY([sd, 0, 0], rot);
      addBlob(mb, rand, [d[0] * len * 0.5, y + len * 0.15, d[2] * len * 0.5], len * 0.5, col, MAT.LEAF, { subdiv: 1, squash: 0.25, sx: 1, sz: 0.55, jitter: 0, normalCenter: [0, y - 0.3, 0], swayFn: () => 0.5 });
    }
  };
  if (stage === 2) { addTube(mb, [0, 0.08, 0], [0, 0.22, 0], 0.015, 0.012, 4, leafC, MAT.PLAIN); leafPair(0.22, 0.14, rand() * TAU, leafC); }
  if (stage === 3) {
    addTube(mb, [0, 0.08, 0], [0, 0.42, 0], 0.022, 0.016, 5, [0.35, 0.55, 0.25], MAT.PLAIN, { swayB: 0.3 });
    const r = rand() * TAU;
    leafPair(0.28, 0.18, r, leafC); leafPair(0.42, 0.16, r + 1.57, [0.5, 0.76, 0.34]);
  }
  if (stage === 4) {
    addTube(mb, [0, 0.05, 0], [0, 1.0, 0], 0.045, 0.03, 6, PAL.bark, MAT.BARK, { swayB: 0.3 });
    addTube(mb, [0, 0.6, 0], [0.3, 0.85, 0], 0.025, 0.015, 4, PAL.bark, MAT.BARK, { swayB: 0.4 });
    addBlob(mb, rand, [0.32, 0.92, 0], 0.16, leafC, MAT.LEAF, { swayFn: () => 0.6 });
    addBlob(mb, rand, [0, 1.12, 0], 0.26, leafC, MAT.LEAF, { swayFn: () => 0.6 });
  }
  if (stage >= 5) {
    const H = [0, 0, 0, 0, 0, 1.2, 1.4, 1.5, 1.55, 1.55, 1.6, 1.7, 1.95, 2.05][stage] * (sp.h || 1);
    const CR = [0, 0, 0, 0, 0, 0.42, 0.56, 0.68, 0.7, 0.7, 0.72, 0.8, 0.86, 0.9][stage] * (sp.w || 1);
    const TW = stage >= 11 ? 0.15 : stage >= 6 ? 0.1 : 0.06;
    if (stage >= 7) {
      addBlob(mb, rand, [0, 0, 0], 1.05, [0.42, 0.68, 0.3], MAT.GRASS, { subdiv: 1, squash: 0.06, flatBottom: true, jitter: 0.1 });
      for (let i = 0; i < 5; i++) { const a = rand() * TAU; mb.append(grassClump(rand, [0.42, 0.7, 0.3], 0.8), (p) => [p[0] + Math.cos(a) * 0.75, p[1] + 0.02, p[2] + Math.sin(a) * 0.75]); }
    } else addBlob(mb, rand, [0, 0, 0], 0.4, [0.36, 0.27, 0.18], MAT.DIRT, { subdiv: 1, squash: 0.2, flatBottom: true });
    addTube(mb, [0, -0.05, 0], [0.03, H, 0], TW, TW * 0.6, 7, PAL.bark, MAT.BARK, { aoA: 0.55 });
    if (stage >= 11) for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + 0.4;
      addTube(mb, [0, 0.25, 0], [Math.cos(a) * 0.45, -0.02, Math.sin(a) * 0.45], 0.07, 0.03, 5, PAL.bark, MAT.BARK);
    }
    const cc = [0.03, H + CR * 0.55, 0];
    const crownCol = dry(sp.leaf ? (stage === 13 ? mix3(sp.leaf, [0.62, 0.9, 0.5], 0.35) : stage >= 11 ? sp.leaf.map((c) => c * 0.85) : sp.leaf) : stage === 13 ? [0.55, 0.75, 0.36] : stage >= 11 ? [0.24, 0.47, 0.22] : [0.3, 0.54, 0.24]);
    const sw = (p) => clamp01((p[1] - H * 0.7) / (CR * 2)) * 0.7;
    const ao = (p) => 0.55 + 0.45 * clamp01((p[1] - H) / (CR * 1.6));
    addBlob(mb, rand, cc, CR, crownCol, MAT.LEAF, { swayFn: sw, aoFn: ao, squash: sp.squash || 0.88 });
    if (stage >= 6) {
      const n = stage >= 11 ? 5 : 3;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU + rand();
        addBlob(mb, rand, [cc[0] + Math.cos(a) * CR * 0.62, cc[1] + (rand() - 0.5) * CR * 0.5, cc[2] + Math.sin(a) * CR * 0.62], CR * (0.55 + rand() * 0.15),
          vary(crownCol, rand, 0.1), MAT.LEAF, { normalCenter: cc, swayFn: sw, aoFn: ao, squash: (sp.squash || 0.88) * 0.97 });
      }
    }
    if (stage === 5) {
      addBox(mb, [0.18, 0.55, 0], [0.05, 1.1, 0.05], [0.72, 0.58, 0.4], MAT.WOOD);
      addBox(mb, [0.1, 0.7, 0], [0.18, 0.03, 0.03], [0.6, 0.45, 0.3], MAT.WOOD);
    }
    if (stage >= 8) {
      for (let i = 0; i < 14; i++) {
        const a = rand() * TAU, e = rand() * 1.1 - 0.15;
        const p = [cc[0] + Math.cos(a) * Math.cos(e) * CR * 1.12, cc[1] + Math.sin(e) * CR * 0.95, cc[2] + Math.sin(a) * Math.cos(e) * CR * 1.12];
        const fruit = stage >= 9 && i % 2 === 0;
        addBlob(mb, rand, p, fruit ? 0.075 * (sp.fruitSize || 1) : 0.06, fruit ? sp.fruit || [0.98, 0.52, 0.2] : i % 3 ? sp.blossom || [1.0, 0.72, 0.8] : [1, 0.97, 0.95], MAT.PLAIN,
          { subdiv: 0, jitter: 0, swayFn: sw, normalCenter: cc });
      }
    }
    if (sp.extra) sp.extra(mb, rand, { stage, H, CR, cc, TW, crownCol });
    if (stage >= 10) {
      addBox(mb, [0.03, H * 0.75, TW + 0.12], [0.2, 0.22, 0.18], [0.75, 0.55, 0.35], MAT.WOOD);
      addBox(mb, [0.03, H * 0.75 + 0.15, TW + 0.12], [0.26, 0.06, 0.24], PAL.red, MAT.ROOF);
      addBox(mb, [0.03, H * 0.75, TW + 0.215], [0.06, 0.06, 0.01], [0.1, 0.08, 0.06], MAT.PLAIN);
    }
    if (stage >= 12) {
      addTube(mb, [0.55, H + 0.1, 0], [0.55, H - 0.25, 0], 0.01, 0.01, 3, PAL.metal, MAT.PLAIN);
      addBox(mb, [0.55, H - 0.35, 0], [0.13, 0.17, 0.13], PAL.lamp, MAT.GLOW);
      lights.push({ pos: [0.55, H - 0.35, 0], color: [1, 0.72, 0.38], intensity: 1.2, radius: 2.4, kind: 'lantern' });
      addBox(mb, [-0.35, 0.45, 0.3], [0.5, 0.04, 0.18], PAL.wood, MAT.WOOD);
      for (const x of [-0.58, -0.12]) addTube(mb, [x, 0.45, 0.3], [x, H * 0.62, 0.3], 0.008, 0.008, 3, [0.8, 0.75, 0.6], MAT.PLAIN);
    }
    if (stage === 13) {
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU;
        addBlob(mb, rand, [cc[0] + Math.cos(a) * CR * 1.05, cc[1] - CR * 0.2, cc[2] + Math.sin(a) * CR * 1.05], 0.05, [0.7, 1.0, 0.75], MAT.GLOW, { subdiv: 0, swayFn: sw });
      }
      lights.push({ pos: cc, color: [0.6, 1.0, 0.7], intensity: 1.2, radius: 4, kind: 'elder' });
    }
  }
  const heights = [0.6, 0.25, 0.35, 0.55, 1.4, 1.9, 2.3, 2.5, 2.6, 2.6, 2.7, 2.9, 3.2, 3.3];
  return { mb, lights, height: heights[stage] };
}
