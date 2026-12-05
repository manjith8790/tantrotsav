// Device-aware quality tiers. Phones are the primary target, so even "high" is
// capped well below desktop-class settings and a runtime governor (scene.js)
// steps quality down further if the frame rate drops.

export const TIERS = {
  low:  { dpr: 1.0,  sparks: 420,  core: 7,  cage: false, octaves: 2, tex: 0.62 },
  mid:  { dpr: 1.5,  sparks: 850,  core: 12, cage: true,  octaves: 3, tex: 0.85 },
  high: { dpr: 2.0,  sparks: 1800, core: 20, cage: true,  octaves: 4, tex: 1.0 }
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
