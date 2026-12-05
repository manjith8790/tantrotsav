# Tantrotsav 5.0 — 2026 site

Five separate pages — **Home · About · Events · Gallery · Contact** — in matte black & white, mobile first, with **one light 3D scene that
stays alive behind all of them**: drifting smoke, dust and Tantu (the mascot). Black and white are the text/UI colours (dark and light cards alternate); colour comes from Tantu and the full-colour photos.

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

## Content (and where it came from)

Facts come from the official site, tantrotsav.amrita.edu: annual technical fest of Amrita Vishwa Vidyapeetham, Chennai Campus; Tantra = technology, Utsav = festival;
**60+ events** (hackathons, workshops, competitions); **₹10 Lakh+** total rewards; contact `tantrotsav@ch.amrita.edu`, Chennai, Tamil Nadu.
The **4th edition** (18 & 19 February) numbers: 902+ participants from 10 states, 515+ team registrations, 15+ events conducted, ₹2L+ prize pool distributed.

**5.0 dates: 30 & 31 January** (supplied by the site owner, not yet on the official site: change it in the HTML if it moves). **Not published yet, so shown as "Lineup soon" / "Prizes: to be announced":** the event lineup, per-event prizes and the registration link.
All copy lives in the page files; set `REGISTER_URL` in `src/config.js` once registration opens.

Photos: `assets/gallery/` are real Tantrotsav 4.0 photos; `assets/img/` are Unsplash stock photos in colour
(illustrative — the footer says so). Replace them with your own whenever you have them (same file names, `-480.webp` and `-960.webp`).

## How the pages work

Every page is a real file with its own URL, and every link works with JavaScript off. With JavaScript, `src/app.js` adds a tiny router:
tapping a link fetches the page, swaps `<main>` in place and updates the URL, title and back button. Because the `<canvas>` lives
outside `<main>`, the WebGL scene never restarts — Tantu hops across to his spot on the new page, the smoke changes tone, the dock pill slides.
The other pages are fetched quietly in the background, so each tap after the first is instant.

| Page | What's on it |
|---|---|
| Home | Tantu on his glowing ring, the wordmark, an "Explore events" button, key facts (dates · Chennai · 60+ events · ₹10 Lakh+), an "Explore events" photo section, a 4.0 recap card |
| About | The official description, the name (Tantra + Utsav), the three arenas, the 4.0 recap card, what's next |
| Events | Hackathons · Workshops · Competitions as a vertical stack of photo cards (3 columns on desktop) |
| Gallery | A **2-column photo wall** (3 on desktop) of 4.0 photos, about four per phone screen; tap one for a full-screen viewer (swipe, arrows, buttons, keyboard) |
| Contact | Notify-by-email button, email and map links |

Every page ends with a light footer modelled on the official site's: campus outline drawing (`assets/chennai-campus.svg`), quick links (sitemap), contact, the closing line and credits.

Tap Tantu and he reacts; tap anywhere else for a puff of dust.

## Files

| File | What it is |
|---|---|
| `index.html`, `about.html`, `events.html`, `gallery.html`, `contact.html` | The five pages. Copy lives in the HTML. |
| `css/site.css` | All styling (matte black `#0a0a0a`, warm white `#f5f5f2`, greys). |
| `src/app.js` (9 KB) | Router, page entrances, speech bubbles, gallery viewer, desktop card tilt. Loads the 3D after first paint. |
| `src/gl/scene.js` | The persistent renderer: smoke, dust, Tantu placement, quality governor. |
| `src/gl/guide.js` | Tantu (procedural, no downloads). |
| `src/gl/background.js`, `sparks.js` | Smoke and dust. `palette.js` / `quality.js` hold the greys and device tiers. |
| `src/config.js` | `REGISTER_URL` (paste the registration link; empty → buttons e-mail `CONTACT_EMAIL`) and `CONTACT_EMAIL`. |
| `assets/tantu.webp` | Still picture of Tantu — shown when WebGL / JavaScript is unavailable or Data Saver is on. |

## Why it stays smooth and sharp

- **One canvas, one render loop**, and a deliberately small scene: smoke, dust and Tantu. The rings, 3D carousel and moon/grid pieces were removed — they cost frame rate on phones and added nothing.
- The smoke is drawn at ~22–32 % resolution into an offscreen target and only redrawn every third frame; when nothing is moving the scene idles at ~30 fps, and it renders on demand under reduced motion.
- Tantu stays crisp: the canvas uses the phone's real pixel ratio (capped at 1.5× on low-tier phones, 2× otherwise) and MSAA is off at 2×+. A frame-rate governor trims dust and smoke detail first, and remembers the level for the session.
- No scroll-driven JavaScript: the gallery is plain images (`loading="lazy"`, `srcset` 480/960 px, fixed aspect ratios so nothing jumps), there is no card tilt, and a page change is a ~140 ms fade (no layout-sized transforms).
- No `backdrop-filter`, glows or big blurs; CSS animation uses `opacity` / `transform` only, and the few endless animations (marquee, scroll cue, splash bar) are tiny.
- Device tiers (`low/mid/high`) pick the dust count and smoke detail; software-GL and Data Saver start on the lowest tier / the still picture.
- The canvas is sized to the tallest viewport, so the mobile URL bar sliding in and out never resizes it.
- three.js (~550 KB, ~147 KB gzipped) is a separate chunk loaded after the page has painted. Fonts load without blocking.

**When you add a database** (registrations, a live events list): `fetch` from the page that needs it (Events / Contact) and render into the existing markup. The 3D never waits on data.

## Tantu

Built procedurally in code. Every part has a stable name
(`Rig · Body · Head · Eye.L/R · Pupil.L/R · Brow.L/R · Smile · Mouth.Open · Shoulder.L/R · Elbow.L/R · Hand.L/R · ScarfTail · Diya · Platform`),
so a Blender-made model exported as GLB with the same names could later replace him (the `GLTFLoader` step isn't wired yet).
Blender MCP needs Blender 4.x/5.x, the Blender Lab "MCP" add-on enabled and its server started (port 9876).

## Typography

Unbounded (headings) · Space Grotesk (text), via Google Fonts.
