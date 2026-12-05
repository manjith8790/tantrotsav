# Tantrotsav 5.0 — 2026 site (mobile-first, three.js)

Five full-screen pages — **Home · About · Events · Gallery · Contact** — and one friendly 3D guide, **Tantu**,
who glides from page to page, waves hello, talks in speech bubbles, reacts when you tap him and cheers at the end.
Static site, no framework. One WebGL canvas drives every 3D moment.

## Run it

```powershell
npm install
npm start          # builds, then serves http://localhost:5173
```

Open it on your phone (same Wi‑Fi): `http://<your-PC-IP>:5173`.
Gyro parallax (Android only, automatic) needs HTTPS on phones — use a tunnel (e.g. `npx localtunnel --port 5173`) or just deploy.

## Deploy

Upload these only — any static host works (Netlify, Vercel, GitHub Pages, Amrita's server):

```
index.html   manifest.webmanifest   css/   dist/   assets/
```

**Vercel / Netlify from GitHub:** `vercel.json` already sets the build to `npm run build:site` (bundles `src/`, then copies just the files above into `public/`). Never commit `node_modules/` — `.gitignore` excludes it; committing a Windows `node_modules` makes the Linux build fail with `esbuild: Permission denied`.

After editing anything in `src/`, run `npm run build` (the browser loads `dist/app.js`). `npm run watch` rebuilds on save.

## Things you'll want to edit — `src/config.js`

| Setting | What it does |
|---|---|
| `REGISTER_URL` | Paste the registration link. Empty → the final button emails `CONTACT_EMAIL`. |
| `GALLERY_IMAGES` | Photo paths. Empty (current) → generated placeholder art. |

**Gallery photos (later):** ten resized, EXIF‑stripped 4th‑edition photos are already in `assets/gallery/01..10.webp`
(640×891, ~45 KB each). To switch them on, set `GALLERY_IMAGES` as shown in the comment in `src/config.js`, rebuild.
They load lazily when the visitor reaches the Events page.

Copy (bubbles, titles, dates) lives in `index.html`. Each bubble's text is its `data-say` attribute. Dates stay "Soon" until announced.

## How the pages work

- `html` uses `scroll-snap-type: y mandatory`; each `<section class="page">` is exactly one screen (`100dvh`).
- `src/main.js` tracks the current page → sets `.is-current` (entry animations replay on every arrival), syncs the dock, plays the guide's mood and types the bubble word by word.
- Every page has a `[data-guide]` slot. The guide is measured against two slots at a time and slides between them as you scroll (with a small hop), so he travels with you.
- Home entrance: Amrita splash → one-line `TANTROTSAV` rises letter by letter → Tantu drops in, lands, waves and says hello.
- The top bar carries only the Amrita Vishwa Vidyapeetham logo (`assets/amrita-logo.webp`, white on transparent). About is a hero page: Tantu, big, with the three numbers.

## How the 3D works (and why it's phone-friendly)

- **One canvas, one renderer** for the whole page — no per-section WebGL contexts.
- 3D props are **anchored to DOM elements** (`data-gl="shape|gallery|horizon"`), so they follow native scrolling.
- **Quality tiers** (`src/gl/quality.js`) chosen from device memory/cores/pointer type, plus a **runtime governor** that lowers resolution → particle count → extras if frames drop. It learns the display's refresh rate so a 30 Hz battery-saver phone isn't mistaken for a slow one.
- **No on-screen effect switches.** The governor does it automatically; `prefers-reduced-motion` and Data Saver start in the light mode, and software GL (SwiftShader/llvmpipe) starts on the lowest tier.
- **Smoothness work:** the aurora backdrop is rendered into a ~⅓-size offscreen target and drawn with a full-res dither (the biggest GPU saving on phones); only the current page and its neighbours are measured/updated each frame; page height is cached instead of read per frame; pixel ratio is capped per tier.
- Canvas is sized to `100lvh`, so the mobile URL bar sliding in/out never triggers a resize. No `backdrop-filter` over the canvas.

Debug flags: `?tier=low|mid|high` forces a tier, `?nogov` disables the governor.

## Tantu and Blender

Tantu is currently built **procedurally in code** (`src/gl/guide.js`: a ~4‑heads‑tall boy in a kurta with a fest lanyard + ID badge, shaped jaw, hair, painted eyes with eyelids, lips/teeth, fingers, sneakers; soft clay‑shaded materials, no downloads). Every part has a stable name:

`Rig · Body · Head · Eye.L/R · Pupil.L/R · Lid.L/R · Brow.L/R · Smile · Lip.Lower · Mouth.Open · Teeth · Shoulder.L/R · Elbow.L/R · Hand.L/R · Finger.L/R.0‑3 · Thumb.L/R · Hold.L · ScarfTail · Diya · Platform`

`createGuide(S, model)` accepts any Three.js object that uses those node names; missing nodes are ignored.
So a Blender‑made character can replace the procedural one: model it with those names, export **glTF/GLB** (Y‑up, apply transforms)
to `assets/models/tantu.glb`, and add a `GLTFLoader` call in `src/gl/scene.js` that passes the loaded scene to `createGuide`.
*(That loader step is not wired yet — it's the remaining piece once a Blender model exists.)*

The Blender MCP connection needs Blender 4.x/5.x installed, the Blender Lab "MCP" add‑on enabled and its server started (port 9876).

## Palette

Ultraviolet `#7c5cff` · Magenta `#ff3d9a` · Festival Amber `#ffb347` · Spark Lime `#d4ff4f` on Ink `#07050f`.
Fonts: Unbounded (display) · Space Grotesk (body) · JetBrains Mono (labels), via Google Fonts.
The mascot's name ("Tantu") and his lines are placeholders — change them in `index.html` / `src/main.js` (`POKES`).
