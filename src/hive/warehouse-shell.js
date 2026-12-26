// src/hive/warehouse-shell.js
// Instanced dark industrial fulfillment hall for VectraSim HIVE (Three.js 0.183.1).
// Zero external textures/models, zero extra point lights, preserves THREE.PCFShadowMap.

import * as THREE from 'three';

function makeCanvasTexture(w, h, drawFn, { isColor = true, repX = 1, repY = 1 } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  drawFn(ctx, w, h);

  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 4;
  if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
  if (repX !== 1 || repY !== 1) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repX, repY);
  }
  tex.needsUpdate = true;
  return tex;
}

function makeIBeamGeometry(width, depth, flangeT, webT, height) {
  const hw = width * 0.5;
  const hd = depth * 0.5;
  const hwt = webT * 0.5;
  const s = new THREE.Shape();
  s.moveTo(-hw, -hd);
  s.lineTo(hw, -hd);
  s.lineTo(hw, -hd + flangeT);
  s.lineTo(hwt, -hd + flangeT);
  s.lineTo(hwt, hd - flangeT);
  s.lineTo(hw, hd - flangeT);
  s.lineTo(hw, hd);
  s.lineTo(-hw, hd);
  s.lineTo(-hw, hd - flangeT);
  s.lineTo(-hwt, hd - flangeT);
  s.lineTo(-hwt, -hd + flangeT);
  s.lineTo(-hw, -hd + flangeT);
  s.closePath();

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: height,
    bevelEnabled: false
  });
  // Orient extrusion along +Y starting at y = 0
  geo.rotateX(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds the dark industrial fulfillment hall framing the HIVE warehouse floor.
 *
 * @param {object} opts
 * @param {THREE.Scene} opts.scene - Active Three.js scene
 * @param {number|{cols?:number, rows?:number, x?:number, y?:number}} opts.gridSize - Grid tile dimensions
 * @param {number} [opts.tileSize=2.5] - World units per grid tile
 * @param {number} [opts.wallHeight=7.4] - Perimeter wall height
 * @param {number} [opts.margin] - Extra apron clearance outside outer tiles
 * @param {{x?:number, z?:number}} [opts.center] - World center of the grid (defaults to 0,0)
 * @returns {{ group: THREE.Group, dispose: () => void }}
 */
export function buildWarehouseShell({
  scene,
  gridSize = 20,
  tileSize = 2.5,
  wallHeight = 7.4,
  margin = tileSize * 0.9,
  center = { x: 0, z: 0 }
} = {}) {
  if (!scene) throw new Error('buildWarehouseShell: scene is required.');

  const cols = typeof gridSize === 'number'
    ? gridSize
    : Number(gridSize?.cols ?? gridSize?.x ?? 20);
  const rows = typeof gridSize === 'number'
    ? gridSize
    : Number(gridSize?.rows ?? gridSize?.y ?? cols);

  const hallW = cols * tileSize + margin * 2;
  const hallD = rows * tileSize + margin * 2;
  const halfW = hallW * 0.5;
  const halfD = hallD * 0.5;
  const cx = Number(center?.x) || 0;
  const cz = Number(center?.z) || 0;

  // Replace any prior shell cleanly
  const prev = scene.getObjectByName('hiveWarehouseShell');
  if (prev && prev.userData && typeof prev.userData.dispose === 'function') {
    prev.userData.dispose();
  }

  const group = new THREE.Group();
  group.name = 'hiveWarehouseShell';
  group.position.set(cx, 0, cz);
  scene.add(group);

  const disposables = { geometries: [], materials: [], textures: [] };
  const trackGeo = (g) => { disposables.geometries.push(g); return g; };
  const trackMat = (m) => { disposables.materials.push(m); return m; };
  const trackTex = (t) => { disposables.textures.push(t); return t; };

  const dummy = new THREE.Object3D();
  dummy.rotation.order = 'YXZ';

  const bakeInstanced = (name, geo, mat, matrices, castShadow = false, receiveShadow = true) => {
    if (!matrices.length) return null;
    const im = new THREE.InstancedMesh(geo, mat, matrices.length);
    im.name = name;
    for (let i = 0; i < matrices.length; i++) {
      im.setMatrixAt(i, matrices[i]);
    }
    im.instanceMatrix.needsUpdate = true;
    im.computeBoundingSphere();
    im.castShadow = castShadow;
    im.receiveShadow = receiveShadow;
    group.add(im);
    return im;
  };

  // =========================================================================
  // 1. PROCEDURAL CORRUGATED STEEL WALL PANELS (Low-saturation matte slate)
  // =========================================================================
  const wallColorTex = trackTex(makeCanvasTexture(512, 256, (ctx, w, h) => {
    ctx.fillStyle = '#151c27';
    ctx.fillRect(0, 0, w, h);

    // Subtle vertical trapezoidal corrugation ribs
    for (let x = 0; x < w; x += 16) {
      const g = ctx.createLinearGradient(x, 0, x + 16, 0);
      g.addColorStop(0.00, '#111722');
      g.addColorStop(0.28, '#1e2736');
      g.addColorStop(0.55, '#19212f');
      g.addColorStop(0.84, '#0f141e');
      g.addColorStop(1.00, '#111722');
      ctx.fillStyle = g;
      ctx.fillRect(x, 0, 16, h);
    }

    // Horizontal panel seam & upper insulation shadow line
    ctx.fillStyle = 'rgba(7, 10, 16, 0.52)';
    ctx.fillRect(0, Math.round(h * 0.48), w, 3);
    ctx.fillRect(0, 0, w, 10);

    // Concrete lower dado kick-plate + muted safety-amber stripe
    const dadoTop = Math.round(h * 0.78);
    ctx.fillStyle = '#1a222f';
    ctx.fillRect(0, dadoTop, w, h - dadoTop);
    ctx.fillStyle = 'rgba(217, 155, 30, 0.55)';
    ctx.fillRect(0, dadoTop - 5, w, 5);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
    ctx.fillRect(0, dadoTop, w, 2);
  }, { isColor: true, repX: 1, repY: 1 }));

  const wallRoughTex = trackTex(makeCanvasTexture(256, 128, (ctx, w, h) => {
    ctx.fillStyle = '#a6a6a6';
    ctx.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 8) {
      ctx.fillStyle = (x % 16 === 0) ? '#8e8e8e' : '#b8b8b8';
      ctx.fillRect(x, 0, 4, h);
    }
    ctx.fillStyle = '#cfcfcf';
    ctx.fillRect(0, Math.round(h * 0.78), w, h);
  }, { isColor: false, repX: 1, repY: 1 }));

  const makeWallMat = (repeatU) => {
    const cTex = trackTex(wallColorTex.clone());
    cTex.wrapS = THREE.RepeatWrapping;
    cTex.wrapT = THREE.ClampToEdgeWrapping;
    cTex.repeat.set(repeatU, 1);
    cTex.needsUpdate = true;

    const rTex = trackTex(wallRoughTex.clone());
    rTex.wrapS = THREE.RepeatWrapping;
    rTex.wrapT = THREE.ClampToEdgeWrapping;
    rTex.repeat.set(repeatU, 1);
    rTex.needsUpdate = true;

    return trackMat(new THREE.MeshStandardMaterial({
      map: cTex,
      roughnessMap: rTex,
      metalness: 0.44,
      roughness: 0.68,
      side: THREE.FrontSide // Single-sided inward facing so outer orbit cameras see cleanly through near wall
    }));
  };

  const matWallX = makeWallMat(Math.max(4, Math.round(hallW / 4.5)));
  const matWallZ = makeWallMat(Math.max(4, Math.round(hallD / 4.5)));
  const geoWallX = trackGeo(new THREE.PlaneGeometry(hallW, wallHeight));
  const geoWallZ = trackGeo(new THREE.PlaneGeometry(hallD, wallHeight));

  // North (-Z), South (+Z), West (-X), East (+X) inward-facing wall planes
  const northWall = new THREE.Mesh(geoWallX, matWallX);
  northWall.position.set(0, wallHeight * 0.5, -halfD);
  northWall.receiveShadow = true;

  const southWall = new THREE.Mesh(geoWallX, matWallX);
  southWall.position.set(0, wallHeight * 0.5, halfD);
  southWall.rotation.y = Math.PI;
  southWall.receiveShadow = true;

  const westWall = new THREE.Mesh(geoWallZ, matWallZ);
  westWall.position.set(-halfW, wallHeight * 0.5, 0);
  westWall.rotation.y = Math.PI * 0.5;
  westWall.receiveShadow = true;

  const eastWall = new THREE.Mesh(geoWallZ, matWallZ);
  eastWall.position.set(halfW, wallHeight * 0.5, 0);
  eastWall.rotation.y = -Math.PI * 0.5;
  eastWall.receiveShadow = true;

  group.add(northWall, southWall, westWall, eastWall);

  // Low structural concrete perimeter curb around all 4 sides
  const matCurb = trackMat(new THREE.MeshStandardMaterial({ color: 0x161e2b, metalness: 0.35, roughness: 0.78 }));
  const curbH = 0.34;
  const curbT = 0.28;
  const curbXGeo = trackGeo(new THREE.BoxGeometry(hallW + curbT, curbH, curbT));
  const curbZGeo = trackGeo(new THREE.BoxGeometry(curbT, curbH, hallD + curbT));

  [-halfD - curbT * 0.5, halfD + curbT * 0.5].forEach((zPos) => {
    const m = new THREE.Mesh(curbXGeo, matCurb);
    m.position.set(0, curbH * 0.5, zPos);
    m.receiveShadow = true;
    group.add(m);
  });
  [-halfW - curbT * 0.5, halfW + curbT * 0.5].forEach((xPos) => {
    const m = new THREE.Mesh(curbZGeo, matCurb);
    m.position.set(xPos, curbH * 0.5, 0);
    m.receiveShadow = true;
    group.add(m);
  });

  // =========================================================================
  // 2. INSTANCED STRUCTURAL I-BEAM COLUMNS + YELLOW SAFETY BASE GUARDS
  // =========================================================================
  const guardTex = trackTex(makeCanvasTexture(128, 128, (ctx, w, h) => {
    ctx.fillStyle = '#d99b1e';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#141a24';
    ctx.fillRect(0, 0, w, 16);
    ctx.fillRect(0, h - 16, w, 16);
    for (let x = -h; x < w + h; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, 30);
      ctx.lineTo(x + 14, 30);
      ctx.lineTo(x - 10, h - 30);
      ctx.lineTo(x - 24, h - 30);
      ctx.closePath();
      ctx.fill();
    }
  }, { isColor: true }));

  const matSteel = trackMat(new THREE.MeshStandardMaterial({ color: 0x283447, metalness: 0.76, roughness: 0.42 }));
  const matSteelDark = trackMat(new THREE.MeshStandardMaterial({ color: 0x18202e, metalness: 0.72, roughness: 0.48 }));
  const matGuard = trackMat(new THREE.MeshStandardMaterial({ map: guardTex, metalness: 0.30, roughness: 0.44 }));

  const colMats = [];
  const guardMats = [];
  const colStep = Math.max(tileSize * 3, 7.5);
  const colInset = 0.24;

  const pushCol = (px, pz, rotY) => {
    dummy.position.set(px, 0, pz);
    dummy.rotation.set(0, rotY, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    colMats.push(dummy.matrix.clone());

    dummy.position.set(px, 0.58, pz);
    dummy.updateMatrix();
    guardMats.push(dummy.matrix.clone());
  };

  // Columns along North (-Z) and South (+Z) walls
  const countX = Math.max(4, Math.round(hallW / colStep));
  for (let i = 0; i <= countX; i++) {
    const x = -halfW + colInset + (i / countX) * (hallW - colInset * 2);
    pushCol(x, -halfD + colInset, 0);
    pushCol(x, halfD - colInset, Math.PI);
  }

  // Interior columns along West (-X) and East (+X) walls (skip already-placed corners)
  const countZ = Math.max(4, Math.round(hallD / colStep));
  for (let j = 1; j < countZ; j++) {
    const z = -halfD + colInset + (j / countZ) * (hallD - colInset * 2);
    pushCol(-halfW + colInset, z, Math.PI * 0.5);
    pushCol(halfW - colInset, z, -Math.PI * 0.5);
  }

  const iBeamGeo = trackGeo(makeIBeamGeometry(0.42, 0.46, 0.06, 0.06, wallHeight));
  const guardGeo = trackGeo(new THREE.BoxGeometry(0.54, 1.16, 0.56));
  bakeInstanced('hallColumns', iBeamGeo, matSteel, colMats, true, true);
  bakeInstanced('hallColumnGuards', guardGeo, matGuard, guardMats, false, true);

  // =========================================================================
  // 3. FOUR NUMBERED ROLL-UP LOADING DOCK DOORS (DOCK 01 – DOCK 04)
  // =========================================================================
  const shutterTex = trackTex(makeCanvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#202938';
    ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 16) {
      const g = ctx.createLinearGradient(0, y, 0, y + 16);
      g.addColorStop(0.0, '#161d29');
      g.addColorStop(0.25, '#2b364a');
      g.addColorStop(0.75, '#222c3c');
      g.addColorStop(1.0, '#101620');
      ctx.fillStyle = g;
      ctx.fillRect(0, y, w, 16);
    }
    // Vision-lite dark glazed windows on upper slat row
    ctx.fillStyle = '#0a1019';
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 3;
    [32, 102, 172].forEach((wx) => {
      ctx.fillRect(wx, 54, 52, 22);
      ctx.strokeRect(wx, 54, 52, 22);
    });
    // Subtle bottom weather seal
    ctx.fillStyle = '#0d121a';
    ctx.fillRect(0, h - 18, w, 18);
  }, { isColor: true }));

  const matShutter = trackMat(new THREE.MeshStandardMaterial({ map: shutterTex, metalness: 0.58, roughness: 0.46 }));
  const matBumper = trackMat(new THREE.MeshStandardMaterial({ color: 0x131720, metalness: 0.12, roughness: 0.88 }));
  const matLeveler = trackMat(new THREE.MeshStandardMaterial({ color: 0x1e2838, metalness: 0.65, roughness: 0.54 }));
  const matBeacon = trackMat(new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xf59e0b,
    emissiveIntensity: 1.55,
    roughness: 0.22,
    metalness: 0.15
  }));

  const dockW = Math.min(3.8, hallW * 0.115);
  const dockH = Math.min(4.1, wallHeight * 0.58);
  const dockZ = -halfD + 0.05;
  const dockXs = [-0.34, -0.115, 0.115, 0.34].map((f) => f * hallW);

  const jambMats = [];
  const lintelMats = [];
  const shutterMats = [];
  const bumperMats = [];
  const beaconBaseMats = [];
  const beaconDomeMats = [];
  const levelerMats = [];

  dockXs.forEach((dx, idx) => {
    const label = `DOCK 0${idx + 1}`;

    dummy.position.set(dx, dockH * 0.5, dockZ + 0.04);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    shutterMats.push(dummy.matrix.clone());

    [-1, 1].forEach((s) => {
      dummy.position.set(dx + s * (dockW * 0.5 + 0.12), dockH * 0.5, dockZ + 0.14);
      dummy.updateMatrix();
      jambMats.push(dummy.matrix.clone());

      dummy.position.set(dx + s * (dockW * 0.5 + 0.16), 0.46, dockZ + 0.28);
      dummy.updateMatrix();
      bumperMats.push(dummy.matrix.clone());
    });

    dummy.position.set(dx, dockH + 0.14, dockZ + 0.14);
    dummy.updateMatrix();
    lintelMats.push(dummy.matrix.clone());

    dummy.position.set(dx, 0.014, dockZ + 0.85);
    dummy.updateMatrix();
    levelerMats.push(dummy.matrix.clone());

    const bx = dx + dockW * 0.5 + 0.34;
    const by = dockH - 0.48;
    dummy.position.set(bx, by, dockZ + 0.18);
    dummy.updateMatrix();
    beaconBaseMats.push(dummy.matrix.clone());

    dummy.position.set(bx, by + 0.11, dockZ + 0.18);
    dummy.updateMatrix();
    beaconDomeMats.push(dummy.matrix.clone());

    const signTex = trackTex(makeCanvasTexture(256, 72, (ctx, w, h) => {
      ctx.fillStyle = '#0d131d';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#d99b1e';
      ctx.fillRect(0, 0, w, 10);
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 4;
      ctx.strokeRect(2, 2, w - 4, h - 4);
      ctx.fillStyle = '#f1f5f9';
      ctx.font = 'bold 34px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(label, w * 0.5, 51);
    }, { isColor: true }));

    const signMat = trackMat(new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.45, metalness: 0.25 }));
    const signGeo = trackGeo(new THREE.BoxGeometry(1.75, 0.48, 0.06));
    const signMesh = new THREE.Mesh(signGeo, [
      matSteelDark, matSteelDark, matSteelDark, matSteelDark, signMat, matSteelDark
    ]);
    signMesh.position.set(dx, dockH + 0.62, dockZ + 0.14);
    group.add(signMesh);
  });

  bakeInstanced('dockShutters', trackGeo(new THREE.BoxGeometry(dockW, dockH, 0.08)), matShutter, shutterMats, false, true);
  bakeInstanced('dockJambs', trackGeo(new THREE.BoxGeometry(0.24, dockH + 0.04, 0.26)), matSteelDark, jambMats, false, true);
  bakeInstanced('dockLintels', trackGeo(new THREE.BoxGeometry(dockW + 0.48, 0.26, 0.28)), matSteelDark, lintelMats, false, true);
  bakeInstanced('dockBumpers', trackGeo(new THREE.BoxGeometry(0.22, 0.72, 0.16)), matBumper, bumperMats, false, true);
  bakeInstanced('dockLevelers', trackGeo(new THREE.BoxGeometry(dockW * 0.88, 0.024, 1.45)), matLeveler, levelerMats, false, true);
  bakeInstanced('dockBeaconBases', trackGeo(new THREE.CylinderGeometry(0.08, 0.095, 0.09, 12)), matSteelDark, beaconBaseMats, false, false);
  bakeInstanced('dockBeaconDomes', trackGeo(new THREE.CylinderGeometry(0.065, 0.072, 0.13, 12)), matBeacon, beaconDomeMats, false, false);

  // =========================================================================
  // 4. PAINTED ONE-WAY FLOOR LANE CHEVRONS & CROSSWALK STRIPS (polygonOffset)
  // =========================================================================
  const chevronTex = trackTex(makeCanvasTexture(128, 128, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(234, 179, 8, 0.42)';
    ctx.lineWidth = 14;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    [40, 82].forEach((cy) => {
      ctx.beginPath();
      ctx.moveTo(28, cy + 18);
      ctx.lineTo(w * 0.5, cy - 12);
      ctx.lineTo(w - 28, cy + 18);
      ctx.stroke();
    });
  }, { isColor: true }));

  const matChevron = trackMat(new THREE.MeshStandardMaterial({
    map: chevronTex,
    transparent: true,
    roughness: 0.72,
    metalness: 0.05,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2
  }));

  const matCrosswalk = trackMat(new THREE.MeshStandardMaterial({
    color: 0xd4dde8,
    transparent: true,
    opacity: 0.34,
    roughness: 0.78,
    metalness: 0.05,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2
  }));

  const chevronMats = [];
  const laneZNorth = -halfD + Math.max(2.1, margin * 0.85);
  const laneZSouth = halfD - Math.max(1.5, margin * 0.65);
  const laneXWest = -halfW + Math.max(1.5, margin * 0.65);
  const laneXEast = halfW - Math.max(1.5, margin * 0.65);

  const stepLane = Math.max(tileSize * 2, 5.0);
  for (let x = -halfW + 4.0; x <= halfW - 4.0; x += stepLane) {
    dummy.position.set(x, 0.012, laneZNorth + 1.0);
    dummy.rotation.set(-Math.PI * 0.5, 0, -Math.PI * 0.5);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    chevronMats.push(dummy.matrix.clone());

    dummy.position.set(x, 0.012, laneZSouth);
    dummy.rotation.set(-Math.PI * 0.5, 0, Math.PI * 0.5);
    dummy.updateMatrix();
    chevronMats.push(dummy.matrix.clone());
  }

  for (let z = -halfD + 5.0; z <= halfD - 5.0; z += stepLane) {
    dummy.position.set(laneXWest, 0.012, z);
    dummy.rotation.set(-Math.PI * 0.5, 0, 0);
    dummy.updateMatrix();
    chevronMats.push(dummy.matrix.clone());

    dummy.position.set(laneXEast, 0.012, z);
    dummy.rotation.set(-Math.PI * 0.5, 0, Math.PI);
    dummy.updateMatrix();
    chevronMats.push(dummy.matrix.clone());
  }

  bakeInstanced('floorLaneChevrons', trackGeo(new THREE.PlaneGeometry(1.35, 1.35)), matChevron, chevronMats, false, true);

  const zebraMats = [];
  const zebraSpacing = 0.72;
  const zebraBandCount = Math.floor((hallW - 6.0) / zebraSpacing);
  for (let i = 0; i < zebraBandCount; i++) {
    const zx = -(zebraBandCount - 1) * 0.5 * zebraSpacing + i * zebraSpacing;
    if (Math.abs(zx) < 1.2) continue;
    dummy.position.set(zx, 0.011, laneZNorth - 0.15);
    dummy.rotation.set(-Math.PI * 0.5, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    zebraMats.push(dummy.matrix.clone());
  }
  bakeInstanced('floorCrosswalkStrips', trackGeo(new THREE.PlaneGeometry(0.34, 1.05)), matCrosswalk, zebraMats, false, true);

  // =========================================================================
  // 5. OVERHEAD STEEL LIGHTING TRUSSES + SOFT EMISSIVE LED STRIPS (0 point lights)
  // =========================================================================
  const matTruss = trackMat(new THREE.MeshStandardMaterial({ color: 0x222c3c, metalness: 0.72, roughness: 0.45 }));
  const matLedStrip = trackMat(new THREE.MeshStandardMaterial({
    color: 0xeaf4ff,
    emissive: 0xdbeeff,
    emissiveIntensity: 1.45,
    roughness: 0.25,
    metalness: 0.10
  }));

  const trussY = wallHeight - 0.55;
  const trussH = 0.62;
  const trussSpanStep = Math.max(tileSize * 4, 10.0);
  const trussCount = Math.max(3, Math.floor(hallD / trussSpanStep));

  const chordMats = [];
  const webMats = [];
  const fixtureHousingMats = [];
  const fixtureLedMats = [];

  const diagSpan = 2.6;
  const diagLen = Math.hypot(diagSpan, trussH);
  const diagAng = Math.atan2(trussH, diagSpan);
  const fixturesPerTruss = Math.max(3, Math.floor(hallW / 11));

  for (let t = 0; t < trussCount; t++) {
    const frac = trussCount > 1 ? t / (trussCount - 1) : 0.5;
    const tz = -halfD + 4.0 + frac * (hallD - 8.0);

    [trussY + trussH * 0.5, trussY - trussH * 0.5].forEach((cy) => {
      dummy.position.set(0, cy, tz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(hallW - 0.6, 1, 1);
      dummy.updateMatrix();
      chordMats.push(dummy.matrix.clone());
    });

    const numStruts = Math.floor((hallW - 2.0) / diagSpan);
    for (let s = 0; s < numStruts; s++) {
      const sx = -halfW + 1.0 + (s + 0.5) * diagSpan;
      dummy.position.set(sx, trussY, tz);
      dummy.rotation.set(0, 0, (s % 2 === 0 ? 1 : -1) * diagAng);
      dummy.scale.set(diagLen, 1, 1);
      dummy.updateMatrix();
      webMats.push(dummy.matrix.clone());
    }

    for (let f = 0; f < fixturesPerTruss; f++) {
      const fx = -halfW + 4.5 + (fixturesPerTruss > 1 ? (f / (fixturesPerTruss - 1)) * (hallW - 9.0) : (hallW - 9.0) * 0.5);
      dummy.position.set(fx, trussY - trussH * 0.5 - 0.10, tz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      fixtureHousingMats.push(dummy.matrix.clone());

      dummy.position.set(fx, trussY - trussH * 0.5 - 0.16, tz);
      dummy.updateMatrix();
      fixtureLedMats.push(dummy.matrix.clone());
    }
  }

  bakeInstanced('trussChords', trackGeo(new THREE.BoxGeometry(1.0, 0.11, 0.14)), matTruss, chordMats, false, false);
  bakeInstanced('trussWebs', trackGeo(new THREE.BoxGeometry(1.0, 0.055, 0.065)), matTruss, webMats, false, false);
  bakeInstanced('ledHousings', trackGeo(new THREE.BoxGeometry(4.4, 0.10, 0.42)), matSteelDark, fixtureHousingMats, false, false);
  bakeInstanced('ledDiffusers', trackGeo(new THREE.BoxGeometry(4.2, 0.04, 0.28)), matLedStrip, fixtureLedMats, false, false);

  function dispose() {
    if (group.parent) group.parent.remove(group);
    disposables.geometries.forEach((g) => g.dispose());
    disposables.materials.forEach((m) => m.dispose());
    disposables.textures.forEach((t) => t.dispose());
    disposables.geometries.length = 0;
    disposables.materials.length = 0;
    disposables.textures.length = 0;
  }

  group.userData.dispose = dispose;
  return { group, dispose };
}
