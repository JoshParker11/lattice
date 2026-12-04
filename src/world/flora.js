// Flora, fauna and landmarks for the grown island: tree species for lesson orchards, coconut
// palms, banana, bamboo, coffee, rice paddies, lotus ponds, Indian village houses, a gopuram
// temple, a stepwell, a shrine, small life (rangoli, washing lines, haystacks, carts, pots) and
// low-poly animals. Local space, y = 0 is the ground.

import { MeshBuilder, MAT, addBox, addTube, addBlob, vary, mix3, rotY } from '../engine/meshBuilder.js';
import { v3 } from '../engine/math.js';
import { PAL, stageTree, grassClump } from './props.js';

const TAU = Math.PI * 2;

// ---------------------------------------------------------------- lesson tree species
const aerialRoots = (mb, rand, { stage, H, CR, cc }) => {
  if (stage < 8) return;
  const n = 4 + stage;
  for (let i = 0; i < n; i++) {
    const a = rand() * TAU, r = CR * (0.5 + rand() * 0.5);
    const x = cc[0] + Math.cos(a) * r, z = cc[2] + Math.sin(a) * r;
    addTube(mb, [x, cc[1] - CR * 0.3, z], [x * 1.05, -0.02, z * 1.05], 0.018, 0.03, 4, PAL.bark, MAT.BARK);
  }
};
export const SPECIES = {
  mango:     { name: 'Mango', leaf: [0.17, 0.4, 0.19], w: 1.15, h: 1.0, squash: 0.9, fruit: [0.98, 0.72, 0.18], blossom: [0.96, 0.9, 0.62], fruitSize: 1.2 },
  neem:      { name: 'Neem', leaf: [0.4, 0.64, 0.28], w: 0.95, h: 1.15, squash: 0.8, fruit: [0.85, 0.82, 0.32], blossom: [1, 1, 0.9] },
  banyan:    { name: 'Banyan', leaf: [0.22, 0.46, 0.2], w: 1.4, h: 0.95, squash: 0.62, fruit: [0.8, 0.22, 0.2], blossom: [0.9, 0.95, 0.7], extra: aerialRoots },
  tamarind:  { name: 'Tamarind', leaf: [0.32, 0.55, 0.25], w: 1.3, h: 1.0, squash: 0.68, fruit: [0.48, 0.32, 0.18], blossom: [1, 0.86, 0.5] },
  jackfruit: { name: 'Jackfruit', leaf: [0.19, 0.43, 0.21], w: 1.0, h: 1.12, squash: 0.95, fruit: [0.55, 0.66, 0.25], blossom: [0.9, 0.95, 0.75], fruitSize: 1.6 },
  palm:      { name: 'Coconut palm' },
};
export const SPECIES_IDS = Object.keys(SPECIES);

export function speciesTree(species, stage, rand, withered = false) {
  if (species === 'palm' && stage >= 5) return palmStage(stage, rand, withered);
  return stageTree(stage, rand, withered, SPECIES[species] || {});
}

// A coconut palm for the later growth stages (same anchors as stageTree).
function palmStage(stage, rand, withered) {
  const k = 0.55 + (stage - 5) * 0.06;
  const p = coconutPalm(rand, k * 1.6, withered, stage >= 9);
  const lights = [];
  if (stage >= 12) {
    addBox(p.mb, [0.35, p.height * 0.55, 0], [0.12, 0.16, 0.12], PAL.lamp, MAT.GLOW);
    lights.push({ pos: [0.35, p.height * 0.55, 0], color: [1, 0.72, 0.38], intensity: 1.2, radius: 2.4, kind: 'lantern' });
  }
  if (stage === 13) lights.push({ pos: [0, p.height, 0], color: [0.6, 1.0, 0.7], intensity: 1.2, radius: 4, kind: 'elder' });
  addBlob(p.mb, rand, [0, 0, 0], 0.45, [0.4, 0.62, 0.3], MAT.GRASS, { subdiv: 1, squash: 0.08, flatBottom: true });
  return { mb: p.mb, lights, height: p.height };
}

// Cheap stand-ins for far-away chunks.
export function liteTree(species, stage, withered) {
  const mb = new MeshBuilder();
  const rand = () => 0.5;
  const sp = SPECIES[species] || {};
  const leaf = withered ? [0.6, 0.5, 0.28] : sp.leaf || [0.3, 0.54, 0.24];
  if (stage < 4) { addBlob(mb, rand, [0, 0, 0], 0.3, [0.4, 0.3, 0.2], MAT.DIRT, { subdiv: 0, squash: 0.3 }); return { mb, height: 0.4 }; }
  const H = 0.6 + Math.min(stage, 12) * 0.16, CR = 0.35 + Math.min(stage, 12) * 0.05;
  addTube(mb, [0, 0, 0], [0, H, 0], 0.08, 0.05, 4, PAL.bark, MAT.BARK, { caps: false });
  if (species === 'palm') addBlob(mb, rand, [0, H * 1.4, 0], CR * 1.2, leaf, MAT.LEAF, { subdiv: 0, squash: 0.35, jitter: 0 });
  else addBlob(mb, rand, [0, H + CR * 0.6, 0], CR * (sp.w || 1), leaf, MAT.LEAF, { subdiv: 0, squash: sp.squash || 0.9, jitter: 0 });
  return { mb, height: H + CR };
}

// ---------------------------------------------------------------- plants
export function coconutPalm(rand, s = 1, withered = false, nuts = true) {
  const mb = new MeshBuilder();
  const H = 3.2 * s, lean = (rand() - 0.5) * 0.9 * s;
  const seg = 6;
  let prev = [0, 0, 0];
  for (let i = 1; i <= seg; i++) {
    const t = i / seg;
    const p = [lean * t * t, H * t, lean * 0.3 * t * t];
    addTube(mb, prev, p, 0.13 * s * (1 - t * 0.35), 0.12 * s * (1 - t * 0.35), 6, i % 2 ? [0.55, 0.43, 0.32] : [0.48, 0.37, 0.27], MAT.BARK, { caps: false, swayB: t * 0.3 });
    prev = p;
  }
  const top = prev;
  const leaf = withered ? [0.6, 0.52, 0.28] : [0.2, 0.42, 0.16];
  for (let k = 0; k < 9; k++) {
    const a = (k / 9) * TAU + rand() * 0.3, droop = 0.35 + rand() * 0.35;
    const L = (1.35 + rand() * 0.4) * s;
    const dir = [Math.cos(a), 0, Math.sin(a)], side = [-Math.sin(a), 0, Math.cos(a)];
    const pts = [0, 0.33, 0.66, 1].map((t) => v3.add(top, [dir[0] * L * t, Math.sin(t * Math.PI * 0.7) * 0.5 * s - t * t * droop * 2 * s, dir[2] * L * t]));
    for (let i = 0; i < 3; i++) {
      const w0 = 0.24 * s * (1 - i * 0.28), w1 = 0.24 * s * (1 - (i + 1) * 0.3);
      const a0 = pts[i], a1 = pts[i + 1];
      const sw = [0.5 + i * 0.3, 0.5 + i * 0.3, 0.8 + i * 0.3, 0.8 + i * 0.3];
      mb.quad(v3.add(a0, v3.scale(side, -w0)), v3.add(a0, v3.scale(side, w0)), v3.add(a1, v3.scale(side, w1)), v3.add(a1, v3.scale(side, -w1)), vary(leaf, rand, 0.08), MAT.LEAF, { n: v3.norm([dir[0] * 0.4, 1, dir[2] * 0.4]), sw });
    }
  }
  if (nuts) for (let k = 0; k < 4; k++) { const a = (k / 4) * TAU; addBlob(mb, rand, [top[0] + Math.cos(a) * 0.18 * s, top[1] - 0.15 * s, top[2] + Math.sin(a) * 0.18 * s], 0.1 * s, [0.42, 0.5, 0.2], MAT.PLAIN, { subdiv: 0 }); }
  return { mb, height: H + 0.4 * s };
}

export function banana(rand, s = 1) {
  const mb = new MeshBuilder();
  addTube(mb, [0, 0, 0], [0, 1.3 * s, 0], 0.09 * s, 0.07 * s, 6, [0.45, 0.58, 0.3], MAT.PLAIN, { caps: false });
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * TAU + rand(), L = (1.1 + rand() * 0.4) * s;
    const d = [Math.cos(a), 0, Math.sin(a)], sd = [-Math.sin(a), 0, Math.cos(a)];
    const b = [0, 1.25 * s, 0], m = v3.add(b, [d[0] * L * 0.5, 0.35 * s, d[2] * L * 0.5]), e = v3.add(b, [d[0] * L, -0.05 * s, d[2] * L]);
    const w = 0.26 * s;
    const col = vary([0.36, 0.62, 0.26], rand, 0.08);
    mb.quad(v3.add(b, v3.scale(sd, -0.04)), v3.add(b, v3.scale(sd, 0.04)), v3.add(m, v3.scale(sd, w)), v3.add(m, v3.scale(sd, -w)), col, MAT.LEAF, { n: [0, 1, 0], sw: [0.2, 0.2, 0.6, 0.6] });
    mb.quad(v3.add(m, v3.scale(sd, -w)), v3.add(m, v3.scale(sd, w)), e, e, col, MAT.LEAF, { n: [0, 1, 0], sw: [0.6, 0.6, 0.9, 0.9] });
  }
  return mb;
}

export function bamboo(rand, s = 1) {
  const mb = new MeshBuilder();
  const n = 6 + Math.floor(rand() * 5);
  for (let i = 0; i < n; i++) {
    const a = rand() * TAU, r = rand() * 0.35;
    const x = Math.cos(a) * r, z = Math.sin(a) * r, H = (2.6 + rand() * 1.6) * s, lx = (rand() - 0.5) * 0.6;
    const col = vary([0.5, 0.62, 0.3], rand, 0.1);
    for (let k = 0; k < 4; k++) {
      const t0 = k / 4, t1 = (k + 1) / 4;
      addTube(mb, [x + lx * t0 * t0, H * t0, z], [x + lx * t1 * t1, H * t1, z], 0.045 * s, 0.04 * s, 5, k % 2 ? col : col.map((c) => c * 0.9), MAT.PLAIN, { caps: false, swayA: t0 * 0.8, swayB: t1 * 0.8 });
    }
    for (let k = 0; k < 3; k++) addBlob(mb, rand, [x + lx, H * (0.75 + k * 0.1), z], 0.3 * s, [0.42, 0.62, 0.28], MAT.LEAF, { subdiv: 0, squash: 0.5, swayFn: () => 0.8 });
  }
  return mb;
}

export function coffeeRow(rand, len = 3) {
  const mb = new MeshBuilder();
  for (let x = -len / 2; x <= len / 2; x += 0.55) addBlob(mb, rand, [x, 0.32, 0], 0.32, vary([0.16, 0.36, 0.18], rand, 0.1), MAT.LEAF, { subdiv: 1, squash: 0.9, swayFn: () => 0.3 });
  for (let i = 0; i < 6; i++) addBlob(mb, rand, [(rand() - 0.5) * len, 0.35 + rand() * 0.2, (rand() - 0.5) * 0.4], 0.04, [0.75, 0.15, 0.15], MAT.PLAIN, { subdiv: 0 });
  return mb;
}

export function silverOak(rand) {
  const mb = new MeshBuilder();
  addTube(mb, [0, 0, 0], [0.05, 4.2, 0], 0.1, 0.05, 6, [0.55, 0.5, 0.45], MAT.BARK);
  for (let i = 0; i < 4; i++) addBlob(mb, rand, [(rand() - 0.5) * 0.4, 2.4 + i * 0.6, (rand() - 0.5) * 0.4], 0.55 - i * 0.08, [0.4, 0.55, 0.38], MAT.LEAF, { subdiv: 1, squash: 0.75, swayFn: (p) => p[1] / 6 });
  return mb;
}

export function teak(rand) {
  const mb = new MeshBuilder();
  const H = 2.8 + rand();
  addTube(mb, [0, 0, 0], [0.05, H, 0], 0.18, 0.1, 7, [0.5, 0.44, 0.38], MAT.BARK, { aoA: 0.5 });
  for (let i = 0; i < 5; i++) {
    const a = rand() * TAU, r = 0.6;
    addBlob(mb, rand, [Math.cos(a) * r, H + 0.3 + rand() * 0.8, Math.sin(a) * r], 0.7 + rand() * 0.2, vary([0.32, 0.5, 0.2], rand, 0.1), MAT.LEAF, { subdiv: 1, squash: 0.7, normalCenter: [0, H, 0], swayFn: () => 0.4 });
  }
  return mb;
}

// Rice paddy plot: a flooded terrace with rows of rice and a mud bund around it.
export function paddyPlot(rand, w = 2.8, d = 2.2, ripe = false) {
  const mb = new MeshBuilder();
  addBox(mb, [0, 0.02, 0], [w + 0.3, 0.08, d + 0.3], [0.5, 0.42, 0.3], MAT.DIRT);
  addBox(mb, [0, 0.07, 0], [w, 0.02, d], [0.3, 0.55, 0.52], MAT.WATER);
  const col = ripe ? [0.86, 0.78, 0.36] : [0.48, 0.78, 0.28];
  for (let x = -w / 2 + 0.2; x < w / 2; x += 0.3)
    for (let z = -d / 2 + 0.2; z < d / 2; z += 0.28) {
      const h = 0.22 + rand() * 0.1;
      const c = vary(col, rand, 0.08);
      mb.tri([x - 0.05, 0.08, z], [x + 0.05, 0.08, z], [x + (rand() - 0.5) * 0.08, 0.08 + h, z], c, MAT.BLADE, { sw: [0, 0, 0.7] });
      mb.tri([x, 0.08, z - 0.05], [x, 0.08, z + 0.05], [x, 0.08 + h * 0.9, z + (rand() - 0.5) * 0.08], c, MAT.BLADE, { sw: [0, 0, 0.7] });
    }
  return mb;
}

export function lotusPond(rand, r = 1.6) {
  const mb = new MeshBuilder();
  const n = 14;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU, b = ((i + 1) / n) * TAU;
    const k0 = r * (0.9 + 0.15 * Math.sin(i * 1.7)), k1 = r * (0.9 + 0.15 * Math.sin((i + 1) * 1.7));
    mb.tri([0, 0.04, 0], [Math.cos(b) * k1, 0.04, Math.sin(b) * k1], [Math.cos(a) * k0, 0.04, Math.sin(a) * k0], [0.22, 0.5, 0.5], MAT.WATER, { n: [0, 1, 0] });
    addBox(mb, [Math.cos(a) * (k0 + 0.1), 0.05, Math.sin(a) * (k0 + 0.1)], [0.35, 0.12, 0.25], vary([0.55, 0.55, 0.5], rand, 0.1), MAT.STONE, { ry: -a });
  }
  for (let i = 0; i < 9; i++) {
    const a = rand() * TAU, d = rand() * r * 0.75, x = Math.cos(a) * d, z = Math.sin(a) * d;
    addTube(mb, [x, 0.06, z], [x, 0.065, z], 0.22, 0.22, 8, [0.28, 0.55, 0.25], MAT.LEAF);
    if (i % 2 === 0) {
      for (let p = 0; p < 5; p++) { const pa = (p / 5) * TAU; addBlob(mb, rand, [x + Math.cos(pa) * 0.06, 0.16, z + Math.sin(pa) * 0.06], 0.06, [0.98, 0.62, 0.75], MAT.PLAIN, { subdiv: 0, squash: 1.3 }); }
      addBlob(mb, rand, [x, 0.2, z], 0.04, [1, 0.85, 0.3], MAT.PLAIN, { subdiv: 0 });
    }
  }
  for (let i = 0; i < 6; i++) { const a = rand() * TAU; mb.append(grassClump(rand, [0.4, 0.6, 0.3], 1.1), (p) => [p[0] + Math.cos(a) * (r + 0.3), p[1], p[2] + Math.sin(a) * (r + 0.3)]); }
  return mb;
}

// ---------------------------------------------------------------- buildings
const WALL = [[0.96, 0.93, 0.86], [0.92, 0.82, 0.66], [0.86, 0.9, 0.95], [0.97, 0.88, 0.8]];
const TRIM = [[0.18, 0.45, 0.6], [0.75, 0.3, 0.2], [0.25, 0.55, 0.4], [0.85, 0.6, 0.2], [0.5, 0.3, 0.55]];
// South Indian village house: whitewashed walls, terracotta roof, a pillared front veranda.
export function villageHouse(rand, variant = 0) {
  const mb = new MeshBuilder();
  const w = 2.4 + rand() * 0.6, d = 2.0 + rand() * 0.4, h = 1.35;
  const v = ((variant % 12) + 12) % 12;
  const wall = WALL[v % WALL.length], trim = TRIM[Math.floor(rand() * TRIM.length)];
  addBox(mb, [0, 0.12, 0], [w + 0.3, 0.24, d + 0.9], [0.62, 0.58, 0.52], MAT.STONE, { bevel: 0.04, aoBottom: 0.5 });
  addBox(mb, [0, 0.24 + h / 2, -0.2], [w, h, d], wall, MAT.PLASTER, { aoBottom: 0.65 });
  addBox(mb, [0, 0.3, -0.2], [w + 0.02, 0.18, d + 0.02], trim, MAT.PLAIN);
  addBox(mb, [0.3, 0.24 + 0.55, d / 2 - 0.18], [0.5, 1.1, 0.05], trim.map((c) => c * 0.8), MAT.WOOD);
  for (const x of [-w / 2 + 0.45, w / 2 - 0.5]) addBox(mb, [x, 0.24 + 0.8, d / 2 - 0.18], [0.36, 0.36, 0.04], [1, 0.76, 0.42], MAT.WINDOW);
  const flat = v % 3 === 2;
  if (flat) {
    addBox(mb, [0, 0.24 + h + 0.06, -0.2], [w + 0.1, 0.12, d + 0.1], wall.map((c) => c * 0.95), MAT.PLASTER);
    addBox(mb, [0, 0.24 + h + 0.25, -0.2 - d / 2], [w + 0.1, 0.3, 0.08], trim, MAT.PLASTER);
    addBox(mb, [0, 0.24 + h + 0.25, -0.2 + d / 2], [w + 0.1, 0.3, 0.08], trim, MAT.PLASTER);
  } else {
    const top = 0.24 + h, ridge = top + 0.95, roof = vary([0.78, 0.4, 0.25], rand, 0.06);
    for (const sd of [-1, 1]) mb.quad([-w / 2 - 0.25, top - 0.1, -0.2 + sd * (d / 2 + 0.35)], [w / 2 + 0.25, top - 0.1, -0.2 + sd * (d / 2 + 0.35)], [w / 2 + 0.25, ridge, -0.2], [-w / 2 - 0.25, ridge, -0.2], roof, MAT.ROOF, sd > 0 ? {} : { n: v3.norm([0, 0.7, -0.7]) });
    for (const x of [-w / 2, w / 2]) mb.tri([x, top, -0.2 + d / 2], [x, ridge - 0.05, -0.2], [x, top, -0.2 - d / 2], wall, MAT.PLASTER, { n: [Math.sign(x), 0, 0] });
  }
  // Veranda: a lean-to on wooden pillars.
  for (const x of [-w / 2 + 0.15, 0, w / 2 - 0.15]) addBox(mb, [x, 0.24 + 0.55, d / 2 + 0.25], [0.1, 1.1, 0.1], PAL.woodDark, MAT.WOOD);
  mb.quad([-w / 2 - 0.1, 0.24 + 1.12, d / 2 + 0.45], [w / 2 + 0.1, 0.24 + 1.12, d / 2 + 0.45], [w / 2 + 0.1, 0.24 + 1.3, d / 2 - 0.2], [-w / 2 - 0.1, 0.24 + 1.3, d / 2 - 0.2], [0.72, 0.38, 0.24], MAT.ROOF, { n: v3.norm([0, 1, 0.3]) });
  rangoli(mb, rand, 0.3, 0.25, d / 2 + 0.9, 0.4);
  return { mb, window: [0, 0.24 + 0.9, d / 2 + 0.5], door: [0.3, 0, d / 2 + 0.6], chimney: flat ? null : [w * 0.3, 0.24 + h + 0.7, -0.2] };
}

// Gopuram temple: a stepped, colourful gateway tower over a small courtyard.
export function temple(rand) {
  const mb = new MeshBuilder();
  addBox(mb, [0, 0.15, 0], [3.4, 0.3, 3.4], [0.72, 0.68, 0.6], MAT.STONE, { bevel: 0.05 });
  addBox(mb, [0, 0.9, -0.6], [1.6, 1.2, 1.4], [0.93, 0.88, 0.78], MAT.PLASTER);
  const cols = [[0.85, 0.45, 0.3], [0.95, 0.75, 0.35], [0.4, 0.62, 0.7], [0.75, 0.4, 0.55], [0.55, 0.72, 0.4]];
  for (let i = 0; i < 6; i++) {
    const s = 1.5 - i * 0.2, y = 1.5 + i * 0.42;
    addBox(mb, [0, y + 0.21, -0.6], [s, 0.42, s * 0.8], cols[i % cols.length], MAT.PLASTER, { bevel: 0.05 });
    for (const x of [-s / 2, s / 2]) addBlob(mb, rand, [x, y + 0.45, -0.6], 0.07, [0.95, 0.8, 0.3], MAT.PLAIN, { subdiv: 0 });
  }
  addBox(mb, [0, 4.25, -0.6], [0.5, 0.2, 0.3], [0.95, 0.75, 0.3], MAT.GLOW);
  addBox(mb, [0, 0.75, 0.12], [0.6, 0.9, 0.05], [0.2, 0.12, 0.08], MAT.PLAIN);
  for (const x of [-1.4, 1.4]) for (const z of [0.6, 1.4]) addBox(mb, [x, 0.75, z], [0.18, 1.2, 0.18], [0.85, 0.8, 0.7], MAT.STONE);
  addBox(mb, [0, 1.4, 1.0], [3.2, 0.12, 1.2], [0.85, 0.8, 0.7], MAT.STONE);
  addTube(mb, [1.3, 0.3, 1.6], [1.3, 2.6, 1.6], 0.04, 0.04, 4, [0.8, 0.7, 0.3], MAT.PLAIN);
  mb.tri([1.3, 2.6, 1.6], [1.3, 2.3, 1.6], [1.75, 2.45, 1.6], [0.95, 0.5, 0.15], MAT.CLOTH, { n: [0, 0, 1], sw: [0, 0, 0.8] });
  rangoli(mb, rand, 0, 0.31, 1.9, 0.6);
  return { mb, lamp: [0, 4.3, -0.6], height: 4.4 };
}

// Stepwell: a square pit with stepped sides around green water.
export function stepwell(rand) {
  const mb = new MeshBuilder();
  const stone = [0.7, 0.62, 0.5];
  for (let i = 0; i < 5; i++) {
    const s = 3.0 - i * 0.45, y = -i * 0.18;
    for (const [x, z, sx, sz] of [[0, s / 2, s, 0.25], [0, -s / 2, s, 0.25], [s / 2, 0, 0.25, s], [-s / 2, 0, 0.25, s]]) addBox(mb, [x, y + 0.05, z], [sx, 0.18, sz], vary(stone, rand, 0.05), MAT.STONE);
  }
  addBox(mb, [0, -0.82, 0], [1.2, 0.02, 1.2], [0.2, 0.42, 0.36], MAT.WATER);
  for (const [x, z] of [[1.7, 1.7], [-1.7, 1.7], [1.7, -1.7], [-1.7, -1.7]]) { addBox(mb, [x, 0.5, z], [0.25, 1.0, 0.25], stone, MAT.STONE, { bevel: 0.04 }); addBlob(mb, rand, [x, 1.1, z], 0.18, [0.8, 0.72, 0.6], MAT.STONE, { subdiv: 0 }); }
  return mb;
}

export function shrine(rand) {
  const mb = new MeshBuilder();
  addBox(mb, [0, 0.12, 0], [1.6, 0.24, 1.6], [0.7, 0.66, 0.58], MAT.STONE, { bevel: 0.05 });
  for (const [x, z] of [[0.6, 0.6], [-0.6, 0.6], [0.6, -0.6], [-0.6, -0.6]]) addBox(mb, [x, 0.75, z], [0.14, 1.0, 0.14], [0.85, 0.78, 0.65], MAT.STONE);
  addBox(mb, [0, 1.3, 0], [1.6, 0.14, 1.6], [0.82, 0.74, 0.6], MAT.STONE);
  addBlob(mb, rand, [0, 1.55, 0], 0.55, [0.9, 0.72, 0.4], MAT.PLASTER, { subdiv: 1, squash: 0.8, jitter: 0, flatBottom: true });
  addBox(mb, [0, 0.45, 0], [0.4, 0.42, 0.4], [0.3, 0.3, 0.32], MAT.STONE);
  for (let i = 0; i < 6; i++) addBlob(mb, rand, [(rand() - 0.5) * 0.4, 0.68, (rand() - 0.5) * 0.4], 0.05, [1, 0.6, 0.15], MAT.PLAIN, { subdiv: 0 });
  addBox(mb, [0.3, 0.3, 0.3], [0.08, 0.1, 0.08], PAL.lamp, MAT.GLOW);
  return { mb, lamp: [0.3, 0.35, 0.3] };
}

// ---------------------------------------------------------------- small life
// Rangoli: a coloured flower pattern on the ground (drawn at y).
export function rangoli(mb, rand, x, y, z, r = 0.5) {
  const cols = [[0.95, 0.3, 0.35], [0.98, 0.75, 0.2], [0.3, 0.6, 0.85], [0.95, 0.95, 0.9], [0.5, 0.8, 0.35]];
  const c0 = cols[Math.floor(rand() * cols.length)], c1 = cols[Math.floor(rand() * cols.length)];
  const n = 8;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU, b = ((i + 0.5) / n) * TAU, c = ((i + 1) / n) * TAU;
    mb.tri([x, y + 0.012, z], [x + Math.cos(c) * r * 0.55, y + 0.012, z + Math.sin(c) * r * 0.55], [x + Math.cos(b) * r, y + 0.012, z + Math.sin(b) * r], i % 2 ? c0 : c1, MAT.PLAIN, { n: [0, 1, 0] });
    mb.tri([x, y + 0.012, z], [x + Math.cos(b) * r, y + 0.012, z + Math.sin(b) * r], [x + Math.cos(a) * r * 0.55, y + 0.012, z + Math.sin(a) * r * 0.55], i % 2 ? c1 : c0, MAT.PLAIN, { n: [0, 1, 0] });
  }
  addTube(mb, [x, y + 0.014, z], [x, y + 0.016, z], r * 0.22, r * 0.22, 8, [0.98, 0.98, 0.95], MAT.PLAIN);
}

export function clothesline(rand) {
  const mb = new MeshBuilder();
  for (const x of [-1, 1]) addTube(mb, [x, 0, 0], [x, 1.5, 0], 0.03, 0.03, 4, PAL.woodDark, MAT.WOOD);
  addTube(mb, [-1, 1.45, 0], [1, 1.45, 0], 0.008, 0.008, 3, [0.9, 0.9, 0.85], MAT.PLAIN, { caps: false });
  const cols = [[0.85, 0.2, 0.35], [0.98, 0.7, 0.15], [0.2, 0.55, 0.7], [0.95, 0.95, 0.9], [0.4, 0.7, 0.3]];
  for (let i = 0; i < 4; i++) {
    const x = -0.75 + i * 0.5, w = 0.2, h = 0.5 + rand() * 0.4;
    const c = cols[Math.floor(rand() * cols.length)];
    mb.quad([x - w, 1.45 - h, 0], [x + w, 1.45 - h, 0], [x + w, 1.45, 0], [x - w, 1.45, 0], c, MAT.CLOTH, { n: [0, 0, 1], sw: [0.7, 0.7, 0, 0] });
    mb.quad([x + w, 1.45 - h, 0], [x - w, 1.45 - h, 0], [x - w, 1.45, 0], [x + w, 1.45, 0], c, MAT.CLOTH, { n: [0, 0, -1], sw: [0.7, 0.7, 0, 0] });
  }
  return mb;
}

export function haystack(rand) {
  const mb = new MeshBuilder();
  addBlob(mb, rand, [0, 0.5, 0], 0.7, [0.86, 0.74, 0.4], MAT.GRASS, { subdiv: 1, squash: 1.15, flatBottom: true, jitter: 0.12 });
  addTube(mb, [0, 1.1, 0], [0, 1.55, 0], 0.04, 0.02, 4, PAL.woodDark, MAT.WOOD);
  return mb;
}

export function bullockCart(rand) {
  const mb = new MeshBuilder();
  addBox(mb, [0, 0.75, 0], [1.1, 0.1, 1.8], PAL.wood, MAT.WOOD, { bevel: 0.02 });
  for (const x of [-0.55, 0.55]) addBox(mb, [x, 0.95, 0], [0.06, 0.35, 1.8], PAL.woodDark, MAT.WOOD);
  for (const x of [-0.65, 0.65]) {
    addTube(mb, [x - 0.04, 0.5, -0.1], [x + 0.04, 0.5, -0.1], 0.5, 0.5, 12, PAL.woodDark, MAT.PLAIN);
    addTube(mb, [x - 0.05, 0.5, -0.1], [x + 0.05, 0.5, -0.1], 0.1, 0.1, 6, PAL.wood, MAT.PLAIN);
  }
  addTube(mb, [0, 0.72, 0.9], [0, 0.55, 2.2], 0.05, 0.05, 5, PAL.woodDark, MAT.WOOD);
  for (let i = 0; i < 5; i++) addBlob(mb, rand, [(rand() - 0.5) * 0.7, 0.95, (rand() - 0.5) * 1.3], 0.22, [0.88, 0.76, 0.42], MAT.GRASS, { subdiv: 0 });
  return mb;
}

export function waterPots(rand) {
  const mb = new MeshBuilder();
  for (let i = 0; i < 3; i++) {
    const x = (i - 1) * 0.32, z = (rand() - 0.5) * 0.2;
    addBlob(mb, rand, [x, 0.17, z], 0.17, [0.72, 0.38, 0.24], MAT.PLAIN, { subdiv: 1, jitter: 0, squash: 1.0 });
    addTube(mb, [x, 0.3, z], [x, 0.38, z], 0.07, 0.08, 7, [0.7, 0.36, 0.22], MAT.PLAIN);
  }
  return mb;
}

export function termiteMound(rand) {
  const mb = new MeshBuilder();
  addBlob(mb, rand, [0, 0.4, 0], 0.45, [0.72, 0.42, 0.26], MAT.DIRT, { subdiv: 1, squash: 1.6, flatBottom: true, jitter: 0.25, normalMode: 'flat' });
  addBlob(mb, rand, [0.2, 0.8, 0.05], 0.18, [0.7, 0.4, 0.25], MAT.DIRT, { subdiv: 0, squash: 2.2, normalMode: 'flat' });
  return mb;
}

export function scarecrow(rand) {
  const mb = new MeshBuilder();
  addTube(mb, [0, 0, 0], [0, 1.7, 0], 0.03, 0.03, 4, PAL.woodDark, MAT.WOOD);
  addTube(mb, [-0.5, 1.3, 0], [0.5, 1.3, 0], 0.025, 0.025, 4, PAL.woodDark, MAT.WOOD);
  addBox(mb, [0, 1.15, 0], [0.55, 0.45, 0.2], [0.75, 0.3, 0.25], MAT.CLOTH, { sway: 0.4 });
  addBlob(mb, rand, [0, 1.6, 0], 0.13, [0.9, 0.85, 0.75], MAT.PLAIN, { subdiv: 1 });
  addTube(mb, [0, 1.68, 0], [0, 1.82, 0], 0.22, 0.02, 8, [0.85, 0.75, 0.4], MAT.GRASS);
  return mb;
}

export function fishingRack(rand) {
  const mb = new MeshBuilder();
  for (const x of [-0.9, 0.9]) addTube(mb, [x, 0, 0], [x, 1.2, 0], 0.03, 0.03, 4, PAL.woodDark, MAT.WOOD);
  addTube(mb, [-0.9, 1.15, 0], [0.9, 1.15, 0], 0.02, 0.02, 4, PAL.woodDark, MAT.WOOD);
  mb.quad([-0.85, 0.35, 0.02], [0.85, 0.35, 0.02], [0.85, 1.15, 0.02], [-0.85, 1.15, 0.02], [0.55, 0.5, 0.42], MAT.CLOTH, { n: [0, 0, 1], sw: [0.5, 0.5, 0, 0] });
  return mb;
}

// ---------------------------------------------------------------- animals (instanced; face +z)
export function animalMesh(type) {
  const mb = new MeshBuilder();
  const r = () => 0.5;
  const leg = (x, z, h, col, rad = 0.035) => addTube(mb, [x, 0, z], [x, h, z], rad, rad, 4, col, MAT.PLAIN);
  if (type === 'cow') {
    const c = [0.93, 0.9, 0.84];
    addBlob(mb, r, [0, 0.78, 0], 0.42, c, MAT.PLAIN, { subdiv: 1, sx: 0.9, sz: 1.6, squash: 0.85, jitter: 0 });
    addBlob(mb, r, [0, 1.02, 0.25], 0.18, c, MAT.PLAIN, { subdiv: 1, jitter: 0 });
    addBlob(mb, r, [0, 0.9, 0.82], 0.17, c, MAT.PLAIN, { subdiv: 1, sz: 1.4, jitter: 0 });
    for (const sd of [-1, 1]) addTube(mb, [sd * 0.08, 1.02, 0.85], [sd * 0.2, 1.22, 0.8], 0.025, 0.01, 4, [0.4, 0.3, 0.2], MAT.PLAIN);
    for (const [x, z] of [[0.2, 0.45], [-0.2, 0.45], [0.2, -0.5], [-0.2, -0.5]]) leg(x, z, 0.62, c, 0.05);
    addTube(mb, [0, 0.8, -0.65], [0, 0.45, -0.75], 0.02, 0.02, 3, c, MAT.PLAIN);
  } else if (type === 'goat') {
    const c = [0.86, 0.82, 0.76], d = [0.4, 0.3, 0.24];
    addBlob(mb, r, [0, 0.5, 0], 0.24, c, MAT.PLAIN, { subdiv: 1, sz: 1.5, jitter: 0 });
    addBlob(mb, r, [0, 0.66, 0.38], 0.11, d, MAT.PLAIN, { subdiv: 1, sz: 1.4, jitter: 0 });
    for (const sd of [-1, 1]) addTube(mb, [sd * 0.04, 0.74, 0.36], [sd * 0.08, 0.86, 0.3], 0.015, 0.005, 3, [0.3, 0.25, 0.2], MAT.PLAIN);
    for (const [x, z] of [[0.1, 0.2], [-0.1, 0.2], [0.1, -0.2], [-0.1, -0.2]]) leg(x, z, 0.36, d, 0.025);
  } else if (type === 'chicken') {
    addBlob(mb, r, [0, 0.18, 0], 0.11, [0.85, 0.5, 0.25], MAT.PLAIN, { subdiv: 1, sz: 1.2, jitter: 0 });
    addBlob(mb, r, [0, 0.3, 0.09], 0.06, [0.85, 0.5, 0.25], MAT.PLAIN, { subdiv: 0, jitter: 0 });
    addBox(mb, [0, 0.36, 0.09], [0.02, 0.05, 0.06], [0.9, 0.15, 0.1], MAT.PLAIN);
    addTube(mb, [0, 0.22, -0.1], [0, 0.32, -0.16], 0.05, 0.01, 4, [0.3, 0.22, 0.15], MAT.PLAIN);
    leg(0.03, 0, 0.08, [0.9, 0.7, 0.2], 0.008); leg(-0.03, 0, 0.08, [0.9, 0.7, 0.2], 0.008);
  } else if (type === 'duck') {
    addBlob(mb, r, [0, 0.1, 0], 0.12, [0.95, 0.95, 0.92], MAT.PLAIN, { subdiv: 1, sz: 1.4, squash: 0.7, jitter: 0 });
    addBlob(mb, r, [0, 0.22, 0.13], 0.06, [0.95, 0.95, 0.92], MAT.PLAIN, { subdiv: 0, jitter: 0 });
    addBox(mb, [0, 0.21, 0.2], [0.04, 0.02, 0.06], [0.95, 0.6, 0.15], MAT.PLAIN);
  } else if (type === 'egret') {
    addBlob(mb, r, [0, 0.42, 0], 0.11, [0.98, 0.98, 0.96], MAT.PLAIN, { subdiv: 1, sz: 1.5, jitter: 0 });
    addTube(mb, [0, 0.46, 0.1], [0, 0.68, 0.16], 0.025, 0.02, 4, [0.98, 0.98, 0.96], MAT.PLAIN);
    addBox(mb, [0, 0.68, 0.24], [0.02, 0.02, 0.12], [0.95, 0.75, 0.2], MAT.PLAIN);
    leg(0.03, 0, 0.34, [0.25, 0.22, 0.2], 0.008); leg(-0.03, 0, 0.34, [0.25, 0.22, 0.2], 0.008);
  } else if (type === 'dog') {
    const c = [0.72, 0.52, 0.32];
    addBlob(mb, r, [0, 0.32, 0], 0.15, c, MAT.PLAIN, { subdiv: 1, sz: 1.6, jitter: 0 });
    addBlob(mb, r, [0, 0.44, 0.26], 0.09, c, MAT.PLAIN, { subdiv: 1, sz: 1.3, jitter: 0 });
    for (const sd of [-1, 1]) addTube(mb, [sd * 0.05, 0.5, 0.24], [sd * 0.07, 0.6, 0.22], 0.02, 0.005, 3, c, MAT.PLAIN);
    for (const [x, z] of [[0.06, 0.13], [-0.06, 0.13], [0.06, -0.13], [-0.06, -0.13]]) leg(x, z, 0.22, c, 0.02);
    addTube(mb, [0, 0.36, -0.22], [0, 0.48, -0.32], 0.02, 0.01, 3, c, MAT.PLAIN);
  }
  return mb;
}
export const ANIMALS = ['cow', 'goat', 'chicken', 'duck', 'egret', 'dog'];

// Woman in a sari (a second villager silhouette).
export function sariVillager(rand, sari) {
  const mb = new MeshBuilder();
  addTube(mb, [0, 0, 0], [0, 0.72, 0], 0.24, 0.13, 8, sari, MAT.CLOTH, { aoA: 0.5 });
  addTube(mb, [0.05, 0.4, 0.1], [-0.12, 0.75, 0.05], 0.06, 0.05, 5, sari.map((c) => c * 0.85), MAT.CLOTH);
  addBlob(mb, rand, [0, 0.88, 0], 0.16, [0.72, 0.5, 0.36], MAT.PLAIN, { subdiv: 1, jitter: 0 });
  addBlob(mb, rand, [0, 0.93, -0.05], 0.16, [0.12, 0.08, 0.06], MAT.PLAIN, { subdiv: 1, jitter: 0, squash: 0.75 });
  addBlob(mb, rand, [0, 0.9, -0.17], 0.07, [0.12, 0.08, 0.06], MAT.PLAIN, { subdiv: 0, jitter: 0 });
  return mb;
}
// A villager lying down (napping), pre-rotated so it can be instanced.
export function lyingVillager(base) {
  const mb = new MeshBuilder();
  mb.append(base, (p) => [p[0], p[2] + 0.18, -p[1]], (n) => [n[0], n[2], -n[1]]);
  return mb;
}

export { mix3, rotY };
