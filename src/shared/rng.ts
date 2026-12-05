/**
 * Deterministic seeded PRNG utilities (Mulberry32 + FNV-1a seed hashing).
 * Pure TypeScript only — same inputs produce identical outputs across client and server.
 */

export type Rng = () => number;

/**
 * Deterministic 32-bit PRNG returning floats in [0, 1).
 */
export function mulberry32(seed: number): Rng {
  let state = seed >>> 0;
  return (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

/**
 * Derive an unsigned 32-bit seed from an arbitrary list of string/number parts.
 * Includes a field separator so adjacent parts never collide across boundaries.
 */
export function hashSeed(...parts: readonly (string | number)[]): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < parts.length; i += 1) {
    const token = String(parts[i]);
    for (let j = 0; j < token.length; j += 1) {
      hash ^= token.charCodeAt(j);
      hash = Math.imul(hash, 0x01000193);
    }
    hash ^= 0xff;
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * Return a deterministic integer in [minInclusive, maxExclusive).
 */
export function nextInt(rng: Rng, minInclusive: number, maxExclusive: number): number {
  const lo = Math.ceil(minInclusive);
  const hi = Math.floor(maxExclusive);
  if (hi <= lo) {
    throw new RangeError(`nextInt requires maxExclusive (${hi}) > minInclusive (${lo})`);
  }
  return lo + Math.floor(rng() * (hi - lo));
}

/**
 * Return a shuffled copy of `items` using Fisher-Yates without mutating the input array.
 */
export function seededShuffle<T>(items: readonly T[], rng: Rng): T[] {
  const copy = items.slice();
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = copy[i]!;
    copy[i] = copy[j]!;
    copy[j] = tmp;
  }
  return copy;
}

/**
 * Deterministically pick a single item from a non-empty array.
 */
export function pickOne<T>(items: readonly T[], rng: Rng): T {
  if (items.length === 0) {
    throw new RangeError('pickOne requires a non-empty array');
  }
  return items[Math.floor(rng() * items.length)]!;
}

/**
 * Deterministically sample up to `count` distinct items without mutating `items`.
 */
export function sampleDistinct<T>(items: readonly T[], count: number, rng: Rng): T[] {
  if (count <= 0 || items.length === 0) return [];
  const shuffled = seededShuffle(items, rng);
  return shuffled.slice(0, Math.min(count, shuffled.length));
}
