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

export function computeEnvironment(hours) {
  const ang = ((hours - 6) / 12) * Math.PI;
  const sunDir = v3.norm([-Math.cos(ang) * 0.75 - 0.2, Math.sin(ang) * 1.05, -0.38]);
  const e = sunDir[1];
  const sunVis = smoothstep(-0.03, 0.07, e);
  const night = smoothstep(0.02, -0.18, e);
  const moonDir = v3.norm([-0.35, 0.85, -0.45]);
  const useSun = sunVis >= night;
  const keyColor = useSun ? v3.scale(sample(e, 'sun'), sunVis) : v3.scale([0.13, 0.2, 0.48], night * 0.6);
  const golden = Math.exp(-(((e - 0.12) / 0.14) ** 2));
  return {
    hours, sunDir, night,
    keyDir: useSun ? sunDir : moonDir,
    keyColor,
    ambSky: sample(e, 'sky'),
    ambGround: sample(e, 'gnd'),
    fogColor: sample(e, 'fog'),
    fog: 0.0045,
    shallow: sample(e, 'sh'), mid: sample(e, 'mid'), deep: sample(e, 'dp'),
    rayColor: sample(e, 'ray'),
    rays: sunVis * (0.04 + golden * 0.08),
    shadowTint: sample(e, 'st'), highTint: sample(e, 'ht'),
    saturation: lerp(1.22, 0.72, night),
    exposure: lerp(0.86, 1.2, night) + (1 - sunVis) * (1 - night) * 0.35,
    windowGlow: lerp(0.25, 1.0, smoothstep(0.2, -0.02, e)),
    glow: lerp(1.6, 4.2, smoothstep(0.25, -0.05, e)),
    lampK: lerp(0.0, 1.0, smoothstep(0.22, -0.02, e)),
    cloud: sunVis,
  };
}
