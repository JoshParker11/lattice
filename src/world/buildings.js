// Procedural models for the phase 1 economy: the water wheel and saw, the barn storehouse,
// plank cribs, a wheelbarrow, the windmill, the lighthouse and the raid crabs.
// Local space, y = 0 is the ground; animated parts are built around their pivot.

import { MeshBuilder, MAT, addBox, addTube, addBlob, vary } from '../engine/meshBuilder.js';
import { v3 } from '../engine/math.js';
import { PAL } from './props.js';

const TAU = Math.PI * 2;
export const PLANK = [0.86, 0.68, 0.46];

// Water wheel, axle along local x, centred on the origin.
export function waterWheel(rand, R = 1.6) {
  const mb = new MeshBuilder();
  const wood = PAL.wood, dark = PAL.woodDark;
  for (const x of [-0.36, 0.36]) {
    const n = 18;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * TAU, a2 = ((k + 1) / n) * TAU;
      const p0 = [x, Math.cos(a) * R, Math.sin(a) * R], p1 = [x, Math.cos(a2) * R, Math.sin(a2) * R];
      const mid = v3.scale(v3.add(p0, p1), 0.5), len = v3.len(v3.sub(p1, p0));
      const before = mb.v.length;
      addBox(mb, [0, 0, 0], [0.1, 0.16, len + 0.04], vary(dark, rand, 0.08), MAT.PLAIN, { rx: (a + a2) / 2 });
      for (let i = before; i < mb.v.length; i += 12) { mb.v[i] += mid[0]; mb.v[i + 1] += mid[1]; mb.v[i + 2] += mid[2]; }
    }
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * TAU;
      addTube(mb, [x, 0, 0], [x, Math.cos(a) * R * 0.97, Math.sin(a) * R * 0.97], 0.05, 0.05, 5, dark, MAT.PLAIN, { caps: false });
    }
  }
  const paddles = 12;
  for (let k = 0; k < paddles; k++) {
    const a = (k / paddles) * TAU;
    const c = [0, Math.cos(a) * (R - 0.15), Math.sin(a) * (R - 0.15)];
    const before = mb.v.length;
    addBox(mb, [0, 0, 0], [0.9, 0.42, 0.06], vary(wood, rand, 0.1), MAT.PLAIN, { rx: a });
    for (let i = before; i < mb.v.length; i += 12) { mb.v[i] += c[0]; mb.v[i + 1] += c[1]; mb.v[i + 2] += c[2]; }
  }
  addTube(mb, [-0.75, 0, 0], [0.75, 0, 0], 0.11, 0.11, 8, PAL.metal, MAT.PLAIN);
  addTube(mb, [-0.42, 0, 0], [0.42, 0, 0], 0.26, 0.26, 8, dark, MAT.PLAIN);
  return mb;
}

// Circular saw blade, axle along local z.
export function sawBlade(R = 0.5) {
  const mb = new MeshBuilder();
  const steel = [0.72, 0.75, 0.8], n = 24;
  for (let k = 0; k < n; k++) {
    const a = (k / n) * TAU, a2 = ((k + 1) / n) * TAU;
    const p = (ang, r) => [Math.cos(ang) * r, Math.sin(ang) * r, 0];
    for (const z of [0.012, -0.012]) {
      const off = [0, 0, z], nz = [0, 0, Math.sign(z)];
      mb.tri(v3.add(p(a, 0), off), v3.add(p(a, R), off), v3.add(p(a2, R), off), steel, MAT.PLAIN, { n: nz });
      mb.tri(v3.add(p(a, R), off), v3.add(p(a + (a2 - a) * 0.3, R + 0.09), off), v3.add(p(a2, R), off), [0.85, 0.87, 0.9], MAT.PLAIN, { n: nz });
    }
  }
  addTube(mb, [0, 0, -0.06], [0, 0, 0.06], 0.08, 0.08, 8, [0.3, 0.3, 0.32], MAT.PLAIN);
  return mb;
}

// A round log along local x, length L.
export function logMesh(rand, L = 1.4, r = 0.2) {
  const mb = new MeshBuilder();
  addTube(mb, [-L / 2, 0, 0], [L / 2, 0, 0], r, r * 0.95, 9, [0.48, 0.32, 0.22], MAT.BARK, { caps: false });
  for (const x of [-L / 2, L / 2]) addTube(mb, [x, 0, 0], [x + (x > 0 ? 0.001 : -0.001), 0, 0], r, r * 0.9, 9, [0.88, 0.72, 0.5], MAT.PLAIN);
  return mb;
}

// One flying plank (for the chop / collect / spend animations).
export function plankMesh() {
  const mb = new MeshBuilder();
  addBox(mb, [0, 0, 0], [1.0, 0.1, 0.26], PLANK, MAT.PLAIN, { bevel: 0.02 });
  return mb;
}

// One crib layer: three boards, alternating direction per layer. Appended in world space.
export function plankLayer(mb, rand, x, y, z, ry, layer) {
  const along = layer % 2 === 0;
  for (let i = -1; i <= 1; i++) {
    const off = i * 0.34;
    const c = vary(PLANK, rand, 0.12);
    const lx = along ? 0 : off, lz = along ? off : 0;
    const cr = Math.cos(ry), sr = Math.sin(ry);
    addBox(mb, [x + cr * lx + sr * lz, y + 0.05, z - sr * lx + cr * lz], along ? [1.05, 0.1, 0.26] : [0.26, 0.1, 1.05], c, MAT.WOOD, { ry, ao: 1, aoBottom: 0.75 });
  }
}

// Barn storehouse; doors face local +z. Returns anchors for the door and lantern.
export function barn(rand, ext = 0) {
  const mb = new MeshBuilder();
  const w = 3.4, d = 2.8, h = 1.9;
  const red = [0.78, 0.3, 0.22], trim = [0.95, 0.91, 0.8];
  addBox(mb, [0, 0.1, 0], [w + 0.3, 0.2, d + 0.3], PAL.stoneWarm, MAT.STONE, { bevel: 0.05, aoBottom: 0.5 });
  addBox(mb, [0, 0.2 + h / 2, 0], [w, h, d], red, MAT.WOOD, { aoBottom: 0.6 });
  for (const x of [-w / 2, w / 2]) for (const z of [-d / 2, d / 2]) addBox(mb, [x, 0.2 + h / 2, z], [0.14, h, 0.14], trim, MAT.PLAIN);
  // doors: open, dark interior, white X braces
  addBox(mb, [0, 0.2 + 0.75, d / 2 + 0.01], [1.5, 1.5, 0.04], [0.1, 0.07, 0.05], MAT.PLAIN);
  for (const sd of [-1, 1]) {
    const hx = sd * 1.25;
    addBox(mb, [hx, 0.95, d / 2 + 0.35], [0.06, 1.5, 0.7], red, MAT.WOOD, {});
    addBox(mb, [hx + sd * 0.04, 0.95, d / 2 + 0.35], [0.02, 1.5, 0.08], trim, MAT.PLAIN);
  }
  addBox(mb, [0, 0.2 + 1.55, d / 2 + 0.03], [1.7, 0.1, 0.06], trim, MAT.PLAIN);
  // gambrel-ish roof: two slopes per side
  const top = 0.2 + h, ridge = top + 1.3;
  for (const sd of [-1, 1]) {
    const z0 = sd * (d / 2 + 0.3), zm = sd * (d / 2 - 0.35), y0 = top - 0.15, ym = top + 0.8;
    mb.quad([-w / 2 - 0.25, y0, z0], [w / 2 + 0.25, y0, z0], [w / 2 + 0.25, ym, zm], [-w / 2 - 0.25, ym, zm], [0.5, 0.36, 0.3], MAT.ROOF, sd > 0 ? {} : { n: v3.norm([0, 0.6, -0.8]) });
    mb.quad([-w / 2 - 0.25, ym, zm], [w / 2 + 0.25, ym, zm], [w / 2 + 0.25, ridge, 0], [-w / 2 - 0.25, ridge, 0], [0.55, 0.4, 0.32], MAT.ROOF, sd > 0 ? {} : { n: v3.norm([0, 0.9, -0.4]) });
  }
  for (const x of [-w / 2, w / 2]) {
    mb.tri([x, top, d / 2], [x, top + 0.8, d / 2 - 0.35], [x, top, -d / 2], red, MAT.WOOD, { n: [Math.sign(x), 0, 0] });
    mb.tri([x, top + 0.8, d / 2 - 0.35], [x, ridge, 0], [x, top + 0.8, -d / 2 + 0.35], red, MAT.WOOD, { n: [Math.sign(x), 0, 0] });
    mb.tri([x, top, -d / 2], [x, top + 0.8, d / 2 - 0.35], [x, top + 0.8, -d / 2 + 0.35], red, MAT.WOOD, { n: [Math.sign(x), 0, 0] });
  }
  // hay-loft door and hoist beam
  addBox(mb, [0, top + 0.55, d / 2 - 0.1], [0.7, 0.6, 0.05], [0.1, 0.07, 0.05], MAT.PLAIN);
  addBox(mb, [0, ridge - 0.15, d / 2 + 0.2], [0.14, 0.14, 1.0], PAL.woodDark, MAT.WOOD);
  addTube(mb, [0, ridge - 0.2, d / 2 + 0.6], [0, top + 0.2, d / 2 + 0.6], 0.012, 0.012, 3, [0.8, 0.75, 0.6], MAT.PLAIN);
  // lean-to extensions with each storehouse upgrade
  for (let i = 0; i < ext; i++) {
    const x = (i % 2 === 0 ? 1 : -1) * (w / 2 + 0.75 + Math.floor(i / 2) * 1.4);
    addBox(mb, [x, 0.65, -0.2], [1.3, 1.3, 2.2], vary([0.55, 0.4, 0.28], rand, 0.06), MAT.WOOD, { aoBottom: 0.6 });
    mb.quad([x - 0.75, 1.3, 0.95], [x + 0.75, 1.3, 0.95], [x + 0.75, 1.75, -1.35], [x - 0.75, 1.75, -1.35], [0.36, 0.32, 0.3], MAT.ROOF);
  }
  return { mb, lantern: [1.0, 1.75, d / 2 + 0.2], door: [0, 0, d / 2 + 0.6] };
}

export function wheelbarrow(rand) {
  const mb = new MeshBuilder();
  addBox(mb, [0, 0.42, 0.1], [0.55, 0.28, 0.7], PAL.wood, MAT.PLAIN, { bevel: 0.03 });
  addTube(mb, [-0.06, 0.18, 0.6], [0.06, 0.18, 0.6], 0.18, 0.18, 10, PAL.woodDark, MAT.PLAIN);
  for (const x of [-0.22, 0.22]) addTube(mb, [x, 0.4, -0.25], [x, 0.55, -0.75], 0.03, 0.03, 4, PAL.woodDark, MAT.PLAIN);
  for (let i = 0; i < 3; i++) addBox(mb, [0, 0.62 + i * 0.03, 0.1 + (i - 1) * 0.12], [0.5, 0.05, 0.14], PLANK, MAT.PLAIN, { ry: (i - 1) * 0.05 });
  return mb;
}

// Windmill tower (static); blades are separate. Returns hub position.
export function windmillTower(rand) {
  const mb = new MeshBuilder();
  addTube(mb, [0, 0, 0], [0, 3.4, 0], 1.05, 0.72, 8, [0.92, 0.88, 0.78], MAT.PLASTER, { aoA: 0.6, caps: false, smooth: false });
  addTube(mb, [0, 3.3, 0], [0, 4.4, 0], 0.95, 0.05, 8, [0.42, 0.3, 0.26], MAT.ROOF, { smooth: false });
  addBox(mb, [0, 0.5, 1.0], [0.6, 1.0, 0.1], [0.42, 0.26, 0.16], MAT.WOOD);
  addBox(mb, [0, 2.2, 0.86], [0.4, 0.4, 0.06], [1, 0.76, 0.42], MAT.WINDOW);
  addTube(mb, [0, 3.6, 0.6], [0, 3.6, 1.15], 0.1, 0.1, 6, PAL.woodDark, MAT.PLAIN);
  return { mb, hub: [0, 3.6, 1.18] };
}

// Four sails around the hub, rotating about local z.
export function windmillSails(rand) {
  const mb = new MeshBuilder();
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * TAU;
    const dir = [Math.cos(a), Math.sin(a), 0], side = [-Math.sin(a), Math.cos(a), 0];
    addTube(mb, [0, 0, 0], v3.scale(dir, 2.4), 0.05, 0.04, 4, PAL.woodDark, MAT.PLAIN, { caps: false });
    const p = (r, s) => v3.add(v3.scale(dir, r), v3.scale(side, s));
    mb.quad(p(0.5, 0.05), p(2.35, 0.05), p(2.35, 0.55), p(0.5, 0.45), [0.95, 0.92, 0.84], MAT.CLOTH, { n: [0, 0, 1] });
    mb.quad(p(0.5, 0.45), p(2.35, 0.55), p(2.35, 0.05), p(0.5, 0.05), [0.95, 0.92, 0.84], MAT.CLOTH, { n: [0, 0, -1] });
  }
  addBlob(mb, rand, [0, 0, 0.05], 0.18, PAL.woodDark, MAT.PLAIN, { subdiv: 1, jitter: 0 });
  return mb;
}

// Lighthouse: striped tower on a rock, lantern room on top.
export function lighthouse(rand) {
  const mb = new MeshBuilder();
  addBlob(mb, rand, [0, -0.2, 0], 1.6, PAL.stone, MAT.STONE, { subdiv: 1, squash: 0.45, flatBottom: true, normalMode: 'flat', jitter: 0.2 });
  const H = 5.2, n = 6;
  for (let i = 0; i < n; i++) {
    const y0 = 0.3 + (i / n) * H, y1 = 0.3 + ((i + 1) / n) * H;
    const r0 = 1.0 - (i / n) * 0.35, r1 = 1.0 - ((i + 1) / n) * 0.35;
    addTube(mb, [0, y0, 0], [0, y1, 0], r0, r1, 10, i % 2 ? [0.78, 0.25, 0.2] : [0.95, 0.93, 0.88], MAT.PLASTER, { caps: false });
  }
  const top = 0.3 + H;
  addTube(mb, [0, top, 0], [0, top + 0.12, 0], 0.9, 0.9, 10, [0.25, 0.25, 0.28], MAT.PLAIN);
  addTube(mb, [0, top + 0.12, 0], [0, top + 0.9, 0], 0.5, 0.5, 8, [1, 0.85, 0.5], MAT.GLOW, { caps: false });
  addTube(mb, [0, top + 0.9, 0], [0, top + 1.5, 0], 0.62, 0.05, 8, [0.78, 0.25, 0.2], MAT.ROOF, { smooth: false });
  addBox(mb, [0, 0.75, 0.86], [0.5, 0.9, 0.12], [0.42, 0.26, 0.16], MAT.WOOD);
  return { mb, lamp: [0, top + 0.5, 0] };
}

// Raid monster: a spiky shore crab with glowing eyes.
export function crab(rand, shell = [0.42, 0.26, 0.56]) {
  const mb = new MeshBuilder();
  addBlob(mb, rand, [0, 0.32, 0], 0.42, shell, MAT.PLAIN, { subdiv: 1, squash: 0.55, jitter: 0.1, sx: 1.25, colVar: 0.08 });
  for (let i = 0; i < 5; i++) {
    const a = -0.9 + i * 0.45;
    addTube(mb, [Math.sin(a) * 0.3, 0.5, Math.cos(a) * 0.1 - 0.1], [Math.sin(a) * 0.36, 0.72, Math.cos(a) * 0.1 - 0.18], 0.06, 0.0, 4, shell.map((c) => c * 0.75), MAT.PLAIN);
  }
  for (const sd of [-1, 1]) {
    addTube(mb, [sd * 0.12, 0.45, 0.25], [sd * 0.16, 0.7, 0.3], 0.025, 0.02, 4, shell, MAT.PLAIN);
    addBlob(mb, rand, [sd * 0.16, 0.73, 0.3], 0.06, [1.0, 0.85, 0.3], MAT.GLOW, { subdiv: 0, jitter: 0 });
    addTube(mb, [sd * 0.4, 0.3, 0.15], [sd * 0.62, 0.38, 0.42], 0.06, 0.05, 5, shell, MAT.PLAIN);
    addBlob(mb, rand, [sd * 0.66, 0.42, 0.52], 0.15, shell.map((c) => c * 1.15), MAT.PLAIN, { subdiv: 1, squash: 0.7, jitter: 0.05 });
    for (let k = 0; k < 3; k++) {
      const z = -0.15 + k * 0.17;
      addTube(mb, [sd * 0.4, 0.3, z], [sd * 0.62, 0.32, z - 0.05], 0.035, 0.03, 4, shell.map((c) => c * 0.8), MAT.PLAIN);
      addTube(mb, [sd * 0.62, 0.32, z - 0.05], [sd * 0.72, 0.0, z - 0.1], 0.03, 0.02, 4, shell.map((c) => c * 0.8), MAT.PLAIN);
    }
  }
  return mb;
}

// Small triangle pennant on a pole (mill roof, one per saw level).
export function pennant(mb, x, y, z, col) {
  addTube(mb, [x, y, z], [x, y + 0.9, z], 0.025, 0.02, 4, PAL.woodDark, MAT.PLAIN);
  mb.tri([x, y + 0.88, z], [x, y + 0.58, z], [x + 0.55, y + 0.73, z], col, MAT.CLOTH, { n: [0, 0, 1], sw: [0, 0, 0.8] });
  mb.tri([x, y + 0.58, z], [x, y + 0.88, z], [x + 0.55, y + 0.73, z], col, MAT.CLOTH, { n: [0, 0, -1], sw: [0, 0, 0.8] });
}

// Bunting strung between two points.
export function bunting(mb, a, b, sag = 0.5, cols = [[0.85, 0.3, 0.24], [0.95, 0.75, 0.25], [0.25, 0.6, 0.62], [0.95, 0.93, 0.86]]) {
  const n = 12;
  const at = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - Math.sin(Math.PI * t) * sag, a[2] + (b[2] - a[2]) * t];
  for (let i = 0; i < n; i++) {
    const p0 = at(i / n), p1 = at((i + 1) / n);
    addTube(mb, p0, p1, 0.01, 0.01, 3, [0.3, 0.25, 0.2], MAT.PLAIN, { caps: false });
    const m = at((i + 0.5) / n), c = cols[i % cols.length];
    const l = v3.scale(v3.sub(p1, p0), 0.35);
    mb.tri(v3.sub(m, l), v3.add(m, l), [m[0], m[1] - 0.28, m[2]], c, MAT.CLOTH, { sw: [0.3, 0.3, 0.8] });
  }
}

// ---------------------------------------------------------------- split logs (the currency)
const BARK = [0.46, 0.31, 0.2], SPLIT = [0.9, 0.74, 0.5];
// Half a log along local x: bark on the round side, pale split face and pale ends.
export function halfLog(mb, cx, cy, cz, ry, len = 1.0, r = 0.12, up = true, bark = BARK, split = SPLIT) {
  const c = Math.cos(ry), s = Math.sin(ry);
  const P = (x, y, z) => [cx + c * x + s * z, cy + y, cz - s * x + c * z];
  const N = (x, y, z) => [c * x + s * z, y, -s * x + c * z];
  const seg = 5, sg = up ? 1 : -1;
  for (let i = 0; i < seg; i++) {
    const a0 = (i / seg) * Math.PI, a1 = ((i + 1) / seg) * Math.PI;
    const y0 = Math.sin(a0) * r * sg, z0 = Math.cos(a0) * r, y1 = Math.sin(a1) * r * sg, z1 = Math.cos(a1) * r;
    const n = N(0, Math.sin((a0 + a1) / 2) * sg, Math.cos((a0 + a1) / 2));
    mb.quad(P(-len / 2, y0, z0), P(len / 2, y0, z0), P(len / 2, y1, z1), P(-len / 2, y1, z1), bark, MAT.BARK, { n, ao: [0.8, 0.8, 1, 1] });
    for (const ex of [-len / 2, len / 2]) mb.tri(P(ex, 0, 0), P(ex, y0, z0), P(ex, y1, z1), split, MAT.PLAIN, { n: N(Math.sign(ex), 0, 0) });
  }
  mb.quad(P(-len / 2, 0, -r), P(len / 2, 0, -r), P(len / 2, 0, r), P(-len / 2, 0, r), split, MAT.PLAIN, { n: N(0, -sg, 0) });
}

// One layer of a cord stack: four split halves, crossing direction each layer.
export function splitLogLayer(mb, rand, x, y, z, ry, layer) {
  const along = layer % 2 === 0;
  for (let i = 0; i < 4; i++) {
    const off = (i - 1.5) * 0.26;
    const lx = along ? 0 : off, lz = along ? off : 0;
    const c = Math.cos(ry), s = Math.sin(ry);
    const t = 0.88 + rand() * 0.24;
    halfLog(mb, x + c * lx + s * lz, y + 0.01, z - s * lx + c * lz, ry + (along ? 0 : Math.PI / 2), 1.0, 0.12, (i + layer) % 2 === 0, BARK.map((v) => v * t), SPLIT.map((v) => v * (0.94 + rand() * 0.1)));
  }
}

export function halfLogMesh() {
  const mb = new MeshBuilder();
  halfLog(mb, 0, 0, 0, 0, 0.5, 0.12, true);
  return mb;
}
export function roundLog(rand, h = 0.42, r = 0.17) {
  const mb = new MeshBuilder();
  addTube(mb, [0, 0, 0], [0, h, 0], r, r * 0.97, 9, BARK, MAT.BARK, { caps: false });
  addTube(mb, [0, h, 0], [0, h + 0.001, 0], r * 0.97, r * 0.9, 9, SPLIT, MAT.PLAIN);
  return mb;
}
// Axe, pivoting at the woodcutter's shoulder (origin); the handle points along +y.
export function axe() {
  const mb = new MeshBuilder();
  addTube(mb, [0, 0, 0], [0, 0.85, 0], 0.025, 0.022, 5, PAL.wood, MAT.PLAIN);
  addBox(mb, [0, 0.82, 0.08], [0.04, 0.14, 0.2], [0.65, 0.68, 0.72], MAT.PLAIN);
  return mb;
}
