// Seeded RNG only. The sim never calls Math.random, so the same seed and
// the same inputs always build the same world, the same score, the same bytes.
// Forks keep subsystems independent: one extra draw in one stream must not
// shift the numbers another stream receives.

// mulberry32: small, fast, good enough for gameplay draws.
export function mulberry32(seed) {
  let s = seed >>> 0;
  return function next() {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// A fork is a fresh generator seeded from the base seed plus a label, so
// planets, hazards, upgrades and visuals each draw from their own stream.
export function fork(seed, label) {
  let h = seed >>> 0;
  for (let i = 0; i < label.length; i += 1) {
    h = (Math.imul(h ^ label.charCodeAt(i), 0x01000193) >>> 0);
  }
  return mulberry32(h);
}

// Unbiased integer in [0, n): rejection sampling, never modulo on a float.
export function int(rng, n) {
  const limit = 4294967296 - (4294967296 % n);
  let v;
  do {
    v = Math.floor(rng() * 4294967296);
  } while (v >= limit);
  return v % n;
}

export function range(rng, min, max) {
  return min + rng() * (max - min);
}

export function pick(rng, list) {
  return list[int(rng, list.length)];
}
