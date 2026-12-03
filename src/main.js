// Telugu Isle · phase 1 demo: the island board plus the core loop.
// Bootstrap, island layout (with the three-hex lumber mill), camera framing around the UI panel,
// game -> world wiring (planks, crabs, villagers, trees, builds), 3D pins and the demo drawer.
// Exposes window.isle for debugging and for agents.

import { createContext } from './engine/gl.js';
import { Renderer } from './engine/renderer.js';
import { WaterFx } from './engine/waterFx.js';
import { Particles } from './engine/particles.js';
import { MAX_LIGHTS } from './engine/shaders.js';
import { v3, clamp, mat4 } from './engine/math.js';
import { noise1 } from './engine/noise.js';
import { Island } from './world/island.js';
import { Ambient } from './world/ambient.js';
import { Town, MILL_HEXES } from './world/town.js';
import { computeEnvironment, WEATHER } from './world/sky.js';
import { HEX_R, TOP, hexPos, pixelToHex } from './world/hex.js';
import { Game, STAGES, dayIndex } from './game/state.js';
import { UI } from './game/panel.js';
import { LESSONS } from './game/content.js';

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
  const fx = new WaterFx(ctx, renderer.shaders);
  const particles = new Particles(gl);
  const island = new Island(gl);
  const ambient = new Ambient(gl);
  const game = new Game();

  // ---------------------------------------------------------------- island layout
  const world = { get builds() { return game.s.builds; }, get milestones() { return game.s.milestones; } };
  const dock = v3.norm([hexPos(0, 2)[0] - hexPos(0, 1)[0], 0, hexPos(0, 2)[1] - hexPos(0, 1)[1]]);
  const treeDefs = () => game.trees().map((t) => ({ stage: t.stage, withered: t.withered }));
  const L1 = LESSONS[0];
  const START = [
    { q: 0, r: 0, kind: 'plaza', name: 'The square' },
    { q: 1, r: 0, kind: 'lesson', idx: 0, name: `Lesson ${L1.number} · ${L1.title}`, trees: treeDefs() },
    { q: 1, r: -1, kind: 'village', name: 'Village' },
    { q: 0, r: 1, kind: 'harbour', name: 'Harbour', dockDir: [dock[0], dock[2]] },
    { q: 1, r: -2, kind: 'forest', name: 'The old wood' },
    { q: MILL_HEXES.yard[0], r: MILL_HEXES.yard[1], kind: 'millground', part: 'yard', group: 'mill' },
    { q: MILL_HEXES.saw[0], r: MILL_HEXES.saw[1], kind: 'millground', part: 'saw', group: 'mill' },
    { q: MILL_HEXES.house[0], r: MILL_HEXES.house[1], kind: 'millground', part: 'house', group: 'mill' },
  ];
  START.forEach((d) => island.add({ trees: [], ...d, world }));
  const tileOf = (kind) => island.order.find((t) => t.kind === kind);
  const town = new Town(gl, island, particles, fx);
  town.buildStatic(game.s.builds);
  town.setWood(game.s.wood);
  town.shown = town.target;
  town.rebuildYard();

  // Ocean surface: one big quad at y = 0.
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
  const cam = { target: island.center(), dist: 60, yaw: Math.PI / 4, pitch: 0.93, distGoal: null, fly: null, shift: [0, 0], shiftGoal: [0, 0], focus: 'overview' };
  // The part of the screen not covered by the panel (and roughly by the HUD).
  function viewRect() {
    const on = document.body.classList.contains('panel-on');
    const portrait = innerWidth <= innerHeight;
    if (!on) return { w: innerWidth, h: innerHeight - 70, cx: innerWidth / 2, cy: innerHeight / 2 + 30 };
    if (portrait) { const h = innerHeight * 0.36; return { w: innerWidth, h: h - 40, cx: innerWidth / 2, cy: h / 2 + 24 }; }
    const pw = Math.min(440, innerWidth * 0.46) + 24;
    return { w: innerWidth - pw, h: innerHeight - 40, cx: (innerWidth - pw) / 2, cy: innerHeight / 2 + 20 };
  }
  const fitDist = (radius) => { const r = viewRect(); return ((radius * innerHeight) / (TF * Math.min(r.w, r.h))) * 1.05; };
  const overviewDist = () => fitDist(island.radius() + 1.5);
  cam.dist = overviewDist();

  function camera() {
    const cp = Math.cos(cam.pitch);
    const off = [Math.sin(cam.yaw) * cp, Math.sin(cam.pitch), Math.cos(cam.yaw) * cp];
    const pos = v3.add(cam.target, v3.scale(off, cam.dist));
    const view = mat4.lookAt(pos, cam.target, [0, 1, 0]);
    const near = Math.max(0.5, cam.dist * 0.2), far = cam.dist * 3 + 400;
    const proj = mat4.perspective(FOV, canvas.width / canvas.height, near, far);
    // Lens shift: keep the focus centred in the uncovered part of the screen.
    proj[8] = -cam.shift[0];
    proj[9] = -cam.shift[1];
    return { pos, view, proj, viewProj: mat4.multiply(proj, view), near, far, right: [view[0], view[4], view[8]], up: [view[1], view[5], view[9]] };
  }
  const flyTo = (target, dist) => { cam.fly = { from: cam.target.slice(), to: target, t: 0 }; cam.distGoal = dist; };
  function frame3D(kind, arg = cam.focusArg) {
    cam.focus = kind;
    cam.focusArg = arg;
    cam.pitchGoal = kind === 'saw' ? 0.66 : 0.93;
    const r = viewRect();
    cam.shiftGoal = [(r.cx - innerWidth / 2) / (innerWidth / 2), -(r.cy - innerHeight / 2) / (innerHeight / 2)];
    if (kind === 'overview' || kind === 'raid') flyTo(island.center(), overviewDist());
    else if (kind === 'mill') flyTo(v3.lerp(town.center(), [town.wheelPos[0], TOP, town.wheelPos[2]], 0.3), fitDist(HEX_R * 2.3));
    else if (kind === 'saw') flyTo(town.sawFocus(), fitDist(HEX_R * 1.2));
    else if (kind === 'tile') flyTo([arg.x, TOP, arg.z], fitDist(HEX_R * 1.15));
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

  // ---------------------------------------------------------------- UI and the game -> world wiring
  let zoomTile = null, lastCam = camera();
  const screenOf = (p) => { const s = project(lastCam, p); return [s[0], s[1]]; };
  const collected = (n) => { if (n) { town.from(town.barnDoor); ui.pop(n, screenOf(town.barnDoor)); } };
  const ui = new UI(game, {
    chop: () => town.chop(),
    collected,
    planted: () => { rebuildTrees(); const t = tileOf('lesson'); sparkle([t.x, TOP + 1, t.z], 60); },
    currentTile: () => zoomTile,
    openKind: (kind) => openTile(tileOf(kind)),
    onOpen: (view) => {
      if (view !== 'tile') { zoomTile = null; clearTreePins(); }
      if (view === 'raid') frame3D('raid');
      else if (view === 'order' || view === 'mill') frame3D('saw');
      else if (view === 'lesson') frame3D('tile', tileOf('lesson'));
      else if (view === 'build' || view === 'letter') frame3D('overview');
    },
    onClose: () => { zoomTile = null; clearTreePins(); frame3D('overview'); },
  });

  const sparkle = (p, n = 30, kind = 'spark') => {
    for (let i = 0; i < n; i++) particles.add('glow', { kind, x: p[0] + (Math.random() - 0.5) * 2, y: p[1] + Math.random() * 1.5, z: p[2] + (Math.random() - 0.5) * 2, vy: 0.6 + Math.random() * 1.2, max: 1 + Math.random(), size: 0.07 });
  };
  let treeSig = '';
  function rebuildTrees(force = false) {
    const defs = treeDefs();
    const sig = JSON.stringify(defs);
    if (!force && sig === treeSig) return;
    treeSig = sig;
    const t = tileOf('lesson');
    t.trees = defs;
    island.rebuildTile(t);
    if (zoomTile === t) makeTreePins(t);
  }
  const BUILD_SITE = { saw: 'mill', store: 'mill', cottage: 'village', windmill: 'village', lanterns: 'plaza', pier: 'harbour', lighthouse: 'harbour' };
  game.on((ev) => {
    if (ev.type === 'wood' && ev.src === 'stage') { const t = tileOf('lesson'); town.from([t.x, TOP + 2, t.z]); }
    if (ev.type === 'stage') { rebuildTrees(); const t = tileOf('lesson'); const tr = t.trees[+ev.tree.split(':')[1]]; sparkle([t.x + (tr?.pos?.[0] || 0), TOP + 1, t.z + (tr?.pos?.[1] || 0)], 50); }
    if (ev.type === 'milestone') { const p = tileOf('plaza'); island.rebuildTile(p); sparkle([p.x, TOP + 3, p.z], 80); town.from([p.x, TOP + 3, p.z]); }
    if (ev.type === 'villager') town.arrive(1);
    if (ev.type === 'wake') { const v = tileOf('village'); sparkle([v.x, TOP + 1, v.z], 10); }
    if (ev.type === 'build') {
      const before = town.shown;
      town.setWood(game.s.wood);
      const where = BUILD_SITE[ev.id];
      let site;
      if (where === 'mill') { town.buildStatic(game.s.builds); site = ev.id === 'saw' ? [town.center()[0] - 4, TOP + 5, town.center()[2] - 2] : town.barnDoor; }
      else { const t = tileOf(where); island.rebuildTile(t); site = [t.x, TOP + 2, t.z]; }
      town.spend(before, site);
      sparkle(site, 50);
      if (ui.view === 'build') { if (where === 'mill') frame3D('mill'); else frame3D('tile', tileOf(where)); }
    }
    if (ev.type === 'reset' || ev.type === 'time') {
      island.order.forEach((t) => island.rebuildTile(t));
      rebuildTrees(true);
      town.buildStatic(game.s.builds);
      town.setWood(game.s.wood);
      if (ev.type === 'reset') { town.shown = town.target; town.yardDirty = true; town.walkers = []; }
    }
  });
  rebuildTrees(true);

  // ---------------------------------------------------------------- labels, pins, tile taps
  const labelsEl = $('labels');
  const labels = [];
  const label = (text, pos) => {
    const el = document.createElement('div');
    el.className = 'lab';
    el.innerHTML = `<span class="nm">${text}</span>`;
    labelsEl.appendChild(el);
    labels.push({ el, pos });
  };
  for (const t of island.order) if (t.name) label(t.name, [t.x, TOP + (t.kind === 'lesson' ? 4.6 : 3.4), t.z]);
  label('Lumber mill', [town.center()[0] - 3, TOP + 5.2, town.center()[2] - 3]);
  const pin = (cls, pos, onclick) => {
    const el = document.createElement('button');
    el.className = `pin ${cls}`;
    el.onclick = (e) => { e.stopPropagation(); onclick(); };
    labelsEl.appendChild(el);
    return { el, pos, set(h) { if (el._h !== h) { el.innerHTML = `<span class="nm">${h}</span>`; el._h = h; } } };
  };
  const plankIcon = '<svg><use href="#plank"/></svg>';
  const pins = {
    store: pin('store', town.W('yard', 0, TOP + 4.1, -2.2), () => { collected(game.collect()); ui.refreshHud(); }),
    raid: pin('raid pulse', [tileOf('harbour').x, TOP + 3.2, tileOf('harbour').z], () => ui.open('raid')),
    lesson: pin('lesson pulse', [tileOf('lesson').x - 2.1, TOP + 4.2, tileOf('lesson').z - 2.1], () => ui.open('lesson', 'l1')),
  };

  let treePins = [];
  function clearTreePins() { treePins.forEach((p) => p.el.remove()); treePins = []; }
  function makeTreePins(t) {
    clearTreePins();
    const info = game.trees();
    treePins = (t.trees || []).map((tr, i) => {
      const el = document.createElement('button');
      el.className = `tn ${info[i].withered ? 'wither' : ''}`;
      el.innerHTML = `<span>${info[i].name} · ${STAGES[info[i].stage]}</span>`;
      el.onclick = (e) => { e.stopPropagation(); if (game.s.read.l1) ui.open('mill', info[i].key); else ui.open('lesson', 'l1'); };
      labelsEl.appendChild(el);
      return { el, tr };
    });
  }
  function openTile(t) {
    if (!t) return;
    ui.open('tile', t);
    zoomTile = t;
    if (t.group === 'mill') { frame3D('mill'); clearTreePins(); return; }
    frame3D('tile', t);
    if (t.kind === 'lesson') makeTreePins(t); else clearTreePins();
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
      cam.dist = clamp((dist0 * pinch0) / Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), 7, 220);
      if (down) down.moved = 99;
      return;
    }
    if (!down) return;
    down.moved += Math.abs(dx) + Math.abs(dy);
    if (down.moved < 6) return;
    cam.fly = null;
    if (down.rotate) { cam.yaw -= dx * 0.006; cam.pitch = clamp(cam.pitch + dy * 0.004, 0.55, 1.35); cam.pitchGoal = null; town.spots = null; return; }
    const upp = (2 * cam.dist * TF) / innerHeight;
    const right = [Math.cos(cam.yaw), 0, -Math.sin(cam.yaw)], fwd = [-Math.sin(cam.yaw), 0, -Math.cos(cam.yaw)];
    cam.target = v3.add(cam.target, v3.add(v3.scale(right, -dx * upp), v3.scale(fwd, (dy * upp) / Math.sin(cam.pitch))));
  });
  canvas.addEventListener('pointerup', (e) => {
    ptrs.delete(e.pointerId);
    if (down && down.moved < 6 && !ptrs.size && !down.rotate) tap(e.clientX, e.clientY);
    if (!ptrs.size) down = null;
  });
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); cam.distGoal = null; cam.dist = clamp(cam.dist * (1 + e.deltaY * 0.001), 7, 220); }, { passive: false });
  addEventListener('keydown', (e) => {
    if (e.target.closest?.('input')) return;
    if (e.code === 'KeyQ') { cam.yaw += 0.15; town.spots = null; }
    if (e.code === 'KeyE') { cam.yaw -= 0.15; town.spots = null; }
    if (e.code === 'KeyH') document.body.classList.toggle('clean');
  });
  function tap(sx, sy) {
    const p = groundAt(lastCam, sx, sy, TOP);
    const h = pixelToHex(p[0], p[2]);
    const t = island.get(h.q, h.r);
    if (t && !(zoomTile === t && ui.view === 'tile')) openTile(t);
  }

  // ---------------------------------------------------------------- demo drawer: ambience + game clock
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
  document.querySelectorAll('[data-sim]').forEach((b) => b.addEventListener('click', () => {
    b.disabled = true;
    setTimeout(() => { game.simulate(+b.dataset.sim); b.disabled = false; ui.close(); afterClockChange(); ui.toast('Simulated', `${b.dataset.sim} days of honest practice`); }, 30);
  }));
  $('resetSave').onclick = () => { if (confirm('Start the island over from day one?')) { game.reset(); ui.close(); ui.refreshHud(); ui.open('letter', 'intro'); } };

  // ---------------------------------------------------------------- frame loop
  const lightPos = new Float32Array(MAX_LIGHTS * 4), lightCol = new Float32Array(MAX_LIGHTS * 4);
  let last = performance.now(), running = true, fpsAcc = 0, fpsN = 0, slow = 0, saveT = 15;
  document.addEventListener('visibilitychange', () => {
    running = !document.hidden;
    if (!running) game.save();
    else { last = performance.now(); game.accrue(); game.rollDay(); ui.refreshHud(); requestAnimationFrame(frame); }
  });
  addEventListener('pagehide', () => game.save());
  const fmtClock = (h) => `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.floor((h % 1) * 60)).padStart(2, '0')}`;
  const day0 = dayIndex(Date.now());

  function frame(now) {
    if (!running) return;
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    state.time += dt;
    if (state.live) state.hours = nowHours();
    updateWeather(dt);
    const env = computeEnvironment(state.hours, weather.live);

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
    const camDir = v3.norm([Math.sin(cam.yaw), 0, Math.cos(cam.yaw)]);

    // Game -> world sync, twice a second.
    slow -= dt;
    if (slow <= 0) {
      slow = 0.5;
      game.accrue();
      town.setStore(game.s.store / game.storeCap());
      const nap = game.napping().length;
      town.setVillagers(game.villagers().length - nap, nap);
      town.setCrabs(ui.raidRemaining());
      rebuildTrees();
      if ((saveT -= 0.5) <= 0) { saveT = 15; game.save(); }
      if (game.today() !== game.s.today.day) { game.rollDay(); ui.refreshHud(); }
      $('gameDay').textContent = `${dayIndex(game.now()) - day0 === 0 ? 'today' : `+${dayIndex(game.now()) - day0} days`} · ${new Date(game.now()).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' })}`;
      $('rate').textContent = `+${Math.round(game.rate()).toLocaleString('en-US')} / hour · ${Math.floor(game.s.store).toLocaleString('en-US')} waiting`;
    }
    town.setWood(game.s.wood);

    island.update(dt);
    if (island.coastDirty) { fx.updateCoast(island.coast()); island.coastDirty = false; }
    const dyn = ambient.update(dt, state.time, { island, water: fx, particles, env, target: cam.target });
    const tdyn = town.update(dt, state.time, env, camDir);
    for (const e of island.worldEmitters().concat(town.emitters)) {
      if (e.type === 'smoke') particles.smoke(e.pos, 3, dt);
      else if (e.type === 'ember' && Math.random() < dt * 4) particles.add('glow', { kind: 'ember', x: e.pos[0], y: e.pos[1], z: e.pos[2], vy: 0.8 + Math.random(), max: 1.2 + Math.random(), size: 0.035 });
    }
    particles.update(dt, state.time, env);
    fx.update(dt);

    const lights = island.worldLights().concat(ambient.lights, town.lights);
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
      else if (L.kind === 'monolith') k = 0.6 + 0.4 * Math.sin(t * 1.5) * 0.5 + env.night * 0.6;
      else if (L.kind === 'lighthouse') k = env.night * (0.5 + 0.7 * Math.max(0, Math.sin(t * 1.4)) ** 6);
      if (k <= 0.01) continue;
      lightPos.set([L.pos[0], L.pos[1], L.pos[2], L.radius], n * 4);
      lightCol.set([L.color[0] * L.intensity * k, L.color[1] * L.intensity * k, L.color[2] * L.intensity * k, 0], n * 4);
      n++;
    }

    const opaque = island.drawables().concat(dyn, tdyn);
    const ls = [v3.dot(env.keyDir, c.right), v3.dot(env.keyDir, c.up)];
    const ll = Math.hypot(ls[0], ls[1]) || 1;
    const ic = island.center();
    const settledFrac = Math.min(1, game.settledCount() / Math.max(1, Object.keys(game.s.words).length));
    const r = viewRect();
    renderer.render({
      camera: c, env, time: state.time, opaque, water, waterFx: fx, particles,
      lights: { pos: lightPos, color: lightCol, count: n },
      wind: 0.08 + env.wind * 0.2, monolith: TOP + 0.55 + (game.s.milestones >= 2 ? 3.1 : 1.8 * settledFrac),
      shadowCenter: [ic[0], 0, ic[2]], shadowRadius: island.radius() + 22, fogCenter: [ic[0], island.radius(), ic[2]],
      tilt: cam.focus === 'overview' ? 1 : 0.55, tiltY: 1 - r.cy / innerHeight, raysScale: 1, rayDir: [-ls[0] / ll, -ls[1] / ll],
    });

    // Labels and pins.
    for (const L of labels) {
      const [x, y, vis] = project(c, L.pos);
      L.el.style.left = x + 'px'; L.el.style.top = y + 'px';
      L.el.style.opacity = !ui.view && vis ? 1 : 0;
    }
    const place = (P, show) => {
      const [x, y, vis] = project(c, P.pos);
      P.el.style.left = x + 'px'; P.el.style.top = y + 'px';
      const on = show && vis;
      P.el.style.opacity = on ? 1 : 0;
      P.el.style.pointerEvents = on ? 'auto' : 'none';
    };
    const store = Math.floor(game.s.store);
    pins.store.set(`${plankIcon}${store.toLocaleString('en-US')} · collect`);
    place(pins.store, store >= 1 && (!ui.view || ui.view === 'tile'));
    const rq = game.raidQueue().length;
    pins.raid.set(`⚔ Raid · ${rq} on the shore`);
    place(pins.raid, rq > 0 && !ui.view);
    pins.lesson.set('❦ Read the lesson');
    place(pins.lesson, !game.s.read.l1 && ui.view !== 'lesson');
    if (zoomTile) for (const { el, tr } of treePins) {
      if (!tr.pos) continue;
      const [x, y] = project(c, [zoomTile.x + tr.pos[0], TOP + tr.height + 0.4, zoomTile.z + tr.pos[1]]);
      el.style.left = x + 'px'; el.style.top = y + 'px';
    }

    fpsAcc += dt; fpsN++;
    if (fpsAcc > 0.5) {
      const gpu = renderer.gpuMs != null ? ` · GPU ${renderer.gpuMs.toFixed(2)} ms` : '';
      $('fps').textContent = `${Math.round(fpsN / fpsAcc)} fps${gpu}`;
      fpsAcc = fpsN = 0;
    }
    if (document.activeElement !== $('time')) $('time').value = state.hours.toFixed(2);
    $('clock').textContent = fmtClock(state.hours) + (state.live ? ' · live' : '');
  }

  window.isle = { island, fx, renderer, weather, setWeather, particles, ambient, town, cam, state, game, ui, openTile, frame3D, setTime: (h) => { state.live = false; $('live').checked = false; state.hours = h; } };
  requestAnimationFrame(frame);
  if (game.welcome) ui.open('letter', 'welcome');
  else if (!Object.keys(game.s.read).length && !game.s.earned) ui.open('letter', 'intro');
} catch (err) {
  fail(err);
}
