// src/nexus/singularity-overlay.js
// Three.js r128 compatible wrist manipulability ring & 3-axis velocity ellipsoid.
// Uses global THREE (CDN r128) with zero external dependencies and zero post-r128 APIs.

function clamp(v, lo, hi) {
  return v < lo ? lo : (v > hi ? hi : v);
}

/**
 * Exact 3x3 symmetric Jacobi eigensolver on M = Jv * Jv^T for a 3xN linear Jacobian.
 * Accepts columns as an array of { x, y, z } vectors (or flat [x, y, z] arrays).
 * Returns sorted singularValues [s1, s2, s3] (s1 >= s2 >= s3 >= 0) and unit eigenvectors.
 */
export function computeLinearJacobianSVD(columns) {
  const n = Array.isArray(columns) ? columns.length : 0;
  if (n === 0) {
    return {
      singularValues: [0, 0, 0],
      eigenvectors: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
      manipulability: 0,
      invCondition: 0
    };
  }

  // Build symmetric 3x3 matrix M = J * J^T
  let m00 = 0, m01 = 0, m02 = 0, m11 = 0, m12 = 0, m22 = 0;
  for (let i = 0; i < n; i++) {
    const col = columns[i];
    const x = Array.isArray(col) ? col[0] : (col?.x ?? 0);
    const y = Array.isArray(col) ? col[1] : (col?.y ?? 0);
    const z = Array.isArray(col) ? col[2] : (col?.z ?? 0);
    m00 += x * x;
    m01 += x * y;
    m02 += x * z;
    m11 += y * y;
    m12 += y * z;
    m22 += z * z;
  }

  const D = [
    [m00, m01, m02],
    [m01, m11, m12],
    [m02, m12, m22]
  ];
  const V = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1]
  ];

  // Jacobi rotations (converges to machine precision in <= 12 sweeps for 3x3)
  for (let iter = 0; iter < 15; iter++) {
    let p = 0, q = 1;
    let maxOff = Math.abs(D[0][1]);
    if (Math.abs(D[0][2]) > maxOff) { maxOff = Math.abs(D[0][2]); p = 0; q = 2; }
    if (Math.abs(D[1][2]) > maxOff) { maxOff = Math.abs(D[1][2]); p = 1; q = 2; }
    if (maxOff < 1e-11) break;

    const dpp = D[p][p];
    const dqq = D[q][q];
    const dpq = D[p][q];
    const tau = (dqq - dpp) / (2 * dpq);
    const t = (tau >= 0 ? 1 : -1) / (Math.abs(tau) + Math.sqrt(1 + tau * tau));
    const c = 1 / Math.sqrt(1 + t * t);
    const s = t * c;

    D[p][p] = dpp - t * dpq;
    D[q][q] = dqq + t * dpq;
    D[p][q] = 0;
    D[q][p] = 0;

    const r = 3 - p - q;
    const dpr = D[p][r];
    const dqr = D[q][r];
    D[p][r] = D[r][p] = c * dpr - s * dqr;
    D[q][r] = D[r][q] = s * dpr + c * dqr;

    for (let i = 0; i < 3; i++) {
      const vip = V[i][p];
      const viq = V[i][q];
      V[i][p] = c * vip - s * viq;
      V[i][q] = s * vip + c * viq;
    }
  }

  // Sort eigenpairs descending by singular value
  const pairs = [0, 1, 2].map((k) => ({
    sigma: Math.sqrt(Math.max(0, D[k][k])),
    vec: [V[0][k], V[1][k], V[2][k]]
  }));
  pairs.sort((a, b) => b.sigma - a.sigma);

  const s1 = pairs[0].sigma;
  const s2 = pairs[1].sigma;
  const s3 = pairs[2].sigma;

  return {
    singularValues: [s1, s2, s3],
    eigenvectors: [pairs[0].vec, pairs[1].vec, pairs[2].vec],
    manipulability: s1 * s2 * s3,
    invCondition: s1 > 1e-6 ? s3 / s1 : 0
  };
}

function buildCircleGeometry(THREE, plane, segments = 48) {
  const pts = [];
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    const c = Math.cos(a);
    const s = Math.sin(a);
    if (plane === 'xy') pts.push(c, s, 0);
    else if (plane === 'xz') pts.push(c, 0, s);
    else pts.push(0, c, s);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  return geo;
}

export function createSingularityOverlay(scene, opts = {}) {
  const T = opts.THREE || globalThis.THREE;
  if (!T) {
    throw new Error('createSingularityOverlay: global THREE (r128) is required.');
  }
  if (!scene) {
    throw new Error('createSingularityOverlay: scene is required.');
  }

  const scaleFactor = Number(opts.scaleFactor ?? 0.22);
  const minAxis = Number(opts.minAxis ?? 0.08);
  const maxAxis = Number(opts.maxAxis ?? 2.35);
  const wristRingRadius = Number(opts.wristRingRadius ?? 0.85);

  const colEmerald = new T.Color(0x10b981);
  const colAmber = new T.Color(0xf59e0b);
  const colRed = new T.Color(0xef4444);
  const activeColor = new T.Color(0x10b981);

  const root = new T.Group();
  root.name = 'singularityOverlay';
  root.visible = Boolean(opts.visible);

  // 1. Wrist Manipulability Indicator Ring (Torus + outer hairline ring)
  const ringMat = new T.MeshBasicMaterial({
    color: 0x10b981,
    transparent: true,
    opacity: 0.78,
    depthWrite: false
  });
  const ringGeo = new T.TorusGeometry(wristRingRadius, 0.026, 8, 48);
  const wristRing = new T.Mesh(ringGeo, ringMat);
  wristRing.rotation.x = Math.PI / 2;
  wristRing.renderOrder = 6;
  root.add(wristRing);

  // 2. 3-Axis Velocity Manipulability Ellipsoid
  const ellipsoidGroup = new T.Group();
  ellipsoidGroup.name = 'velocityEllipsoid';

  const shellGeo = new T.SphereGeometry(1, 20, 14);
  const shellMat = new T.MeshBasicMaterial({
    color: 0x10b981,
    transparent: true,
    opacity: 0.14,
    depthWrite: false,
    side: T.DoubleSide
  });
  const shellMesh = new T.Mesh(shellGeo, shellMat);
  shellMesh.renderOrder = 4;
  ellipsoidGroup.add(shellMesh);

  const loopMat = new T.LineBasicMaterial({
    color: 0x10b981,
    transparent: true,
    opacity: 0.86,
    depthWrite: false
  });
  const loopXY = new T.LineLoop(buildCircleGeometry(T, 'xy', 48), loopMat);
  const loopXZ = new T.LineLoop(buildCircleGeometry(T, 'xz', 48), loopMat);
  const loopYZ = new T.LineLoop(buildCircleGeometry(T, 'yz', 48), loopMat);
  loopXY.renderOrder = 5;
  loopXZ.renderOrder = 5;
  loopYZ.renderOrder = 5;
  ellipsoidGroup.add(loopXY, loopXZ, loopYZ);

  const axisGeo = new T.BufferGeometry();
  axisGeo.setAttribute(
    'position',
    new T.Float32BufferAttribute([
      -1, 0, 0,  1, 0, 0,
      0, -1, 0,  0, 1, 0,
      0, 0, -1,  0, 0, 1
    ], 3)
  );
  const axisMat = new T.LineBasicMaterial({
    color: 0x10b981,
    transparent: true,
    opacity: 0.55,
    depthWrite: false
  });
  const axisLines = new T.LineSegments(axisGeo, axisMat);
  axisLines.renderOrder = 5;
  ellipsoidGroup.add(axisLines);

  root.add(ellipsoidGroup);
  scene.add(root);

  // Reusable math scratch objects (zero per-frame allocations)
  const vX = new T.Vector3();
  const vY = new T.Vector3();
  const vZ = new T.Vector3();
  const vCross = new T.Vector3();
  const basisMat = new T.Matrix4();

  let disposed = false;

  return {
    group: root,

    update({ position, singularValues, eigenvectors = null, visible = true } = {}) {
      if (disposed) return null;

      root.visible = Boolean(visible);
      if (!root.visible) return null;

      // Position at wrist / end-effector
      if (position) {
        if (Array.isArray(position)) {
          root.position.set(position[0] || 0, position[1] || 0, position[2] || 0);
        } else {
          root.position.set(position.x || 0, position.y || 0, position.z || 0);
        }
      }

      // Extract & sanitize singular values (σ1, σ2, σ3)
      const raw0 = Math.max(0, Number(singularValues?.[0]) || 0);
      const raw1 = Math.max(0, Number(singularValues?.[1]) || 0);
      const raw2 = Math.max(0, Number(singularValues?.[2]) || 0);

      const sMax = Math.max(raw0, raw1, raw2);
      const sMin = Math.min(raw0, raw1, raw2);
      const invCond = sMax > 1e-5 ? sMin / sMax : 0;
      const manipulability = raw0 * raw1 * raw2;

      // Scale ellipsoid semi-axes proportionally to σ1, σ2, σ3
      ellipsoidGroup.scale.set(
        clamp(raw0 * scaleFactor, minAxis, maxAxis),
        clamp(raw1 * scaleFactor, minAxis, maxAxis),
        clamp(raw2 * scaleFactor, minAxis, maxAxis)
      );

      // Align ellipsoid to Jacobian principal directions when eigenvectors are supplied
      if (Array.isArray(eigenvectors) && eigenvectors.length === 3) {
        vX.set(eigenvectors[0][0], eigenvectors[0][1], eigenvectors[0][2]).normalize();
        vY.set(eigenvectors[1][0], eigenvectors[1][1], eigenvectors[1][2]).normalize();
        vZ.set(eigenvectors[2][0], eigenvectors[2][1], eigenvectors[2][2]).normalize();
        // Guarantee right-handed orthonormal rotation matrix (det = +1)
        if (vCross.crossVectors(vX, vY).dot(vZ) < 0) vZ.negate();
        basisMat.makeBasis(vX, vY, vZ);
        ellipsoidGroup.quaternion.setFromRotationMatrix(basisMat);
      } else {
        ellipsoidGroup.quaternion.set(0, 0, 0, 1);
      }

      // Smooth r128-safe color transition:
      // red (#ef4444) <= 0.12 -> amber (#f59e0b) @ 0.28 -> emerald (#10b981) >= 0.50
      const redThresh = 0.12;
      const amberThresh = 0.28;
      const greenThresh = 0.50;
      let status = 'nominal';

      if (invCond <= redThresh) {
        activeColor.copy(colRed);
        status = 'singular';
      } else if (invCond < amberThresh) {
        const t = (invCond - redThresh) / (amberThresh - redThresh);
        activeColor.copy(colRed).lerp(colAmber, t);
        status = 'caution';
      } else if (invCond < greenThresh) {
        const t = (invCond - amberThresh) / (greenThresh - amberThresh);
        activeColor.copy(colAmber).lerp(colEmerald, t);
        status = 'caution';
      } else {
        activeColor.copy(colEmerald);
        status = 'nominal';
      }

      ringMat.color.copy(activeColor);
      shellMat.color.copy(activeColor);
      loopMat.color.copy(activeColor);
      axisMat.color.copy(activeColor);

      // Subtle visual emphasis when approaching singularity
      shellMat.opacity = status === 'singular' ? 0.24 : (status === 'caution' ? 0.18 : 0.13);

      return {
        singularValues: [raw0, raw1, raw2],
        manipulability,
        invCondition: invCond,
        status
      };
    },

    dispose() {
      if (disposed) return;
      disposed = true;
      if (root.parent) root.parent.remove(root);
      ringGeo.dispose();
      ringMat.dispose();
      shellGeo.dispose();
      shellMat.dispose();
      loopXY.geometry.dispose();
      loopXZ.geometry.dispose();
      loopYZ.geometry.dispose();
      loopMat.dispose();
      axisGeo.dispose();
      axisMat.dispose();
    }
  };
}
