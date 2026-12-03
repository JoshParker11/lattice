// Frame graph:
//  1. shadow map fitted to the island (sun or moon), dynamic objects included
//  2. opaque scene (seabed, hex columns, props, boats, gulls) into an MSAA HDR target
//  3. resolve to `scene` and copy to `refr` (color + depth) for refraction
//  4. water surface (reads refr, depth, sim, coastline sdf) and soft particles into `scene`
//  5. bloom + blur chains, then composite: tilt-shift, light shafts, grading

import { Shader, createTarget, deleteTarget, bindTarget, blit, drawMesh } from './gl.js';
import { SHADERS, MAX_LIGHTS } from './shaders.js';
import { mat4, v3 } from './math.js';

const SHADOW_SIZE = 2048;
const BLOOM_LEVELS = 5;
const IDENTITY = mat4.identity();

export class Renderer {
  constructor(ctx) {
    this.ctx = ctx;
    const gl = (this.gl = ctx.gl);
    this.shaders = {};
    for (const [name, [vs, fs]] of Object.entries(SHADERS)) this.shaders[name] = new Shader(gl, vs, fs, name);
    this.emptyVao = gl.createVertexArray();
    this.shadow = createTarget(ctx, SHADOW_SIZE, SHADOW_SIZE, { color: false, depth: 'texture', compare: true });
    this.settings = { bloom: true, tiltShift: true, rays: true, shadows: true };
    this.w = this.h = 0;
  }

  resize(w, h) {
    if (w === this.w && h === this.h) return;
    const { gl, ctx } = this;
    this.w = w;
    this.h = h;
    for (const k of ['ms', 'scene', 'refr']) deleteTarget(gl, this[k]);
    [...(this.bloom || []), ...(this.blur || [])].forEach((t) => deleteTarget(gl, t));
    const samples = ctx.maxSamples;
    this.ms = samples ? createTarget(ctx, w, h, { samples, depth: 'renderbuffer' }) : null;
    this.scene = createTarget(ctx, w, h, { depth: 'texture' });
    this.refr = createTarget(ctx, w, h, { depth: 'texture' });
    this.bloom = [];
    for (let i = 0; i < BLOOM_LEVELS; i++) this.bloom.push(createTarget(ctx, Math.max(1, w >> (i + 1)), Math.max(1, h >> (i + 1))));
    this.blur = [createTarget(ctx, Math.max(1, w >> 1), Math.max(1, h >> 1)), createTarget(ctx, Math.max(1, w >> 2), Math.max(1, h >> 2)), createTarget(ctx, Math.max(1, w >> 3), Math.max(1, h >> 3))];
  }

  computeShadow(f) {
    const c = f.shadowCenter, rad = f.shadowRadius;
    const d = f.env.keyDir;
    const view = mat4.lookAt(v3.add(c, v3.scale(d, 120)), c, Math.abs(d[1]) > 0.99 ? [0, 0, 1] : [0, 1, 0]);
    this.shadowVP = mat4.multiply(mat4.ortho(-rad, rad, -rad, rad, 20, 260), view);
    this.shadowTexel = 1 / SHADOW_SIZE;
  }

  setLighting(s, f) {
    const e = f.env;
    s.f('uTime', f.time).v3('uCamPos', f.camera.pos)
      .v3('uSunDir', e.keyDir).v3('uSunColor', e.keyColor).v3('uAmbSky', e.ambSky).v3('uAmbGround', e.ambGround)
      .v3('uFogColor', e.fogColor).f('uFogDensity', e.fog)
      .m4('uShadowVP', this.shadowVP).f('uShadowTexel', this.shadowTexel)
      .i('uLightCount', Math.min(f.lights.count, MAX_LIGHTS)).v4a('uLightPos', f.lights.pos).v4a('uLightColor', f.lights.color)
      .f('uCloud', e.cloud);
    s.tex('uShadowMap', 7, this.shadow.depth);
  }

  drawOpaque(f, viewProj) {
    const gl = this.gl;
    const s = this.shaders.mesh.use();
    this.setLighting(s, f);
    s.m4('uViewProj', viewProj).f('uWind', f.wind)
      .f('uWindowGlow', f.env.windowGlow).f('uGlow', f.env.glow).f('uMonolith', f.monolith);
    for (const o of f.opaque) {
      s.m4('uModel', o.model || IDENTITY).f('uTint', o.tint || 0).v3('uTintColor', o.tintColor || [1, 1, 1]);
      drawMesh(gl, o.mesh);
    }
  }

  fullscreen() {
    this.gl.bindVertexArray(this.emptyVao);
    this.gl.drawArrays(this.gl.TRIANGLES, 0, 3);
  }

  render(f) {
    const gl = this.gl;
    const cam = f.camera;
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.BLEND);

    // 1. Shadows
    this.computeShadow(f);
    bindTarget(gl, this.shadow);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    if (this.settings.shadows) {
      const s = this.shaders.depth.use();
      s.m4('uViewProj', this.shadowVP).f('uTime', f.time).f('uWind', f.wind);
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(1.1, 2);
      for (const o of f.opaque) {
        if (o.noShadow) continue;
        s.m4('uModel', o.model || IDENTITY);
        drawMesh(gl, o.mesh);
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
    const sim = f.sim;
    w.m4('uViewProj', cam.viewProj).v2('uRes', [this.w, this.h]).v2('uNearFar', [cam.near, cam.far])
      .v4a('uSimRect', sim.rect).v3('uShallow', f.env.shallow).v3('uMid', f.env.mid).v3('uDeep', f.env.deep).f('uNight', f.env.night).i('uDebug', this.settings.waterDebug || 0)
      .tex('uSim', 0, sim.current.color).tex('uSdf', 1, sim.sdf.color)
      .tex('uRefraction', 2, this.refr.color).tex('uSceneDepth', 3, this.refr.depth);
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
    const down = this.shaders.down.use();
    let src = this.scene;
    for (let i = 0; i < BLOOM_LEVELS; i++) {
      bindTarget(gl, this.bloom[i]);
      down.tex('uSrc', 0, src.color).v2('uTexel', [1 / src.w, 1 / src.h]).f('uPrefilter', i === 0 ? 1 : 0);
      this.fullscreen();
      src = this.bloom[i];
    }
    src = this.scene;
    for (let i = 0; i < this.blur.length; i++) {
      bindTarget(gl, this.blur[i]);
      down.tex('uSrc', 0, src.color).v2('uTexel', [1 / src.w, 1 / src.h]).f('uPrefilter', 0);
      this.fullscreen();
      src = this.blur[i];
    }
    const up = this.shaders.up.use();
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    for (let i = BLOOM_LEVELS - 1; i > 0; i--) {
      bindTarget(gl, this.bloom[i - 1]);
      up.tex('uSrc', 0, this.bloom[i].color).v2('uTexel', [1 / this.bloom[i].w, 1 / this.bloom[i].h]);
      this.fullscreen();
    }
    gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA);
    for (let i = this.blur.length - 1; i > 0; i--) {
      gl.blendColor(0, 0, 0, 0.75);
      bindTarget(gl, this.blur[i - 1]);
      up.tex('uSrc', 0, this.blur[i].color).v2('uTexel', [1 / this.blur[i].w, 1 / this.blur[i].h]);
      this.fullscreen();
    }
    gl.disable(gl.BLEND);

    // 6. Composite
    bindTarget(gl, null);
    const e = f.env, S = this.settings;
    const c = this.shaders.composite.use();
    c.tex('uScene', 0, this.scene.color).tex('uBloom', 1, this.bloom[0].color).tex('uBlur', 2, this.blur[0].color)
      .f('uBloomStrength', S.bloom ? 0.09 : 0).f('uExposure', e.exposure).f('uTilt', S.tiltShift ? f.tilt : 0)
      .f('uRays', S.rays ? e.rays * f.raysScale : 0).v2('uRayDir', f.rayDir).v3('uRayColor', e.rayColor).f('uTime', f.time)
      .v3('uShadowTint', e.shadowTint).v3('uHighTint', e.highTint).f('uSaturation', e.saturation);
    this.fullscreen();
    gl.enable(gl.DEPTH_TEST);
  }
}
