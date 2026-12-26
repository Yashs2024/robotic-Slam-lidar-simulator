<div align="center">

<h1>VectraSim Suite</h1>

<p>
  <strong>A browser-based robotics workbench for robot arms, mobile navigation, and warehouse fleets.</strong><br />
  NEXUS 6-DOF Manipulation &bull; SLAM Studio (LiDAR, EKF &amp; Nav2) &bull; HIVE 3D Swarm Logistics
</p>

<p>
  <a href="https://vectrasim.vercel.app">
    <img src="https://img.shields.io/badge/LIVE_DEMO-vectrasim.vercel.app-09674e?style=for-the-badge&logo=vercel&logoColor=white&labelColor=16211e" alt="Live Demo on Vercel" />
  </a>
  <img src="https://img.shields.io/badge/Three.js-0.183.1_%2F_r128-0f766e?style=for-the-badge&logo=threedotjs&logoColor=white&labelColor=16211e" alt="Three.js" />
  <img src="https://img.shields.io/badge/Vite-7.3.1-2563eb?style=for-the-badge&logo=vite&logoColor=white&labelColor=16211e" alt="Vite 7.3.1" />
  <img src="https://img.shields.io/badge/Playwright-1.58.2-10b981?style=for-the-badge&logo=playwright&logoColor=white&labelColor=16211e" alt="Playwright 1.58.2" />
  <img src="https://img.shields.io/badge/Zero_Backend-Guest_Mode_Ready-475569?style=for-the-badge&labelColor=16211e" alt="Zero Backend" />
</p>

<p>
  <a href="#visual-showcase">Showcase</a> &bull;
  <a href="#unified-studio-ui">Studio UI</a> &bull;
  <a href="#platform-architecture">Architecture</a> &bull;
  <a href="#verified-benchmarks">Benchmarks</a> &bull;
  <a href="#simulator-engines">Engines</a> &bull;
  <a href="#code-structure">Code Structure</a> &bull;
  <a href="#local-development">Quick Start</a> &bull;
  <a href="#verification--testing">QA</a>
</p>

<br />

<img src="public/sim-slam.png" alt="VectraSim SLAM Studio running Corridor Loop at 60 FPS with live LiDAR rays, EKF Estimator HUD, Nav2 path, SE(2) TF tree, and shared playback bar" width="94%" />

<p><sub><em>SLAM Studio (<code>slam.html</code>) running Corridor Loop at 60 FPS — live LiDAR raycasting, EKF Estimator drift sparkline, Nav2 pathing, SE(2) TF tree, and shared playback bar.</em></sub></p>

</div>

---

## Overview

**VectraSim Suite** is a zero-backend, multi-page robotics simulation workbench built with **Vanilla ES Modules** and **Three.js**. Created by **Yash Surve** (B.E. Automation &amp; Robotics Engineering, MESWCOE, Pune), it pairs a calm light-editorial landing site (`#f8f9f7` + `#09674e`) with three unified dark-studio simulation workbenches (`src/sim-studio.css`) that launch immediately in guest mode — with optional Supabase authentication for cloud-saved configurations.

- **No install, no ROS setup, no login wall:** Click straight into any simulator as a guest from desktop or mobile.
- **Honest, inspectable robotics math:** Ground-truth-isolated SLAM perception and Nav2 planning, world-space finger-pad grasp verification on NEXUS, and reproducible seed-42 multi-AMR dispatch trials on HIVE.
- **One cohesive studio UX:** Shared floating transport bar, collapsible `? Guide` chips, live throttled EKF telemetry HUD, NEXUS Day Mode, and zero-file procedural Web Audio cues.

---

## Visual Showcase

<div align="center">

<table>
  <tr>
    <td align="center" width="33.3%">
      <a href="https://vectrasim.vercel.app/nexus.html">
        <img src="public/sim-nexus.png" alt="NEXUS 6-DOF Studio Workbench lifting the 8 kg box at 60 FPS" width="100%" />
      </a><br />
      <strong>NEXUS 6-DOF</strong><br />
      <sub>Dark Studio &amp; Day Mode &bull; Verified Pad Contact &bull; 60 FPS</sub>
    </td>
    <td align="center" width="33.3%">
      <a href="https://vectrasim.vercel.app/slam.html">
        <img src="public/sim-slam.png" alt="SLAM Studio running Corridor Loop at 60 FPS with live EKF HUD and TF tree" width="100%" />
      </a><br />
      <strong>SLAM Studio</strong><br />
      <sub>Ground-Truth-Isolated LiDAR &bull; EKF HUD &bull; Nav2 &amp; Loop Closure</sub>
    </td>
    <td align="center" width="33.3%">
      <a href="https://vectrasim.vercel.app/hive.html">
        <img src="public/sim-hive.png" alt="HIVE 3D Fleet Cockpit with lifting AMR and Space-Time A* paths" width="100%" />
      </a><br />
      <strong>HIVE 3D</strong><br />
      <sub>Cleaned Cockpit &bull; Space-Time A* &bull; Live Fleet Cards</sub>
    </td>
  </tr>
</table>

</div>

---

## Unified Studio UI

Every simulator shares a calm dark-studio design language inspired by Foxglove, Isaac Sim, and MuJoCo, while the homepage, landing pages, and legal pages share the light-editorial `#f8f9f7` + `#09674e` system:

| Layer | Module | What It Provides |
| :--- | :--- | :--- |
| **Studio Theme** | `src/sim-studio.css` | Calm dark workbench surfaces, crisp tabular telemetry, and full NEXUS `body.day-mode` support |
| **SLAM Shell** | `src/slam/slam-studio.css` | 3-column `100dvh` layout, `46px` top bar, dark-styled controls, and mobile slide-over drawers (`375px`–`1440px`) |
| **Playback Bar** | `src/components/playback-bar.js` | Shared floating transport pill (Play/Pause, `0.5x` / `1x` / `2x`, Reset, camera presets, shortcut sheet) |
| **Guide Chip** | `src/components/hint-chip.js` | Collapsible `? Guide` popover replacing always-open overlays across NEXUS, SLAM, and HIVE |
| **EKF HUD** | `src/components/ekf-hud.js` | ~5 Hz throttled live EKF telemetry card (`ODOM` vs `EKF`, `2σ`, corner count, drift sparkline; auto-collapses `< 768px`) |
| **Dispatch Chart** | `src/components/dispatch-chart.js` | Live inline SVG comparison across Nearest, Battery, Priority, and Auction allocation strategies |
| **Editorial Charts** | `src/components/engineering-charts.js` | Zero-dependency light-editorial SVG charts powering the homepage engineering evidence section |
| **Web Audio** | `src/SoundManager.js` | Procedural servo whirr, pneumatic jaw click, mass-scaled pallet thud, and completion chimes (muted by default) |

---

## Platform Architecture

Vite builds a **10-entry multi-page application** (`vite.config.js`): a light-editorial entry hub (`index.html`), three matching engine landing pages (`src/*_landing.html`), three standalone 3D simulators (`nexus.html`, `slam.html`, `hive.html`), legal pages (`privacy.html`, `terms.html`), and a searchable `404.html` fallback.

```mermaid
flowchart LR
    Hub["index.html<br/>Editorial Home, Charts &amp; Auth/Guest Hub"] -->|"Guest / Auth"| N["nexus.html<br/>NEXUS 6-DOF (r128 CDN)"]
    Hub -->|"Guest / Auth"| S["slam.html<br/>SLAM Studio (Three 0.183.1)"]
    Hub -->|"Guest / Auth"| H["hive.html<br/>HIVE 3D (Three 0.183.1)"]
    Hub --> NL["src/nexus_landing.html"]
    Hub --> SL["src/slam_landing.html"]
    Hub --> HL["src/hive_landing.html"]
    NL --> N
    SL --> S
    HL --> H
    S --- SM["src/slam/*<br/>LiDAR · Kinematics · Mapper<br/>NavStack · LoopClosure · Scene"]
    N & S & H --- UI["src/sim-studio.css + src/components/*<br/>playback-bar · hint-chip · ekf-hud · SoundManager"]
    H --- DS["src/dispatch.js + dispatch-chart.js"]
    Hub --> L["privacy.html &bull; terms.html"]
    Hub -.->|"Unknown Route"| NF["404.html<br/>not_found.js"]
```

### Multi-Page Route Map

| Route | Role | Stack |
| :--- | :--- | :--- |
| `/` (`index.html`) | Light-editorial homepage, interactive SVG evidence charts, Auth/Guest drawer & Hub | `src/home.css`, `src/components/engineering-charts.js`, `src/supabase-client.js` |
| `/src/nexus_landing.html` | NEXUS feature overview & launch gate | `src/engine-landing.css`, `public/sim-nexus.{webp,png}` |
| `/src/slam_landing.html` | SLAM Studio overview & launch gate | `src/engine-landing.css`, `public/sim-slam.{webp,png}` |
| `/src/hive_landing.html` | HIVE 3D overview & launch gate | `src/engine-landing.css`, `public/sim-hive.{webp,png}` |
| `/nexus.html` | **NEXUS 6-DOF** — Pick-and-place cell, FK/IK/DH lab, RRT, torques & Day Mode | Three.js `r128` (CDN), Chart.js, GSAP, `src/sim-studio.css`, `src/SoundManager.js` |
| `/slam.html` | **SLAM Studio** — Ground-truth-isolated LiDAR, EKF, Nav2 costmap & SE(2) loop closure | Bundled `three@0.183.1`, `src/slam/*`, `src/EKFEstimator.js`, `src/components/ekf-hud.js` |
| `/hive.html` | **HIVE 3D** — Warehouse multi-AMR fleet cockpit & dispatch benchmark dashboard | Bundled `three@0.183.1`, `src/dispatch.js`, `src/components/dispatch-chart.js` |
| `/privacy.html`, `/terms.html` | Legal pages indexed in `public/sitemap.xml` | `src/editorial-pages.css` |
| `/404.html` | Branded recovery page (`noindex, follow`) with client-side route search | `src/editorial-pages.css`, `src/not_found.css`, `src/not_found.js` |

---

## Verified Benchmarks

Every number shown on the homepage and below comes directly from running the real solver and benchmark code:

- **NEXUS 6-DOF (DLS IK &amp; Grasp Verification)**
  - From the ready pose, `solveIK_DLS()` reached **`(11.993, 7.997, -0.004)`** for target **`(12.000, 8.000, 0.000)`** — residual **`0.0089 u`** in **`7` iterations** (`tol 0.4 u`).
  - Pick-and-place checks actual world-space finger-pad positions before lifting: **Box** (`1.60 u`, `8.0 kg`) → `(8.500, 1.100, -4.500)`, **Canister** (`1.24 u`, `6.0 kg`) → `(8.500, 1.000, -4.500)`, **Gear** (`2.10 u`, `4.5 kg`) → `(8.500, 0.550, -4.500)`, and a **`+1.80 u` offset box** is honestly rejected and left untouched.
- **SLAM Studio (Ground-Truth-Isolated Replay &amp; Loop Closure)**
  - `runReplayBenchmark({ LidarSensor, EKFEstimator })` in `src/slam/MetricsAndExport.js` (`seed 42`, `3.0 m`, `180` steps, `+5%` encoder bias, polar scans only): **Raw Odom RMSE `0.0870 m`** vs **EKF RMSE `0.0113 m`** (**`−87.0%`**, `4` corners locked; final error **`0.150 m → 0.008 m`**).
  - `Corridor Loop` SE(2) loop closure (`src/slam/LoopClosure.js` chamfer correlative search + Cauchy point-to-line Gauss-Newton ICP): `38` keyframes, `2` loop edges, pose error snapped **`0.906 m → 0.004 m`** (`RMSE 1.4 px`).
  - ROS-compatible exports verified: `.pgm` + `.yaml` occupancy map, RGBA PNG map, 8-column trajectory CSV, and environment JSON round-trip.
- **HIVE 3D (Multi-AMR Dispatch, `src/dispatch.js`)**
  - Isolated `seed 42`, `180 s` trial (`90/72/84/65%` starting SOC, excluding traffic and charging): **Nearest** and **Battery-Aware** completed **`34` orders** (`11.3/min`), while **Priority** and **Auction (CNP)** completed **`32` orders** (`10.7/min`).

---

## Simulator Engines

### 1. SLAM Studio (`slam.html` &amp; `src/slam/*`)
- **Ground-Truth-Isolated Perception (`LidarSensor.js`):** 2D spinning LiDAR casting walls, dynamic obstacles, and humans in pure polar coordinates (`distance`, `angle`) with blind zone (`12 px`), range-dependent Gaussian noise, and grazing-angle dropouts.
- **Kinematics &amp; Slip (`RobotKinematics.js`):** S-curve jerk/accel-limited Differential, Ackermann, and Holonomic models with configurable scale bias, wheel-radius asymmetry, slip noise, and subtle chassis pitch.
- **Incremental Nav2 Costmap (`OccupancyMapper.js`):** Bayesian log-odds grid updated incrementally with exact inscribed/inflation cost layers and `flipY = true` texture alignment.
- **Autonomous Navigation (`NavStack.js`):** Min-heap `A*`, `Dijkstra`, and `Theta*` global planners; `DWA` and `Pure Pursuit` local controllers; Yamauchi frontier exploration; and 4-stage Nav2 recovery (`CLEAR_COSTMAP → SPIN_360 → BACKUP → REPLAN`).
- **EKF &amp; Loop Closure (`src/EKFEstimator.js`, `LoopClosure.js`):** Split-and-merge corner extraction, 2-DOF Mahalanobis gating (`d² < 9.21`), Joseph-form covariance updates, and chamfer correlative + Cauchy point-to-line SE(2) Gauss-Newton pose-graph optimization.
- **Metrics, TF &amp; Exports (`MetricsAndExport.js`, `SceneManager.js`):** Live `ATE RMSE`, `RPE (1s)`, coverage %, scan Hz, replans, loop closures, SE(2) TF tree (`map → odom → base → laser`), and ROS `.pgm`+`.yaml` / PNG / CSV / JSON exports.

### 2. NEXUS 6-DOF (`nexus.html`)
- **Phased Pick-and-Place Cell:** Clean entry screen (`Box` / `Canister` / `Gear`, `Pick and place`, `Pause`, `Reset`, live phase badge, `3/4 view` &amp; `Side close-up`) moving through `Approach → Descent → Close → Lift → Transfer → Place → Release → Retreat` with verified pad contact.
- **Deeper Engineering Drawers:** Joint jogging (2–6 DOF), DH editor, DLS Jacobian &amp; Singularity-Damped CCD IK with null-space posture optimization, Quintic ($C^2$) &amp; LSPB trajectories, 3D RRT path planner with smoothing, Monte Carlo reachable workspace cloud, Newton-Euler payload/torque telemetry, and ghost-preview scripting.
- **Studio Controls &amp; Audio:** Calm dark studio shell with full Day Mode toggle, `? Guide` chip, and procedural Web Audio cues (`src/SoundManager.js`).

### 3. HIVE 3D (`hive.html` &amp; `src/dispatch.js`)
- **Conflict-Free Fleet Navigation:** Four lifting AMRs (beveled chassis, corner LiDAR cutouts, state-colored LED strips, cargo totes) navigating instanced high-bay steel racking with a 4D `(x, y, t)` vertex-and-edge reservation table (`Space-Time A*`) and dynamic human workers.
- **Cleaned Mission Cockpit:** `46px` top bar with single-line KPIs, non-clipping `STATUS` / `CHARTS` / `POLICY` tabs, accent-bordered `R-01`–`R-04` cards, crisp `3×2` bottom-left KPI grid (`DONE`, `AVG`, `QUEUE`, `AVOIDS`, `RESOLVED`, `RATE/MIN`), live `dispatch-chart.js`, shared playback bar, and `? Guide` chip.

---

## Code Structure

```text
slam-simulator/
├── index.html                    # Editorial homepage, SVG evidence charts, Auth/Guest drawer & Hub
├── slam.html                     # SLAM Studio workbench (bundled three@0.183.1)
├── nexus.html                    # NEXUS 6-DOF manipulator lab (Three.js r128 CDN + Chart.js + GSAP)
├── hive.html                     # HIVE 3D swarm cockpit (bundled three@0.183.1)
├── 404.html                      # Searchable 404 recovery page (noindex, follow)
├── privacy.html                  # Privacy Policy
├── terms.html                    # Terms & Conditions
├── style.css                     # Legacy shared layout stylesheet
├── vite.config.js                # 10-entry multi-page Rollup build config
├── vercel.json                   # Static build config & 8 HTTP security headers
├── package.json                  # Scripts (dev, build, preview, verify, verify:engines, test:404)
│
├── public/                       # Static assets copied to dist/
│   ├── sim-nexus.png / .webp     # Fresh 60 FPS NEXUS 6-DOF studio preview (1440×900)
│   ├── sim-slam.png / .webp      # Fresh 60 FPS SLAM Studio preview (1440×900)
│   ├── sim-hive.png / .webp      # Fresh HIVE 3D cockpit preview (1440×900)
│   ├── nexus-arm-view.png / .webp# Homepage hero image (NEXUS lifting 8 kg box)
│   ├── robots.txt                # Crawler directives
│   ├── sitemap.xml               # Canonical index of 9 public routes
│   └── donate.jpeg               # Optional project support QR
│
├── src/
│   ├── slam/                     # Phase 1–4 SLAM Studio workbench
│   │   ├── LidarSensor.js        # Ground-truth-isolated 2D polar LiDAR raycaster
│   │   ├── RobotKinematics.js    # S-curve Diff/Ackermann/Omni kinematics & slip model
│   │   ├── OccupancyMapper.js    # Bayesian log-odds grid + incremental Nav2 costmap
│   │   ├── NavStack.js           # A*, Dijkstra, Theta*, DWA, Pure Pursuit, Frontier & recovery
│   │   ├── LoopClosure.js        # Chamfer correlative search + Cauchy SE(2) Gauss-Newton ICP
│   │   ├── MetricsAndExport.js   # ATE/RPE, 3.0 m replay benchmark, presets & ROS exports
│   │   ├── SceneManager.js       # Three.js 3D scene, AMR, TF/path/costmap overlays
│   │   └── slam-studio.css       # 3-column dark studio shell & mobile drawers
│   │
│   ├── components/               # Shared zero-dependency UI components
│   │   ├── playback-bar.js       # Floating transport bar (Play/Pause, speed, camera, ?)
│   │   ├── hint-chip.js          # Collapsible ? Guide popover
│   │   ├── ekf-hud.js            # ~5 Hz live EKF telemetry & drift sparkline HUD
│   │   ├── dispatch-chart.js     # Live HIVE inline SVG dispatch comparison chart
│   │   └── engineering-charts.js # Light-editorial homepage SVG evidence charts
│   │
│   ├── home.css                  # Light-editorial homepage styles (#f8f9f7 + #09674e)
│   ├── engine-landing.css        # Shared styles for src/*_landing.html
│   ├── editorial-pages.css       # Shared styles for privacy, terms & 404
│   ├── sim-studio.css            # Dark studio workbench override + NEXUS Day Mode
│   ├── EKFEstimator.js           # Corner-based EKF with Mahalanobis gating & Joseph update
│   ├── dispatch.js               # Deterministic seed-42 multi-AMR dispatch evaluator
│   ├── SoundManager.js           # Procedural Web Audio synthesizer cues
│   ├── supabase-client.js        # Optional Supabase auth client with offline guest fallback
│   ├── nexus_landing.html        # NEXUS overview page
│   ├── slam_landing.html         # SLAM overview page
│   ├── hive_landing.html         # HIVE overview page
│   ├── not_found.css / .js       # Client-side search index for 404.html
│   └── ...                       # Modular 2D Canvas SLAM modules (AStar, Mapper, MCL, etc.)
│
├── scripts/
│   ├── verify-build.js           # Audits dist/ vs sitemap.xml, 404.html & vercel.json
│   ├── verify-viewports.js       # 20 Playwright checks (320px–1440px × 4 landing pages)
│   └── verify-engines.js         # Headless NEXUS / SLAM / HIVE benchmark & smoke checks
│
└── smoke/
    ├── 404.spec.js               # HTTP 404/200 & legal route checks against dist/
    ├── smoke.spec.js             # Guest launch flow across homepage & simulators
    ├── launch.spec.js            # Boot console-error check
    └── slam_ekf.spec.js          # SLAM Studio EKF, replay & HUD E2E test
```

---

## Local Development

### Prerequisites

- **Node.js** `v18+` and `npm`
- Optional for Playwright verification: `npx playwright install chromium`

### Setup & Run

```bash
# 1. Clone the repository
git clone https://github.com/Yashs2024/robotic-Slam-lidar-simulator.git
cd robotic-Slam-lidar-simulator

# 2. Install dependencies
npm install

# 3. Start Vite dev server (http://localhost:5173)
npm run dev
```

> **Windows tip:** Launch `npm run dev` using matching drive-letter casing (e.g., uppercase `C:\...`) to avoid Vite 7's Windows `?html-proxy` root-replacement mismatch on inline module scripts.

### Optional Supabase Auth (`.env`)

When `.env` is absent, `src/supabase-client.js` sets `window.supabase = null` and every simulator remains accessible in **Guest Mode**. To enable cloud accounts, add a `.env` file (gitignored):

```env
VITE_SUPABASE_URL=https://your-project-id.supabase.co
VITE_SUPABASE_ANON_KEY=your-supabase-anon-key
```

---

## Verification & Testing

| Command | Purpose |
| :--- | :--- |
| `npm run build` | Builds all 10 multi-page entries into `dist/` |
| `npm run verify:build` | Checks `dist/` against `public/sitemap.xml`, `404.html`, and `vercel.json` |
| `npm run verify:viewports` | Runs 20 Playwright overflow & CTA checks across `320px`–`1440px` on all 4 landing pages |
| `npm run verify` | **Release gate:** runs `build` &rarr; `verify:build` &rarr; `verify:viewports` |
| `npm run test:404` | Verifies HTTP `404`/`200` behavior and legal routes against `dist/` |
| `npm run verify:engines` | Runs deterministic dispatch & engine checks (`DEMO_URL` optional) |

---

## Deployment

Deployed as a static multi-page build on **Vercel** (`vercel.json`):

- **Build command:** `npm run vercel-build` (`vite build`)
- **Output directory:** `dist`
- **404 handling:** Served natively from `dist/404.html`
- **Security headers:** `Content-Security-Policy`, `Strict-Transport-Security`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `COOP`, and `CORP`

---

<details>
<summary><strong>About &amp; Support</strong> &mdash; Built by Yash Surve</summary>

<div align="center">
  <br />
  <img src="public/donate.jpeg" alt="Support VectraSim QR Code" width="200" />
  <p><sub>Built over nine months by <strong>Yash Surve</strong> &bull; B.E. Automation &amp; Robotics Engineering, MESWCOE, Pune</sub></p>
  <p><sub><a href="https://github.com/Yashs2024/robotic-Slam-lidar-simulator">GitHub</a> &bull; <a href="https://www.linkedin.com/in/yash-surve-3b6a72253">LinkedIn</a> &bull; <a href="mailto:yashusurve2005@gmail.com">Email</a></sub></p>
</div>

</details>
