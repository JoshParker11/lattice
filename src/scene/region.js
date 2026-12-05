// One island on screen: its own canvas and WebGL context, world, tiles, life, camera, input,
// labels and pins. Only one region is alive at a time (two for a moment while sailing).
// dispose() stops the loop, removes listeners and DOM, and loses the WebGL context, which frees
// every GPU resource the region made in one go.
//
// Ported from the prototype's bootstrap (src/proto/main.js); the game rules are gone: the region
// only shows an island model (src/game/islands.ts) and reports taps.

import { createContext } from '../engine/gl.js';
import { Renderer } from '../engine/renderer.js';
import { WaterFx } from '../engine/waterFx.js';
import { Particles } from '../engine/particles.js';
import { MAX_LIGHTS } from '../engine/shaders.js';
import { v3, clamp, mat4 } from '../engine/math.js';
import { noise1 } from '../engine/noise.js';
import { Island } from '../world/island.js';
import { Ambient } from '../world/ambient.js';
import { Town } from '../world/town.js';
import { Life } from '../world/life.js';
import { Square } from '../world/statue.js';
import { topOf, dirVec } from '../world/worldmap.js';
import { computeEnvironment, WEATHER } from '../world/sky.js';
import { HEX_R, hexPos, pixelToHex } from '../world/hex.js';
import { islandWorld, layoutTiles } from './layout.js';

const FOV = (30 * Math.PI) / 180;
const TF = Math.tan(FOV / 2);
const LABELS = { market: 'Market', harbour: 'Harbour', millground: 'Lumber camp' };

/**
 * @param {{ host: HTMLElement, labels: HTMLElement, model: any, timber: number, quality: 'high'|'mobile',
 *           onTap: (t: { type: string, key?: string, kind?: string }) => void, onError?: (e: unknown) => void }} opts
 */
export function createRegion(opts) {
  const { host, labels: labelsEl, onTap } = opts;
  const t0 = performance.now();
  let model = opts.model;
  const canvas = document.createElement('canvas');
  canvas.className = 'isle-canvas';
  host.appendChild(canvas);
  const disposers = [];
  const on = (target, type, fn, o) => {
    target.addEventListener(type, fn, o);
    disposers.push(() => target.removeEventListener(type, fn, o));
  };
  const domEls = [];
  const mkEl = (tag, cls) => {
    const el = document.createElement(tag);
    el.className = cls;
    el.style.opacity = '0'; // hidden until the first frame places it
    labelsEl.appendChild(el);
    domEls.push(el);
    return el;
  };

  const ctx = createContext(canvas);
  const gl = ctx.gl;
  const renderer = new Renderer(ctx);
  renderer.setQuality(opts.quality);
  const world = islandWorld(model);
  const fx = new WaterFx(ctx, renderer.shaders, { rect: world.rect, res: opts.quality === 'mobile' ? 512 : 1024 });
  const particles = new Particles(gl);
  const island = new Island(gl, world);
  const ambient = new Ambient(gl);

  // ---------------------------------------------------------------- tiles
  const defs = layoutTiles(world, model);
  const worldRefs = { builds: { ...model.builds }, milestones: {} };
  const mill = world.starter.mill;
  const treeByKey = () => new Map(model.trees.map((t) => [t.key, t]));
  const treeDefs = (d, byKey = treeByKey()) =>
    (d.treeKeys || []).map((k) => { const t = byKey.get(k); return { key: k, species: t.species, stage: t.stage, withered: t.wilting }; });
  for (const d of defs) {
    const def = { ...d, world: worldRefs };
    if (d.kind === 'harbour') {
      const v = dirVec(d.dock);
      def.dockDir = [v[0], v[1]];
      const [mq, mr] = mill.saw.split(',').map(Number), m = hexPos(mq, mr), h = hexPos(d.q, d.r);
      const l = Math.hypot(m[0] - h[0], m[1] - h[1]) || 1;
      def.campDir = [(m[0] - h[0]) / l, (m[1] - h[1]) / l];
    }
    if (d.kind === 'orchard') def.trees = treeDefs(d);
    island.raise(def, { bulk: true });
  }
  island.finishBulk();
  const tileOf = (kind) => island.order.find((t) => t.kind === kind);
  const orchards = island.order.filter((t) => t.kind === 'orchard');

  const life = new Life(gl, island);
  const town = model.kind === 'lesson' ? new Town(gl, island, particles, fx, mill) : null;
  if (town) { town.setWood(opts.timber); town.shown = town.target; town.rebuildYard(); }
  let square = null;
  if (model.kind === 'home') {
    const c = island.get(world.starter.anchor.q, world.starter.anchor.r);
    square = new Square(gl, [c.x, c.top, c.z], c.top);
  }
  // The statue has ten tiers of 1,000 words; the totem's tiers are front-loaded (25, 50, 100…),
  // so the statue is drawn for the tier reached rather than the raw count.
  const statueWords = () => model.tier * 1000;

  const water = (() => {
    const S = 1200;
    const data = new Float32Array([-S, 0, -S, S, 0, -S, S, 0, S, -S, 0, -S, S, 0, S, -S, 0, S]);
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
    return { vao, count: 6 };
  })();

  // ---------------------------------------------------------------- camera
  const home = () => island.center();
  const cam = { target: home(), dist: 60, yaw: Math.PI / 4, pitch: 0.93, distGoal: null, fly: null, shift: [0, 0], shiftGoal: [0, 0], pitchGoal: null };
  // Lens shift: with the panel open, the island is framed in the space left beside it (desktop)
  // or above it (phone), without moving the camera.
  let panelOpen = false;
  function frameForPanel() {
    if (!panelOpen) { cam.shiftGoal = [0, 0]; return; }
    if (innerWidth > innerHeight) {
      const pw = Math.min(440, innerWidth * 0.46) + 24;
      cam.shiftGoal = [((innerWidth - pw) / 2 - innerWidth / 2) / (innerWidth / 2), 0];
    } else {
      const cy = (innerHeight * 0.36) / 2 + 24;
      cam.shiftGoal = [0, -(cy - innerHeight / 2) / (innerHeight / 2)];
    }
  }
  const fitDist = (radius) => ((radius * innerHeight) / (TF * Math.min(innerWidth, innerHeight - 70))) * 1.05;
  // Portrait screens are narrow: leave more room at the sides.
  const overviewDist = () => fitDist(island.radius() + 1.5) * (innerWidth < innerHeight ? 1.08 : 1);
  cam.dist = overviewDist() * 1.35;
  cam.distGoal = overviewDist();

  function camera() {
    const cp = Math.cos(cam.pitch);
    const off = [Math.sin(cam.yaw) * cp, Math.sin(cam.pitch), Math.cos(cam.yaw) * cp];
    const pos = v3.add(cam.target, v3.scale(off, cam.dist));
    const view = mat4.lookAt(pos, cam.target, [0, 1, 0]);
    const near = Math.max(0.5, cam.dist * 0.2), far = cam.dist * 3 + 400;
    const proj = mat4.perspective(FOV, canvas.width / canvas.height, near, far);
    proj[8] = -cam.shift[0];
    proj[9] = -cam.shift[1];
    return { pos, view, proj, viewProj: mat4.multiply(proj, view), near, far, right: [view[0], view[4], view[8]], up: [view[1], view[5], view[9]] };
  }
  const flyTo = (target, dist) => { cam.fly = { from: cam.target.slice(), to: target, t: 0 }; cam.distGoal = dist; };

  // The page can load with no size at all (a hidden or background tab): render targets are only
  // made once the window has a real size, and the frame loop re-checks it every frame.
  let sized = false;
  function resize() {
    if (innerWidth < 2 || innerHeight < 2) return;
    const q = renderer.q;
    const dpr = Math.min(devicePixelRatio || 1, q.maxDpr) * q.scale;
    canvas.width = Math.floor(innerWidth * dpr);
    canvas.height = Math.floor(innerHeight * dpr);
    renderer.resize(canvas.width, canvas.height);
    sized = true;
  }
  const wantSize = () => {
    const q = renderer.q;
    const dpr = Math.min(devicePixelRatio || 1, q.maxDpr) * q.scale;
    return [Math.floor(innerWidth * dpr), Math.floor(innerHeight * dpr)];
  };
  on(window, 'resize', () => { resize(); frameForPanel(); });
  resize();

  const mulV4 = (m, v) => [0, 1, 2, 3].map((r) => m[r] * v[0] + m[4 + r] * v[1] + m[8 + r] * v[2] + m[12 + r] * v[3]);
  const project = (c, p) => {
    const q = mulV4(c.viewProj, [p[0], p[1], p[2], 1]);
    return [((q[0] / q[3]) * 0.5 + 0.5) * innerWidth, (0.5 - (q[1] / q[3]) * 0.5) * innerHeight, q[3] > 0];
  };
  function groundAt(c, sx, sy, y) {
    const inv = mat4.invert(c.viewProj);
    const nx = (sx / innerWidth) * 2 - 1, ny = 1 - (sy / innerHeight) * 2;
    const a = mulV4(inv, [nx, ny, -1, 1]), b = mulV4(inv, [nx, ny, 1, 1]);
    const p0 = a.slice(0, 3).map((x) => x / a[3]), p1 = b.slice(0, 3).map((x) => x / b[3]);
    return v3.lerp(p0, p1, (y - p0[1]) / (p1[1] - p0[1]));
  }
  let lastCam = camera();
  function pickTile(sx, sy) {
    for (let lv = 5; lv >= 0; lv--) {
      const y = topOf(lv);
      const p = groundAt(lastCam, sx, sy, y);
      const h = pixelToHex(p[0], p[2]);
      const t = island.get(h.q, h.r);
      if (t && Math.abs(t.top - y) < 0.01) return t;
    }
    return null;
  }

  // ---------------------------------------------------------------- labels and pins
  const labels = [];
  for (const t of island.order) {
    const text = LABELS[t.kind] && !(t.kind === 'millground' && t.part !== 'saw') ? LABELS[t.kind] : null;
    if (!text) continue;
    const el = mkEl('div', 'lab');
    el.innerHTML = `<span class="nm">${text}</span>`;
    labels.push({ el, pos: [t.x, t.top + 3.4, t.z], prio: 2 });
  }
  if (square) {
    const el = mkEl('div', 'lab');
    labels.push({ el, pos: [square.c[0], square.height() + 1.5, square.c[2]], prio: 3, totem: true });
  }
  const pin = (cls, tap) => {
    const el = mkEl('button', `pin ${cls}`);
    el.onclick = (e) => { e.stopPropagation(); tap(); };
    return { el, pos: [0, 0, 0], set(h) { if (el._t !== h) { el.innerHTML = `<span class="nm">${h}</span>`; el._t = h; el._w = 0; } } };
  };
  const harbour = tileOf('harbour');
  const market = tileOf('market');
  const pins = {
    dock: pin('store', () => onTap({ type: 'dock' })),
    raid: pin('raid pulse', () => onTap({ type: 'raid' })),
    market: pin('store pulse', () => onTap({ type: 'market' })),
    camp: pin('store', () => onTap({ type: 'camp' })),
    orchards: orchards.map((t) => Object.assign(pin('store', () => focusTile(t)), { tile: t })),
  };
  pins.dock.pos = [harbour.x, harbour.top + 4.6, harbour.z];
  if (market) pins.market.pos = [market.x, market.top + 3.6, market.z];
  if (town) pins.camp.pos = town.W('yard', 0, 5.1, -2.2);
  for (const P of pins.orchards) P.pos = [P.tile.x, P.tile.top + 4.2, P.tile.z];
  // Badges over single trees when zoomed in: due count, or a seedling for unplanted trees.
  const treeMarks = [];

  function treeWorld(k) {
    for (const t of orchards) {
      const i = (t.treeKeys || []).indexOf(k);
      if (i >= 0) { const s = t.slots[i], tr = t.trees?.[i]; return s ? [t.x + s[0], t.top + (tr?.height || 2) + 0.5, t.z + s[1]] : [t.x, t.top + 2, t.z]; }
    }
    return null;
  }
  function focusTile(t) { flyTo([t.x, t.top, t.z], fitDist(HEX_R * 1.6)); }

  // ---------------------------------------------------------------- input
  const ptrs = new Map();
  let down = null, pinch0 = 0, dist0 = 0;
  on(canvas, 'contextmenu', (e) => e.preventDefault());
  on(canvas, 'pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptrs.size === 1) down = { x: e.clientX, y: e.clientY, moved: 0, rotate: e.button === 2 };
    if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch0 = Math.hypot(a.x - b.x, a.y - b.y); dist0 = cam.dist; cam.distGoal = null; }
  });
  on(canvas, 'pointermove', (e) => {
    const p = ptrs.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;
    if (ptrs.size === 2) {
      const [a, b] = [...ptrs.values()];
      cam.dist = clamp((dist0 * pinch0) / Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), 7, 260);
      if (down) down.moved = 99;
      return;
    }
    if (!down) return;
    down.moved += Math.abs(dx) + Math.abs(dy);
    if (down.moved < 6) return;
    cam.fly = null;
    if (down.rotate) { cam.yaw -= dx * 0.006; cam.pitch = clamp(cam.pitch + dy * 0.004, 0.55, 1.35); cam.pitchGoal = null; return; }
    const upp = (2 * cam.dist * TF) / innerHeight;
    const right = [Math.cos(cam.yaw), 0, -Math.sin(cam.yaw)], fwd = [-Math.sin(cam.yaw), 0, -Math.cos(cam.yaw)];
    cam.target = v3.add(cam.target, v3.add(v3.scale(right, -dx * upp), v3.scale(fwd, (dy * upp) / Math.sin(cam.pitch))));
  });
  on(canvas, 'pointerup', (e) => {
    ptrs.delete(e.pointerId);
    if (down && down.moved < 6 && !ptrs.size && !down.rotate) tap(e.clientX, e.clientY);
    if (!ptrs.size) down = null;
  });
  on(canvas, 'wheel', (e) => { e.preventDefault(); cam.distGoal = null; cam.dist = clamp(cam.dist * (1 + e.deltaY * 0.001), 7, 260); }, { passive: false });
  on(window, 'keydown', (e) => {
    if (e.target.closest?.('input, select, textarea')) return;
    if (e.code === 'KeyQ') cam.yaw += 0.15;
    if (e.code === 'KeyE') cam.yaw -= 0.15;
  });
  function tap(sx, sy) {
    const t = pickTile(sx, sy);
    if (!t) return;
    if (t.kind === 'orchard') {
      const p = groundAt(lastCam, sx, sy, t.top);
      let best = -1, bd = 1.1;
      (t.treeKeys || []).forEach((k, i) => { const s = t.slots[i]; if (!s) return; const d = Math.hypot(t.x + s[0] - p[0], t.z + s[1] - p[2]); if (d < bd) { bd = d; best = i; } });
      if (best >= 0) { const k = t.treeKeys[best]; const w = treeWorld(k); if (w) flyTo([w[0], w[1] - 2, w[2]], fitDist(HEX_R * 1.1)); return onTap({ type: 'tree', key: k }); }
      focusTile(t);
      // The first orchard holds the teacher's house: the lesson book.
      if (t.part === 0) return onTap({ type: 'book' });
      return onTap({ type: 'tile', kind: 'orchard' });
    }
    if (t.kind === 'harbour') return onTap({ type: 'dock' });
    if (t.kind === 'market') return onTap({ type: 'market' });
    if (t.kind === 'millground') return onTap({ type: 'camp' });
    if (t.kind === 'square') return onTap({ type: 'totem' });
    onTap({ type: 'tile', kind: t.kind });
  }

  // ---------------------------------------------------------------- data from the game
  const treeSig = new Map();
  function refreshTrees() {
    const byKey = treeByKey();
    for (const t of orchards) {
      const d = treeDefs(t, byKey);
      const sig = d.map((x) => x.stage + (x.withered ? 'w' : '')).join(',');
      if (treeSig.get(t.key) === sig) continue;
      treeSig.set(t.key, sig);
      island.setTrees(t, d);
    }
  }
  function apply() {
    refreshTrees();
    // Harbour builds (the repaired dock's second pier, the lighthouse) are drawn by the tile.
    if (harbour && (worldRefs.builds.pier !== model.builds.pier || worldRefs.builds.lighthouse !== model.builds.lighthouse)) {
      worldRefs.builds.pier = model.builds.pier;
      worldRefs.builds.lighthouse = model.builds.lighthouse;
      island.rebuildTile(harbour);
    }
    life.setPopulation(model.awake, model.napping);
    if (town) town.setCrabs(Array.from({ length: Math.min(16, model.raidDue) }, () => ({})));
    if (square) { square.buildStatue(statueWords()); square.buildMosaic(model.known); }
  }
  apply();
  island.flush();

  // ---------------------------------------------------------------- frame loop
  const state = { hours: 0, time: 0 };
  const nowHours = () => { const d = new Date(); return d.getHours() + d.getMinutes() / 60; };
  const weather = { ...WEATHER.clear, snowCover: 0, flash: 0 };
  const lightPos = new Float32Array(MAX_LIGHTS * 4), lightCol = new Float32Array(MAX_LIGHTS * 4);
  let last = performance.now(), raf = 0, paused = false, disposed = false, slow = 0;
  const stats = { createMs: 0, firstFrameMs: 0, buildMs: 0, fps: 0, frames: 0, acc: 0 };
  const born = performance.now();

  function frame(now) {
    if (disposed) return;
    raf = requestAnimationFrame(frame);
    if (paused || document.hidden) { last = now; return; }
    if (!sized || canvas.width !== wantSize()[0] || canvas.height !== wantSize()[1]) { resize(); frameForPanel(); if (!sized) { last = now; return; } }
    const raw = (now - last) / 1000;
    const dt = Math.min(0.05, raw);
    last = now;
    // Since the page started loading (performance.now() counts from navigation start).
    if (!stats.firstFrameMs) { stats.firstFrameMs = Math.round(performance.now()); stats.buildMs = Math.round(performance.now() - born); }
    stats.frames++; stats.acc += raw;
    if (stats.acc >= 1) { stats.fps = Math.round(stats.frames / stats.acc); stats.frames = 0; stats.acc = 0; }
    state.time += dt;
    state.hours = nowHours();
    const env = computeEnvironment(state.hours, weather);
    env.fog *= clamp(70 / cam.dist, 0.2, 1);

    if (cam.fly) {
      cam.fly.t = Math.min(1, cam.fly.t + dt * 1.6);
      const k = 1 - Math.pow(1 - cam.fly.t, 3);
      cam.target = v3.lerp(cam.fly.from, cam.fly.to, k);
      if (cam.fly.t >= 1) cam.fly = null;
    }
    if (cam.distGoal) {
      cam.dist += (cam.distGoal - cam.dist) * Math.min(1, dt * 2.5);
      if (Math.abs(cam.dist - cam.distGoal) < 0.01) cam.distGoal = null;
    }
    if (cam.pitchGoal != null) cam.pitch += (cam.pitchGoal - cam.pitch) * Math.min(1, dt * 3);
    for (let i = 0; i < 2; i++) cam.shift[i] += (cam.shiftGoal[i] - cam.shift[i]) * Math.min(1, dt * 5);
    const c = camera();
    lastCam = c;

    slow -= dt;
    if (slow <= 0) { slow = 0.5; refreshTrees(); }

    island.update(dt);
    if (island.coastDirty) { fx.updateCoast(island.coast()); island.coastDirty = false; }
    const dyn = ambient.update(dt, state.time, { island, water: fx, particles, env, target: cam.target });
    const tdyn = town ? town.update(dt, state.time, env) : [];
    const ldyn = life.update(dt, state.time, cam.target);
    for (const e of island.worldEmitters(cam.target).concat(town ? town.emitters : [])) {
      if (e.type === 'smoke') particles.smoke(e.pos, 3, dt);
      else if (e.type === 'ember' && Math.random() < dt * 4) particles.add('glow', { kind: 'ember', x: e.pos[0], y: e.pos[1], z: e.pos[2], vy: 0.8 + Math.random(), max: 1.2 + Math.random(), size: 0.035 });
      else if (e.type === 'mist' && Math.random() < dt * 10) particles.add('alpha', { kind: 'spray', x: e.pos[0] + (Math.random() - 0.5), y: e.pos[1], z: e.pos[2] + (Math.random() - 0.5), vx: Math.random() - 0.5, vy: 1 + Math.random() * 1.5, vz: Math.random() - 0.5, max: 0.8, size: 0.1 });
    }
    for (const p of life.sleepSpots || []) if (Math.random() < dt * 0.6) particles.add('glow', { kind: 'sleep', x: p[0], y: p[1] + 0.5, z: p[2], vx: 0.1, vy: 0.35, max: 2.2, size: 0.07 });
    particles.update(dt, state.time, env);
    fx.update(dt);

    const lights = island.worldLights(cam.target).concat(ambient.lights, town ? town.lights : [], square ? square.lights : []);
    const score = (L) => Math.hypot(L.pos[0] - cam.target[0], L.pos[2] - cam.target[2]) - (L.shore ? 14 : 0);
    lights.sort((a, b) => score(a) - score(b));
    let n = 0;
    for (const L of lights) {
      if (n >= MAX_LIGHTS) break;
      const t = state.time, s = L.seed || (L.pos[0] * 13 + L.pos[2] * 7) % 50;
      let k = 1;
      if (L.kind === 'fire') k = (0.7 + 0.3 * noise1(t * 8 + s, s) + 0.15 * noise1(t * 21, s + 1)) * env.lampK;
      else if (L.kind === 'lantern') k = env.lampK * (0.92 + 0.08 * noise1(t * 3 + s, s));
      else if (L.kind === 'window') k = env.windowGlow * env.lampK;
      else if (L.kind === 'monolith') k = 0.6 + 0.2 * Math.sin(t * 1.5) + env.night * 0.6;
      if (k <= 0.01) continue;
      lightPos.set([L.pos[0], L.pos[1], L.pos[2], L.radius], n * 4);
      lightCol.set([L.color[0] * L.intensity * k, L.color[1] * L.intensity * k, L.color[2] * L.intensity * k, 0], n * 4);
      n++;
    }

    island.detailRange = cam.dist < 150 ? 90 : 0;
    const opaque = island.drawables(c.pos).concat(square ? square.drawables() : [], dyn, tdyn, ldyn);
    const ls = [v3.dot(env.keyDir, c.right), v3.dot(env.keyDir, c.up)];
    const ll = Math.hypot(ls[0], ls[1]) || 1;
    renderer.render({
      camera: c, env, time: state.time, opaque, water, waterFx: fx, particles,
      lights: { pos: lightPos, color: lightCol, count: n },
      wind: 0.08 + env.wind * 0.2, monolith: square ? square.litHeight(statueWords()) : 0,
      shadowCenter: [cam.target[0], 0, cam.target[2]], shadowRadius: clamp(cam.dist * 0.75, 28, 140), fogCenter: [cam.target[0], Math.max(60, island.radius()), cam.target[2]],
      tilt: cam.dist > 45 ? 1 : 0.55, tiltY: 0.5, raysScale: 1, rayDir: [-ls[0] / ll, -ls[1] / ll],
    });
    placeOverlay(c);
  }

  // Pins and labels are placed in two passes: first every candidate's screen position, then the
  // visible ones by priority, dropping any that would overlap one already kept (on a phone the
  // whole island fits in a small space and they would pile up).
  let cand = [];
  function place(P, show, c, prio = 1) {
    const [x, y, vis] = project(c, P.pos);
    P.el.style.left = x + 'px'; P.el.style.top = y + 'px';
    cand.push({ el: P.el, x, y, prio, show: show && vis && x > -40 && x < innerWidth + 40 && y > 0 && y < innerHeight + 20 });
  }
  function resolve() {
    const kept = [];
    cand.sort((a, b) => b.prio - a.prio);
    for (const C of cand) {
      let on = false;
      if (C.show) {
        if (!C.el._w) { C.el._w = C.el.offsetWidth || 80; C.el._h = C.el.offsetHeight || 24; }
        const h = C.el._h + 4;
        // Where it belongs, else nudged up or down a row, else hidden (labels never move).
        for (const dy of C.prio > 0 ? [0, -h, h, -2 * h] : [0]) {
          const box = [C.x - C.el._w / 2 - 3, C.y + dy - C.el._h - 3, C.el._w + 6, C.el._h + 6];
          if (kept.some((k) => box[0] < k[0] + k[2] && k[0] < box[0] + box[2] && box[1] < k[1] + k[3] && k[1] < box[1] + box[3])) continue;
          kept.push(box);
          if (dy) C.el.style.top = C.y + dy + 'px';
          on = true;
          break;
        }
      }
      C.el.style.opacity = on ? 1 : 0;
      C.el.style.pointerEvents = on && C.prio > 0 ? 'auto' : 'none';
    }
    cand = [];
  }
  function placeOverlay(c) {
    for (const L of labels) {
      if (L.totem) { const h = `<span class="nm">Totem · ${model.known} known</span>`; if (L.el._h0 !== h) { L.el.innerHTML = h; L.el._h0 = h; L.el._w = 0; } }
      place({ el: L.el, pos: L.pos }, true, c, 0);
    }
    const near = cam.dist < 70;
    pins.dock.set(model.kind === 'home' ? '⛵ Set sail' : '⛵ Sail');
    place(pins.dock, true, c, 3);
    pins.raid.set(`⚔ Raid · ${model.raidDue} on the shore`);
    if (harbour) pins.raid.pos = [harbour.x + 2, harbour.top + 2.8, harbour.z + 2];
    place(pins.raid, model.raidDue > 0, c, 5);
    pins.market.set(model.unsorted ? `⚖ ${model.unsorted} new words` : `✎ ${model.marketDue} to say`);
    place(pins.market, !!market && (model.unsorted > 0 || model.marketDue > 0), c, 4);
    if (town) { pins.camp.set('🪓 Shadow'); place(pins.camp, near, c, 2); }
    const byKey = treeByKey();
    for (const P of pins.orchards) {
      const keys = P.tile.treeKeys || [];
      const due = keys.reduce((a, k) => a + (byKey.get(k)?.due || 0), 0);
      const unplanted = keys.filter((k) => !byKey.get(k)?.planted).length;
      P.set(due ? `💧 ${due} due` : unplanted ? `🌱 ${unplanted} to plant` : '');
      place(P, !near && (due > 0 || unplanted > 0), c, due ? 2.5 : 2);
    }
    // Per-tree badges when close.
    let i = 0;
    if (near) {
      for (const t of orchards) {
        (t.treeKeys || []).forEach((k) => {
          const tr = byKey.get(k), w = treeWorld(k);
          if (!tr || !w) return;
          const text = tr.due ? `💧${tr.due}` : !tr.planted ? '🌱' : '';
          if (!text) return;
          let M = treeMarks[i];
          if (!M) { M = treeMarks[i] = pin('tree', () => onTap({ type: 'tree', key: M.key })); }
          M.key = k; M.pos = w; M.set(text);
          place(M, true, c, tr.due ? 1.5 : 1);
          i++;
        });
      }
    }
    for (; i < treeMarks.length; i++) place(treeMarks[i], false, c);
    resolve();
  }

  raf = requestAnimationFrame(frame);
  stats.createMs = Math.round(performance.now() - t0);

  return {
    canvas,
    /** New data for the same island (after a review, a sort, a planting…). */
    update(next, timber) {
      model = next;
      apply();
      if (town && timber != null) town.setWood(timber);
    },
    focusTree(k) { const w = treeWorld(k); if (w) flyTo([w[0], w[1] - 2, w[2]], fitDist(HEX_R * 1.1)); },
    overview() { flyTo(home(), overviewDist()); },
    /** The side (or bottom) panel opened or closed: reframe the island beside it. */
    setPanel(open) { panelOpen = open; frameForPanel(); },
    /** Stops rendering while a full-screen study screen covers the island (phones). */
    setPaused(p) { paused = p; },
    chop() { town?.chop(); },
    /** For checking performance: time to the first frame, and frames per second. */
    stats() { return { ...stats, quality: opts.quality, tiles: island.order.length }; },
    dispose() {
      if (disposed) return;
      disposed = true;
      cancelAnimationFrame(raf);
      disposers.forEach((d) => d());
      domEls.forEach((el) => el.remove());
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      canvas.remove();
    },
  };
}
