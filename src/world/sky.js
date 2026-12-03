// Time-of-day palette (linear HDR). Keyframes by sun elevation, blended smoothly.

import { lerp, smoothstep, v3 } from '../engine/math.js';

const K = [
  { e: -0.35, sun: [0, 0, 0], sky: [0.035, 0.06, 0.14], gnd: [0.012, 0.018, 0.035], fog: [0.012, 0.03, 0.07],
    sh: [0.012, 0.16, 0.2], mid: [0.006, 0.07, 0.13], dp: [0.003, 0.02, 0.06], ray: [0.5, 0.7, 1.0], st: [0.75, 0.9, 1.25], ht: [0.92, 0.98, 1.1] },
  { e: -0.05, sun: [0, 0, 0], sky: [0.16, 0.16, 0.3], gnd: [0.05, 0.04, 0.06], fog: [0.05, 0.07, 0.15],
    sh: [0.05, 0.3, 0.33], mid: [0.02, 0.15, 0.24], dp: [0.008, 0.04, 0.12], ray: [1.0, 0.5, 0.45], st: [0.9, 0.92, 1.1], ht: [1.08, 0.98, 0.94] },
  { e: 0.08, sun: [2.6, 1.35, 0.6], sky: [0.3, 0.32, 0.45], gnd: [0.09, 0.08, 0.06], fog: [0.2, 0.22, 0.3],
    sh: [0.04, 0.42, 0.46], mid: [0.015, 0.2, 0.36], dp: [0.005, 0.05, 0.17], ray: [1.0, 0.72, 0.45], st: [0.9, 0.95, 1.08], ht: [1.1, 1.0, 0.88] },
  { e: 0.3, sun: [2.25, 1.85, 1.3], sky: [0.3, 0.46, 0.56], gnd: [0.1, 0.11, 0.08], fog: [0.1, 0.3, 0.42],
    sh: [0.03, 0.52, 0.55], mid: [0.01, 0.24, 0.42], dp: [0.004, 0.06, 0.22], ray: [1.0, 0.9, 0.7], st: [0.88, 1.0, 1.06], ht: [1.06, 1.0, 0.93] },
  { e: 0.8, sun: [2.15, 2.0, 1.75], sky: [0.32, 0.5, 0.6], gnd: [0.11, 0.12, 0.09], fog: [0.1, 0.32, 0.45],
    sh: [0.03, 0.55, 0.57], mid: [0.01, 0.26, 0.44], dp: [0.004, 0.065, 0.22], ray: [0.85, 0.95, 1.0], st: [0.88, 1.0, 1.06], ht: [1.05, 1.0, 0.94] },
];

function sample(e, k) {
  if (e <= K[0].e) return K[0][k];
  for (let i = 0; i < K.length - 1; i++) {
    const a = K[i], b = K[i + 1];
    if (e <= b.e) return v3.lerp(a[k], b[k], smoothstep(a.e, b.e, e));
  }
  return K[K.length - 1][k];
}

// Weather presets (targets). main.js eases the live values toward the chosen preset.
//   cloud: overcast amount   rain / snow: precipitation   wind: gusts, chop, whitecaps
//   fog: thick sea fog       storm: lightning
export const WEATHER = {
  clear:  { cloud: 0.0,  rain: 0, snow: 0, wind: 0.15, fog: 0, storm: 0 },
  cloudy: { cloud: 0.75, rain: 0, snow: 0, wind: 0.3,  fog: 0, storm: 0 },
  windy:  { cloud: 0.3,  rain: 0, snow: 0, wind: 1.0,  fog: 0, storm: 0 },
  rain:   { cloud: 0.85, rain: 0.7, snow: 0, wind: 0.4, fog: 0.15, storm: 0 },
  storm:  { cloud: 1.0,  rain: 1.0, snow: 0, wind: 1.0, fog: 0.2, storm: 1 },
  fog:    { cloud: 0.55, rain: 0, snow: 0, wind: 0.05, fog: 1, storm: 0 },
  snow:   { cloud: 0.65, rain: 0, snow: 1, wind: 0.25, fog: 0.25, storm: 0 },
};

const grey = (c, k) => { const l = (c[0] + c[1] + c[2]) / 3; return v3.lerp(c, [l, l * 1.02, l * 1.08], k); };

// w: live weather values (see WEATHER) plus snowCover (0..1 accumulated) and flash (lightning 0..1).
export function computeEnvironment(hours, w = { ...WEATHER.clear, snowCover: 0, flash: 0 }) {
  const ang = ((hours - 6) / 12) * Math.PI;
  const sunDir = v3.norm([-Math.cos(ang) * 0.75 - 0.2, Math.sin(ang) * 1.05, -0.38]);
  const e = sunDir[1];
  const sunVis = smoothstep(-0.03, 0.07, e);
  const night = smoothstep(0.02, -0.18, e);
  const moonDir = v3.norm([-0.35, 0.85, -0.45]);
  const useSun = sunVis >= night;
  const golden = Math.exp(-(((e - 0.12) / 0.14) ** 2));
  const oc = w.cloud, fl = w.flash || 0, st = w.storm || 0;
  // Overcast: direct light drops, everything greys out, lamps come on earlier.
  let keyColor = useSun ? v3.scale(sample(e, 'sun'), sunVis) : v3.scale([0.13, 0.2, 0.48], night * 0.6);
  keyColor = v3.scale(grey(keyColor, oc * 0.6), (1 - oc * 0.72) * (1 - st * 0.6));
  keyColor = v3.add(keyColor, v3.scale([2.6, 2.8, 3.4], fl));
  const dim = (1 - oc * 0.3) * (1 - st * 0.45);
  const ambSky = v3.add(v3.scale(grey(sample(e, 'sky'), oc * 0.7), dim), v3.scale([0.4, 0.45, 0.6], fl));
  const fogBase = grey(sample(e, 'fog'), oc * 0.6);
  let fogColor = v3.lerp(fogBase, v3.scale([0.55, 0.62, 0.68], 0.25 + 0.75 * (1 - night)), w.fog * 0.85);
  fogColor = v3.lerp(fogColor, v3.scale([0.16, 0.2, 0.25], 1 - night * 0.7), st * 0.7);
  const water = (k) => v3.scale(grey(sample(e, k), oc * 0.45), 1 - oc * 0.2);
  const darkness = Math.max(night, smoothstep(0.2, -0.02, e), oc * 0.55 + w.rain * 0.25);
  return {
    hours, sunDir, night,
    keyDir: useSun ? sunDir : moonDir,
    keyColor,
    ambSky,
    ambGround: v3.scale(sample(e, 'gnd'), dim),
    fogColor,
    fog: 0.0045 + w.fog * 0.002 + w.rain * 0.003,
    seaFog: w.fog * 0.95,
    shallow: water('sh'), mid: water('mid'), deep: water('dp'),
    rayColor: sample(e, 'ray'),
    rays: sunVis * (0.04 + golden * 0.08) * (1 - oc) * (1 - w.fog),
    shadowTint: v3.lerp(sample(e, 'st'), [0.82, 0.92, 1.1], st * 0.6), highTint: v3.lerp(sample(e, 'ht'), [0.92, 0.97, 1.05], st * 0.6),
    saturation: lerp(1.22, 0.72, night) * (1 - oc * 0.22 - w.fog * 0.15 - st * 0.15),
    exposure: lerp(0.86, 1.2, night) + (1 - sunVis) * (1 - night) * 0.35 + oc * 0.12 - st * 0.1,
    windowGlow: lerp(0.25, 1.0, darkness),
    glow: lerp(1.4, 2.8, darkness),
    lampK: smoothstep(0.15, 0.6, darkness),
    cloud: sunVis * (1 - oc),
    rain: w.rain, snow: w.snow, wind: w.wind, flash: fl,
    snowCover: w.snowCover || 0, wet: Math.min(1, w.rain * 1.4),
    precipColor: v3.add(v3.scale(ambSky, 2.2), v3.scale(keyColor, 0.25)).map((c) => Math.min(c + 0.05, 0.95)),
  };
}
