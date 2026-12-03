// Telugu Isle: visual prototype of the island board.
// Bootstrap, camera (overview <-> tile zoom), picking, tile placement, HUD and the frame loop.
// Exposes window.isle for debugging and for agents.

import { createContext } from './engine/gl.js';
import { Renderer } from './engine/renderer.js';
import { WaterFx } from './engine/waterFx.js';
import { Particles } from './engine/particles.js';
import { MAX_LIGHTS } from './engine/shaders.js';
import { mat4, v3, clamp } from './engine/math.js';
import { noise1 } from './engine/noise.js';
import { createMesh, deleteMesh } from './engine/gl.js';
import { MeshBuilder, MAT } from './engine/meshBuilder.js';
import { Island } from './world/island.js';
import { Ambient } from './world/ambient.js';
import { computeEnvironment, WEATHER } from './world/sky.js';
import { HEX_R, TOP, key, hexPos, hexCorner, pixelToHex } from './world/hex.js';
import { STAGES, STAGE_PCT } from './world/props.js';
import { mulberry } from './world/tiles.js';

const $ = (id) => document.getElementById(id);
const canvas = $('view');
const FOV = (30 * Math.PI) / 180;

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

  // ---------------------------------------------------------------- world content (mirrors the proof of concept)
  const t0 = performance.now();
  const START = [
    { q: 0, r: 0, kind: 'plaza', name: 'Square' },
    { q: 1, r: -1, kind: 'market', name: 'Word market' },
    { q: -1, r: 0, kind: 'workshop', name: 'Workshop' },
    { q: 0, r: 1, kind: 'harbour', name: 'Harbour', dockDir: v3.norm([hexPos(0, 2)[0] - hexPos(0, 1)[0], 0, hexPos(0, 2)[1] - hexPos(0, 1)[1]]).filter((_, i) => i !== 1) },
    { q: -1, r: 1, kind: 'board', name: 'Notice board' },
  ];
  const RESERVED = new Set([key(0, 2), key(1, 1)]); // keep the harbour's sea lane open
  START.forEach((d) => island.add({ ...d, trees: [] }));
  let lessonIdx = 0;
  const seeded = mulberry(42);
  const addLesson = (q, r, name, stages, animate = false) => {
    const idx = lessonIdx++;
    const trees = stages.map((s) => ({ stage: s }));
    const due = stages.filter((s, i) => s > 0 && (i * 7 + idx) % 5 === 0).length;
    return island.add({ q, r, kind: 'lesson', idx, name, trees, due }, { animate });
  };
  addLesson(1, 0, 'Lesson 1 · Go & Do', Array.from({ length: 24 }, (_, i) => Math.max(1, Math.min(13, Math.round(13 - i * 0.45 + (seeded() - 0.5) * 4)))));
  addLesson(0, -1, 'Lesson 2', Array.from({ length: 25 }, (_, i) => Math.max(0, Math.min(8, Math.round(7 - i * 0.28 + (seeded() - 0.5) * 3)))));
  addLesson(2, -1, 'Lesson 3', Array.from({ length: 25 }, (_, i) => (i < 9 ? 1 + (i % 3 === 0 ? 1 : 0) : 0)));
  console.log(`Island built in ${(performance.now() - t0).toFixed(0)} ms`);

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

  // ---------------------------------------------------------------- camera
  const cam = { target: island.center(), dist: 60, yaw: Math.PI / 4, pitch: 0.93, distGoal: null, fly: null };
  const fitDist = (radius) => {
    const a = innerWidth / innerHeight, tf = Math.tan(FOV / 2);
    return Math.max((radius * 0.92) / tf, (radius * 1.08) / (tf * a));
  };
  const overviewDist = () => fitDist(island.radius() + 1.5);
  cam.dist = overviewDist();

  function camera() {
    const cp = Math.cos(cam.pitch);
    const off = [Math.sin(cam.yaw) * cp, Math.sin(cam.pitch), Math.cos(cam.yaw) * cp];
    const pos = v3.add(cam.target, v3.scale(off, cam.dist));
    const view = mat4.lookAt(pos, cam.target, [0, 1, 0]);
    const near = Math.max(0.5, cam.dist * 0.2), far = cam.dist * 3 + 400;
    const proj = mat4.perspective(FOV, canvas.width / canvas.height, near, far);
    return { pos, view, proj, viewProj: mat4.multiply(proj, view), near, far, right: [view[0], view[4], view[8]], up: [view[1], view[5], view[9]] };
  }
  const flyTo = (target, dist) => { cam.fly = { from: cam.target.slice(), to: target, t: 0 }; cam.distGoal = dist; };

  function resize() {
    const q = renderer.q;
    const dpr = Math.min(devicePixelRatio || 1, q.maxDpr) * q.scale;
    canvas.width = Math.floor(innerWidth * dpr);
    canvas.height = Math.floor(innerHeight * dpr);
    renderer.resize(canvas.width, canvas.height);
  }
  addEventListener('resize', () => { resize(); if (!zoomTile) cam.distGoal = overviewDist(); });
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
    const t = (y - p0[1]) / (p1[1] - p0[1]);
    return v3.lerp(p0, p1, t);
  }

  // ---------------------------------------------------------------- labels, sheet, placement
  const labelsEl = $('labels');
  const tileLabels = new Map();
  function makeLabel(t) {
    if (!t.name) return;
    const el = document.createElement('div');
    el.className = 'lab';
    el.innerHTML = `<span class="nm">${t.name}</span>${t.due ? `<span class="bd">${t.due}</span>` : ''}`;
    labelsEl.appendChild(el);
    tileLabels.set(t, el);
  }
  island.order.forEach(makeLabel);

  const band = (s) => (s <= 2 ? '#9a6a3e' : s <= 5 ? '#86ad55' : s <= 9 ? '#2f8f8a' : '#e9b23a');
  let zoomTile = null, selTree = -1, treePins = [];
  const sheet = $('sheet'), sbody = $('sheetBody');

  function zoomIn(t) {
    if (placing) togglePlace(false);
    zoomTile = t;
    selTree = -1;
    const portrait = innerWidth < innerHeight;
    const shift = portrait ? HEX_R * 0.3 : HEX_R * 0.1;
    flyTo([t.x + Math.sin(cam.yaw) * shift, TOP, t.z + Math.cos(cam.yaw) * shift], fitDist(HEX_R * (portrait ? 1.2 : 1.42)));
    $('back').hidden = false;
    $('add').hidden = true;
    $('hint').style.opacity = 0;
    treePins.forEach((p) => p.el.remove());
    treePins = (t.trees || []).map((tr, i) => {
      const el = document.createElement('button');
      el.className = 'tn';
      el.textContent = i + 1;
      el.style.background = band(tr.stage);
      el.setAttribute('aria-label', `Tree ${i + 1}, ${STAGES[tr.stage]}`);
      el.onclick = (e) => { e.stopPropagation(); selTree = i; renderSheet(); treePins.forEach((o, k) => o.el.classList.toggle('sel', k === i)); };
      labelsEl.appendChild(el);
      return { el, tr };
    });
    renderSheet();
    sheet.classList.add('on');
  }
  function zoomOut() {
    zoomTile = null;
    treePins.forEach((p) => p.el.remove());
    treePins = [];
    sheet.classList.remove('on');
    $('back').hidden = true;
    $('add').hidden = false;
    flyTo(island.center(), overviewDist());
  }
  $('back').onclick = zoomOut;

  function renderSheet() {
    const t = zoomTile;
    if (!t.trees?.length) {
      sbody.innerHTML = `<h2>${t.name}</h2><div class="sub">A starter tile. Lesson tiles hold the trees.</div>`;
      return;
    }
    const counts = [0, 0, 0, 0];
    t.trees.forEach((tr) => counts[tr.stage <= 2 ? 0 : tr.stage <= 5 ? 1 : tr.stage <= 9 ? 2 : 3]++);
    const cols = ['#9a6a3e', '#86ad55', '#2f8f8a', '#e9b23a'], names = ['Seeds', 'Saplings', 'Trees', 'Old and elder'];
    const tr = t.trees[selTree];
    sbody.innerHTML = `<div class="row" style="justify-content:space-between"><h2>${t.name}</h2><span class="sub">${t.trees.length} trees${t.due ? ` · ${t.due} to water` : ''}</span></div>
      <div class="dist">${counts.map((c, i) => (c ? `<i style="width:${(c / t.trees.length) * 100}%;background:${cols[i]}"></i>` : '')).join('')}</div>
      <div class="sub">${counts.map((c, i) => `<span style="color:${cols[i]};font-weight:600">${c}</span> ${names[i].toLowerCase()}`).join(' · ')}</div>
      ${tr ? `<div class="tree"><div><b>Tree ${selTree + 1}</b> · ${STAGES[tr.stage]}<div class="sub">Stage ${tr.stage + 1} of 14 · ${STAGE_PCT[tr.stage]}</div></div><button class="btn" id="grow"${tr.stage >= 13 ? ' disabled' : ''}>Grow (demo)</button></div>`
        : `<div class="sub" style="margin-top:10px">Tap a numbered tree. Each tree is one set of four sentences.</div>`}`;
    const g = $('grow');
    if (g) g.onclick = () => {
      tr.stage++;
      island.rebuildTile(t);
      treePins[selTree].el.style.background = band(tr.stage);
      const [x, z] = tr.pos;
      for (let i = 0; i < 24; i++) particles.add('glow', { kind: 'ember', x: t.x + x + (Math.random() - 0.5) * 0.8, y: TOP + Math.random() * tr.height, z: t.z + z + (Math.random() - 0.5) * 0.8, vy: 0.6 + Math.random(), max: 1 + Math.random(), size: 0.05 });
      renderSheet();
    };
  }

  let placing = false, ghosts = [], ghostMesh = null;
  function togglePlace(on) {
    placing = on;
    $('add').classList.toggle('on', on);
    $('add').textContent = on ? 'Cancel' : 'Add lesson tile';
    ghosts.forEach((g) => g.el.remove());
    ghosts = [];
    deleteMesh(gl, ghostMesh);
    ghostMesh = null;
    if (!on) return;
    const mb = new MeshBuilder();
    for (const { q, r } of island.frontier(RESERVED)) {
      const [x, z] = hexPos(q, r);
      for (let i = 0; i < 6; i++) {
        const a = hexCorner(i, HEX_R * 0.78), b = hexCorner(i + 1, HEX_R * 0.78), c = hexCorner(i + 1, HEX_R * 0.9), d = hexCorner(i, HEX_R * 0.9);
        mb.quad([x + a[0], 0.12, z + a[1]], [x + d[0], 0.12, z + d[1]], [x + c[0], 0.12, z + c[1]], [x + b[0], 0.12, z + b[1]], [1.0, 0.85, 0.45], MAT.GLOW, { n: [0, 1, 0] });
      }
      const el = document.createElement('div');
      el.className = 'lab';
      el.innerHTML = '<span class="nm">+</span>';
      labelsEl.appendChild(el);
      ghosts.push({ q, r, x, z, el });
    }
    ghostMesh = createMesh(gl, mb.toFloat32());
    toast('Tap a glowing spot in the water to raise a new lesson tile.');
  }
  $('add').onclick = () => togglePlace(!placing);

  function place(q, r) {
    togglePlace(false);
    const n = lessonIdx + 1;
    const t = addLesson(q, r, 'Lesson ' + n, Array.from({ length: 25 }, () => 0), true);
    makeLabel(t);
    toast(`Lesson ${n} rises from the sea. 25 mounds, ready for seeds.`);
    setTimeout(() => { if (!zoomTile) cam.distGoal = overviewDist(); }, 2000);
  }

  function toast(m) {
    const h = $('hint');
    h.textContent = m;
    h.style.opacity = 1;
    clearTimeout(toast.t);
    toast.t = setTimeout(() => (h.style.opacity = 0), 3200);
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
    if (down.rotate) { cam.yaw -= dx * 0.006; cam.pitch = clamp(cam.pitch + dy * 0.004, 0.55, 1.35); return; }
    const upp = (2 * cam.dist * Math.tan(FOV / 2)) / innerHeight;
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
    if (e.code === 'KeyQ') cam.yaw += 0.15;
    if (e.code === 'KeyE') cam.yaw -= 0.15;
    if (e.code === 'Escape' && zoomTile) zoomOut();
    if (e.code === 'KeyH') document.body.classList.toggle('clean');
  });

  let lastCam = camera();
  function tap(sx, sy) {
    if (placing) {
      const p = groundAt(lastCam, sx, sy, 0);
      const h = pixelToHex(p[0], p[2]);
      if (ghosts.some((g) => g.q === h.q && g.r === h.r)) place(h.q, h.r);
      return;
    }
    const p = groundAt(lastCam, sx, sy, TOP);
    const h = pixelToHex(p[0], p[2]);
    const t = island.get(h.q, h.r);
    if (!t) return;
    if (zoomTile !== t) zoomIn(t);
  }

  // ---------------------------------------------------------------- ambience controls
  const state = { live: true, hours: 16.5, time: 0 };
  const nowHours = () => { const d = new Date(); return d.getHours() + d.getMinutes() / 60; };
  state.hours = nowHours();
  $('time').addEventListener('input', (e) => { state.live = false; $('live').checked = false; state.hours = parseFloat(e.target.value); });
  $('live').addEventListener('change', (e) => { state.live = e.target.checked; });
  document.querySelectorAll('[data-hour]').forEach((b) => b.addEventListener('click', () => { state.live = false; $('live').checked = false; state.hours = parseFloat(b.dataset.hour); }));
  $('tilt').addEventListener('change', (e) => (renderer.settings.tiltShift = e.target.checked));
  $('rays').addEventListener('change', (e) => (renderer.settings.rays = e.target.checked));
  $('boat').addEventListener('click', () => {
    const c = island.center(), R = island.radius() + 6, a = Math.random() * Math.PI * 2;
    fx.ring(c[0] + Math.cos(a) * R, c[2] + Math.sin(a) * R, 2.5);
    particles.splash(c[0] + Math.cos(a) * R, c[2] + Math.sin(a) * R, 50, 1.1);
  });
  // Weather: live values ease toward the selected preset; snow settles and melts slowly.
  const weather = { name: 'clear', live: { ...WEATHER.clear, snowCover: 0, flash: 0 }, nextBolt: 6, bolt: 0 };
  const setWeather = (name) => {
    weather.name = name;
    document.querySelectorAll('[data-weather]').forEach((b) => b.classList.toggle('on', b.dataset.weather === name));
  };
  document.querySelectorAll('[data-weather]').forEach((b) => b.addEventListener('click', () => setWeather(b.dataset.weather)));
  setWeather('clear');
  function updateWeather(dt) {
    const w = weather.live, tgt = WEATHER[weather.name];
    for (const k of Object.keys(tgt)) w[k] += (tgt[k] - w[k]) * Math.min(1, dt * 0.6);
    w.snowCover += ((tgt.snow > 0.5 ? 1 : 0) - w.snowCover) * Math.min(1, dt * (tgt.snow > 0.5 ? 0.12 : 0.25));
    // Lightning: a bright double flicker every few seconds during storms.
    weather.nextBolt -= dt;
    if (w.storm > 0.6 && weather.nextBolt <= 0) { weather.bolt = 0.45; weather.nextBolt = 3 + Math.random() * 7; }
    weather.bolt = Math.max(0, weather.bolt - dt);
    const b = weather.bolt;
    w.flash = b > 0 ? (b > 0.35 ? 1 : b > 0.27 ? 0.15 : b > 0.18 ? 0.8 : b / 0.18 * 0.3) * w.storm : 0;
  }
  $('quality').addEventListener('change', (e) => { renderer.setQuality(e.target.checked ? 'mobile' : 'high'); resize(); });

  const fmt = (h) => `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.floor((h % 1) * 60)).padStart(2, '0')}`;

  // ---------------------------------------------------------------- frame loop
  const lightPos = new Float32Array(MAX_LIGHTS * 4), lightCol = new Float32Array(MAX_LIGHTS * 4);
  let last = performance.now(), running = true, fpsAcc = 0, fpsN = 0;
  document.addEventListener('visibilitychange', () => { running = !document.hidden; if (running) { last = performance.now(); requestAnimationFrame(frame); } });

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
      if (Math.abs(cam.dist - cam.distGoal) < 0.3) cam.dist = cam.distGoal;
      if (Math.abs(cam.dist - cam.distGoal) < 0.01) cam.distGoal = null;
    }
    const c = camera();
    lastCam = c;

    island.update(dt);
    for (const ev of island.events.splice(0)) {
      if (ev.type === 'emerge') {
        fx.ring(ev.x, ev.z, HEX_R * 1.6);
        for (let i = 0; i < 6; i++) { const a = hexCorner(i, HEX_R); particles.splash(ev.x + a[0], ev.z + a[1], 20, 1.1); }
      }
    }
    if (island.coastDirty) { fx.updateCoast(island.coast()); island.coastDirty = false; }

    const dyn = ambient.update(dt, state.time, { island, water: fx, particles, env, target: cam.target });
    for (const e of island.worldEmitters()) {
      if (e.type === 'smoke') particles.smoke(e.pos, 3, dt);
      else if (e.type === 'ember' && Math.random() < dt * 4) particles.add('glow', { kind: 'ember', x: e.pos[0], y: e.pos[1], z: e.pos[2], vy: 0.8 + Math.random(), max: 1.2 + Math.random(), size: 0.035 });
    }
    particles.update(dt, state.time, env);
    fx.update(dt);

    // Lights: nearest to the camera target, with flicker.
    const lights = island.worldLights().concat(ambient.lights);
    // Nearest lights first; lights near the water get a bonus so the sea keeps its reflections.
    const score = (L) => Math.hypot(L.pos[0] - cam.target[0], L.pos[2] - cam.target[2]) - (L.shore ? 14 : 0);
    lights.sort((a, b) => score(a) - score(b));
    let n = 0;
    for (const L of lights) {
      if (n >= MAX_LIGHTS) break;
      const t = state.time, s = L.seed || 0;
      let k = 1;
      if (L.kind === 'fire') k = (0.7 + 0.3 * noise1(t * 8 + s, s) + 0.15 * noise1(t * 21, s + 1)) * env.lampK;
      else if (L.kind === 'lantern') k = env.lampK * (0.92 + 0.08 * noise1(t * 3 + s, s));
      else if (L.kind === 'window') k = env.windowGlow * env.lampK;
      else if (L.kind === 'elder') k = 0.3 + env.night * 0.9;
      else if (L.kind === 'monolith') k = 0.6 + 0.4 * Math.sin(t * 1.5) * 0.5 + env.night * 0.6;
      if (k <= 0.01) continue;
      lightPos.set([L.pos[0], L.pos[1], L.pos[2], L.radius], n * 4);
      lightCol.set([L.color[0] * L.intensity * k, L.color[1] * L.intensity * k, L.color[2] * L.intensity * k, 0], n * 4);
      n++;
    }

    const opaque = island.drawables().concat(dyn);
    if (ghostMesh) opaque.push({ mesh: ghostMesh, noShadow: true, tint: 1, tintColor: [0.6 + 0.4 * Math.sin(state.time * 4), 0.6 + 0.4 * Math.sin(state.time * 4), 0.6 + 0.4 * Math.sin(state.time * 4)] });
    const ls = [v3.dot(env.keyDir, c.right), v3.dot(env.keyDir, c.up)];
    const ll = Math.hypot(ls[0], ls[1]) || 1;
    const ic = island.center();
    const words = 0.62; // fraction of the monolith lit (words known); demo value
    renderer.render({
      camera: c, env, time: state.time, opaque, water, waterFx: fx, particles,
      lights: { pos: lightPos, color: lightCol, count: n },
      wind: 0.08 + env.wind * 0.2, monolith: TOP + 0.55 + words * 3.1,
      shadowCenter: [ic[0], 0, ic[2]], shadowRadius: island.radius() + 22, fogCenter: [ic[0], island.radius(), ic[2]],
      tilt: zoomTile ? 0.55 : 1, raysScale: 1, rayDir: [-ls[0] / ll, -ls[1] / ll],
    });

    // Labels
    for (const [t, el] of tileLabels) {
      const [x, y, vis] = project(c, [t.x, TOP + t.yOff + 3.6, t.z]);
      el.style.left = x + 'px'; el.style.top = y + 'px';
      el.style.opacity = !zoomTile && vis && !t.rise ? 1 : 0;
    }
    if (zoomTile) for (const { el, tr } of treePins) {
      if (!tr.pos) continue;
      const [x, y] = project(c, [zoomTile.x + tr.pos[0], TOP + tr.height + 0.35, zoomTile.z + tr.pos[1]]);
      el.style.left = x + 'px'; el.style.top = y + 'px';
    }
    for (const g of ghosts) { const [x, y] = project(c, [g.x, 0.5, g.z]); g.el.style.left = x + 'px'; g.el.style.top = y + 'px'; }

    fpsAcc += dt; fpsN++;
    if (fpsAcc > 0.5) {
      const gpu = renderer.gpuMs != null ? ` · GPU ${renderer.gpuMs.toFixed(2)} ms` : '';
      $('fps').textContent = `${Math.round(fpsN / fpsAcc)} fps${gpu}`;
      fpsAcc = fpsN = 0;
    }
    if (document.activeElement !== $('time')) $('time').value = state.hours.toFixed(2);
    $('clock').textContent = fmt(state.hours) + (state.live ? ' · live' : '');
  }

  window.isle = { island, fx, renderer, weather, setWeather, particles, ambient, cam, state, zoomIn, zoomOut, place, togglePlace, setTime: (h) => { state.live = false; $('live').checked = false; state.hours = h; } };
  cam.target = v3.add(island.center(), [0, 0, 0]);
  requestAnimationFrame(frame);
  setTimeout(() => ($('hint').style.opacity = 0), 5000);
} catch (err) {
  fail(err);
}
