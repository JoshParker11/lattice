// WebGL2 helpers: context, shaders, meshes, render targets.
// World vertex layout (12 floats):
//   loc 0 aPos    vec3
//   loc 1 aNormal vec3
//   loc 2 aColor  vec4  sRGB rgb + material id (MAT in meshBuilder.js)
//   loc 3 aExtra  vec2  sway weight (0 rigid .. 1 full wind), baked ambient occlusion (1 = open)

export function createContext(canvas) {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
  if (!gl) throw new Error('WebGL2 is not supported by this browser.');
  const floatRT = !!gl.getExtension('EXT_color_buffer_float');
  if (!floatRT) throw new Error('This demo needs EXT_color_buffer_float (float render targets).');
  gl.getExtension('OES_texture_float_linear');
  return { gl, maxSamples: Math.min(4, gl.getParameter(gl.MAX_SAMPLES) || 0) };
}

export class Shader {
  constructor(gl, vsSrc, fsSrc, name = 'shader') {
    this.gl = gl;
    const compile = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        const numbered = src.split('\n').map((l, i) => `${i + 1}: ${l}`).join('\n');
        throw new Error(`[${name}] ${type === gl.VERTEX_SHADER ? 'VS' : 'FS'} compile error:\n${gl.getShaderInfoLog(s)}\n${numbered}`);
      }
      return s;
    };
    const p = gl.createProgram();
    gl.attachShader(p, compile(gl.VERTEX_SHADER, vsSrc));
    gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fsSrc));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`[${name}] link error: ${gl.getProgramInfoLog(p)}`);
    this.program = p;
    this.locs = new Map();
  }
  use() { this.gl.useProgram(this.program); return this; }
  loc(n) {
    if (!this.locs.has(n)) this.locs.set(n, this.gl.getUniformLocation(this.program, n));
    return this.locs.get(n);
  }
  f(n, x) { const l = this.loc(n); if (l) this.gl.uniform1f(l, x); return this; }
  i(n, x) { const l = this.loc(n); if (l) this.gl.uniform1i(l, x); return this; }
  v2(n, v) { const l = this.loc(n); if (l) this.gl.uniform2fv(l, v); return this; }
  v3(n, v) { const l = this.loc(n); if (l) this.gl.uniform3fv(l, v); return this; }
  v4a(n, v) { const l = this.loc(n); if (l) this.gl.uniform4fv(l, v); return this; }
  m4(n, m) { const l = this.loc(n); if (l) this.gl.uniformMatrix4fv(l, false, m); return this; }
  tex(n, unit, texture) {
    const gl = this.gl, l = this.loc(n);
    if (!l) return this;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.uniform1i(l, unit);
    return this;
  }
}

export const VERTEX_FLOATS = 12;

export function createMesh(gl, data) {
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  const S = VERTEX_FLOATS * 4;
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, S, 0);
  gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, S, 12);
  gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, S, 24);
  gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 2, gl.FLOAT, false, S, 40);
  gl.bindVertexArray(null);
  return { vao, buf, count: data.length / VERTEX_FLOATS };
}

export function deleteMesh(gl, m) {
  if (!m) return;
  gl.deleteVertexArray(m.vao);
  gl.deleteBuffer(m.buf);
}

export function drawMesh(gl, m) {
  if (!m || !m.count) return;
  gl.bindVertexArray(m.vao);
  gl.drawArrays(gl.TRIANGLES, 0, m.count);
}

export function makeTexture(gl, w, h, internal, format, type, filter, wrap = gl.CLAMP_TO_EDGE) {
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, format, type, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
  return t;
}

// opts: { color: false | 'rgba16f' | 'r16f' | 'rgba8', depth: 'texture' | 'renderbuffer', samples, compare, filter }
export function createTarget(ctx, w, h, opts = {}) {
  const gl = ctx.gl;
  const t = { w, h, fb: gl.createFramebuffer(), color: null, depth: null };
  gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb);
  const samples = opts.samples || 0;
  const fmt = opts.color ?? 'rgba16f';
  const formats = {
    rgba16f: [gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT],
    r16f: [gl.R16F, gl.RED, gl.HALF_FLOAT],
    rgba8: [gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE],
  };
  if (fmt) {
    const [internal, format, type] = formats[fmt];
    if (samples) {
      t.colorRB = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, t.colorRB);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, internal, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, t.colorRB);
    } else {
      t.color = makeTexture(gl, w, h, internal, format, type, opts.filter ?? gl.LINEAR);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.color, 0);
    }
  } else {
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
  }
  if (opts.depth === 'texture') {
    t.depth = makeTexture(gl, w, h, gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, opts.compare ? gl.LINEAR : gl.NEAREST);
    if (opts.compare) {
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    }
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, t.depth, 0);
  } else if (opts.depth === 'renderbuffer') {
    t.depthRB = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, t.depthRB);
    if (samples) gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, w, h);
    else gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, t.depthRB);
  }
  const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  if (status !== gl.FRAMEBUFFER_COMPLETE) throw new Error('Framebuffer incomplete: 0x' + status.toString(16));
  return t;
}

export function deleteTarget(gl, t) {
  if (!t) return;
  gl.deleteFramebuffer(t.fb);
  if (t.color) gl.deleteTexture(t.color);
  if (t.depth) gl.deleteTexture(t.depth);
  if (t.colorRB) gl.deleteRenderbuffer(t.colorRB);
  if (t.depthRB) gl.deleteRenderbuffer(t.depthRB);
}

export function bindTarget(gl, t) {
  gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.fb : null);
  if (t) gl.viewport(0, 0, t.w, t.h);
  else gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
}

export function blit(gl, src, dst, bits) {
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, src.fb);
  gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, dst.fb);
  gl.blitFramebuffer(0, 0, src.w, src.h, 0, 0, dst.w, dst.h, bits, gl.NEAREST);
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
  gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
}

// Instancing: one prototype mesh drawn many times. Per instance: vec4 (x, y, z, rotY), vec4 (scale, 0, 0, 0).
export const INSTANCE_FLOATS = 8;
export function createInstanced(gl, proto, data = new Float32Array(0)) {
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, proto.buf);
  const S = VERTEX_FLOATS * 4;
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, S, 0);
  gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, S, 12);
  gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, S, 24);
  gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 2, gl.FLOAT, false, S, 40);
  const ibuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, ibuf);
  gl.bufferData(gl.ARRAY_BUFFER, Math.max(data.byteLength, 64), gl.DYNAMIC_DRAW);
  if (data.length) gl.bufferSubData(gl.ARRAY_BUFFER, 0, data);
  gl.enableVertexAttribArray(4); gl.vertexAttribPointer(4, 4, gl.FLOAT, false, INSTANCE_FLOATS * 4, 0); gl.vertexAttribDivisor(4, 1);
  gl.enableVertexAttribArray(5); gl.vertexAttribPointer(5, 4, gl.FLOAT, false, INSTANCE_FLOATS * 4, 16); gl.vertexAttribDivisor(5, 1);
  gl.bindVertexArray(null);
  return { vao, ibuf, count: proto.count, n: data.length / INSTANCE_FLOATS, cap: Math.max(data.byteLength, 64) };
}

export function updateInstances(gl, inst, data, n = data.length / INSTANCE_FLOATS) {
  gl.bindBuffer(gl.ARRAY_BUFFER, inst.ibuf);
  const bytes = n * INSTANCE_FLOATS * 4;
  if (bytes > inst.cap) { inst.cap = bytes * 2; gl.bufferData(gl.ARRAY_BUFFER, inst.cap, gl.DYNAMIC_DRAW); }
  if (bytes) gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, n * INSTANCE_FLOATS);
  inst.n = n;
}

export function deleteInstanced(gl, inst) {
  if (!inst) return;
  gl.deleteVertexArray(inst.vao);
  gl.deleteBuffer(inst.ibuf);
}

export function drawInstanced(gl, inst) {
  if (!inst || !inst.n || !inst.count) return;
  gl.bindVertexArray(inst.vao);
  gl.drawArraysInstanced(gl.TRIANGLES, 0, inst.count, inst.n);
}

// Mesh that can be re-filled cheaply (chunks, yards).
export function updateMesh(gl, m, data) {
  if (!m) return createMesh(gl, data);
  gl.bindBuffer(gl.ARRAY_BUFFER, m.buf);
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  m.count = data.length / VERTEX_FLOATS;
  return m;
}
