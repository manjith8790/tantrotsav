// Device tiers. Phones start light on purpose: fewer dust particles, a cheaper smoke, no multisampling at retina densities.
// The pixel ratio stays high enough for Tantu to look sharp; the runtime governor in scene.js steps down further if frames are slow.
export const TIERS = {
  low:  { dpr: 1.5, sparks: 220, octaves: 2, bg: 0.22 },
  mid:  { dpr: 2.0, sparks: 420, octaves: 3, bg: 0.26 },
  high: { dpr: 2.0, sparks: 900, octaves: 4, bg: 0.32 }
};

export function pickTier() {
  const coarse = matchMedia('(pointer: coarse)').matches;
  const small = Math.min(innerWidth, innerHeight) < 820;
  // Safari doesn't expose deviceMemory — assume a modern phone there.
  const mem = navigator.deviceMemory ?? (coarse ? 4 : 8);
  const cores = navigator.hardwareConcurrency || 4;
  const saveData = navigator.connection?.saveData === true;
  if (saveData || mem <= 2 || cores <= 4 && coarse) return 'low';
  if (coarse || small) return 'mid';
  return 'high';
}
