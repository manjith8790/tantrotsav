// Tiny dependency-free static server for local preview.
// Usage: npm start   (builds, then serves http://localhost:5173)
// Also listens on 0.0.0.0 so you can open it on your phone: http://<your-pc-ip>:5173
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('.', import.meta.url)));
const port = Number(process.env.PORT) || 5173;

const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.map': 'application/json'
};

// Only these top-level paths are ever served (keeps node_modules / package files private).
const allowed = ['index.html', 'about.html', 'events.html', 'gallery.html', 'contact.html', 'css', 'dist', 'assets', 'manifest.webmanifest'];

http
  .createServer(async (req, res) => {
    try {
      let urlPath = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      if (urlPath === '/') urlPath = '/index.html';
      const rel = normalize(urlPath).replace(/^([/\\])+/, '');
      const top = rel.split(/[/\\]/)[0];
      const file = join(root, rel);
      if (!file.startsWith(root) || !allowed.includes(top)) {
        res.writeHead(404).end('Not found');
        return;
      }
      const s = await stat(file);
      if (!s.isFile()) throw new Error('not a file');
      const body = await readFile(file);
      res.writeHead(200, {
        'Content-Type': types[extname(file).toLowerCase()] || 'application/octet-stream',
        'Cache-Control': 'no-store'
      });
      res.end(body);
    } catch {
      res.writeHead(404).end('Not found');
    }
  })
  .listen(port, '0.0.0.0', () => console.log(`Tantrotsav 5.0 -> http://localhost:${port}`));
