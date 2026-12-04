// Frame graph:
//  1. shadow map fitted to the island (sun or moon)
//  2. opaque scene (seabed, hex columns, props, boats, gulls) into an (optionally MSAA) HDR target
//  3. resolve / copy to `refr` (color + depth) for refraction
//  4. water surface (shader-only: refraction, depth tint, coastline SDF, analytic wakes/rings) + soft particles
//  5. bloom + blur chains, then composite: tilt-shift, light shafts, rain/snow, grading
//
// Quality presets trade cost for looks; 'mobile' is the target for phones.

import { Shader, createTarget, deleteTarget, bindTarget, blit, drawMesh, drawInstanced } from './gl.js';
import { SHADERS, MAX_LIGHTS } from './shaders.js';
import { mat4, v3 } from './math.js';

const IDENTITY = mat4.identity();

// Frustum planes (a, b, c, d) from a view-projection matrix; works for perspective and ortho.
function frustum(m) {
  const row = (i) => [m[i], m[4 + i], m[8 + i], m[12 + i]];
  const r0 = row(0), r1 = row(1), r2 = row(2), r3 = row(3);
  return [[1, r0], [-1, r0], [1, r1], [-1, r1], [1, r2], [-1, r2]].map(([s, r]) => {
    const p = [r3[0] + s * r[0], r3[1] + s * r[1], r3[2] + s * r[2], r3[3] + s * r[3]];
    const l = Math.hypot(p[0], p[1], p[2]) || 1;
    return [p[0] / l, p[1] / l, p[2] / l, p[3] / l];
  });
}
// Bounds: [x, y, z, radius]. Items without bounds are always drawn.
const inside = (planes, b) => !b || planes.every((p) => p[0] * b[0] + p[1] * b[1] + p[2] * b[2] + p[3] > -b[3]);

export const QUALITY = {
  high: { scale: 1, maxDpr: 2, msaa: true, shadowSize: 2048, shadowTaps: 8, bloomLevels: 5, blur: true },
  mobile: { scale: 0.75, maxDpr: 1.5, msaa: false, shadowSize: 1024, shadowTaps: 4, bloomLevels: 3, blur: true },
};

export class Renderer {
  constructor(ctx) {
    this.ctx = ctx;
    const gl = (this.gl = ctx.gl);
    this.shaders = {};
    for (const [name, [vs, fs]] of Object.entries(SHADERS)) this.shaders[name] = new Shader(gl, vs, fs, name);
    this.emptyVao = gl.createVertexArray();
    this.settings = { bloom: true, tiltShift: true, rays: true, shadows: true, quality: 'high' };
    this.w = this.h = 0;
    this.timerExt = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    this.queries = [];
    this.gpuMs = null;
    this.setQuality('high');
  }

  get q() { return QUALITY[this.settings.quality]; }

  setQuality(name) {
    this.settings.quality = name;
    deleteTarget(this.gl, this.shadow);
    this.shadow = createTarget(this.ctx, this.q.shadowSize, this.q.shadowSize, { color: false, depth: 'texture', compare: true });
    const w = this.w, h = this.h;
    this.w = this.h = 0;
    if (w) this.resize(w, h);
  }

  resize(w, h) {
    if (w === this.w && h === this.h) return;
    const { gl, ctx } = this;
    this.w = w;
    this.h = h;
    for (const k of ['ms', 'scene', 'refr']) { deleteTarget(gl, this[k]); this[k] = null; }
    [...(this.bloom || []), ...(this.blur || [])].forEach((t) => deleteTarget(gl, t));
    const samples = this.q.msaa ? ctx.maxSamples : 0;
    this.ms = samples ? createTarget(ctx, w, h, { samples, depth: 'renderbuffer' }) : null;
    this.scene = createTarget(ctx, w, h, { depth: 'texture' });
    this.refr = createTarget(ctx, w, h, { depth: 'texture' });
    this.bloom = [];
    for (let i = 0; i < this.q.bloomLevels; i++) this.bloom.push(createTarget(ctx, Math.max(1, w >> (i + 1)), Math.max(1, h >> (i + 1))));
    this.blur = [1, 2, 3].map((s) => createTarget(ctx, Math.max(1, w >> s), Math.max(1, h >> s)));
  }

  computeShadow(f) {
    const c = f.shadowCenter, rad = f.shadowRadius;
    const d = f.env.keyDir;
    const view = mat4.lookAt(v3.add(c, v3.scale(d, 120)), c, Math.abs(d[1]) > 0.99 ? [0, 0, 1] : [0, 1, 0]);
    this.shadowVP = mat4.multiply(mat4.ortho(-rad, rad, -rad, rad, 20, 260), view);
  }

  setLighting(s, f) {
    const e = f.env;
    s.f('uTime', f.time).v3('uCamPos', f.camera.pos)
      .v3('uSunDir', e.keyDir).v3('uSunColor', e.keyColor).v3('uAmbSky', e.ambSky).v3('uAmbGround', e.ambGround)
      .v3('uFogColor', e.fogColor).f('uFogDensity', e.fog).v3('uFogCenter', f.fogCenter).f('uSeaFog', e.seaFog)
      .m4('uShadowVP', this.shadowVP).f('uShadowTexel', 1 / this.q.shadowSize).f('uShadowTaps', this.q.shadowTaps)
      .i('uLightCount', Math.min(f.lights.count, MAX_LIGHTS)).v4a('uLightPos', f.lights.pos).v4a('uLightColor', f.lights.color)
      .f('uCloud', e.cloud);
    s.tex('uShadowMap', 7, this.shadow.depth);
  }

  drawOpaque(f, viewProj) {
    const gl = this.gl;
    const planes = frustum(viewProj);
    let drawn = 0;
    for (const name of ['mesh', 'meshInst']) {
      const inst = name === 'meshInst';
      const s = this.shaders[name].use();
      this.setLighting(s, f);
      s.m4('uViewProj', viewProj).f('uWind', f.wind)
        .f('uWindowGlow', f.env.windowGlow).f('uGlow', f.env.glow).f('uMonolith', f.monolith)
        .f('uSnow', f.env.snowCover).f('uWet', f.env.wet);
      for (const o of f.opaque) {
        if (!!o.inst !== inst || !inside(planes, o.bounds)) continue;
        s.f('uTint', o.tint || 0).v3('uTintColor', o.tintColor || [1, 1, 1]);
        if (inst) drawInstanced(gl, o.inst);
        else { s.m4('uModel', o.model || IDENTITY); drawMesh(gl, o.mesh); }
        drawn++;
      }
    }
    this.stats = { drawn, total: f.opaque.length };
  }
  fullscreen() {
    this.gl.bindVertexArray(this.emptyVao);
    this.gl.drawArrays(this.gl.TRIANGLES, 0, 3);
  }

  beginTimer() {
    const ext = this.timerExt, gl = this.gl;
    if (!ext) return null;
    // Collect finished queries.
    while (this.queries.length && gl.getQueryParameter(this.queries[0], gl.QUERY_RESULT_AVAILABLE)) {
      const q = this.queries.shift();
      if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) {
        const ms = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6;
        this.gpuMs = this.gpuMs == null ? ms : this.gpuMs * 0.9 + ms * 0.1;
      }
      gl.deleteQuery(q);
    }
    if (this.queries.length > 4) return null;
    const q = gl.createQuery();
    gl.beginQuery(ext.TIME_ELAPSED_EXT, q);
    return q;
  }

  render(f) {
    const gl = this.gl;
    const cam = f.camera;
    const query = this.beginTimer();
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.BLEND);

    // 1. Shadows
    this.computeShadow(f);
    bindTarget(gl, this.shadow);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    if (this.settings.shadows) {
      const planes = frustum(this.shadowVP);
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(1.1, 2);
      for (const name of ['depth', 'depthInst']) {
        const inst = name === 'depthInst';
        const s = this.shaders[name].use();
        s.m4('uViewProj', this.shadowVP).f('uTime', f.time).f('uWind', f.wind);
        for (const o of f.opaque) {
          if (o.noShadow || !!o.inst !== inst || !inside(planes, o.bounds)) continue;
          if (inst) drawInstanced(gl, o.inst);
          else { s.m4('uModel', o.model || IDENTITY); drawMesh(gl, o.mesh); }
        }
      }
      gl.disable(gl.POLYGON_OFFSET_FILL);
    }

    // 2. Opaque
    const main = this.ms || this.scene;
    bindTarget(gl, main);
    const fc = f.env.fogColor;
    gl.clearColor(fc[0], fc[1], fc[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    this.drawOpaque(f, cam.viewProj);

    // 3. Resolve + refraction copy
    const bits = gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT;
    if (this.ms) blit(gl, this.ms, this.scene, bits);
    blit(gl, this.ms || this.scene, this.refr, bits);

    // 4. Water + particles
    bindTarget(gl, this.scene);
    const w = this.shaders.water.use();
    this.setLighting(w, f);
    const fx = f.waterFx, e = f.env;
    w.m4('uViewProj', cam.viewProj).v2('uRes', [this.w, this.h]).v2('uNearFar', [cam.near, cam.far])
      .v4a('uRect', fx.rect).v3('uShallow', e.shallow).v3('uMid', e.mid).v3('uDeep', e.deep).f('uNight', e.night)
      .f('uRain', e.rain).f('uWindAmt', e.wind).v3('uCamRight', cam.right).v3('uCamUp', cam.up)
      .v4a('uBoats', fx.boatData).i('uBoatCount', fx.boatCount).v4a('uRings', fx.ringData).i('uRingCount', fx.rings.length)
      .i('uDebug', this.settings.waterDebug || 0)
      .tex('uSdf', 1, fx.sdf.color).tex('uRefraction', 2, this.refr.color).tex('uSceneDepth', 3, this.refr.depth);
    gl.bindVertexArray(f.water.vao);
    gl.drawArrays(gl.TRIANGLES, 0, f.water.count);

    const p = this.shaders.particles.use();
    p.m4('uViewProj', cam.viewProj).v3('uCamRight', cam.right).v3('uCamUp', cam.up)
      .v2('uRes', [this.w, this.h]).v2('uNearFar', [cam.near, cam.far]).tex('uSceneDepth', 0, this.refr.depth);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    for (const batch of f.particles.batches()) {
      p.f('uAdditive', batch.additive ? 1 : 0);
      f.particles.draw(batch);
    }
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);

    // 5. Bloom and blur chains
    const S = this.settings;
    const down = this.shaders.down.use();
    let src = this.scene;
    if (S.bloom) {
      for (let i = 0; i < this.bloom.length; i++) {
        bindTarget(gl, this.bloom[i]);
        down.tex('uSrc', 0, src.color).v2('uTexel', [1 / src.w, 1 / src.h]).f('uPrefilter', i === 0 ? 1 : 0).f('uThreshold', 2.6);
        this.fullscreen();
        src = this.bloom[i];
      }
    }
    const tilt = S.tiltShift && f.tilt > 0;
    if (tilt) {
      src = this.scene;
      for (let i = 0; i < this.blur.length; i++) {
        bindTarget(gl, this.blur[i]);
        down.tex('uSrc', 0, src.color).v2('uTexel', [1 / src.w, 1 / src.h]).f('uPrefilter', 0);
        this.fullscreen();
        src = this.blur[i];
      }
    }
    const up = this.shaders.up.use();
    gl.enable(gl.BLEND);
    if (S.bloom) {
      gl.blendFunc(gl.ONE, gl.ONE);
      for (let i = this.bloom.length - 1; i > 0; i--) {
        bindTarget(gl, this.bloom[i - 1]);
        up.tex('uSrc', 0, this.bloom[i].color).v2('uTexel', [1 / this.bloom[i].w, 1 / this.bloom[i].h]);
        this.fullscreen();
      }
    }
    if (tilt) {
      gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA);
      gl.blendColor(0, 0, 0, 0.75);
      for (let i = this.blur.length - 1; i > 0; i--) {
        bindTarget(gl, this.blur[i - 1]);
        up.tex('uSrc', 0, this.blur[i].color).v2('uTexel', [1 / this.blur[i].w, 1 / this.blur[i].h]);
        this.fullscreen();
      }
    }
    gl.disable(gl.BLEND);

    // 6. Composite
    bindTarget(gl, null);
    const c = this.shaders.composite.use();
    c.tex('uScene', 0, this.scene.color).tex('uBloom', 1, this.bloom[0].color).tex('uBlur', 2, this.blur[0].color)
      .f('uBloomStrength', S.bloom ? 0.12 : 0).f('uExposure', e.exposure).f('uTilt', tilt ? f.tilt : 0).f('uTiltY', f.tiltY ?? 0.52)
      .f('uRays', S.rays ? e.rays : 0).v2('uRayDir', f.rayDir).v3('uRayColor', e.rayColor).f('uTime', f.time)
      .v3('uShadowTint', e.shadowTint).v3('uHighTint', e.highTint).f('uSaturation', e.saturation)
      .f('uRain', e.rain).f('uSnowFall', e.snow).f('uWindAmt', e.wind).f('uFlash', e.flash).v3('uPrecipColor', e.precipColor)
      .v2('uRes', [gl.drawingBufferWidth, gl.drawingBufferHeight]);
    this.fullscreen();
    gl.enable(gl.DEPTH_TEST);
    if (query) {
      gl.endQuery(this.timerExt.TIME_ELAPSED_EXT);
      this.queries.push(query);
    }
  }
}
