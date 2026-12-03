// All GLSL for Telugu Isle.
//   mesh        stylized lit surfaces (procedural painterly materials, soft shadows, caustics below water)
//   water       ocean surface: depth-tinted refraction, sim-driven normals, shore foam, wakes, sparkles
//   simStep     2D wave equation + foam channel (ping-pong), island is a reflective obstacle
//   splat       additive impulses into the sim (boat bows, wake foam, tile-rise rings, whale breach)
//   sdf         signed distance to the island coastline, rebuilt whenever tiles change
//   particles   soft billboards (smoke, splash, fireflies)
//   post        bloom, tilt-shift, light shafts, grading

export const MAX_LIGHTS = 32;
export const MAX_TILES = 128;

const HEADER = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2DShadow;
`;

const NOISE = `
float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec2 hash22(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.xx + p3.yz) * p3.zy); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1, 0)), u.x), mix(hash12(i + vec2(0, 1)), hash12(i + vec2(1, 1)), u.x), u.y);
}
float fbm(vec2 p) { return vnoise(p) * 0.5 + vnoise(p * 2.03 + 7.1) * 0.3 + vnoise(p * 4.11 + 3.7) * 0.2; }
// Animated Voronoi: returns F2 - F1 (small on cell edges).
float voronoiEdge(vec2 p, float t) {
  vec2 ip = floor(p), fp = fract(p);
  float f1 = 8.0, f2 = 8.0;
  for (int y = -1; y <= 1; y++)
  for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(x, y);
    vec2 o = hash22(ip + g);
    o = 0.5 + 0.4 * sin(t + 6.2831 * o);
    float d = length(g + o - fp);
    if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) f2 = d;
  }
  return f2 - f1;
}
float sdHex(vec2 p, float r) {
  const vec3 k = vec3(-0.866025404, 0.5, 0.577350269);
  p = abs(p);
  p -= 2.0 * min(dot(k.xy, p), 0.0) * k.xy;
  p -= vec2(clamp(p.x, -k.z * r, k.z * r), r);
  return length(p) * sign(p.y);
}
vec3 toLinear(vec3 c) { return pow(max(c, vec3(0.0)), vec3(2.2)); }
`;

const LIGHTING = `
uniform float uTime;
uniform vec3 uCamPos;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uAmbSky;
uniform vec3 uAmbGround;
uniform vec3 uFogColor;
uniform float uFogDensity;
uniform mat4 uShadowVP;
uniform sampler2DShadow uShadowMap;
uniform float uShadowTexel;
uniform int uLightCount;
uniform vec4 uLightPos[${MAX_LIGHTS}];
uniform vec4 uLightColor[${MAX_LIGHTS}];
uniform float uCloud;

const vec2 POISSON[8] = vec2[8](vec2(-0.613, 0.617), vec2(0.170, -0.040), vec2(-0.299, -0.792), vec2(0.645, 0.493),
  vec2(-0.651, -0.141), vec2(0.421, -0.633), vec2(-0.040, 0.958), vec2(0.917, -0.093));

float shadowAt(vec3 P, vec3 N) {
  vec4 sp = uShadowVP * vec4(P + N * 0.08, 1.0);
  vec3 s = sp.xyz / sp.w * 0.5 + 0.5;
  if (s.x <= 0.0 || s.x >= 1.0 || s.y <= 0.0 || s.y >= 1.0 || s.z >= 1.0) return 1.0;
  float sum = 0.0;
  float rot = hash12(gl_FragCoord.xy) * 6.2831;
  mat2 R = mat2(cos(rot), sin(rot), -sin(rot), cos(rot));
  for (int i = 0; i < 8; i++) sum += texture(uShadowMap, vec3(s.xy + R * POISSON[i] * uShadowTexel * 2.2, s.z - 0.0008));
  return sum / 8.0;
}

// Slow drifting cloud shadows.
float cloudShade(vec2 xz) {
  float n = fbm(xz * 0.018 + vec2(uTime * 0.012, uTime * 0.005));
  return 1.0 - smoothstep(0.52, 0.68, n) * 0.45 * uCloud;
}

vec3 pointLights(vec3 P, vec3 N) {
  vec3 acc = vec3(0.0);
  for (int i = 0; i < ${MAX_LIGHTS}; i++) {
    if (i >= uLightCount) break;
    vec3 L = uLightPos[i].xyz - P;
    float d2 = dot(L, L);
    float r = uLightPos[i].w;
    float win = clamp(1.0 - d2 / (r * r), 0.0, 1.0);
    float att = win * win / (1.0 + d2 * 1.4);
    float nl = clamp(dot(N, L * inversesqrt(max(d2, 1e-4))) * 0.7 + 0.3, 0.0, 1.0);
    acc += uLightColor[i].rgb * att * nl;
  }
  return acc;
}

vec3 applyFog(vec3 col, vec3 P) {
  float d = length(P - uCamPos);
  float f = 1.0 - exp(-max(d - 30.0, 0.0) * uFogDensity);
  return mix(col, uFogColor, clamp(f, 0.0, 1.0));
}

float caustics(vec2 xz, float t) {
  float a = voronoiEdge(xz * 0.55 + vec2(t * 0.05, 0.0), t * 0.9);
  float b = voronoiEdge(xz * 0.8 - vec2(0.0, t * 0.04) + 13.0, t * 1.1 + 2.0);
  return (1.0 - smoothstep(0.0, 0.11, a)) * 0.6 + (1.0 - smoothstep(0.0, 0.09, b)) * 0.45;
}
`;

// ------------------------------------------------------------------ meshes
const MESH_VS = `
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNormal;
layout(location=2) in vec4 aColor;
layout(location=3) in vec2 aExtra;
uniform mat4 uViewProj;
uniform mat4 uModel;
uniform float uTime;
uniform float uWind;
out vec3 vWorld;
out vec3 vNormal;
out vec4 vColor;
out vec2 vExtra;
void main() {
  vec4 wp = uModel * vec4(aPos, 1.0);
  float sw = aExtra.x;
  if (sw > 0.0) {
    float ph = uTime * 1.6 + wp.x * 0.45 + wp.z * 0.3;
    float gust = 0.6 + 0.4 * sin(uTime * 0.5 + wp.x * 0.07 + wp.z * 0.05);
    wp.x += (sin(ph) * 0.7 + sin(ph * 2.3) * 0.3) * sw * uWind * gust;
    wp.z += cos(ph * 0.8) * sw * uWind * 0.5 * gust;
  }
  vWorld = wp.xyz;
  vNormal = mat3(uModel) * aNormal;
  vColor = aColor;
  vExtra = aExtra;
  gl_Position = uViewProj * wp;
}`;

const MESH_FS = `
${NOISE}
${LIGHTING}
uniform float uWindowGlow;
uniform float uGlow;
uniform float uMonolith;
uniform float uTint;
uniform vec3 uTintColor;
in vec3 vWorld;
in vec3 vNormal;
in vec4 vColor;
in vec2 vExtra;
out vec4 outColor;

// Procedural painterly surface detail per material.
vec3 surface(int m, vec3 c, vec3 P, vec3 N, out vec3 emit, out float translucent, out float spec) {
  emit = vec3(0.0); translucent = 0.0; spec = 0.0;
  vec2 uvTop = P.xz;
  vec2 uvSide = abs(N.x) > abs(N.z) ? P.zy : P.xy;
  vec2 uv = abs(N.y) > 0.6 ? uvTop : uvSide;
  if (m == 1) { // grass: painted blotches + little brush strokes
    float n = fbm(P.xz * 0.35);
    c *= 0.78 + 0.45 * n;
    c = mix(c, c * vec3(1.18, 1.12, 0.7), smoothstep(0.62, 0.8, fbm(P.xz * 0.12 + 4.0)) * 0.6);
    vec2 sp = mat2(0.866, 0.5, -0.5, 0.866) * P.xz * vec2(9.0, 3.0);
    float h = hash12(floor(sp));
    if (h > 0.82) c *= 1.14; else if (h < 0.1) c *= 0.88;
    float fl = hash12(floor(P.xz * 7.0));
    if (fl > 0.996) { c = mix(vec3(1.0, 0.95, 0.85), vec3(1.0, 0.75, 0.3), hash12(floor(P.xz * 7.0) + 3.0)); emit = c * 0.02; }
    translucent = 0.15;
  } else if (m == 2) { // stone: soft mottling + cracks + moss on top faces
    float n = fbm(uv * 0.9);
    c *= 0.82 + 0.32 * n;
    float cr = voronoiEdge(uv * 0.9, 0.0);
    c *= mix(0.68, 1.0, smoothstep(0.0, 0.05, cr));
    if (N.y > 0.55) {
      float moss = smoothstep(0.55, 0.7, fbm(P.xz * 0.6 + 9.0));
      c = mix(c, vec3(0.34, 0.5, 0.2) * (0.8 + 0.3 * n), moss * 0.9);
    }
    spec = 0.25;
  } else if (m == 3) { // wood planks
    float along = abs(N.y) > 0.6 ? P.x : uv.x;
    float plank = floor(uv.y * 4.0);
    c *= 0.82 + 0.22 * hash12(vec2(plank, floor(along * 0.6)));
    c *= 0.9 + 0.12 * vnoise(vec2(along * 6.0, uv.y * 40.0));
    if (fract(uv.y * 4.0) < 0.06) c *= 0.7;
  } else if (m == 4) { // roof shingles
    float row = floor(P.y * 7.0);
    float along = abs(N.x) > abs(N.z) ? P.z : P.x;
    float cell = floor(along * 3.5 + row * 0.5);
    c *= 0.84 + 0.25 * hash12(vec2(cell, row));
    if (fract(P.y * 7.0) < 0.16) c *= 0.72;
    spec = 0.15;
  } else if (m == 5) { // plaster
    c *= 0.93 + 0.1 * fbm(uv * 2.0);
  } else if (m == 6) { // window
    vec2 w = uvSide * 4.0;
    bool frame = fract(w.x) < 0.14 || fract(w.y) < 0.14;
    c = frame ? vec3(0.25, 0.17, 0.11) : mix(vec3(0.12, 0.18, 0.25), c, uWindowGlow);
    if (!frame) emit = toLinear(c) * 3.0 * uWindowGlow;
  } else if (m == 7) { // leaves
    float n = fbm(P.xz * 1.3 + P.y);
    c *= 0.82 + 0.35 * n;
    translucent = 0.45;
  } else if (m == 8) { // sand
    c *= 0.92 + 0.12 * vnoise(P.xz * 6.0);
    if (hash12(floor(P.xz * 14.0)) > 0.97) c *= 0.85;
  } else if (m == 9) { // dirt path
    c *= 0.82 + 0.3 * fbm(P.xz * 1.6);
    float pb = hash12(floor(P.xz * 6.0));
    if (pb > 0.93) c = mix(c, vec3(0.72, 0.7, 0.66), 0.7);
  } else if (m == 10) { // glowing (lanterns, fire)
    emit = toLinear(c) * uGlow;
  } else if (m == 11) { // bark
    c *= 0.8 + 0.3 * vnoise(vec2(atan(N.z, N.x) * 3.0, P.y * 6.0));
  } else if (m == 12) { // stone pavers
    float e = voronoiEdge(P.xz * 1.4, 0.0);
    vec2 cellId = floor(P.xz * 1.4);
    c *= 0.82 + 0.28 * hash12(cellId + floor(e * 3.0));
    c *= mix(0.55, 1.0, smoothstep(0.02, 0.1, e));
    spec = 0.2;
  } else if (m == 13) { // seabed: sand ripples + the hex board grid
    float rip = sin(P.x * 1.7 + vnoise(P.xz * 0.3) * 6.0) * 0.5 + 0.5;
    c *= 0.85 + 0.15 * rip + 0.1 * fbm(P.xz * 0.2);
    c = mix(c, c * vec3(0.55, 0.85, 0.7), smoothstep(0.5, 0.75, fbm(P.xz * 0.08)) * 0.6);
    const float HR = 5.0;
    float hr = P.z / (1.5 * HR), hq = P.x / (1.7320508 * HR) - hr * 0.5;
    vec3 cube = vec3(hq, -hq - hr, hr), rc = floor(cube + 0.5), df = abs(rc - cube);
    if (df.x > df.y && df.x > df.z) rc.x = -rc.y - rc.z; else if (df.z > df.y) rc.z = -rc.x - rc.y;
    vec2 hc = vec2(HR * 1.7320508 * (rc.x + rc.z * 0.5), HR * 1.5 * rc.z);
    vec2 lq = P.xz - hc;
    float edge = sdHex(vec2(lq.y, lq.x), HR * 0.866);
    c *= mix(0.62, 1.0, smoothstep(-0.35, -0.12, edge));
  } else if (m == 14) { // striped cloth
    float along = abs(N.x) > abs(N.z) ? P.z : P.x;
    c = mod(floor(along * 5.0), 2.0) < 1.0 ? c : vec3(0.96, 0.93, 0.86);
  } else if (m == 15) { // moss
    c *= 0.8 + 0.35 * fbm(P.xz * 2.0 + P.y);
    translucent = 0.2;
  } else if (m == 16) { // monolith: carved stone with glowing rune rings
    float n = fbm(uv * 1.2);
    c *= 0.8 + 0.3 * n;
    float ring = fract(P.y * 1.6);
    float runes = step(0.5, hash12(vec2(floor(atan(N.z, N.x) * 4.0), floor(P.y * 1.6))));
    float lit = step(P.y, uMonolith);
    if (ring > 0.42 && ring < 0.58) {
      c *= 0.55;
      emit = vec3(0.35, 0.85, 1.0) * runes * lit * (2.2 + 0.8 * sin(uTime * 1.5 + P.y * 2.0));
    }
  } else if (m == 17) { // grass blades
    translucent = 0.4;
  }
  return c;
}

void main() {
  vec3 P = vWorld;
  vec3 N = normalize(vNormal);
  if (!gl_FrontFacing) N = -N;
  int m = int(vColor.a + 0.5);
  vec3 emit; float trans, spec;
  vec3 base = surface(m, vColor.rgb, P, N, emit, trans, spec);
  vec3 albedo = toLinear(base);
  if (m == 17) N = normalize(mix(N, vec3(0.0, 1.0, 0.0), 0.7));
  float ao = vExtra.y;

  vec3 V = normalize(uCamPos - P);
  float ndl = dot(N, uSunDir);
  float sh = shadowAt(P, N) * cloudShade(P.xz);
  // Soft toon ramp: wide warm-lit region, quick falloff into cool shadow.
  float diff = smoothstep(-0.12, 0.5, ndl) * sh;
  vec3 amb = mix(uAmbGround, uAmbSky, N.y * 0.5 + 0.5) * (0.55 + 0.45 * ao);
  vec3 col = albedo * (amb + uSunColor * diff * mix(0.75, 1.0, ao));
  col += albedo * uSunColor * trans * max(-ndl, 0.0) * 0.35 * sh;           // back-lit foliage
  float rim = pow(1.0 - max(dot(N, V), 0.0), 3.0) * (N.y * 0.5 + 0.5);
  col += uAmbSky * rim * 0.35 * ao;
  if (spec > 0.0) {
    vec3 H = normalize(uSunDir + V);
    col += uSunColor * spec * pow(max(dot(N, H), 0.0), 40.0) * sh * 0.4;
  }
  col += albedo * pointLights(P, N);
  col += emit;

  // Underwater: light caustics (absorption/tint happens in the water pass).
  if (P.y < -0.05) {
    float depth = -P.y;
    float k = exp(-depth * 0.16) * smoothstep(0.0, 0.6, depth);
    col += albedo * uSunColor * caustics(P.xz, uTime) * k * 0.45 * sh;
  }
  col = mix(col, col * uTintColor, uTint);
  outColor = vec4(applyFog(col, P), 1.0);
}`;

const DEPTH_FS = `
void main() {}`;

// ------------------------------------------------------------------ water
const WATER_VS = `
layout(location=0) in vec3 aPos;
uniform mat4 uViewProj;
out vec3 vWorld;
void main() {
  vWorld = aPos;
  gl_Position = uViewProj * vec4(aPos, 1.0);
}`;

const WATER_FS = `
${NOISE}
${LIGHTING}
uniform sampler2D uSim;
uniform sampler2D uSdf;
uniform sampler2D uRefraction;
uniform sampler2D uSceneDepth;
uniform vec2 uRes;
uniform vec2 uNearFar;
uniform vec4 uSimRect;   // originX, originZ, size, 1/texels
uniform vec3 uShallow;
uniform vec3 uMid;
uniform vec3 uDeep;
uniform float uNight;
uniform int uDebug;
in vec3 vWorld;
out vec4 outColor;

float linearDepth(float d) {
  float n = uNearFar.x, f = uNearFar.y;
  return 2.0 * n * f / (f + n - (d * 2.0 - 1.0) * (f - n));
}

vec2 waveGrad(vec2 p) {
  vec2 g = vec2(0.0);
  g += vec2(0.8, 0.3) * 0.06 * cos(dot(p, vec2(0.8, 0.3)) * 0.9 + uTime * 1.3);
  g += vec2(-0.4, 0.9) * 0.05 * cos(dot(p, vec2(-0.4, 0.9)) * 1.3 + uTime * 1.7);
  g += vec2(0.2, -1.0) * 0.03 * cos(dot(p, vec2(0.2, -1.0)) * 2.3 + uTime * 2.2);
  float e = 0.15;
  float n0 = fbm(p * 0.6 + uTime * vec2(0.08, 0.05));
  g += vec2(fbm((p + vec2(e, 0.0)) * 0.6 + uTime * vec2(0.08, 0.05)) - n0, fbm((p + vec2(0.0, e)) * 0.6 + uTime * vec2(0.08, 0.05)) - n0) / e * 0.12;
  return g;
}

void main() {
  vec3 P = vWorld;
  vec2 suv = (P.xz - uSimRect.xy) / uSimRect.z;
  bool inSim = all(greaterThan(suv, vec2(0.0))) && all(lessThan(suv, vec2(1.0)));
  vec4 sim = inSim ? texture(uSim, suv) : vec4(0.0);
  float sd = inSim ? texture(uSdf, suv).r : 60.0;
  float tx = uSimRect.w;
  vec2 sg = vec2(0.0);
  if (inSim) {
    sg.x = texture(uSim, suv + vec2(tx, 0.0)).x - texture(uSim, suv - vec2(tx, 0.0)).x;
    sg.y = texture(uSim, suv + vec2(0.0, tx)).x - texture(uSim, suv - vec2(0.0, tx)).x;
  }
  vec2 g = waveGrad(P.xz) * smoothstep(0.0, 1.5, sd) + sg * 9.0;
  vec3 N = normalize(vec3(-g.x, 1.0, -g.y));

  vec3 Vv = uCamPos - P;
  float dist = length(Vv);
  vec3 V = Vv / dist;
  vec2 px = gl_FragCoord.xy / uRes;

  float fragLin = linearDepth(gl_FragCoord.z);
  float thick0 = linearDepth(texture(uSceneDepth, px).r) - fragLin;
  vec2 ruv = px + N.xz * 0.035 * clamp(thick0 * 0.3, 0.0, 1.0);
  float sceneLin = linearDepth(texture(uSceneDepth, ruv).r);
  if (sceneLin < fragLin) { ruv = px; sceneLin = fragLin + max(thick0, 0.0); }
  float depthV = max(sceneLin - fragLin, 0.0) * V.y;       // approx vertical water depth
  vec3 refr = texture(uRefraction, ruv).rgb;

  float sh = shadowAt(P, vec3(0.0, 1.0, 0.0)) * cloudShade(P.xz);
  vec3 light = (uAmbSky * 1.3 + uSunColor * max(uSunDir.y, 0.0) * (0.3 + 0.7 * sh)) * 0.5;

  // Stylized depth ramp: turquoise shallows -> teal -> deep blue. Clear water keeps the hex board visible.
  vec3 tint = mix(uShallow, uMid, smoothstep(0.3, 3.0, depthV));
  tint = mix(tint, uDeep, smoothstep(2.5, 11.0, depthV));
  vec3 trans = exp(-depthV * vec3(0.5, 0.16, 0.12));
  vec3 seen = refr * mix(vec3(0.6, 0.95, 0.95), vec3(0.3, 0.75, 0.9), smoothstep(0.0, 4.0, depthV)) * 0.8;
  vec3 col = seen * trans + tint * light * 0.9 * (1.0 - trans);
  col = mix(col, tint * light * 0.9, smoothstep(6.0, 16.0, depthV));

  // Light the surface by its normal (crests catch light, troughs go darker).
  float ndl = dot(N, uSunDir);
  col *= 0.9 + 0.22 * smoothstep(0.85, 1.0, ndl) - 0.12 * smoothstep(0.7, 0.3, ndl);
  col += light * clamp(sim.x * 0.5, -0.1, 0.25) * 0.5;

  // Sun glitter: instead of a mirror sheet, the glint region breaks into the little white dashes of the reference art.
  vec3 H = normalize(uSunDir + V);
  float nh = max(dot(N, H), 0.0);
  float glintZone = smoothstep(0.94, 0.995, nh);
  vec2 sc = P.xz * vec2(2.2, 7.0) + vec2(uTime * 0.3, 0.0);
  float dash = hash12(floor(sc) + floor(uTime * 1.5) * 7.0);
  float spark = step(0.996 - glintZone * 0.012, dash) * smoothstep(1.0, 3.0, depthV);
  col += vec3(1.0) * spark * (0.6 + glintZone) * sh * (1.0 - uNight);

  // Coastline foam: a solid hugging line, lapping bands moving inward, and crackle lines in the shallows.
  float wob = 0.12 * sin(uTime * 1.2 + P.x * 0.9 + P.z * 0.7) + (vnoise(P.xz * 1.5 + uTime * 0.3) - 0.5) * 0.35;
  float lap = 0.5 + 0.5 * sin(uTime * 0.9 + vnoise(P.xz * 0.2) * 6.0);
  float foam = 1.0 - smoothstep(0.08, 0.28, sd + wob - lap * 0.25);
  float bandPh = fract(sd * 0.45 + uTime * 0.18 + vnoise(P.xz * 0.35) * 0.6);
  float band = smoothstep(0.86, 0.93, bandPh) * (1.0 - smoothstep(0.95, 1.0, bandPh));
  band *= (1.0 - smoothstep(0.4, 4.5, sd)) * smoothstep(0.45, 0.6, vnoise(P.xz * 0.8 - uTime * 0.1));
  foam += band * 0.5;
  float crack = 1.0 - smoothstep(0.0, 0.05, voronoiEdge(P.xz * 0.7, uTime * 0.6));
  foam += crack * (1.0 - smoothstep(0.3, 3.0, sd)) * 0.3;
  // Simulated foam: wakes, splashes, waves breaking on the shore.
  float lace = vnoise(P.xz * 4.5 + uTime * 0.4) * 0.6 + vnoise(P.xz * 11.0 - uTime * 0.3) * 0.4;
  float sf = sim.z * (0.35 + 1.1 * lace);
  float simFoam = smoothstep(0.22, 0.4, sf) * 0.85 + smoothstep(0.06, 0.14, sim.z) * 0.07;
  foam += simFoam;
  foam = clamp(foam, 0.0, 1.0);
  vec3 foamCol = light * 2.0 + vec3(0.04);
  col = mix(col, foamCol, foam * 0.92);

  // Night: lanterns glint on the water.
  for (int i = 0; i < ${MAX_LIGHTS}; i++) {
    if (i >= uLightCount) break;
    vec3 L = uLightPos[i].xyz - P;
    float d2 = dot(L, L);
    float r = uLightPos[i].w * 2.2;
    float win = clamp(1.0 - d2 / (r * r), 0.0, 1.0);
    vec3 Hl = normalize(normalize(L) + V);
    col += uLightColor[i].rgb * (pow(max(dot(N, Hl), 0.0), 120.0) * 2.0 + 0.012 * win) * win;
  }
  outColor = vec4(applyFog(col, P), 1.0);
  if (uDebug == 1) outColor = vec4(vec3(foam), 1.0);
  else if (uDebug == 2) outColor = vec4(vec3(depthV / 10.0), 1.0);
  else if (uDebug == 3) outColor = vec4(refr, 1.0);
  else if (uDebug == 4) outColor = vec4(vec3(clamp(sd / 10.0, 0.0, 1.0)), 1.0);
  else if (uDebug == 5) outColor = vec4(trans, 1.0);
}`;

// ------------------------------------------------------------------ simulation
const FULLSCREEN_VS = `
out vec2 vUv;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)) * 2.0 - 1.0;
  vUv = p * 0.5 + 0.5;
  gl_Position = vec4(p, 0.0, 1.0);
}`;

const SIM_FS = `
uniform sampler2D uPrev;
uniform sampler2D uSdf;
uniform vec2 uTexel;
uniform float uC2;
uniform float uDamp;
uniform float uFoamDecay;
in vec2 vUv;
out vec4 outColor;
void main() {
  float sd = texture(uSdf, vUv).r;
  if (sd < 0.0) { outColor = vec4(0.0); return; }
  vec4 c = texture(uPrev, vUv);
  vec4 l = texture(uPrev, vUv - vec2(uTexel.x, 0.0)), r = texture(uPrev, vUv + vec2(uTexel.x, 0.0));
  vec4 d = texture(uPrev, vUv - vec2(0.0, uTexel.y)), u = texture(uPrev, vUv + vec2(0.0, uTexel.y));
  float lap = l.x + r.x + d.x + u.x - 4.0 * c.x;
  float v = (c.y + uC2 * lap) * uDamp;
  float h = (c.x + v) * 0.9992;
  vec2 e = min(vUv, 1.0 - vUv);
  h *= mix(0.94, 1.0, smoothstep(0.0, 0.04, min(e.x, e.y)));
  float f = mix(c.z, (l.z + r.z + d.z + u.z) * 0.25, 0.06) * uFoamDecay;
  f += smoothstep(0.12, 0.3, h) * 0.04;
  float shore = 1.0 - smoothstep(0.0, 0.7, sd);
  f += shore * smoothstep(0.035, 0.12, abs(v)) * 0.12;
  outColor = vec4(h, v, clamp(f, 0.0, 1.6), 0.0);
}`;

const SPLAT_VS = `
layout(location=0) in vec2 aCorner;
layout(location=1) in vec4 iPosRad;   // x, z, radius, ring (0 = gaussian blob, 1 = ring)
layout(location=2) in vec4 iAmt;      // dh, dv, dfoam
uniform vec4 uSimRect;
out vec2 vLocal;
flat out vec4 vAmt;
flat out float vRing;
void main() {
  vec2 w = iPosRad.xy + aCorner * iPosRad.z;
  vec2 uv = (w - uSimRect.xy) / uSimRect.z;
  vLocal = aCorner;
  vAmt = iAmt;
  vRing = iPosRad.w;
  gl_Position = vec4(uv * 2.0 - 1.0, 0.0, 1.0);
}`;

const SPLAT_FS = `
in vec2 vLocal;
flat in vec4 vAmt;
flat in float vRing;
out vec4 outColor;
void main() {
  float r = length(vLocal);
  if (r > 1.0) discard;
  float g = vRing > 0.5 ? exp(-pow((r - 0.75) / 0.12, 2.0)) : exp(-r * r * 3.5);
  outColor = vec4(vAmt.xyz * g, 0.0);
}`;

const SDF_FS = `
${NOISE}
uniform vec4 uSimRect;
uniform vec4 uTiles[${MAX_TILES}];   // x, z, inradius at waterline (0 = submerged), unused
uniform int uTileCount;
in vec2 vUv;
out vec4 outColor;
void main() {
  vec2 p = uSimRect.xy + vUv * uSimRect.z;
  float d = 99.0;
  for (int i = 0; i < ${MAX_TILES}; i++) {
    if (i >= uTileCount) break;
    vec4 t = uTiles[i];
    if (t.z <= 0.0) continue;
    vec2 q = p - t.xy;
    d = min(d, sdHex(vec2(q.y, q.x), t.z));
  }
  outColor = vec4(d, 0.0, 0.0, 1.0);
}`;

// ------------------------------------------------------------------ particles
const PARTICLE_VS = `
layout(location=0) in vec2 aCorner;
layout(location=1) in vec4 iPosSize;
layout(location=2) in vec4 iColor;
uniform mat4 uViewProj;
uniform vec3 uCamRight;
uniform vec3 uCamUp;
out vec2 vUv;
out vec4 vColor;
void main() {
  vec3 p = iPosSize.xyz + (uCamRight * aCorner.x + uCamUp * aCorner.y) * iPosSize.w;
  vUv = aCorner;
  vColor = iColor;
  gl_Position = uViewProj * vec4(p, 1.0);
}`;

const PARTICLE_FS = `
uniform sampler2D uSceneDepth;
uniform vec2 uRes;
uniform vec2 uNearFar;
uniform float uAdditive;
in vec2 vUv;
in vec4 vColor;
out vec4 outColor;
float linearDepth(float d) { float n = uNearFar.x, f = uNearFar.y; return 2.0 * n * f / (f + n - (d * 2.0 - 1.0) * (f - n)); }
void main() {
  float r = length(vUv);
  float a = smoothstep(1.0, 0.0, r);
  a *= a;
  float scene = linearDepth(texture(uSceneDepth, gl_FragCoord.xy / uRes).r);
  a *= clamp((scene - linearDepth(gl_FragCoord.z)) / 0.8, 0.0, 1.0);
  a *= vColor.a;
  outColor = vec4(vColor.rgb * a, a * (1.0 - uAdditive));
}`;

// ------------------------------------------------------------------ post
const DOWN_FS = `
uniform sampler2D uSrc;
uniform vec2 uTexel;
uniform float uPrefilter;
in vec2 vUv;
out vec4 outColor;
void main() {
  vec3 c = texture(uSrc, vUv + uTexel * vec2(-1.0, -1.0)).rgb + texture(uSrc, vUv + uTexel * vec2(1.0, -1.0)).rgb
         + texture(uSrc, vUv + uTexel * vec2(-1.0, 1.0)).rgb + texture(uSrc, vUv + uTexel * vec2(1.0, 1.0)).rgb;
  c *= 0.25;
  if (uPrefilter > 0.5) {
    c = min(c, vec3(30.0));
    float br = max(c.r, max(c.g, c.b));
    c *= max(br - 1.1, 0.0) / max(br, 1e-4);
  }
  outColor = vec4(c, 1.0);
}`;

const UP_FS = `
uniform sampler2D uSrc;
uniform vec2 uTexel;
in vec2 vUv;
out vec4 outColor;
vec3 t(float x, float y) { return texture(uSrc, vUv + uTexel * vec2(x, y)).rgb; }
void main() {
  vec3 s = t(-1.0, -1.0) + t(1.0, -1.0) + t(-1.0, 1.0) + t(1.0, 1.0)
         + 2.0 * (t(0.0, -1.0) + t(-1.0, 0.0) + t(1.0, 0.0) + t(0.0, 1.0)) + 4.0 * t(0.0, 0.0);
  outColor = vec4(s / 16.0, 1.0);
}`;

const COMPOSITE_FS = `
${NOISE}
uniform sampler2D uScene;
uniform sampler2D uBloom;
uniform sampler2D uBlur;
uniform float uBloomStrength;
uniform float uExposure;
uniform float uTilt;
uniform float uRays;
uniform vec2 uRayDir;
uniform vec3 uRayColor;
uniform float uTime;
uniform vec3 uShadowTint;
uniform vec3 uHighTint;
uniform float uSaturation;
in vec2 vUv;
out vec4 outColor;
vec3 aces(vec3 x) { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
void main() {
  vec3 c = texture(uScene, vUv).rgb;
  // Tilt-shift: soften the top and bottom of the frame so the island reads as a miniature.
  float k = smoothstep(0.16, 0.5, abs(vUv.y - 0.52)) * uTilt;
  c = mix(c, texture(uBlur, vUv).rgb, k);
  c += texture(uBloom, vUv).rgb * uBloomStrength;

  // Light shafts: soft diagonal beams falling from the sun side of the frame.
  if (uRays > 0.0) {
    vec2 perp = vec2(-uRayDir.y, uRayDir.x);
    float s = dot(vUv - 0.5, perp) * 7.0 + uTime * 0.02;
    float beams = smoothstep(0.45, 0.85, vnoise(vec2(s, 0.3))) * 0.7 + smoothstep(0.55, 0.9, vnoise(vec2(s * 2.7, 4.0))) * 0.4;
    float along = dot(vUv - 0.5, uRayDir);
    float fade = smoothstep(0.65, -0.4, along);
    c += uRayColor * beams * fade * uRays;
  }

  c = aces(c * uExposure);
  float l = dot(c, vec3(0.299, 0.587, 0.114));
  c *= mix(uShadowTint, uHighTint, smoothstep(0.05, 0.75, l));
  c = mix(vec3(l), c, uSaturation);
  c = pow(c, vec3(1.0 / 2.2));
  vec2 q = vUv - 0.5;
  c *= 1.0 - dot(q, q) * 0.55;
  c += (hash12(gl_FragCoord.xy + uTime) - 0.5) / 255.0;
  outColor = vec4(c, 1.0);
}`;

export const SHADERS = {
  mesh: [HEADER + MESH_VS, HEADER + MESH_FS],
  depth: [HEADER + MESH_VS, HEADER + DEPTH_FS],
  water: [HEADER + WATER_VS, HEADER + WATER_FS],
  sim: [HEADER + FULLSCREEN_VS, HEADER + SIM_FS],
  splat: [HEADER + SPLAT_VS, HEADER + SPLAT_FS],
  sdf: [HEADER + FULLSCREEN_VS, HEADER + SDF_FS],
  particles: [HEADER + PARTICLE_VS, HEADER + PARTICLE_FS],
  down: [HEADER + FULLSCREEN_VS, HEADER + DOWN_FS],
  up: [HEADER + FULLSCREEN_VS, HEADER + UP_FS],
  composite: [HEADER + FULLSCREEN_VS, HEADER + COMPOSITE_FS],
};
