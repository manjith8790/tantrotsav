// Bundles one entry point, dist/app.js (router, page behaviour, speech bubbles). The 3D scene (three.js + Tantu + every
// piece) is a dynamic import, so esbuild splits it into dist/chunks/* — text and layout paint before three.js downloads.
import { build, context } from 'esbuild';
import { rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('..', import.meta.url));
const watch = process.argv.includes('--watch');
const opts = {
  entryPoints: [join(root, 'src/app.js')],
  outdir: join(root, 'dist'),
  chunkNames: 'chunks/[name]-[hash]',
  bundle: true, splitting: true, format: 'esm', target: 'es2020',
  minify: !watch, sourcemap: watch, legalComments: 'none', logLevel: 'info'
};

rmSync(join(root, 'dist'), { recursive: true, force: true });
if (watch) { const ctx = await context(opts); await ctx.watch(); }
else await build(opts);
