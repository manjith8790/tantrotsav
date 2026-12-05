# Tantrotsav 5.0 — 2026 site

Five separate pages — **Home · About · Events · Gallery · Contact** — in matte black & white, mobile first, with **one 3D scene that
stays alive behind all of them**: drifting smoke, dust, Tantu (the mascot), linked rings, a 3D photo carousel and a moonrise over a grid.
Colour appears only on Tantu.

## Run it

```powershell
npm install
npm start          # builds, then serves http://localhost:5173
```

Open it on your phone (same Wi-Fi): `http://<your-PC-IP>:5173`.
Debug flags: `?tier=low|mid|high` (force a quality tier), `?nogov` (turn the frame-rate governor off), `?nogl` (see the no-3D fallback).

## Deploy (Vercel / Netlify, from GitHub)

`vercel.json` runs `npm run build:site`: bundles `src/` into `dist/`, then copies only what the live site needs
(`*.html`, `css/`, `dist/`, `assets/`, `manifest.webmanifest`) into `public/`, which is what gets served.
Never commit `node_modules/` (`.gitignore` excludes it; a Windows `node_modules` breaks the Linux build with `esbuild: Permission denied`).

## How the pages work

Every page is a real file with its own URL, and every link works with JavaScript off. With JavaScript, `src/app.js` adds a tiny router:
tapping a link fetches the page, swaps `<main>` in place and updates the URL, title and back button. Because the `<canvas>` lives
outside `<main>`, the WebGL scene never restarts — Tantu hops across to his spot on the new page, the smoke changes tone, the dock pill slides.
The other pages are fetched quietly in the background, so each tap after the first is instant.

| Page | 3D | Motion |
|---|---|---|
| Home | Tantu on his glowing ring, smoke, dust | letters rise, bubble speaks word by word, marquee, portal cards lean with scroll / cursor |
| About | two linked rings + orbit (`src/gl/rings.js`) | rings turn with the pointer / scroll speed |
| Events | — (CSS 3D) | cards lean like a coverflow as you swipe the rail |
| Gallery | 3D cylinder carousel with inertia (`src/gl/gallery.js`) | swipe / arrows / auto-advance |
| Contact | moon + perspective grid under Tantu (`src/gl/horizon.js`) | Tantu cheers |

Tap Tantu and he reacts; tap anywhere else for a puff of dust.

## Files

| File | What it is |
|---|---|
| `index.html`, `about.html`, `events.html`, `gallery.html`, `contact.html` | The five pages. Copy lives in the HTML. |
| `css/site.css` | All styling (matte black `#0a0a0a`, warm white `#f5f5f2`, greys). |
| `src/app.js` (8 KB) | Router, page entrances, speech bubbles, rail/tilt effects. Loads the 3D after first paint. |
| `src/gl/scene.js` | The persistent renderer: backdrop, dust, Tantu placement, DOM-anchored pieces, quality governor. |
| `src/gl/guide.js` | Tantu (procedural, no downloads). |
| `src/gl/background.js`, `sparks.js`, `rings.js`, `gallery.js`, `horizon.js` | The other 3D layers. `palette.js` / `quality.js` hold the greys and device tiers. |
| `src/config.js` | `REGISTER_URL` (paste the registration link; empty → buttons e-mail `CONTACT_EMAIL`) and `CONTACT_EMAIL`. |
| `assets/tantu.webp` | Still picture of Tantu — shown when WebGL / JavaScript is unavailable or Data Saver is on. |

## Adding real photos later

Every image spot is a `.ph` placeholder (grey tile with an image icon). To fill one, put an `<img>` inside it:

```html
<div class="ph"><img src="assets/photos/hackathon.webp" alt="..." width="800" height="900" loading="lazy" decoding="async"></div>
```

(`.ph > img` already covers the tile.) The 3D gallery carousel shows generated placeholder art; add
`GALLERY_IMAGES: ['assets/photos/01.webp', …]` to `src/config.js` and it loads the photos onto the cards (lazily, nearest card first).

## Why it stays smooth and sharp

- **One canvas, one render loop** for the whole site — no per-section WebGL contexts. 3D pieces are rebuilt (and their GPU memory freed) when you change page.
- The smoke is rendered at ~30 % resolution into an offscreen target and shown with a full-resolution dither, so it costs little and shows no banding.
- Tantu stays crisp: the canvas uses the phone's real pixel ratio (up to 2×) and the frame-rate governor only trades dust, smoke detail and effects first; the pixel ratio never drops below 1.5×.
- Device tiers (`low/mid/high`) pick the dust count, smoke detail and texture size; software-GL and Data Saver start on the lowest tier / the still picture.
- The canvas is sized to the tallest viewport, so the mobile URL bar sliding in and out never resizes it. Layout is read once per frame, all reads before all writes.
- three.js (~570 KB, ~150 KB gzipped) is a separate chunk loaded after the page has painted. Fonts load without blocking.
- Reduced-motion: 3D renders only on interaction, no travelling animations. No `backdrop-filter`, glows or big blurs; CSS animation uses `opacity` / `transform` only.

**When you add a database** (registrations, a live events list): `fetch` from the page that needs it (Events / Contact) and render into the existing markup. The 3D never waits on data.

## Tantu

Built procedurally in code. Every part has a stable name
(`Rig · Body · Head · Eye.L/R · Pupil.L/R · Brow.L/R · Smile · Mouth.Open · Shoulder.L/R · Elbow.L/R · Hand.L/R · ScarfTail · Diya · Platform`),
so a Blender-made model exported as GLB with the same names could later replace him (the `GLTFLoader` step isn't wired yet).
Blender MCP needs Blender 4.x/5.x, the Blender Lab "MCP" add-on enabled and its server started (port 9876).

## Typography

Unbounded (headings) · Space Grotesk (text), via Google Fonts.
