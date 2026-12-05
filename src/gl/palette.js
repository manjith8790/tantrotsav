import { Color } from 'three';

// Matte black & white. (ColorManagement is disabled in engine.js, so these are plain sRGB.)
// The old colour names are kept so every piece can share one palette: violet → mid grey, magenta → soft grey, etc.
export const PAL = {
  ink:     new Color('#0a0a0a'),
  indigo:  new Color('#242424'),
  violet:  new Color('#8c8c88'),
  violet2: new Color('#d9d9d5'),
  magenta: new Color('#a9a9a5'),
  amber:   new Color('#c4c4bf'),
  lime:    new Color('#ffffff')
};
