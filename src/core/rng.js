// mulberry32 with its whole state in S.rng, so saves replay identically.
export function rand(S) {
  let t = (S.rng = (S.rng + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
export const randInt = (S, a, b) => a + Math.floor(rand(S) * (b - a + 1)); // inclusive
export const pick = (S, arr) => arr[Math.floor(rand(S) * arr.length)];
export const chance = (S, p) => rand(S) < p;
export function seedFrom(str) { // FNV-1a
  let h = 2166136261;
  for (const c of String(str)) h = Math.imul(h ^ c.codePointAt(0), 16777619);
  return h >>> 0;
}
