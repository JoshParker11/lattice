// Hex math for the island board. Pointy-top hexes in the xz plane (a corner points along +z).

export const HEX_R = 5;          // circumradius in world units (meters)
export const HEX_IN = HEX_R * Math.sqrt(3) / 2;
export const TOP = 1.0;          // tile top above the water surface (y = 0)
export const BED = -9;           // ocean floor

export const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, -1], [-1, 1]];
export const key = (q, r) => `${q},${r}`;

export function hexPos(q, r) {
  return [HEX_R * Math.sqrt(3) * (q + r / 2), HEX_R * 1.5 * r];
}

export function hexCorner(i, rad = HEX_R) {
  const a = (i * Math.PI) / 3;
  return [rad * Math.sin(a), rad * Math.cos(a)];
}

export function hexDistance(q1, r1, q2, r2) {
  const dq = q1 - q2, dr = r1 - r2;
  return (Math.abs(dq) + Math.abs(dr) + Math.abs(dq + dr)) / 2;
}

export function pixelToHex(x, z) {
  const r = z / (1.5 * HEX_R);
  const q = x / (Math.sqrt(3) * HEX_R) - r / 2;
  let rx = Math.round(q), rz = Math.round(r), ry = Math.round(-q - r);
  const dx = Math.abs(rx - q), dz = Math.abs(rz - r), dy = Math.abs(ry + q + r);
  if (dx > dy && dx > dz) rx = -ry - rz;
  else if (dz > dy) rz = -rx - ry;
  return { q: rx, r: rz };
}
