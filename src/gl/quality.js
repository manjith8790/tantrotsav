// Device tiers. The main canvas keeps a crisp pixel ratio on every tier (sharpness matters more than anything);
// weaker devices instead get fewer particles, a cheaper backdrop and smaller textures.
export const TIERS = {
  low:  { dpr: 1.5, sparks: 380,  octaves: 2, tex: 0.7,  bg: 0.24 },
  mid:  { dpr: 2.0, sparks: 800,  octaves: 3, tex: 0.9,  bg: 0.3 },
  high: { dpr: 2.0, sparks: 1400, octaves: 4, tex: 1.0,  bg: 0.36 }
};

export function pickTier() {
  const coarse = matchMedia('(pointer: coarse)').matches;
  const small = Math.min(innerWidth, innerHeight) < 820;
  // Safari doesn't expose deviceMemory — assume a modern phone there.
  const mem = navigator.deviceMemory ?? (coarse ? 4 : 8);
  const cores = navigator.hardwareConcurrency || 4;
  const saveData = navigator.connection?.saveData === true;
  if (saveData || mem <= 2 || cores <= 3) return 'low';
  if (coarse || small) return 'mid';
  return 'high';
}
