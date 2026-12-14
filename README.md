# NEBULA RUNNER: ESCAPE THE SINGULARITY

> **Hard Sci-Fi 3D Rail-Space Shooter built with Three.js (`0.160.0`), custom GLSL relativistic shaders, procedural PBR textures, and adaptive Web Audio.**
>
> **Origin & Evolution:** Initially prototyped with **Gemini Neon**, then completed, modularized, and upgraded with **Gemini 4 Hydrogen**.

🚀 **Play Live (GitHub Pages):** **[https://padmashri23.github.io/Gemini4_Neon_test/](https://padmashri23.github.io/Gemini4_Neon_test/)**

---

## ✨ Key Features

### 🛸 3 Playable Starfighter Classes
Select your chassis in the live 3D Hangar before launch:
- **INTERCEPTOR** — Weathered gunmetal heavy interceptor with quad ion-blue thrusters and rapid twin pulse cannons.
- **VANGUARD** — Armored twin-boom gunship featuring heavy plating, boosted starting shields, and triple incandescent tracers.
- **PHANTOM** — Dark titanium recon dart armed with high-velocity piercing railgun slugs and an extended Graze envelope.

### ⚔️ Combat, Sectors & Boss Progression
- **3 Escalating Sectors:** Battle through **Sector 01 // Accretion Rim**, **Sector 02 // Gravity Basin**, and **Sector 03 // Event Horizon**.
- **Mid-Warp Roguelite Upgrade Drafts:** Choose 1 of 3 tactical modules between sectors (`Arc Capacitors`, `Grav-Tractor Beam`, `Graze EMP Pulse`, `Cryo Barrels`, `Ion Harmonics`, `Rapid Lock Pods`).
- **Diverse Hostiles & Hazards:** Face weaving **Swooper Drones**, telegraphed **Kamikaze Interceptors**, radial-bursting **Plasma Mines**, cratered asteroids, and **Micro-Singularity Gravity Wells** that bend both flight trajectories and weapon fire.
- **Multi-Target Lock-On Missiles & Deflective Barrel Roll:** Hold Right-Click or `E` to paint up to 4 targets for curved Bezier homing salvos. Press `Q` (or double-tap `A`/`D`) to deflect incoming plasma bolts back at hostiles.
- **Graze Risk-Reward System:** Skim close to asteroids, mines, and enemy bolts to charge afterburner energy, build score multipliers, and trigger EMP shockwaves.
- **Boss & Singularity Collapse Escape:** Dismantle **The Singularity Warden's** shield pylons (`L-PYLON`, `R-PYLON`) and turrets to trigger **Phase 2 Overdrive**, destroy its exposed core, and race into the relativistic escape portal before the 30-second collapse timer expires.

### 🎨 Rendering, Audio & Showcase Tools
- **Relativistic Post-Processing Pipeline:** `RenderPass` → Half-Res `UnrealBloomPass` → Custom Gravitational Lensing & Chromatic Aberration `ShaderPass` → `OutputPass` (`ACESFilmicToneMapping` + sRGB).
- **Procedural PBR Assets:** Canvas-synthesized gunmetal panel/rivet/bump/roughness maps, cratered asteroid maps, pre-baked FBM nebula sprites, additive ion contrails, muzzle flashes, and GLSL dissolve shaders.
- **1st-Person Cockpit Mode (`V`):** Switch into a framed cockpit with diegetic 3D holographic canopy gauges (`HULL`, `SHLD`, `HEAT`, `BOOST`, `VEL`, and artificial horizon).
- **Cinematic Photo Mode (`C`) & Architect Mode (`T`):** Freeze or slow-motion orbit around your ship and export PNG screenshots (`C`), or inspect live FPS, draw calls, triangles, entity counts, wireframe toggle, and lensing/bloom/time-scale sliders (`T`).
- **Adaptive Web Audio + Telemetry:** Dynamic synth arpeggio, spatial stereo SFX, and a continuous velocity-reactive ion engine hum, plus holographic best-run ghost replay, local Top-5 leaderboard, and downloadable `1200×630` PNG Pilot Cards.

---

## 🎮 Controls

| Action | Desktop | Mobile / Touch |
| :--- | :--- | :--- |
| **Maneuver & Bank** | `W A S D` / `Arrow Keys` | Left Virtual Thumbstick |
| **Aim Reticle** | `Mouse` | Right `AIM` Pad |
| **Fire Primary Cannons** | `Space` / `Left Click` | `AUTO` Fire Toggle |
| **Multi-Target Lock Missiles** | Hold & Release `Right Click` / `E` | Hold & Release `LOCK` |
| **Afterburner Boost** | `Shift` | Hold `BOOST` |
| **Deflective Barrel Roll** | `Q` or Double-Tap `A` / `D` | `ROLL` Button |
| **1st-Person Cockpit View** | `V` | HUD `V` Button |
| **Photo / Slow-Mo Orbit Mode** | `C` (`Drag` orbit, `Scroll` zoom) | HUD `📷` Button |
| **Live Architect Mode** | `T` | HUD `⚙` Button |
| **Pause / Settings** | `P` / `Esc` | HUD `⏸` Button |

---

## 📁 Project Structure

```text
.
├── .github/
│   └── workflows/
│       └── deploy-pages.yml   # GitHub Actions Pages deployment workflow
├── .nojekyll                  # Bypass Jekyll processing for static ES modules
├── index.html                 # Entry HTML, HUD/modal markup & local importmap
├── css/
│   └── style.css              # Glassmorphic HUD, Hangar & responsive styles
├── js/
│   ├── audio.js               # Spatial Web Audio SFX, adaptive synth & engine hum
│   ├── combat.js              # Particles, instanced pools, missiles & Boss System
│   ├── constants.js           # Color palette, ship classes & roguelite upgrades
│   ├── engine.js              # Main game loop, sectors, physics & collisions
│   ├── postfx.js              # Bloom, black-hole lensing shader & ACES OutputPass
│   ├── ship.js                # Starfighter meshes, contrails, flashes & cockpit HUD
│   ├── textures.js            # Procedural PBR hull, rock, nebula & star textures
│   └── ui.js                  # Ghost replay, HUD controller & PNG Pilot Card export
└── vendor/
    └── three/                 # Vendored Three.js 0.160.0 (zero CDN dependency)
```

---

## 🛠️ Run Locally

Because the game uses ES Modules (`<script type="module">`) and an `importmap`, serve it over HTTP rather than opening `index.html` via `file://`:

```bash
# Using Python 3
python -m http.server 8765
```

Then open **`http://localhost:8765/`** in any WebGL-capable browser.

---

## 🌐 GitHub Pages Deployment

This repository includes `.nojekyll` and `.github/workflows/deploy-pages.yml` configured to deploy the static root directly via **GitHub Actions**.

If GitHub Pages is not yet enabled on the repository:
1. Open **Settings → Pages** in `padmashri23/Gemini4_Neon_test`.
2. Under **Build and deployment → Source**, select **GitHub Actions** (or **Deploy from a branch → `main` / `(root)`**).
3. Future pushes to `main` automatically publish to `https://padmashri23.github.io/Gemini4_Neon_test/`.
