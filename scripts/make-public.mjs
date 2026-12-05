// Collects exactly what the live site needs into ./public (the folder Vercel / any static host serves).
// Runs after esbuild: `npm run build:site`
import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('..', import.meta.url));
const out = join(root, 'public');
const include = ['index.html', 'manifest.webmanifest', 'css', 'dist', 'assets'];

if (!existsSync(join(root, 'dist', 'app.js'))) throw new Error('dist/app.js is missing — run the esbuild step first');
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
for (const name of include) cpSync(join(root, name), join(out, name), { recursive: true });
console.log('public/ ready:', include.join(', '));
