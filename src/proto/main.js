// Telugu Isle: the island that grows with what you learn.
// Bootstrap, the planned world map, raising tiles for lessons and villages, camera framing around
// the UI panel (lens shift), level of detail, game -> world wiring, 3D pins and the demo drawer.
// Exposes window.isle for debugging and for agents.

import { createContext, updateMesh } from '../engine/gl.js';
import { MeshBuilder, MAT } from '../engine/meshBuilder.js';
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
import { buildWorld, topOf, dirVec } from '../world/worldmap.js';
import { computeEnvironment, WEATHER } from '../world/sky.js';
import { HEX_R, hexPos, hexCorner, pixelToHex } from '../world/hex.js';
import { Game, STAGES, dayIndex } from './game/state.js';
import { UI, fmt } from './game/panel.js';
import { getLesson } from './game/content.js';

const $ = (id) => document.getElementById(id);
const canvas = $('view');
const FOV = (30 * Math.PI) / 180;
const TF = Math.tan(FOV / 2);

function fail(err) {
  console.error(err);
  $('error').textContent = String(err.stack || err.message || err);
  $('error').style.display = 'block';
}

try {
  const ctx = createContext(canvas);
  const gl = ctx.gl;
  const renderer = new Renderer(ctx);
  const world = buildWorld();
  const fx = new WaterFx(ctx, renderer.shaders, { rect: world.rect, res: 1024 });
  const particles = new Particles(gl);
  const island = new Island(gl, world);
  const ambient = new Ambient(gl);
  const game = new Game({ world });
  const life = new Life(gl, island);

  // ---------------------------------------------------------------- tiles from the game's plan
  const worldRefs = { get builds() { return game.s.builds; }, get milestones() { return game.s.statue; } };
  const treeDefs = (entry) => game.treesOnTile(entry).map((k) => { const i = game.treeInfo(k); return { key: k, species: entry.species, stage: i.stage, withered: i.withered }; });
  function defFor(e) {
    const [q, r] = e.key.split(',').map(Number);
    const d = { ...e, q, r, world: worldRefs };
    if (e.kind === 'harbour') {
      const v = dirVec(e.dock); d.dockDir = [v[0], v[1]];
      const [mq, mr] = world.starter.mill.saw.split(',').map(Number), m = hexPos(mq, mr), h = hexPos(q, r);
      const l = Math.hypot(m[0] - h[0], m[1] - h[1]) || 1; d.campDir = [(m[0] - h[0]) / l, (m[1] - h[1]) / l];
    }
    if (e.kind === 'town' && e.starter) d.houses = 2 + game.s.builds.cottage;
    if (e.kind === 'orchard') d.trees = treeDefs(e);
    return d;
  }
  function syncTiles({ animate = false } = {}) {
    const fresh = [];
    treeTileMap.clear();
    for (const e of game.s.tiles) if (!island.tiles.has(e.key)) fresh.push(island.raise(defFor(e), { animate, bulk: !animate }));
    if (!animate) island.finishBulk();
    for (const t of fresh) addLabels(t);
    return fresh;
  }
  // Dungeon islets: one per real-world source, offshore and outside the planned map.
  const dunTiles = new Map();
  const dunState = (src) => { const st = game.dungeon(src.id); return { key: !!st.key, cleared: Object.keys(st.chambers).length, total: src.chambers.length, done: !!st.cleared }; };
  function raiseDungeons() {
    game.sources.forEach((src, i) => {
      const site = world.isles[i];
      if (!site) return;
      const list = site.tiles.map((c) => {
        // Gateways face the default camera so they read from the overview.
        return island.raise({ q: c.q, r: c.r, kind: 'dungeon', part: c.part, source: src.id, face: Math.PI / 4, dungeon: dunState(src) }, { bulk: true });
      });
      dunTiles.set(src.id, list);
    });
    island.finishBulk();
  }
  function refreshDungeon(id) {
    const src = game.sources.find((s) => s.id === id);
    for (const t of dunTiles.get(id) || []) { t.dungeon = dunState(src); island.rebuildTile(t); }
  }
  const tileByKey = (k) => island.tiles.get(k);
  const treeTileMap = new Map();
  const tileOf = (kind) => island.order.find((t) => t.kind === kind);
  const t0 = performance.now();

  // Labels are created per tile as tiles appear.
  const labelsEl = $('labels');
  const labels = [];
  function addLabels(t) {
    let text = null, h = 3.4, prio = 1;
    if (t.kind === 'orchard' && t.part === 0) { const L = getLesson(t.lesson); text = L.demo ? L.title : `Lesson ${L.number} · ${L.title}`; h = 4.6; prio = 2; }
    else if (t.kind === 'market') { text = 'Market'; prio = 3; }
    else if (t.kind === 'harbour') { text = 'Harbour'; prio = 3; }
    else if (t.kind === 'town') { text = t.starter ? 'Village' : 'Village'; prio = 1; }
    else if (t.kind === 'square' && t.part === 'center') { text = 'The great square'; h = 13.5; prio = 3; }
    if (!text) return;
    const el = document.createElement('div');
    el.className = 'lab';
    el.innerHTML = `<span class="nm">${text}</span>`;
    labelsEl.appendChild(el);
    labels.push({ el, pos: [t.x, t.top + h, t.z], prio });
  }
  syncTiles();
  raiseDungeons();
  const town = new Town(gl, island, particles, fx, world.starter.mill);
  town.buildStatic(game.s.builds);
  town.setWood(game.s.logs);
  town.shown = town.target;
  town.rebuildYard();
  labels.push({ el: (() => { const el = document.createElement('div'); el.className = 'lab'; el.innerHTML = '<span class="nm">Lumber camp</span>'; labelsEl.appendChild(el); return el; })(), pos: [town.center()[0], 6.2, town.center()[2]], prio: 3 });
  const sq = tileByKey(world.starter.anchor.key);
  const square = new Square(gl, [sq.x, sq.top, sq.z], sq.top);
  const known0 = game.stats().known;
  square.buildStatue(known0);
  square.buildMosaic(known0);
  console.log(`Island: ${island.order.length} tiles in ${(performance.now() - t0).toFixed(0)} ms`);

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

  // ---------------------------------------------------------------- camera, framed around the panel
  const home = () => { const h = tileOf('harbour'), s = sq; return [(h.x + s.x * 2) / 3, 1, (h.z + s.z * 2) / 3]; };
  const cam = { target: home(), dist: 60, yaw: Math.PI / 4, pitch: 0.93, distGoal: null, fly: null, shift: [0, 0], shiftGoal: [0, 0], focus: 'overview', pitchGoal: null };
  function viewRect() {
    const on = document.body.classList.contains('panel-on');
    const portrait = innerWidth <= innerHeight;
    if (!on) return { w: innerWidth, h: innerHeight - 70, cx: innerWidth / 2, cy: innerHeight / 2 + 30 };
    if (portrait) { const h = innerHeight * 0.36; return { w: innerWidth, h: h - 40, cx: innerWidth / 2, cy: h / 2 + 24 }; }
    const pw = Math.min(440, innerWidth * 0.46) + 24;
    return { w: innerWidth - pw, h: innerHeight - 40, cx: (innerWidth - pw) / 2, cy: innerHeight / 2 + 20 };
  }
  const fitDist = (radius) => { const r = viewRect(); return ((radius * innerHeight) / (TF * Math.min(r.w, r.h))) * 1.05; };
  // Overview: the town and its surroundings, not the whole (possibly huge) island.
  const overviewDist = () => fitDist(Math.min(island.radius() + 1.5, 46));
  const mapDist = () => fitDist(island.radius() + 3);
  cam.dist = overviewDist();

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
  function frame3D(kind, arg = cam.focusArg) {
    cam.focus = kind;
    cam.focusArg = arg;
    cam.pitchGoal = kind === 'saw' ? 0.66 : kind === 'map' ? 1.05 : 0.93;
    const r = viewRect();
    cam.shiftGoal = [(r.cx - innerWidth / 2) / (innerWidth / 2), -(r.cy - innerHeight / 2) / (innerHeight / 2)];
    if (kind === 'overview' || kind === 'raid') flyTo(home(), overviewDist());
    else if (kind === 'map') flyTo(island.center(), mapDist());
    else if (kind === 'mill') flyTo(v3.lerp(town.center(), [town.wheelPos[0], 1, town.wheelPos[2]], 0.3), fitDist(HEX_R * 2.3));
    else if (kind === 'saw') flyTo(town.sawFocus(), fitDist(HEX_R * 1.2));
    else if (kind === 'square') flyTo([sq.x, sq.top + 2, sq.z], fitDist(HEX_R * 2.6));
    else if (kind === 'tile' && arg) flyTo([arg.x, arg.top, arg.z], fitDist(HEX_R * 1.15));
    else if (kind === 'isle' && arg) { const ts = dunTiles.get(arg.source) || [arg]; const c = ts.reduce((a, t) => [a[0] + t.x / ts.length, 0, a[2] + t.z / ts.length], [0, 0, 0]); flyTo([c[0], arg.top + 0.5, c[2]], fitDist(HEX_R * 1.9)); }
    else if (kind === 'tree' && arg) flyTo([arg.x, arg.y, arg.z], fitDist(HEX_R * 1.1));
  }

  function resize() {
    const q = renderer.q;
    const dpr = Math.min(devicePixelRatio || 1, q.maxDpr) * q.scale;
    canvas.width = Math.floor(innerWidth * dpr);
    canvas.height = Math.floor(innerHeight * dpr);
    renderer.resize(canvas.width, canvas.height);
  }
  addEventListener('resize', () => { resize(); frame3D(cam.focus); });
  resize();

  const mulV4 = (m, v) => [0, 1, 2, 3].map((r) => m[r] * v[0] + m[4 + r] * v[1] + m[8 + r] * v[2] + m[12 + r] * v[3]);
  function project(c, p) {
    const q = mulV4(c.viewProj, [p[0], p[1], p[2], 1]);
    return [((q[0] / q[3]) * 0.5 + 0.5) * innerWidth, (0.5 - (q[1] / q[3]) * 0.5) * innerHeight, q[3] > 0];
  }
  function groundAt(c, sx, sy, y) {
    const inv = mat4.invert(c.viewProj);
    const nx = (sx / innerWidth) * 2 - 1, ny = 1 - (sy / innerHeight) * 2;
    const a = mulV4(inv, [nx, ny, -1, 1]), b = mulV4(inv, [nx, ny, 1, 1]);
    const p0 = a.slice(0, 3).map((x) => x / a[3]), p1 = b.slice(0, 3).map((x) => x / b[3]);
    return v3.lerp(p0, p1, (y - p0[1]) / (p1[1] - p0[1]));
  }
  // Pick the raised tile under the cursor, testing tile tops from the highest level down.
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

  // ---------------------------------------------------------------- UI and the game -> world wiring
  let zoomTile = null, lastCam = camera();
  const screenOf = (p) => { const s = project(lastCam, p); return [s[0], s[1]]; };
  const collected = (n) => { if (n) { town.from(town.barnDoor); ui.pop(n, screenOf(town.barnDoor)); } };
  const sparkle = (p, n = 30, kind = 'spark') => {
    for (let i = 0; i < n; i++) particles.add('glow', { kind, x: p[0] + (Math.random() - 0.5) * 2, y: p[1] + Math.random() * 1.5, z: p[2] + (Math.random() - 0.5) * 2, vy: 0.6 + Math.random() * 1.2, max: 1 + Math.random(), size: 0.07 });
  };
  const treeTile = (key) => { const lesson = key.split(':')[0]; const ti = +key.split(':')[1]; return island.order.find((t) => t.kind === 'orchard' && t.lesson === lesson && game.treesOnTile(t).includes(`${lesson}:${ti}`)); };
  const treeWorld = (key) => {
    const t = treeTile(key);
    if (!t) return null;
    const i = game.treesOnTile(t).indexOf(key), s = t.slots[i];
    return s ? [t.x + s[0], t.top + 1, t.z + s[1]] : [t.x, t.top + 1, t.z];
  };
  const ui = new UI(game, {
    chop: () => town.chop(),
    collected,
    planted: (id) => { refreshTrees(); const t = island.order.find((x) => x.lesson === id && x.part === 0); if (t) sparkle([t.x, t.top + 1, t.z], 60); },
    watered: (key, pay) => { const p = treeWorld(key); if (p) { sparkle(p, pay ? 40 : 10); if (pay) town.from(p); } refreshTrees(); refreshMarks(); },
    focusTree: (key) => { const p = treeWorld(key); if (p) frame3D('tree', { x: p[0], y: p[1] - 1, z: p[2] }); },
    currentTile: () => zoomTile,
    lessonTiles: (id) => lessonTiles(id),
    gotoTile: (t) => openTile(t),
    openKind: (kind) => { if (kind === 'square') { ui.open('tile', sq); frame3D('square'); } else openTile(tileOf(kind)); },
    onOpen: (view, arg) => {
      if (view !== 'tile') { zoomTile = null; }
      selectLesson(view === 'tile' ? arg?.lesson : view === 'lesson' ? arg || 'l1' : ['tree', 'water'].includes(view) && typeof arg === 'string' ? arg.split(':')[0] : null);
      if (view === 'raid') frame3D('raid');
      else if (view === 'shadow') frame3D('saw');
      else if (view === 'lesson') { const t = island.order.find((x) => x.lesson === (arg || 'l1') && x.part === 0); if (t) frame3D('tile', t); }
      else if (['market', 'sort', 'drill', 'quests'].includes(view)) frame3D('tile', tileOf('market'));
      else if (['dungeon', 'dquest', 'chamber'].includes(view)) { const id = String(arg || '').split('|')[0]; const t = dunTiles.get(id)?.[0]; if (t && cam.focusArg !== t) frame3D('isle', t); }
      else if (view === 'build' || view === 'letter') frame3D('overview');
    },
    onClose: () => { zoomTile = null; selectLesson(null); frame3D('overview'); },
  });

  // ---------------------------------------------------------------- the selected lesson
  // Every tile of the selected lesson gets a pulsing gold rim, and its trees get watering badges.
  const lessonTiles = (id) => island.order.filter((t) => t.kind === 'orchard' && t.lesson === id).sort((a, b) => a.part - b.part);
  const sel = { lesson: null, mesh: null, bounds: null, n: 0 };
  function selectLesson(id) {
    id = id || null;
    const tiles = id ? lessonTiles(id) : [];
    if (sel.lesson === id && sel.n === tiles.length) return;
    sel.lesson = id; sel.n = tiles.length;
    const mb = new MeshBuilder();
    const gold = [0.95, 0.66, 0.24];
    for (const t of tiles) {
      const P = (c, y) => [t.x + c[0], y, t.z + c[1]];
      const y0 = t.top - 0.3, y1 = t.top + 0.16;
      for (let i = 0; i < 6; i++) {
        const a = hexCorner(i, HEX_R * 0.99), b = hexCorner((i + 1) % 6, HEX_R * 0.99);
        const ai = hexCorner(i, HEX_R * 0.93), bi = hexCorner((i + 1) % 6, HEX_R * 0.93);
        mb.quad(P(a, y0), P(b, y0), P(b, y1), P(a, y1), gold, MAT.GLOW);
        mb.quad(P(a, y1), P(b, y1), P(bi, y1), P(ai, y1), gold, MAT.GLOW);
      }
    }
    sel.mesh = tiles.length ? updateMesh(gl, sel.mesh, mb.toFloat32()) : sel.mesh;
    if (tiles.length) {
      const c = tiles.reduce((s, t) => [s[0] + t.x / tiles.length, s[1] + t.top / tiles.length, s[2] + t.z / tiles.length], [0, 0, 0]);
      sel.bounds = [c[0], c[1], c[2], Math.max(...tiles.map((t) => Math.hypot(t.x - c[0], t.z - c[2]))) + HEX_R + 1];
    }
    refreshMarks();
  }
  // Watering badges above the selected lesson's trees; refreshed in the slow tick.
  const markEls = [], markData = [];
  function refreshMarks() {
    markData.length = 0;
    if (!sel.lesson || !game.s.read[sel.lesson]) return;
    const today = new Set(game.wateringLeft()), day = game.today();
    for (const t of lessonTiles(sel.lesson)) {
      game.treesOnTile(t).forEach((k, i) => {
        const s = t.slots[i], tr = t.trees?.[i];
        if (!s) return;
        const st = game.s.trees[k], wait = st.lw + game.cadence(st.stage) - day;
        const state = today.has(k) ? 'due' : game.thirsty(k) ? 'later' : 'ok';
        const tip = state === 'due' ? 'Thirsty: water it today' : state === 'later' ? 'Thirsty, but not on today\'s list' : `Watered · thirsty again in ${wait} day${wait === 1 ? '' : 's'}`;
        markData.push({ key: k, state, tip, pos: [t.x + s[0], t.top + (tr?.height || 2) + 0.5, t.z + s[1]] });
      });
    }
  }
  function placeMarks(c) {
    const on = sel.lesson && cam.dist < 95 && !(ui.session && ['water', 'raid', 'shadow', 'drill', 'sort'].includes(ui.session.kind));
    for (let i = 0; i < Math.max(markEls.length, markData.length); i++) {
      let el = markEls[i];
      const m = on ? markData[i] : null;
      if (!m) { if (el && el.style.display !== 'none') el.style.display = 'none'; continue; }
      if (!el) {
        el = markEls[i] = document.createElement('button');
        el.onclick = (e) => { e.stopPropagation(); ui.open(el._state === 'ok' ? 'tree' : 'water', el._key); };
        labelsEl.appendChild(el);
      }
      if (el._state !== m.state || el._key !== m.key) {
        el._state = m.state; el._key = m.key;
        el.className = `tmark ${m.state}`;
        el.innerHTML = m.state === 'ok' ? '<i>✓</i>' : '<i></i>';
        el.title = m.tip;
      }
      const [x, y, vis] = project(c, m.pos);
      el.style.display = vis ? '' : 'none';
      el.style.left = x + 'px'; el.style.top = y + 'px';
    }
  }

  // Tree stages and drooping, refreshed per tile when they change.
  const treeSig = new Map();
  let treeVer = -1;
  function refreshTrees(force = false) {
    if (!force && treeVer === game.ver) return;
    treeVer = game.ver;
    for (const t of island.order) {
      if (t.kind !== 'orchard') continue;
      const defs = treeDefs(t);
      const sig = defs.map((d) => d.stage + (d.withered ? 'w' : '')).join(',');
      if (treeSig.get(t.key) === sig) continue;
      treeSig.set(t.key, sig);
      island.setTrees(t, defs);
    }
  }
  refreshTrees();
  island.flush();
  const BUILD_SITE = { saw: 'mill', store: 'mill', cottage: 'village', windmill: 'village', lanterns: 'square', pier: 'harbour', lighthouse: 'harbour' };
  game.on((ev) => {
    if (ev.type === 'wood' && ev.src === 'stage') { const p = treeWorld(ev.tree); if (p) town.from(p); }
    if (ev.type === 'stage') { refreshTrees(); const p = treeWorld(ev.tree); if (p) sparkle(p, 50); }
    if (ev.type === 'villager') life.arrive(1);
    if (ev.type === 'tier' || ev.type === 'rosette') { sparkle([sq.x, sq.top + 6, sq.z], ev.type === 'tier' ? 140 : 40); }
    if (ev.type === 'tiles') {
      const fresh = syncTiles({ animate: true });
      if (fresh.length && !ui.view) {
        const c = fresh.reduce((a, t) => [a[0] + t.x / fresh.length, 0, a[2] + t.z / fresh.length], [0, 0, 0]);
        flyTo([c[0], 1, c[2]], fitDist(HEX_R * 3.2));
        cam.focus = 'tile';
      }
    }
    if (ev.type === 'build') {
      const before = town.shown;
      town.setWood(game.s.logs);
      const where = BUILD_SITE[ev.id];
      let site;
      if (where === 'mill') { town.buildStatic(game.s.builds); site = town.barnDoor; }
      else {
        const t = where === 'village' ? island.order.find((x) => x.kind === 'town' && x.starter) : where === 'square' ? sq : tileOf(where);
        if (where === 'village') t.houses = 2 + game.s.builds.cottage;
        island.rebuildTile(t);
        site = [t.x, t.top + 2, t.z];
      }
      town.spend(before, site);
      sparkle(site, 50);
    }
    if (ev.type === 'reset' || ev.type === 'time') resync(ev.type === 'reset');
    if (ev.type === 'key' || ev.type === 'chamber') {
      refreshDungeon(ev.source);
      const gate = dunTiles.get(ev.source)?.[0];
      if (gate) sparkle([gate.x, gate.top + 1.5, gate.z], ev.type === 'key' || ev.cleared ? 120 : 40);
    }
  });
  function resync(full) {
    if (full) {
      // A reset or a long simulation: rebuild the island from the plan.
      const plan = new Set(game.s.tiles.map((e) => e.key));
      for (const list of dunTiles.values()) for (const t of list) plan.add(t.key);
      if ([...island.tiles.keys()].some((k) => !plan.has(k))) location.reload();
    }
    syncTiles();
    for (const e of game.s.tiles) { const t = island.tiles.get(e.key); if (t && e.kind === 'town' && e.starter && t.houses !== 2 + game.s.builds.cottage) { t.houses = 2 + game.s.builds.cottage; island.rebuildTile(t); } }
    refreshTrees();
    island.flush();
    town.buildStatic(game.s.builds);
    town.setWood(game.s.logs);
    for (const id of dunTiles.keys()) refreshDungeon(id);
    if (full) { town.shown = town.target; town.yardDirty = true; }
  }

  // ---------------------------------------------------------------- pins
  const pin = (cls, onclick) => {
    const el = document.createElement('button');
    el.className = `pin ${cls}`;
    el.onclick = (e) => { e.stopPropagation(); onclick(); };
    labelsEl.appendChild(el);
    return { el, pos: [0, 0, 0], set(h) { if (el._h !== h) { el.innerHTML = `<span class="nm">${h}</span>`; el._h = h; } } };
  };
  const plankIcon = '<svg><use href="#plank"/></svg>';
  const pins = {
    store: pin('store', () => { collected(game.collect()); ui.refreshHud(); }),
    raid: pin('raid pulse', () => ui.open('raid')),
    lesson: pin('lesson pulse', () => ui.open('lesson', game.unreadLessons()[0])),
    market: pin('store pulse', () => ui.open('sort')),
    water: [0, 1, 2].map(() => pin('store', () => {})),
    dungeons: game.sources.map((src) => Object.assign(pin('raid', () => ui.open('dungeon', src.id)), { src })),
  };
  pins.store.pos = town.W('yard', 0, 5.1, -2.2);

  function openTile(t) {
    if (!t) return;
    zoomTile = t;
    if (t.kind === 'square') { ui.open('tile', sq); frame3D('square'); return; }
    if (t.kind === 'market') { ui.open('market'); zoomTile = t; frame3D('tile', t); return; }
    if (t.kind === 'dungeon') { ui.open('dungeon', t.source); return; }
    ui.open('tile', t);
    zoomTile = t;
    frame3D(t.kind === 'millground' ? 'mill' : 'tile', t);
  }

  // ---------------------------------------------------------------- input
  const ptrs = new Map();
  let down = null, pinch0 = 0, dist0 = 0;
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptrs.size === 1) down = { x: e.clientX, y: e.clientY, moved: 0, rotate: e.button === 2 };
    if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch0 = Math.hypot(a.x - b.x, a.y - b.y); dist0 = cam.dist; cam.distGoal = null; }
  });
  canvas.addEventListener('pointermove', (e) => {
    const p = ptrs.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;
    if (ptrs.size === 2) {
      const [a, b] = [...ptrs.values()];
      cam.dist = clamp((dist0 * pinch0) / Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), 7, 480);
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
  canvas.addEventListener('pointerup', (e) => {
    ptrs.delete(e.pointerId);
    if (down && down.moved < 6 && !ptrs.size && !down.rotate) tap(e.clientX, e.clientY);
    if (!ptrs.size) down = null;
  });
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); cam.distGoal = null; cam.dist = clamp(cam.dist * (1 + e.deltaY * 0.001), 7, 480); }, { passive: false });
  addEventListener('keydown', (e) => {
    if (e.target.closest?.('input, select')) return;
    if (e.code === 'KeyQ') cam.yaw += 0.15;
    if (e.code === 'KeyE') cam.yaw -= 0.15;
    if (e.code === 'KeyH') document.body.classList.toggle('clean');
    if (e.code === 'KeyM') frame3D(cam.focus === 'map' ? 'overview' : 'map');
  });
  function tap(sx, sy) {
    const t = pickTile(sx, sy);
    if (!t) return;
    // In an orchard, a tap near a tree opens that tree.
    if (t.kind === 'orchard') {
      const p = groundAt(lastCam, sx, sy, t.top);
      const keys = game.treesOnTile(t);
      let best = -1, bd = 0.9;
      t.slots.forEach((s, i) => { const d = Math.hypot(t.x + s[0] - p[0], t.z + s[1] - p[2]); if (i < keys.length && d < bd) { bd = d; best = i; } });
      if (best >= 0 && cam.dist < 70) { const k = keys[best]; zoomTile = t; return ui.open(game.s.read[t.lesson] ? 'tree' : 'lesson', game.s.read[t.lesson] ? k : t.lesson); }
    }
    if (!(zoomTile === t && ui.view === 'tile') && !(t.kind === 'dungeon' && ['dungeon', 'dquest', 'chamber'].includes(ui.view))) openTile(t);
  }

  // ---------------------------------------------------------------- demo drawer
  const state = { live: true, hours: 16.5, time: 0 };
  const nowHours = () => { const d = new Date(); return d.getHours() + d.getMinutes() / 60; };
  state.hours = nowHours();
  $('devBtn').onclick = () => { $('dev').hidden = !$('dev').hidden; };
  $('time').addEventListener('input', (e) => { state.live = false; $('live').checked = false; state.hours = parseFloat(e.target.value); });
  $('live').addEventListener('change', (e) => { state.live = e.target.checked; });
  document.querySelectorAll('[data-hour]').forEach((b) => b.addEventListener('click', () => { state.live = false; $('live').checked = false; state.hours = parseFloat(b.dataset.hour); }));
  $('tilt').addEventListener('change', (e) => (renderer.settings.tiltShift = e.target.checked));
  $('autoplay').addEventListener('change', (e) => (ui.autoplay = e.target.checked));
  $('quality').addEventListener('change', (e) => { renderer.setQuality(e.target.checked ? 'mobile' : 'high'); resize(); });
  const weather = { name: 'clear', live: { ...WEATHER.clear, snowCover: 0, flash: 0 }, nextBolt: 6, bolt: 0 };
  const setWeather = (name) => { weather.name = name; document.querySelectorAll('[data-weather]').forEach((b) => b.classList.toggle('on', b.dataset.weather === name)); };
  document.querySelectorAll('[data-weather]').forEach((b) => b.addEventListener('click', () => setWeather(b.dataset.weather)));
  setWeather('clear');
  function updateWeather(dt) {
    const w = weather.live, tgt = WEATHER[weather.name];
    for (const k of Object.keys(tgt)) w[k] += (tgt[k] - w[k]) * Math.min(1, dt * 0.6);
    w.snowCover += ((tgt.snow > 0.5 ? 1 : 0) - w.snowCover) * Math.min(1, dt * (tgt.snow > 0.5 ? 0.12 : 0.25));
    weather.nextBolt -= dt;
    if (w.storm > 0.6 && weather.nextBolt <= 0) { weather.bolt = 0.45; weather.nextBolt = 3 + Math.random() * 7; }
    weather.bolt = Math.max(0, weather.bolt - dt);
    const b = weather.bolt;
    w.flash = b > 0 ? (b > 0.35 ? 1 : b > 0.27 ? 0.15 : b > 0.18 ? 0.8 : (b / 0.18) * 0.3) * w.storm : 0;
  }
  const afterClockChange = () => {
    ui.refreshHud();
    if (game.welcome) ui.open('letter', 'welcome');
    else if (ui.view === 'tile' && zoomTile) ui.open('tile', zoomTile);
  };
  document.querySelectorAll('[data-skip]').forEach((b) => b.addEventListener('click', () => { game.skip(+b.dataset.skip); afterClockChange(); }));
  $('importLesson').onclick = () => { ui.close(); const added = game.importDemoLesson(); ui.toast('A lesson arrives', `${getLesson(game.s.lessons[game.s.lessons.length - 1]).title}: ${added.length} tiles rise`); ui.refreshHud(); };
  $('mapView').onclick = () => frame3D(cam.focus === 'map' ? 'overview' : 'map');
  // Demo: mark every quest of the first dungeon done (words are not touched) and forge its key.
  $('skipQuests').onclick = () => {
    const src = game.sources[0], st = game.dungeon(src.id);
    for (const q of src.quests) st.quests[q.id] = { ...(st.quests[q.id] || {}), done: true, read: true };
    game.dirty();
    game.checkDungeons();
    game.forgeKey(src.id);
    ui.open('dungeon', src.id);
  };
  // Long simulations run in slices so the page stays responsive.
  document.querySelectorAll('[data-sim]').forEach((b) => b.addEventListener('click', () => {
    const total = +b.dataset.sim;
    let done = 0;
    document.querySelectorAll('[data-sim]').forEach((x) => (x.disabled = true));
    const quiet = game.listeners;
    const step = () => {
      const n = Math.min(30, total - done);
      game.listeners = new Set();
      game.simulate(n);
      game.listeners = quiet;
      done += n;
      $('simStatus').textContent = `simulating… day ${done} of ${total} · ${fmt(game.stats().known)} Known words`;
      if (done < total) return setTimeout(step, 0);
      document.querySelectorAll('[data-sim]').forEach((x) => (x.disabled = false));
      $('simStatus').textContent = `simulated ${total} days of honest practice (85% Got it, 40% of new words already known)`;
      ui.close();
      resync(false);
      const k = game.stats().known;
      square.buildStatue(k);
      square.buildMosaic(k);
      town.shown = town.target; town.yardDirty = true;
      afterClockChange();
      frame3D('map');
    };
    setTimeout(step, 30);
  }));
  $('resetSave').onclick = () => { if (confirm('Start the island over from day one?')) { game.reset(); location.reload(); } };

  // ---------------------------------------------------------------- frame loop
  const lightPos = new Float32Array(MAX_LIGHTS * 4), lightCol = new Float32Array(MAX_LIGHTS * 4);
  let last = performance.now(), running = true, fpsAcc = 0, fpsN = 0, slow = 0, saveT = 15, treeT = 0;
  document.addEventListener('visibilitychange', () => {
    running = !document.hidden;
    if (!running) game.save();
    else { last = performance.now(); game.accrue(); game.rollDay(); ui.refreshHud(); requestAnimationFrame(frame); }
  });
  addEventListener('pagehide', () => game.save());
  const fmtClock = (h) => `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.floor((h % 1) * 60)).padStart(2, '0')}`;
  const day0 = dayIndex(Date.now());
  let lastKnown = known0;
  const pinData = { raid: 0, unsorted: 0, unread: null, water: [] };

  function frame(now) {
    if (!running) return;
    requestAnimationFrame(frame);
    const cpu0 = performance.now();
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    state.time += dt;
    if (state.live) state.hours = nowHours();
    updateWeather(dt);
    const env = computeEnvironment(state.hours, weather.live);
    // Thin the distance fog when zoomed out over a big island.
    env.fog *= clamp(70 / cam.dist, 0.2, 1);

    if (cam.fly) {
      cam.fly.t = Math.min(1, cam.fly.t + dt * 1.6);
      const k = 1 - Math.pow(1 - cam.fly.t, 3);
      cam.target = v3.lerp(cam.fly.from, cam.fly.to, k);
      if (cam.fly.t >= 1) cam.fly = null;
    }
    if (cam.distGoal) {
      cam.dist += (cam.distGoal - cam.dist) * Math.min(1, dt * 4.5);
      if (Math.abs(cam.dist - cam.distGoal) < 0.01) cam.distGoal = null;
    }
    for (let i = 0; i < 2; i++) cam.shift[i] += (cam.shiftGoal[i] - cam.shift[i]) * Math.min(1, dt * 5);
    if (cam.pitchGoal != null) cam.pitch += (cam.pitchGoal - cam.pitch) * Math.min(1, dt * 3);
    const c = camera();
    lastCam = c;

    slow -= dt;
    if (slow <= 0) {
      slow = 0.5;
      game.accrue();
      town.setStore(game.s.store / game.storeCap());
      const st = game.stats();
      life.setPopulation(st.villagers - st.napping, st.napping);
      town.setCrabs(ui.raidRemaining());
      if ((treeT -= 0.5) <= 0) { treeT = 1; refreshTrees(); }
      refreshMarks();
      // Pin data for the UI, computed here rather than every frame.
      pinData.raid = game.raidQueue().length;
      pinData.unsorted = st.unsorted;
      pinData.unread = game.unreadLessons()[0];
      pinData.dun = game.sources.map((src) => { const I = game.dungeonInfo(src.id); return { g: I.grade.g, open: !!I.st.key, ready: I.ready && !I.st.key, cleared: I.chambersCleared, total: src.chambers.length }; });
      const left = game.wateringLeft(), byTile = new Map();
      for (const k of left) { const t = treeTile(k); if (t) { if (!byTile.has(t)) byTile.set(t, []); byTile.get(t).push(k); } }
      pinData.water = [...byTile.entries()].sort((a, b) => Math.hypot(a[0].x - cam.target[0], a[0].z - cam.target[2]) - Math.hypot(b[0].x - cam.target[0], b[0].z - cam.target[2])).slice(0, 3);
      if (st.known !== lastKnown) { lastKnown = st.known; square.buildStatue(st.known); square.buildMosaic(st.known); }
      if ((saveT -= 0.5) <= 0) { saveT = 15; game.save(); }
      if (game.today() !== game.s.today.day) { game.rollDay(); ui.refreshHud(); }
      const dd = dayIndex(game.now()) - day0;
      $('gameDay').textContent = `${dd === 0 ? 'today' : `+${dd} days`} · ${new Date(game.now()).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' })} · ${island.order.length} tiles`;
      $('rate').textContent = `+${fmt(game.rate())} / hour · ${fmt(game.s.store)} waiting`;
    }
    town.setWood(game.s.logs);

    island.update(dt);
    for (const ev of island.events.splice(0)) if (ev.type === 'emerge') { fx.ring(ev.x, ev.z, HEX_R * 1.6); particles.splash(ev.x, ev.z, 60, 1.4); }
    if (island.coastDirty) { fx.updateCoast(island.coast()); island.coastDirty = false; }
    const dyn = ambient.update(dt, state.time, { island, water: fx, particles, env, target: cam.target });
    const tdyn = town.update(dt, state.time, env);
    const ldyn = life.update(dt, state.time, cam.target);
    for (const e of island.worldEmitters(cam.target).concat(town.emitters)) {
      if (e.type === 'smoke') particles.smoke(e.pos, 3, dt);
      else if (e.type === 'ember' && Math.random() < dt * 4) particles.add('glow', { kind: 'ember', x: e.pos[0], y: e.pos[1], z: e.pos[2], vy: 0.8 + Math.random(), max: 1.2 + Math.random(), size: 0.035 });
      else if (e.type === 'mist' && Math.random() < dt * 10) particles.add('alpha', { kind: 'spray', x: e.pos[0] + (Math.random() - 0.5), y: e.pos[1], z: e.pos[2] + (Math.random() - 0.5), vx: (Math.random() - 0.5), vy: 1 + Math.random() * 1.5, vz: (Math.random() - 0.5), max: 0.8, size: 0.1 });
    }
    for (const p of life.sleepSpots || []) if (Math.random() < dt * 0.6) particles.add('glow', { kind: 'sleep', x: p[0], y: p[1] + 0.5, z: p[2], vx: 0.1, vy: 0.35, max: 2.2, size: 0.07 });
    particles.update(dt, state.time, env);
    fx.update(dt);

    const lights = island.worldLights(cam.target).concat(ambient.lights, town.lights, square.lights);
    const score = (L) => Math.hypot(L.pos[0] - cam.target[0], L.pos[2] - cam.target[2]) - (L.shore ? 14 : 0) - (L.kind === 'lighthouse' ? 40 : 0);
    lights.sort((a, b) => score(a) - score(b));
    let n = 0;
    for (const L of lights) {
      if (n >= MAX_LIGHTS) break;
      const t = state.time, s = L.seed || (L.pos[0] * 13 + L.pos[2] * 7) % 50;
      let k = 1;
      if (L.kind === 'fire') k = (0.7 + 0.3 * noise1(t * 8 + s, s) + 0.15 * noise1(t * 21, s + 1)) * env.lampK;
      else if (L.kind === 'lantern') k = env.lampK * (0.92 + 0.08 * noise1(t * 3 + s, s));
      else if (L.kind === 'window') k = env.windowGlow * env.lampK;
      else if (L.kind === 'elder') k = 0.3 + env.night * 0.9;
      else if (L.kind === 'monolith') k = 0.6 + 0.2 * Math.sin(t * 1.5) + env.night * 0.6;
      else if (L.kind === 'lighthouse') k = env.night * (0.5 + 0.7 * Math.max(0, Math.sin(t * 1.4)) ** 6);
      if (k <= 0.01) continue;
      lightPos.set([L.pos[0], L.pos[1], L.pos[2], L.radius], n * 4);
      lightCol.set([L.color[0] * L.intensity * k, L.color[1] * L.intensity * k, L.color[2] * L.intensity * k, 0], n * 4);
      n++;
    }

    island.detailRange = cam.dist < 150 ? 90 : 0;
    const opaque = island.drawables(c.pos).concat(square.drawables(), dyn, tdyn, ldyn);
    if (sel.lesson && sel.n && sel.mesh) opaque.push({ mesh: sel.mesh, bounds: sel.bounds, noShadow: true, tint: 0.45 * (0.5 + 0.5 * Math.sin(state.time * 3)), tintColor: [0.35, 0.35, 0.35] });
    const ls = [v3.dot(env.keyDir, c.right), v3.dot(env.keyDir, c.up)];
    const ll = Math.hypot(ls[0], ls[1]) || 1;
    const r = viewRect();
    const shadowR = clamp(cam.dist * 0.75, 28, 140);
    renderer.render({
      camera: c, env, time: state.time, opaque, water, waterFx: fx, particles,
      lights: { pos: lightPos, color: lightCol, count: n },
      wind: 0.08 + env.wind * 0.2, monolith: square.litHeight(lastKnown),
      shadowCenter: [cam.target[0], 0, cam.target[2]], shadowRadius: shadowR, fogCenter: [cam.target[0], Math.max(60, island.radius()), cam.target[2]],
      tilt: cam.focus === 'overview' || cam.focus === 'map' ? 1 : 0.55, tiltY: 1 - r.cy / innerHeight, raysScale: 1, rayDir: [-ls[0] / ll, -ls[1] / ll],
    });

    // Labels: the nearest few, only when no panel is open.
    const shown = [];
    for (const L of labels) {
      const [x, y, vis] = project(c, L.pos);
      L.el.style.left = x + 'px'; L.el.style.top = y + 'px';
      const d = Math.hypot(L.pos[0] - cam.target[0], L.pos[2] - cam.target[2]);
      L.d = d - L.prio * 25;
      L.on = !ui.view && vis && x > -50 && x < innerWidth + 50 && y > 0 && y < innerHeight;
      if (L.on) shown.push(L);
    }
    shown.sort((a, b) => a.d - b.d);
    // Keep the nearest labels that don't overlap ones already kept.
    const keep = new Set(), boxes = [];
    for (const L of shown) {
      if (keep.size >= (cam.dist > 150 ? 8 : 14)) break;
      const x = parseFloat(L.el.style.left), y = parseFloat(L.el.style.top), w = L.el.offsetWidth || 120;
      if (boxes.some(([bx, by, bw]) => Math.abs(bx - x) < (bw + w) / 2 + 6 && Math.abs(by - y) < 30)) continue;
      boxes.push([x, y, w]);
      keep.add(L);
    }
    for (const L of labels) L.el.style.opacity = keep.has(L) ? 1 : 0;
    const place = (P, show) => {
      const [x, y, vis] = project(c, P.pos);
      P.el.style.left = x + 'px'; P.el.style.top = y + 'px';
      const on = show && vis;
      P.el.style.opacity = on ? 1 : 0;
      P.el.style.pointerEvents = on ? 'auto' : 'none';
    };
    const store = Math.floor(game.s.store);
    pins.store.set(`${plankIcon}${fmt(store)} · collect`);
    place(pins.store, store >= 1 && (!ui.view || ui.view === 'tile'));
    const h = tileOf('harbour');
    pins.raid.pos = [h.x, h.top + 3.2, h.z];
    const rq = ui.session?.kind === 'raid' ? 0 : pinData.raid;
    pins.raid.set(`⚔ Raid · ${rq} on the shore`);
    place(pins.raid, rq > 0 && !ui.view);
    const unread = pinData.unread;
    const ut = unread && island.order.find((x) => x.lesson === unread && x.part === 0);
    if (ut) pins.lesson.pos = [ut.x - 2.1, ut.top + 4.2, ut.z - 2.1];
    pins.lesson.set('❦ Read the lesson');
    place(pins.lesson, !!ut && ui.view !== 'lesson');
    const mk = tileOf('market'), uns = pinData.unsorted;
    pins.market.pos = [mk.x, mk.top + 3.4, mk.z];
    pins.market.set(`⚖ ${uns} new words`);
    place(pins.market, uns > 0 && !ui.view);
    // Watering pins on the nearest orchards with thirsty trees on today's list.
    pins.water.forEach((P, i) => {
      const e = pinData.water[i];
      if (e) { P.pos = [e[0].x, e[0].top + 3, e[0].z]; P.set(`💧 ${e[1].length} thirsty`); P.el.onclick = (ev) => { ev.stopPropagation(); ui.open('water', e[1][0]); }; }
      place(P, !!e && !ui.view && !pinData.unread);
    });
    placeMarks(c);
    pins.dungeons.forEach((P, i) => {
      const t = dunTiles.get(P.src.id)?.[0], d = pinData.dun?.[i];
      if (!t || !d) return place(P, false);
      P.pos = [t.x, t.top + 7.4, t.z];
      P.set(`⚔ ${(P.src.titleEn || P.src.title).replace(/ of the .*/, '')} · <b>${d.g}</b>${d.ready ? ' · forge the key!' : d.open ? ` · ${d.cleared}/${d.total}` : ''}`);
      place(P, !ui.view);
    });
    fpsAcc += dt; fpsN++;
    if (fpsAcc > 0.5) {
      const gpu = renderer.gpuMs != null ? ` · GPU ${renderer.gpuMs.toFixed(2)} ms` : '';
      $('fps').textContent = `${Math.round(fpsN / fpsAcc)} fps${gpu} · ${renderer.stats?.drawn || 0}/${renderer.stats?.total || 0} draws`;
      fpsAcc = fpsN = 0;
    }
    state.cpuMs = (state.cpuMs || 0) * 0.9 + (performance.now() - cpu0) * 0.1;
    if (document.activeElement !== $('time')) $('time').value = state.hours.toFixed(2);
    $('clock').textContent = fmtClock(state.hours) + (state.live ? ' · live' : '');
  }

  window.isle = { world, island, fx, renderer, weather, setWeather, particles, ambient, town, life, square, cam, state, game, ui, openTile, frame3D, setTime: (h) => { state.live = false; $('live').checked = false; state.hours = h; } };
  requestAnimationFrame(frame);
  if (game.welcome) ui.open('letter', 'welcome');
  else if (game.unreadLessons().includes('l1') && !game.s.earned) ui.open('letter', 'intro');
} catch (err) {
  fail(err);
}
