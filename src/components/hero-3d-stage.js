// src/components/hero-3d-stage.js
// Standalone Three.js 0.183.1 3-mode robotics hero stage for VectraSim homepage.
// Modes: NEXUS (6-DOF IK pick-and-place) · SLAM (LiDAR AMR + live wall raycast) · HIVE (4-AMR fleet).
// Solid #070c15 backdrop (no underlying screenshot), dedicated footer switcher bar (no floating pills).

import * as THREE from 'three';

const TWO_PI = Math.PI * 2;
const MODES = [
  { id: 'nexus', label: 'NEXUS', caption: '6-DOF Articulated IK' },
  { id: 'slam',  label: 'SLAM',  caption: '2D LiDAR Localization' },
  { id: 'hive',  label: 'HIVE',  caption: 'Space-Time A* Fleet' }
];

function clamp(v, lo, hi) {
  return v < lo ? lo : (v > hi ? hi : v);
}

function minJerk(t) {
  const s = clamp(t, 0, 1);
  return s * s * s * (10 + s * (-15 + 6 * s));
}

function lerp3(a, b, f) {
  return {
    x: a.x + (b.x - a.x) * f,
    y: a.y + (b.y - a.y) * f,
    z: a.z + (b.z - a.z) * f
  };
}

function disposeObject3D(root) {
  if (!root) return;
  root.traverse((obj) => {
    if (obj.geometry) obj.geometry.dispose();
    if (obj.material) {
      if (Array.isArray(obj.material)) {
        obj.material.forEach((m) => m && m.dispose && m.dispose());
      } else if (obj.material.dispose) {
        obj.material.dispose();
      }
    }
  });
}

// ============================================================================
// SHARED INDUSTRIAL PALETTE
// ============================================================================
function createPalette() {
  return {
    floor: new THREE.MeshStandardMaterial({ color: 0x0a101b, metalness: 0.28, roughness: 0.80 }),
    charcoal: new THREE.MeshStandardMaterial({ color: 0x1a2332, metalness: 0.72, roughness: 0.38 }),
    slate: new THREE.MeshStandardMaterial({ color: 0x2a364a, metalness: 0.65, roughness: 0.42 }),
    aluminum: new THREE.MeshStandardMaterial({ color: 0xbac6d6, metalness: 0.88, roughness: 0.24 }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x121720, metalness: 0.08, roughness: 0.90 }),
    brass: new THREE.MeshStandardMaterial({ color: 0xc89b3c, metalness: 0.86, roughness: 0.26 }),
    emerald: new THREE.MeshStandardMaterial({
      color: 0x10b981, emissive: 0x10b981, emissiveIntensity: 0.95, metalness: 0.2, roughness: 0.3
    }),
    mintGlow: new THREE.MeshBasicMaterial({ color: 0x90edc7, transparent: true, opacity: 0.75 }),
    skyGlow: new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.80 }),
    cargo: new THREE.MeshStandardMaterial({ color: 0x8f7356, metalness: 0.10, roughness: 0.72 }),
    wall: new THREE.MeshStandardMaterial({ color: 0x1c2738, metalness: 0.45, roughness: 0.58 }),
    wallCap: new THREE.MeshStandardMaterial({ color: 0x32425a, metalness: 0.60, roughness: 0.36 })
  };
}

// ============================================================================
// MODE 1: NEXUS — Matte-Industrial 6-DOF Articulated Arm (Real IK Pick & Place)
// ============================================================================
function buildNexusScene(pal) {
  const root = new THREE.Group();
  root.name = 'stage_nexus';

  const grid = new THREE.GridHelper(6.6, 16, 0x1f2d42, 0x121b29);
  grid.position.y = 0.002;
  root.add(grid);

  const pedBase = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.54, 0.24, 32), pal.charcoal);
  pedBase.position.y = 0.12;
  pedBase.castShadow = true;
  pedBase.receiveShadow = true;
  root.add(pedBase);

  const pedTrim = new THREE.Mesh(new THREE.TorusGeometry(0.47, 0.012, 8, 40), pal.emerald);
  pedTrim.rotation.x = Math.PI * 0.5;
  pedTrim.position.y = 0.24;
  root.add(pedTrim);

  const padGeo = new THREE.BoxGeometry(0.76, 0.04, 0.76);
  const pickPad = new THREE.Mesh(padGeo, pal.slate);
  pickPad.position.set(-1.35, 0.02, 0.55);
  pickPad.receiveShadow = true;
  root.add(pickPad);

  const dropPad = new THREE.Mesh(padGeo, pal.slate);
  dropPad.position.set(1.35, 0.02, -0.45);
  dropPad.receiveShadow = true;
  root.add(dropPad);

  [pickPad.position, dropPad.position].forEach((pos) => {
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.45, 4), pal.mintGlow);
    ring.rotation.x = -Math.PI * 0.5;
    ring.rotation.z = Math.PI * 0.25;
    ring.position.set(pos.x, 0.044, pos.z);
    root.add(ring);
  });

  const L1 = 1.25;
  const L2 = 1.12;
  const pedH = 0.52;

  const j0Base = new THREE.Group();
  j0Base.position.y = 0.24;
  root.add(j0Base);

  const turret = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.28, 24), pal.slate);
  turret.position.y = 0.14;
  turret.castShadow = true;
  j0Base.add(turret);

  const j1Shoulder = new THREE.Group();
  j1Shoulder.position.y = pedH - 0.24;
  j0Base.add(j1Shoulder);

  const shoulderDrum = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.38, 22), pal.aluminum);
  shoulderDrum.rotation.x = Math.PI * 0.5;
  shoulderDrum.castShadow = true;
  j1Shoulder.add(shoulderDrum);

  const upperBoom = new THREE.Mesh(new THREE.BoxGeometry(L1, 0.19, 0.19), pal.charcoal);
  upperBoom.position.x = L1 * 0.5;
  upperBoom.castShadow = true;
  j1Shoulder.add(upperBoom);

  const upperStripe = new THREE.Mesh(new THREE.BoxGeometry(L1 * 0.72, 0.028, 0.20), pal.emerald);
  upperStripe.position.set(L1 * 0.5, 0.04, 0);
  j1Shoulder.add(upperStripe);

  const j2Elbow = new THREE.Group();
  j2Elbow.position.x = L1;
  j1Shoulder.add(j2Elbow);

  const elbowDrum = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.145, 0.32, 20), pal.aluminum);
  elbowDrum.rotation.x = Math.PI * 0.5;
  elbowDrum.castShadow = true;
  j2Elbow.add(elbowDrum);

  const foreArm = new THREE.Mesh(new THREE.BoxGeometry(L2, 0.145, 0.145), pal.slate);
  foreArm.position.x = L2 * 0.5;
  foreArm.castShadow = true;
  j2Elbow.add(foreArm);

  const j3Wrist = new THREE.Group();
  j3Wrist.position.x = L2;
  j2Elbow.add(j3Wrist);

  const wristDrum = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.105, 0.24, 18), pal.aluminum);
  wristDrum.rotation.x = Math.PI * 0.5;
  j3Wrist.add(wristDrum);

  const wristHousing = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.092, 0.20, 16), pal.charcoal);
  wristHousing.position.y = -0.10;
  j3Wrist.add(wristHousing);

  const gripperBar = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.055, 0.095), pal.slate);
  gripperBar.position.y = -0.22;
  j3Wrist.add(gripperBar);

  const jawGeo = new THREE.BoxGeometry(0.036, 0.16, 0.068);
  const jawLeft = new THREE.Mesh(jawGeo, pal.aluminum);
  jawLeft.position.set(-0.11, -0.32, 0);
  const jawRight = new THREE.Mesh(jawGeo, pal.aluminum);
  jawRight.position.set(0.11, -0.32, 0);
  j3Wrist.add(jawLeft, jawRight);

  const tcpMarker = new THREE.Object3D();
  tcpMarker.position.set(0, -0.34, 0);
  j3Wrist.add(tcpMarker);

  const boxSize = 0.24;
  const cargoBox = new THREE.Mesh(new THREE.BoxGeometry(boxSize, boxSize, boxSize), pal.cargo);
  cargoBox.castShadow = true;
  cargoBox.receiveShadow = true;
  const boxBand = new THREE.Mesh(new THREE.BoxGeometry(boxSize + 0.008, 0.035, boxSize + 0.008), pal.charcoal);
  cargoBox.add(boxBand);
  root.add(cargoBox);

  const pickGround = { x: -1.35, y: 0.04 + boxSize * 0.5, z: 0.55 };
  const dropGround = { x: 1.35, y: 0.04 + boxSize * 0.5, z: -0.45 };
  const pickHover = { x: pickGround.x, y: 0.92, z: pickGround.z };
  const dropHover = { x: dropGround.x, y: 0.92, z: dropGround.z };

  const arcPts = [];
  for (let i = 0; i <= 28; i++) {
    const f = i / 28;
    const pt = lerp3(pickHover, dropHover, f);
    pt.y += Math.sin(f * Math.PI) * 0.42;
    arcPts.push(new THREE.Vector3(pt.x, pt.y, pt.z));
  }
  const arcLine = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(arcPts),
    new THREE.LineBasicMaterial({ color: 0x90edc7, transparent: true, opacity: 0.28 })
  );
  root.add(arcLine);

  const tcpWorld = new THREE.Vector3();

  function update(t) {
    const cycle = 7.6;
    const halfIdx = Math.floor(t / cycle) % 2;
    const p = (t % cycle) / cycle;

    const src = halfIdx === 0 ? pickGround : dropGround;
    const srcHov = halfIdx === 0 ? pickHover : dropHover;
    const dst = halfIdx === 0 ? dropGround : pickGround;
    const dstHov = halfIdx === 0 ? dropHover : pickHover;

    let target;
    let jawOpen = 1;
    let attached = false;
    let boxRestingAt = src;

    if (p < 0.14) {
      target = lerp3(srcHov, src, minJerk(p / 0.14));
      jawOpen = 1;
    } else if (p < 0.22) {
      target = src;
      jawOpen = 1 - minJerk((p - 0.14) / 0.08);
      attached = p > 0.19;
    } else if (p < 0.36) {
      target = lerp3(src, srcHov, minJerk((p - 0.22) / 0.14));
      jawOpen = 0;
      attached = true;
    } else if (p < 0.66) {
      const f = minJerk((p - 0.36) / 0.30);
      target = lerp3(srcHov, dstHov, f);
      target.y += Math.sin(f * Math.PI) * 0.42;
      jawOpen = 0;
      attached = true;
    } else if (p < 0.80) {
      target = lerp3(dstHov, dst, minJerk((p - 0.66) / 0.14));
      jawOpen = 0;
      attached = true;
    } else if (p < 0.88) {
      target = dst;
      jawOpen = minJerk((p - 0.80) / 0.08);
      attached = false;
      boxRestingAt = dst;
    } else {
      target = lerp3(dst, dstHov, minJerk((p - 0.88) / 0.12));
      jawOpen = 1;
      attached = false;
      boxRestingAt = dst;
    }

    const wristY = target.y + 0.34;
    const yaw = Math.atan2(-target.z, target.x);
    const rHoriz = Math.hypot(target.x, target.z);
    const dy = wristY - pedH;
    const dist = clamp(Math.hypot(rHoriz, dy), 0.35, L1 + L2 - 0.04);
    const cosQ2 = clamp((dist * dist - L1 * L1 - L2 * L2) / (2 * L1 * L2), -1, 1);
    const q2 = -Math.acos(cosQ2);
    const q1 = Math.atan2(dy, rHoriz) - Math.atan2(L2 * Math.sin(q2), L1 + L2 * Math.cos(q2));

    j0Base.rotation.y = yaw;
    j1Shoulder.rotation.z = q1;
    j2Elbow.rotation.z = q2;
    j3Wrist.rotation.z = -(q1 + q2);

    const jawHalf = boxSize * 0.5 + 0.018 + jawOpen * 0.055;
    jawLeft.position.x = -jawHalf;
    jawRight.position.x = jawHalf;

    if (attached) {
      root.updateMatrixWorld(true);
      tcpMarker.getWorldPosition(tcpWorld);
      root.worldToLocal(tcpWorld);
      cargoBox.position.copy(tcpWorld);
      cargoBox.rotation.y = yaw;
    } else {
      cargoBox.position.set(boxRestingAt.x, boxRestingAt.y, boxRestingAt.z);
      cargoBox.rotation.y = 0;
    }
  }

  return {
    root,
    camPos: new THREE.Vector3(2.9, 2.35, 3.65),
    camTarget: new THREE.Vector3(0, 0.72, 0.05),
    update
  };
}

// ============================================================================
// MODE 2: SLAM — Differential-Drive AMR + Real 2D LiDAR Fan & Wall Hit Markers
// ============================================================================
function buildSlamScene(pal) {
  const root = new THREE.Group();
  root.name = 'stage_slam';

  const grid = new THREE.GridHelper(7.2, 18, 0x1e2c40, 0x111a28);
  grid.position.y = 0.002;
  root.add(grid);

  const walls = [
    [-2.4, -1.75,  2.4, -1.75],
    [ 2.4, -1.75,  2.4,  1.75],
    [ 2.4,  1.75, -2.4,  1.75],
    [-2.4,  1.75, -2.4, -1.75],
    [-0.95, -0.58,  0.95, -0.58],
    [ 0.95, -0.58,  0.95,  0.58],
    [ 0.95,  0.58, -0.95,  0.58],
    [-0.95,  0.58, -0.95, -0.58]
  ];

  const wallH = 0.44;
  const wallT = 0.08;
  walls.forEach(([x1, z1, x2, z2]) => {
    const len = Math.hypot(x2 - x1, z2 - z1);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(len + wallT, wallH, wallT), pal.wall);
    mesh.position.set((x1 + x2) * 0.5, wallH * 0.5, (z1 + z2) * 0.5);
    mesh.rotation.y = -Math.atan2(z2 - z1, x2 - x1);
    mesh.castShadow = true;
    mesh.receiveShadow = true;

    const cap = new THREE.Mesh(new THREE.BoxGeometry(len + wallT, 0.02, wallT + 0.01), pal.wallCap);
    cap.position.y = wallH * 0.5 + 0.01;
    mesh.add(cap);
    root.add(mesh);
  });

  const amr = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, 0.54), pal.charcoal);
  body.position.y = 0.13;
  body.castShadow = true;
  amr.add(body);

  const deck = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.04, 0.48), pal.slate);
  deck.position.y = 0.22;
  amr.add(deck);

  const headLed = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.016, 0.014), pal.emerald);
  headLed.position.set(0, 0.18, 0.272);
  amr.add(headLed);

  const wheelGeo = new THREE.CylinderGeometry(0.095, 0.095, 0.055, 20);
  wheelGeo.rotateZ(Math.PI * 0.5);
  const wheelL = new THREE.Mesh(wheelGeo, pal.rubber);
  wheelL.position.set(-0.23, 0.095, 0);
  const wheelR = new THREE.Mesh(wheelGeo, pal.rubber);
  wheelR.position.set(0.23, 0.095, 0);
  amr.add(wheelL, wheelR);

  const puckBase = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.105, 0.03, 20), pal.aluminum);
  puckBase.position.y = 0.255;
  amr.add(puckBase);

  const lidarRotor = new THREE.Group();
  lidarRotor.position.y = 0.295;
  const rotorCore = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.072, 0.052, 16), pal.charcoal);
  const rotorEye = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.022, 0.035), pal.skyGlow);
  rotorEye.position.z = 0.068;
  lidarRotor.add(rotorCore, rotorEye);
  amr.add(lidarRotor);

  root.add(amr);

  const numRays = 64;
  const fanPos = new Float32Array(numRays * 3 * 3);
  const fanGeo = new THREE.BufferGeometry();
  fanGeo.setAttribute('position', new THREE.BufferAttribute(fanPos, 3));
  const fanMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.13,
    side: THREE.DoubleSide,
    depthWrite: false
  });
  const fanMesh = new THREE.Mesh(fanGeo, fanMat);
  root.add(fanMesh);

  const ringLinePos = new Float32Array((numRays + 1) * 3);
  const ringLineGeo = new THREE.BufferGeometry();
  ringLineGeo.setAttribute('position', new THREE.BufferAttribute(ringLinePos, 3));
  const ringLine = new THREE.Line(
    ringLineGeo,
    new THREE.LineBasicMaterial({ color: 0x90edc7, transparent: true, opacity: 0.55 })
  );
  root.add(ringLine);

  const hitGeo = new THREE.BoxGeometry(0.05, 0.05, 0.05);
  const hitMat = new THREE.MeshBasicMaterial({ color: 0x90edc7, transparent: true, opacity: 0.90 });
  const hitInst = new THREE.InstancedMesh(hitGeo, hitMat, numRays);
  hitInst.frustumCulled = false;
  root.add(hitInst);

  const loopPts = [];
  const sampleLoop = (u) => {
    const a = u * TWO_PI;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    return {
      x: 1.68 * Math.sign(ca) * Math.pow(Math.abs(ca), 0.52),
      z: 1.16 * Math.sign(sa) * Math.pow(Math.abs(sa), 0.52)
    };
  };
  for (let i = 0; i <= 72; i++) {
    const p = sampleLoop(i / 72);
    loopPts.push(new THREE.Vector3(p.x, 0.018, p.z));
  }
  root.add(new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(loopPts),
    new THREE.LineBasicMaterial({ color: 0x10b981, transparent: true, opacity: 0.42 })
  ));

  const raycast = (ox, oz, dx, dz) => {
    let best = 3.2;
    for (let i = 0; i < walls.length; i++) {
      const [x1, z1, x2, z2] = walls[i];
      const sx = x2 - x1;
      const sz = z2 - z1;
      const denom = dx * sz - dz * sx;
      if (Math.abs(denom) < 1e-7) continue;
      const qx = x1 - ox;
      const qz = z1 - oz;
      const t = (qx * sz - qz * sx) / denom;
      const u = (qx * dz - qz * dx) / denom;
      if (t > 0.05 && t < best && u >= 0 && u <= 1) best = t;
    }
    return best;
  };

  const dummy = new THREE.Object3D();
  const hitPts = new Array(numRays);

  function update(t) {
    const u = (t * 0.075) % 1;
    const cur = sampleLoop(u);
    const nxt = sampleLoop((u + 0.004) % 1);
    const yaw = Math.atan2(nxt.x - cur.x, nxt.z - cur.z);

    amr.position.set(cur.x, 0, cur.z);
    amr.rotation.y = yaw;
    wheelL.rotation.x = t * 5.2;
    wheelR.rotation.x = t * 5.2;
    lidarRotor.rotation.y = t * 14.0;

    const yL = 0.295;
    for (let i = 0; i < numRays; i++) {
      const ang = (i / numRays) * TWO_PI + t * 0.35;
      const dx = Math.cos(ang);
      const dz = Math.sin(ang);
      const d = raycast(cur.x, cur.z, dx, dz);
      const hx = cur.x + dx * d;
      const hz = cur.z + dz * d;
      hitPts[i] = { x: hx, z: hz };

      ringLinePos[i * 3] = hx;
      ringLinePos[i * 3 + 1] = yL;
      ringLinePos[i * 3 + 2] = hz;

      dummy.position.set(hx, yL, hz);
      const pulse = 0.85 + 0.35 * Math.sin(t * 7 - i * 0.3);
      dummy.scale.set(pulse, pulse, pulse);
      dummy.updateMatrix();
      hitInst.setMatrixAt(i, dummy.matrix);
    }
    ringLinePos[numRays * 3] = hitPts[0].x;
    ringLinePos[numRays * 3 + 1] = yL;
    ringLinePos[numRays * 3 + 2] = hitPts[0].z;

    for (let i = 0; i < numRays; i++) {
      const a = hitPts[i];
      const b = hitPts[(i + 1) % numRays];
      const base = i * 9;
      fanPos[base]     = cur.x; fanPos[base + 1] = yL; fanPos[base + 2] = cur.z;
      fanPos[base + 3] = a.x;   fanPos[base + 4] = yL; fanPos[base + 5] = a.z;
      fanPos[base + 6] = b.x;   fanPos[base + 7] = yL; fanPos[base + 8] = b.z;
    }

    fanGeo.attributes.position.needsUpdate = true;
    ringLineGeo.attributes.position.needsUpdate = true;
    hitInst.instanceMatrix.needsUpdate = true;
  }

  return {
    root,
    camPos: new THREE.Vector3(3.55, 3.55, 4.15),
    camTarget: new THREE.Vector3(0, 0.20, 0),
    update
  };
}

// ============================================================================
// MODE 3: HIVE — Isometric Warehouse Grid, 4 Lifting AMRs & Charging Pad
// ============================================================================
function buildHiveScene(pal) {
  const root = new THREE.Group();
  root.name = 'stage_hive';

  const grid = new THREE.GridHelper(7.2, 12, 0x203046, 0x131d2c);
  grid.position.y = 0.002;
  root.add(grid);

  const rackPositions = [
    [-0.9, -0.9], [0.9, -0.9],
    [-0.9,  0.9], [0.9,  0.9]
  ];
  const postGeo = new THREE.BoxGeometry(0.05, 1.05, 0.05);
  const shelfGeo = new THREE.BoxGeometry(0.92, 0.04, 0.52);
  const toteGeo = new THREE.BoxGeometry(0.32, 0.22, 0.34);

  rackPositions.forEach(([rx, rz]) => {
    const rack = new THREE.Group();
    rack.position.set(rx, 0, rz);
    [[-0.44, -0.24], [0.44, -0.24], [-0.44, 0.24], [0.44, 0.24]].forEach(([px, pz]) => {
      const p = new THREE.Mesh(postGeo, pal.slate);
      p.position.set(px, 0.525, pz);
      p.castShadow = true;
      rack.add(p);
    });
    [0.36, 0.78].forEach((sy) => {
      const sh = new THREE.Mesh(shelfGeo, pal.charcoal);
      sh.position.y = sy;
      rack.add(sh);
      [-0.22, 0.22].forEach((tx) => {
        const tote = new THREE.Mesh(toteGeo, pal.cargo);
        tote.position.set(tx, sy + 0.13, 0);
        rack.add(tote);
      });
    });
    root.add(rack);
  });

  const chgGroup = new THREE.Group();
  chgGroup.position.set(0, 0.015, -2.55);
  const chgPlate = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.03, 0.72), pal.charcoal);
  const chgRing = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.018, 8, 28), pal.brass);
  chgRing.rotation.x = Math.PI * 0.5;
  chgRing.position.y = 0.02;
  const chgPulseMat = new THREE.MeshBasicMaterial({
    color: 0x10b981, side: THREE.DoubleSide, transparent: true, opacity: 0.55, depthWrite: false
  });
  const chgPulse = new THREE.Mesh(new THREE.RingGeometry(0.28, 0.34, 32), chgPulseMat);
  chgPulse.rotation.x = -Math.PI * 0.5;
  chgPulse.position.y = 0.022;
  chgGroup.add(chgPlate, chgRing, chgPulse);
  root.add(chgGroup);

  const amrDefs = [
    {
      color: 0x38bdf8,
      speed: 0.145,
      phase: 0.0,
      carrying: true,
      pts: [[-2.1, -1.8], [2.1, -1.8], [2.1, 0.0], [-2.1, 0.0], [-2.1, -1.8]]
    },
    {
      color: 0x10b981,
      speed: 0.135,
      phase: 0.42,
      carrying: true,
      pts: [[2.1, 1.8], [-2.1, 1.8], [-2.1, 0.0], [2.1, 0.0], [2.1, 1.8]]
    },
    {
      color: 0xf59e0b,
      speed: 0.125,
      phase: 0.20,
      carrying: false,
      pts: [[-2.1, 2.4], [0.0, 2.4], [0.0, -2.1], [-2.1, -2.1], [-2.1, 2.4]]
    },
    {
      color: 0x90edc7,
      speed: 0.14,
      phase: 0.68,
      carrying: true,
      pts: [[2.1, -2.1], [2.1, 2.4], [0.0, 2.4], [0.0, -1.8], [2.1, -1.8], [2.1, -2.1]]
    }
  ];

  const fleet = amrDefs.map((def) => {
    const trailPts = def.pts.map(([x, z]) => new THREE.Vector3(x, 0.014, z));
    const trail = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(trailPts),
      new THREE.LineBasicMaterial({ color: def.color, transparent: true, opacity: 0.34 })
    );
    root.add(trail);

    const bot = new THREE.Group();
    const stripMat = new THREE.MeshStandardMaterial({
      color: def.color, emissive: def.color, emissiveIntensity: 1.0, roughness: 0.25
    });

    const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.40, 0.11, 0.50), pal.charcoal);
    skirt.position.y = 0.085;
    skirt.castShadow = true;
    bot.add(skirt);

    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.415, 0.022, 0.515), stripMat);
    strip.position.y = 0.148;
    bot.add(strip);

    const deck = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.032, 0.42), pal.slate);
    deck.position.y = def.carrying ? 0.21 : 0.175;
    bot.add(deck);

    if (def.carrying) {
      const cargo = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.20, 0.34), pal.cargo);
      cargo.position.y = 0.325;
      cargo.castShadow = true;
      bot.add(cargo);
    }

    root.add(bot);
    return { bot, def };
  });

  function sampleOrtho(pts, u) {
    const n = pts.length - 1;
    const f = (((u % 1) + 1) % 1) * n;
    const i = Math.floor(f);
    const loc = minJerk(f - i);
    const a = pts[i];
    const b = pts[i + 1];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    return {
      x: a[0] + dx * loc,
      z: a[1] + dz * loc,
      yaw: Math.atan2(dx, dz)
    };
  }

  function update(t) {
    const pulse = (t * 0.85) % 1;
    const s = 1 + pulse * 0.55;
    chgPulse.scale.set(s, s, 1);
    chgPulseMat.opacity = (1 - pulse) * 0.65;

    for (let i = 0; i < fleet.length; i++) {
      const { bot, def } = fleet[i];
      const pose = sampleOrtho(def.pts, t * def.speed + def.phase);
      bot.position.set(pose.x, 0, pose.z);
      bot.rotation.y = pose.yaw;
    }
  }

  return {
    root,
    camPos: new THREE.Vector3(4.55, 4.05, 5.15),
    camTarget: new THREE.Vector3(0, 0.22, -0.05),
    update
  };
}

// ============================================================================
// PUBLIC FACTORY: mountHero3DStage(heroEl, opts)
// ============================================================================
export function mountHero3DStage(heroEl, { cycleIntervalMs = 6000 } = {}) {
  if (!heroEl || typeof window === 'undefined') {
    return { active: false, setMode() {}, destroy() {} };
  }

  const reducedMql = window.matchMedia('(prefers-reduced-motion: reduce)');
  const desktopMql = window.matchMedia('(min-width: 860px)');
  if (reducedMql.matches || !desktopMql.matches) {
    return { active: false, setMode() {}, destroy() {} };
  }

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance'
    });
  } catch (_) {
    return { active: false, setMode() {}, destroy() {} };
  }

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const stageEl = document.createElement('div');
  stageEl.className = 'hero-stage';
  stageEl.setAttribute('aria-label', 'Interactive 3D robotics stage');

  const viewportEl = document.createElement('div');
  viewportEl.className = 'hero-stage__viewport';
  renderer.domElement.className = 'hero-stage__canvas';
  viewportEl.appendChild(renderer.domElement);

  const footerBar = document.createElement('div');
  footerBar.className = 'hero-stage__bar';

  const modeInfoEl = document.createElement('span');
  modeInfoEl.className = 'hero-stage__caption';
  modeInfoEl.textContent = MODES[0].caption;

  const switcherEl = document.createElement('div');
  switcherEl.className = 'hero-stage__switcher';
  switcherEl.setAttribute('role', 'tablist');
  switcherEl.setAttribute('aria-label', 'Hero 3D simulator mode');

  const pillBtns = new Map();
  MODES.forEach((m, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'hero-stage__pill' + (idx === 0 ? ' is-active' : '');
    btn.setAttribute('role', 'tab');
    btn.setAttribute('aria-selected', String(idx === 0));
    btn.dataset.mode = m.id;
    btn.textContent = m.label;
    switcherEl.appendChild(btn);
    pillBtns.set(m.id, btn);
  });

  footerBar.append(modeInfoEl, switcherEl);
  stageEl.append(viewportEl, footerBar);
  heroEl.appendChild(stageEl);
  heroEl.classList.add('hero--3d-active');

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x070c15);
  scene.fog = new THREE.FogExp2(0x070c15, 0.065);

  const camera = new THREE.PerspectiveCamera(40, 1.4, 0.1, 40);

  const hemiLight = new THREE.HemisphereLight(0xdce9ff, 0x0b1220, 0.72);
  const keyLight = new THREE.DirectionalLight(0xfff8ee, 1.75);
  keyLight.position.set(4.5, 7.5, 4.2);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.near = 1;
  keyLight.shadow.camera.far = 20;
  keyLight.shadow.camera.left = -4;
  keyLight.shadow.camera.right = 4;
  keyLight.shadow.camera.top = 4;
  keyLight.shadow.camera.bottom = -4;
  keyLight.shadow.bias = -0.0005;

  const rimEmerald = new THREE.DirectionalLight(0x90edc7, 0.85);
  rimEmerald.position.set(-4.5, 3.6, -4.0);
  scene.add(hemiLight, keyLight, rimEmerald);

  const pal = createPalette();
  const floorMesh = new THREE.Mesh(new THREE.PlaneGeometry(24, 24), pal.floor);
  floorMesh.rotation.x = -Math.PI * 0.5;
  floorMesh.position.y = -0.002;
  floorMesh.receiveShadow = true;
  scene.add(floorMesh);

  const modeScenes = {
    nexus: buildNexusScene(pal),
    slam: buildSlamScene(pal),
    hive: buildHiveScene(pal)
  };
  Object.values(modeScenes).forEach((ms) => {
    ms.root.visible = false;
    scene.add(ms.root);
  });

  let activeModeId = 'nexus';
  let userPinned = false;
  let isHovered = false;
  let isVisible = true;
  let isHiddenTab = document.hidden;
  let destroyed = false;
  let rafId = null;

  const MAX_OFFSET_RAD = (8 * Math.PI) / 180;
  let targetYawOff = 0;
  let targetPitchOff = 0;
  let curYawOff = 0;
  let curPitchOff = 0;
  let isDragging = false;
  let dragStartX = 0;
  let dragStartY = 0;
  let dragBaseYaw = 0;
  let dragBasePitch = 0;

  const curCamPos = modeScenes.nexus.camPos.clone();
  const curCamTarget = modeScenes.nexus.camTarget.clone();
  const offsetVec = new THREE.Vector3();
  const sphPos = new THREE.Spherical();

  let simClockSec = 0;
  let lastFrameMs = performance.now();
  let cycleAccumMs = 0;

  function setMode(id, fromUser = false) {
    if (!modeScenes[id]) return;
    activeModeId = id;
    if (fromUser) userPinned = true;
    cycleAccumMs = 0;

    MODES.forEach((m) => {
      const on = m.id === id;
      modeScenes[m.id].root.visible = on;
      const btn = pillBtns.get(m.id);
      if (btn) {
        btn.classList.toggle('is-active', on);
        btn.setAttribute('aria-selected', String(on));
      }
      if (on) modeInfoEl.textContent = m.caption;
    });
  }

  setMode('nexus', false);

  function resize() {
    if (destroyed) return;
    const w = Math.max(1, viewportEl.clientWidth);
    const h = Math.max(1, viewportEl.clientHeight);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
  }

  const ro = new ResizeObserver(resize);
  ro.observe(viewportEl);
  resize();

  function shouldRun() {
    return !destroyed && isVisible && !isHiddenTab && desktopMql.matches && !reducedMql.matches;
  }

  function tick(now) {
    rafId = null;
    if (!shouldRun()) return;

    const dtMs = Math.min(50, Math.max(0, now - lastFrameMs));
    lastFrameMs = now;
    const dt = dtMs * 0.001;
    simClockSec += dt;

    if (!userPinned && !isHovered) {
      cycleAccumMs += dtMs;
      if (cycleAccumMs >= cycleIntervalMs) {
        const curIdx = MODES.findIndex((m) => m.id === activeModeId);
        const nextMode = MODES[(curIdx + 1) % MODES.length];
        setMode(nextMode.id, false);
      }
    }

    const activeScene = modeScenes[activeModeId];
    activeScene.update(simClockSec);

    curCamPos.lerp(activeScene.camPos, 1 - Math.exp(-5.5 * dt));
    curCamTarget.lerp(activeScene.camTarget, 1 - Math.exp(-5.5 * dt));

    const damp = 1 - Math.exp(-7.0 * dt);
    curYawOff += (targetYawOff - curYawOff) * damp;
    curPitchOff += (targetPitchOff - curPitchOff) * damp;

    offsetVec.copy(curCamPos).sub(curCamTarget);
    sphPos.setFromVector3(offsetVec);
    sphPos.theta += curYawOff;
    sphPos.phi = clamp(sphPos.phi + curPitchOff, 0.35, 1.38);
    offsetVec.setFromSpherical(sphPos);

    camera.position.copy(curCamTarget).add(offsetVec);
    camera.lookAt(curCamTarget);
    renderer.render(scene, camera);

    rafId = requestAnimationFrame(tick);
  }

  function ensureLoop() {
    if (rafId === null && shouldRun()) {
      lastFrameMs = performance.now();
      rafId = requestAnimationFrame(tick);
    }
  }

  const onSwitcherClick = (e) => {
    const btn = e.target.closest('.hero-stage__pill');
    if (btn && btn.dataset.mode) {
      setMode(btn.dataset.mode, true);
      ensureLoop();
    }
  };

  const onEnter = () => { isHovered = true; };
  const onLeave = () => {
    isHovered = false;
    isDragging = false;
    targetYawOff = 0;
    targetPitchOff = 0;
  };

  const onPointerDown = (e) => {
    if (e.button !== 0) return;
    isDragging = true;
    dragStartX = e.clientX;
    dragStartY = e.clientY;
    dragBaseYaw = targetYawOff;
    dragBasePitch = targetPitchOff;
    viewportEl.setPointerCapture?.(e.pointerId);
  };

  const onPointerMove = (e) => {
    const rect = viewportEl.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    if (isDragging) {
      const dx = (e.clientX - dragStartX) / rect.width;
      const dy = (e.clientY - dragStartY) / rect.height;
      targetYawOff = clamp(dragBaseYaw - dx * 0.45, -MAX_OFFSET_RAD, MAX_OFFSET_RAD);
      targetPitchOff = clamp(dragBasePitch - dy * 0.32, -MAX_OFFSET_RAD, MAX_OFFSET_RAD);
    } else {
      const nx = clamp(((e.clientX - rect.left) / rect.width) * 2 - 1, -1, 1);
      const ny = clamp(((e.clientY - rect.top) / rect.height) * 2 - 1, -1, 1);
      targetYawOff = -nx * MAX_OFFSET_RAD * 0.72;
      targetPitchOff = -ny * MAX_OFFSET_RAD * 0.45;
    }
  };

  const onPointerUp = (e) => {
    if (!isDragging) return;
    isDragging = false;
    viewportEl.releasePointerCapture?.(e.pointerId);
  };

  switcherEl.addEventListener('click', onSwitcherClick);
  stageEl.addEventListener('pointerenter', onEnter);
  stageEl.addEventListener('pointerleave', onLeave);
  viewportEl.addEventListener('pointerdown', onPointerDown);
  viewportEl.addEventListener('pointermove', onPointerMove, { passive: true });
  viewportEl.addEventListener('pointerup', onPointerUp);
  viewportEl.addEventListener('pointercancel', onPointerUp);

  const io = 'IntersectionObserver' in window
    ? new IntersectionObserver(
        (entries) => {
          isVisible = Boolean(entries[0]?.isIntersecting);
          if (isVisible) ensureLoop();
        },
        { threshold: 0.02 }
      )
    : null;
  if (io) io.observe(heroEl);

  const onVisChange = () => {
    isHiddenTab = document.hidden;
    if (!isHiddenTab) ensureLoop();
  };
  document.addEventListener('visibilitychange', onVisChange);

  const onMediaChange = () => {
    const allow = desktopMql.matches && !reducedMql.matches;
    heroEl.classList.toggle('hero--3d-active', allow);
    if (allow) {
      resize();
      ensureLoop();
    } else if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  };
  desktopMql.addEventListener?.('change', onMediaChange);
  reducedMql.addEventListener?.('change', onMediaChange);

  ensureLoop();

  return {
    active: true,
    setMode: (id) => setMode(id, true),
    destroy() {
      if (destroyed) return;
      destroyed = true;
      if (rafId !== null) cancelAnimationFrame(rafId);
      ro.disconnect();
      if (io) io.disconnect();
      document.removeEventListener('visibilitychange', onVisChange);
      desktopMql.removeEventListener?.('change', onMediaChange);
      reducedMql.removeEventListener?.('change', onMediaChange);
      switcherEl.removeEventListener('click', onSwitcherClick);
      stageEl.removeEventListener('pointerenter', onEnter);
      stageEl.removeEventListener('pointerleave', onLeave);
      viewportEl.removeEventListener('pointerdown', onPointerDown);
      viewportEl.removeEventListener('pointermove', onPointerMove);
      viewportEl.removeEventListener('pointerup', onPointerUp);
      viewportEl.removeEventListener('pointercancel', onPointerUp);

      disposeObject3D(scene);
      Object.values(pal).forEach((m) => m.dispose());
      renderer.dispose();
      heroEl.classList.remove('hero--3d-active');
      if (stageEl.parentNode) stageEl.parentNode.removeChild(stageEl);
    }
  };
}
