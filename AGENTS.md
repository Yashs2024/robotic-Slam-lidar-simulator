# VectraSim Suite — Coding Agent Rules

> Read this file before planning or editing any file in `slam-simulator/`.

## Project Overview
- **Multi-page Vite 7.3.1 app** (`vite.config.js`, 10 HTML entries), **Vanilla ES Modules**, **zero backend**.
- **Light-editorial pages** (`#f8f9f7` bg, `#09674e` accent): `index.html` (`src/home.css`), `src/*_landing.html` (`src/engine-landing.css`), `privacy.html`, `terms.html`, `404.html` (`src/editorial-pages.css`).
- **Dark-studio simulators** (`#080d14` canvas, `#10b981` emerald accent): `nexus.html`, `slam.html`, `hive.html` (`src/sim-studio.css`, `src/slam/slam-studio.css`).
- **Shared zero-dependency components** (`src/components/`):
  - `playback-bar.js` — `createPlaybackBar(container, config)`
  - `hint-chip.js` — collapsible `? Guide` chip
  - `ekf-hud.js` — ~5 Hz throttled EKF telemetry HUD
  - `dispatch-chart.js` — live HIVE dispatch comparison SVG chart
  - `engineering-charts.js` — homepage SVG charts
  - `src/SoundManager.js` — procedural Web Audio cues (muted by default)

## Key Module Entry Points
- **SLAM Studio (`slam.html`)**: `src/slam/` (`LidarSensor.js`, `RobotKinematics.js`, `OccupancyMapper.js`, `NavStack.js`, `LoopClosure.js`, `MetricsAndExport.js`, `SceneManager.js`, `slam-studio.css`) + `src/EKFEstimator.js`.
  - Debug handle: `window._slamStudio`.
  - Key IDs: `#btn-toggle-left`, `#preset-select`, `#btnStartStop`, `#replay`, `#replay-result`, `#status-pill-text`, `.tab-btn[data-tab="left-sensor"]`, `#chk-ekf`, `#chk-ellipse`, `#canvas-area`, `#pose-true`, `#st-cov`, `.ekf-hud`.
- **NEXUS 6-DOF (`nexus.html`)**: `buildRobot()` (~line 3548), `solveIK_DLS()` (~line 5515), dynamic 6×6 DH inputs (`#dh-j{i}-{param}`), `window._nexusDemo`, Day Mode (`body.day-mode`).
- **HIVE 3D (`hive.html`)**: `src/dispatch.js` (`auctionBid`, `pickRobot`, `prioritize`, `trial`), outer boundary walls (~lines 2289–2298), `renderer.shadowMap.type = THREE.PCFShadowMap` (~line 2208), tabs `STATUS` / `CHARTS` / `POLICY`, `#robot-cards .robot-card`, `#ts-completed`.

## Hard Technical Constraints (DO NOT BREAK)
1. **Three.js version split:**
   - `nexus.html` loads **Three.js r128** from CDN (`THREE.*` global; NO ES import for Three; NO r150+ APIs like `outputColorSpace`).
   - `slam.html` and `hive.html` bundle **`three@0.183.1`** locally via Vite. Always use `THREE.PCFShadowMap` (never deprecated `PCFSoftShadowMap`).
2. **SLAM ground-truth isolation:**
   - `LidarSensor.js` returns pure polar `(distance, angle)` with `x: NaN, y: NaN`.
   - Never pass ground-truth pose or wall geometry into `EKFEstimator.js`, `OccupancyMapper.js`, `NavStack.js`, or `LoopClosure.js`.
3. **Preserve existing fixes:**
   - `SceneManager.js`: keep `mapTexture.flipY = true` and `receiveShadow = false` on AMR chassis parts.
   - `index.html`: keep `#form-signin` and `#form-signup` wrapped in `<form onsubmit="return false;" novalidate>`.
   - `src/slam_landing.html`: keep verified isolated metrics (`0.0870 m` / `0.0113 m` / `−87.0%` / `0.004 m`).
4. **Guest mode contract:** Never gate simulators behind login. Session lives in `sessionStorage['vectrasim_session']` with `isGuest: true`.
5. **Security / DOM:** Never render dynamic text or logs with `innerHTML`; use `textContent`. Give dynamically generated inputs matching `id`, `name`, and `<label for>`.
6. **Modular edits only:** Write new features in focused ES modules under `src/` (`src/nexus/`, `src/hive/`, `src/slam/`, `src/components/`). Never rewrite `nexus.html` (~9,000 lines) or `hive.html` (~4,900 lines) — make minimal, targeted import + mount edits only.
7. **Windows Vite dev server:** Start Vite with uppercase `C:\` path casing to avoid Vite 7's `?html-proxy` HTTP 500 mismatch on Windows.

## Verification Commands
- `npm run verify` — builds all 10 pages, audits `dist/` vs `public/sitemap.xml` / `404.html` / `vercel.json`, runs 20 Playwright viewport checks (`320px`–`1440px`).
- `npx playwright test smoke/slam_ekf.spec.js` — E2E test for SLAM Studio (requires `npm run dev` on `http://localhost:5173`).
- `npm run verify:engines` — deterministic HIVE dispatch table + NEXUS DLS IK + SLAM replay check.

## Git & Honesty Rules
- Never stage or commit `test-results/.last-run.json`.
- Never fabricate benchmark numbers or claim a test passed without running it.
- Work in a new branch per feature when possible, and keep one feature per chat.
