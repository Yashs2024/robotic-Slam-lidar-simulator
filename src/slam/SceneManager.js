// src/slam/SceneManager.js
// Industrial 3D WebGL viewport for VectraSim SLAM Studio (Three.js 0.183.1).
// Coordinate contract: 100 px = 1.0 world unit (1 m). Floor plane at y = 0.

import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

const PX_PER_M = 100;

function chamferRectShape(w, l, ch) {
  const hw = w * 0.5;
  const hl = l * 0.5;
  const s = new THREE.Shape();
  s.moveTo(-hw + ch, -hl);
  s.lineTo(hw - ch, -hl);
  s.lineTo(hw, -hl + ch);
  s.lineTo(hw, hl - ch);
  s.lineTo(hw - ch, hl);
  s.lineTo(-hw + ch, hl);
  s.lineTo(-hw, hl - ch);
  s.lineTo(-hw, -hl + ch);
  s.closePath();
  return s;
}

function extrudeY(shape, height, bevel = 0.01) {
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.004, height - bevel * 2),
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2
  });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, bevel, 0);
  geo.computeVertexNormals();
  return geo;
}

export class SceneManager {
  constructor(container, callbacks = {}) {
    this.container = container;
    this.callbacks = callbacks;

    this.envWidthPx = 860;
    this.envHeightPx = 620;
    this.cameraMode = 'follow';
    this.interactionTool = 'orbit';

    this.layers = {
      occupancy: true,
      costmap: false,
      voxels: true,
      unknownFog: true,
      lidar: true,
      dwaArcs: true,
      poseGraph: true,
      driftGhost: true,
      ellipse: true,
      mclParticles: false
    };

    this._dragState = null;
    this._floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this._raycaster = new THREE.Raycaster();
    this._ndc = new THREE.Vector2();
    this._hitPt = new THREE.Vector3();
    this._dummy = new THREE.Object3D();

    this._initRenderer();
    this._initLighting();
    this._initStaticFloor();
    this._initDynamicGroups();
    this._initRobotMeshes();
    this._initGoalAndPreviewTools();
    this._initPointerHandlers();

    this._resizeObserver = new ResizeObserver(() => this.resize());
    this._resizeObserver.observe(this.container);
    this.resize();
  }

  _initRenderer() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x080d14);
    this.scene.fog = new THREE.FogExp2(0x080d14, 0.022);

    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.camera = new THREE.PerspectiveCamera(46, w / h, 0.06, 120);
    this.camera.position.set(0, 6.5, 6.2);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setSize(w, h, false);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.container.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.07;
    this.controls.maxPolarAngle = Math.PI * 0.485;
    this.controls.minDistance = 0.9;
    this.controls.maxDistance = 32;
  }

  _initLighting() {
    this.scene.add(new THREE.HemisphereLight(0xd8e8ff, 0x101826, 0.72));

    this.keyLight = new THREE.DirectionalLight(0xfff6ea, 1.85);
    this.keyLight.position.set(6, 12, 7);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(2048, 2048);
    this.keyLight.shadow.camera.near = 1;
    this.keyLight.shadow.camera.far = 36;
    const d = 10;
    this.keyLight.shadow.camera.left = -d;
    this.keyLight.shadow.camera.right = d;
    this.keyLight.shadow.camera.top = d;
    this.keyLight.shadow.camera.bottom = -d;
    this.keyLight.shadow.bias = -0.0002;
    this.keyLight.shadow.normalBias = 0.028;
    this.scene.add(this.keyLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.65);
    rimLight.position.set(-7, 6, -7);
    this.scene.add(rimLight);
  }

  _initStaticFloor() {
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(48, 48),
      new THREE.MeshStandardMaterial({ color: 0x0d1522, roughness: 0.78, metalness: 0.14 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.006;
    floor.receiveShadow = true;
    this.scene.add(floor);

    const grid = new THREE.GridHelper(32, 64, 0x223044, 0x141e2d);
    grid.position.y = -0.002;
    this.scene.add(grid);
  }

  _initDynamicGroups() {
    this.envWallGroup = new THREE.Group();
    this.envDynamicGroup = new THREE.Group();
    this.scene.add(this.envWallGroup, this.envDynamicGroup);

    this.mapPlane = null;
    this.mapTexture = null;
    this.mapRgba = null;

    this.maxVoxels = 12000;
    const voxelGeo = new THREE.BoxGeometry(0.048, 0.24, 0.048);
    const voxelMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      metalness: 0.32,
      roughness: 0.45,
      transparent: true,
      opacity: 0.58
    });
    this.voxelMesh = new THREE.InstancedMesh(voxelGeo, voxelMat, this.maxVoxels);
    this.voxelMesh.count = 0;
    this.voxelMesh.frustumCulled = false;
    this.scene.add(this.voxelMesh);

    this.maxLidarRays = 720;
    this.lidarLinePositions = new Float32Array(this.maxLidarRays * 2 * 3);
    const rayGeo = new THREE.BufferGeometry();
    rayGeo.setAttribute('position', new THREE.BufferAttribute(this.lidarLinePositions, 3));
    rayGeo.setDrawRange(0, 0);
    this.lidarRays = new THREE.LineSegments(
      rayGeo,
      new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.24 })
    );
    this.lidarRays.frustumCulled = false;

    this.lidarPtPositions = new Float32Array(this.maxLidarRays * 3);
    const ptGeo = new THREE.BufferGeometry();
    ptGeo.setAttribute('position', new THREE.BufferAttribute(this.lidarPtPositions, 3));
    ptGeo.setDrawRange(0, 0);
    this.lidarPoints = new THREE.Points(
      ptGeo,
      new THREE.PointsMaterial({ color: 0x38bdf8, size: 0.055, sizeAttenuation: true })
    );
    this.lidarPoints.frustumCulled = false;
    this.scene.add(this.lidarRays, this.lidarPoints);

    this.pathLine = new THREE.Line(
      new THREE.BufferGeometry(),
      new THREE.LineBasicMaterial({ color: 0x10b981, linewidth: 2 })
    );
    this.pathLine.frustumCulled = false;
    this.scene.add(this.pathLine);

    this.dwaGroup = new THREE.Group();
    this.scene.add(this.dwaGroup);

    this.frontierPoints = new THREE.Points(
      new THREE.BufferGeometry(),
      new THREE.PointsMaterial({ color: 0xf59e0b, size: 0.11, sizeAttenuation: true })
    );
    this.frontierPoints.frustumCulled = false;
    this.scene.add(this.frontierPoints);

    this.poseGraphGroup = new THREE.Group();
    this.odomGraphLine = new THREE.LineSegments(
      new THREE.BufferGeometry(),
      new THREE.LineBasicMaterial({ color: 0x64748b, transparent: true, opacity: 0.65 })
    );
    this.loopGraphLine = new THREE.LineSegments(
      new THREE.BufferGeometry(),
      new THREE.LineBasicMaterial({ color: 0x10b981, transparent: true, opacity: 0.95 })
    );
    this.keyframeDots = new THREE.Points(
      new THREE.BufferGeometry(),
      new THREE.PointsMaterial({ color: 0x38bdf8, size: 0.075, sizeAttenuation: true })
    );
    this.poseGraphGroup.add(this.odomGraphLine, this.loopGraphLine, this.keyframeDots);
    this.scene.add(this.poseGraphGroup);

    const ringPts = [];
    for (let i = 0; i <= 48; i++) {
      const a = (i / 48) * Math.PI * 2;
      ringPts.push(new THREE.Vector3(Math.cos(a), 0, Math.sin(a)));
    }
    this.ellipseLine = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(ringPts),
      new THREE.LineBasicMaterial({ color: 0x10b981, transparent: true, opacity: 0.9 })
    );
    this.ellipseLine.position.y = 0.028;
    this.ellipseLine.visible = false;
    this.scene.add(this.ellipseLine);

    this.landmarkPoints = new THREE.Points(
      new THREE.BufferGeometry(),
      new THREE.PointsMaterial({ color: 0x10b981, size: 0.13, sizeAttenuation: true })
    );
    this.landmarkPoints.frustumCulled = false;
    this.scene.add(this.landmarkPoints);

    this.mclCount = 120;
    this.mclPositions = new Float32Array(this.mclCount * 3);
    const mclGeo = new THREE.BufferGeometry();
    mclGeo.setAttribute('position', new THREE.BufferAttribute(this.mclPositions, 3));
    this.mclCloud = new THREE.Points(
      mclGeo,
      new THREE.PointsMaterial({ color: 0x38bdf8, size: 0.05, transparent: true, opacity: 0.72 })
    );
    this.mclCloud.visible = false;
    this.mclCloud.frustumCulled = false;
    this.scene.add(this.mclCloud);

    const scrubGeo = new THREE.RingGeometry(0.11, 0.16, 24);
    scrubGeo.rotateX(-Math.PI / 2);
    this.scrubGroup = new THREE.Group();
    this.scrubGroup.name = 'trajectoryScrubPreview';
    this.scrubGroup.visible = false;

    this._scrubTrue = new THREE.Mesh(
      scrubGeo,
      new THREE.MeshBasicMaterial({ color: 0xf1f5f9, side: THREE.DoubleSide, transparent: true, opacity: 0.92, depthWrite: false })
    );
    this._scrubOdom = new THREE.Mesh(
      scrubGeo,
      new THREE.MeshBasicMaterial({ color: 0xf59e0b, side: THREE.DoubleSide, transparent: true, opacity: 0.92, depthWrite: false })
    );
    this._scrubEkf = new THREE.Mesh(
      scrubGeo,
      new THREE.MeshBasicMaterial({ color: 0x10b981, side: THREE.DoubleSide, transparent: true, opacity: 0.95, depthWrite: false })
    );
    this._scrubLinkLine = new THREE.LineSegments(
      new THREE.BufferGeometry(),
      new THREE.LineBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.75 })
    );
    this._scrubLinkLine.frustumCulled = false;
    this.scrubGroup.add(this._scrubTrue, this._scrubOdom, this._scrubEkf, this._scrubLinkLine);
    this.scene.add(this.scrubGroup);
  }

  _initRobotMeshes() {
    this.robotGroup = new THREE.Group();
    this.chassisPitchGroup = new THREE.Group();
    this.robotGroup.add(this.chassisPitchGroup);

    const matHull = new THREE.MeshStandardMaterial({ color: 0x222e40, metalness: 0.74, roughness: 0.36 });
    const matDark = new THREE.MeshStandardMaterial({ color: 0x141b27, metalness: 0.68, roughness: 0.48 });
    const matDeck = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.78, roughness: 0.30 });
    const matAlum = new THREE.MeshStandardMaterial({ color: 0xbfcadd, metalness: 0.90, roughness: 0.22 });
    const matTire = new THREE.MeshStandardMaterial({ color: 0x151a22, metalness: 0.08, roughness: 0.88 });
    const matEmerald = new THREE.MeshStandardMaterial({
      color: 0x10b981, emissive: 0x10b981, emissiveIntensity: 1.35, roughness: 0.2
    });
    const matTail = new THREE.MeshStandardMaterial({
      color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 0.95, roughness: 0.25
    });
    const matGlass = new THREE.MeshPhysicalMaterial({
      color: 0x0a1322, metalness: 0.14, roughness: 0.08, clearcoat: 1.0,
      transparent: true, opacity: 0.40, depthWrite: false
    });

    const add = (parent, geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, shadow = true) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.rotation.set(rx, ry, rz);
      if (shadow) { m.castShadow = true; m.receiveShadow = false; }
      parent.add(m);
      return m;
    };

    add(this.chassisPitchGroup, extrudeY(chamferRectShape(0.34, 0.44, 0.05), 0.135, 0.008), matHull, 0, 0.055, 0);
    add(this.chassisPitchGroup, extrudeY(chamferRectShape(0.35, 0.45, 0.052), 0.042, 0.006), matDeck, 0, 0.19, 0);
    add(this.chassisPitchGroup, new THREE.BoxGeometry(0.28, 0.046, 0.036), matTire, 0, 0.095, -0.232);
    add(this.chassisPitchGroup, new THREE.BoxGeometry(0.28, 0.046, 0.036), matTire, 0, 0.095, 0.232);

    add(this.chassisPitchGroup, new THREE.BoxGeometry(0.16, 0.038, 0.04), matDark, 0, 0.252, -0.155);
    add(this.chassisPitchGroup, new THREE.BoxGeometry(0.24, 0.012, 0.008), matEmerald, 0, 0.195, -0.228, 0, 0, 0, false);
    add(this.chassisPitchGroup, new THREE.BoxGeometry(0.22, 0.010, 0.008), matTail, 0, 0.195, 0.228, 0, 0, 0, false);

    add(this.chassisPitchGroup, new THREE.CylinderGeometry(0.072, 0.078, 0.024, 24), matAlum, 0, 0.244, -0.01);
    this.lidarTurret = new THREE.Group();
    this.lidarTurret.position.set(0, 0.285, -0.01);
    add(this.lidarTurret, new THREE.CylinderGeometry(0.036, 0.038, 0.050, 16), matDark, 0, 0, 0, 0, 0, 0, false);
    add(this.lidarTurret, new THREE.BoxGeometry(0.036, 0.030, 0.008), matAlum, 0, 0.002, -0.032, 0.35, 0, 0, false);
    add(this.lidarTurret, new THREE.CylinderGeometry(0.008, 0.008, 0.010, 10), matEmerald, 0, 0.004, -0.042, Math.PI / 2, 0, 0, false);
    this.chassisPitchGroup.add(this.lidarTurret);

    const glassCyl = add(this.chassisPitchGroup, new THREE.CylinderGeometry(0.070, 0.070, 0.064, 24, 1, true), matGlass, 0, 0.286, -0.01, 0, 0, 0, false);
    glassCyl.renderOrder = 2;
    add(this.chassisPitchGroup, new THREE.CylinderGeometry(0.064, 0.072, 0.018, 24), matDark, 0, 0.326, -0.01);

    const wheelR = 0.095;
    const wheelGeo = new THREE.CylinderGeometry(wheelR, wheelR, 0.056, 24);
    wheelGeo.rotateZ(Math.PI / 2);
    const hubGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.060, 16);
    hubGeo.rotateZ(Math.PI / 2);
    const spokeGeo = new THREE.BoxGeometry(0.062, 0.088, 0.014);

    this.wheelLeft = new THREE.Group();
    this.wheelLeft.position.set(-0.20, wheelR, 0);
    add(this.wheelLeft, wheelGeo, matTire);
    add(this.wheelLeft, hubGeo, matAlum, 0, 0, 0, 0, 0, 0, false);
    add(this.wheelLeft, spokeGeo, matDark, 0, 0, 0, 0, 0, 0, false);

    this.wheelRight = new THREE.Group();
    this.wheelRight.position.set(0.20, wheelR, 0);
    add(this.wheelRight, wheelGeo, matTire);
    add(this.wheelRight, hubGeo, matAlum, 0, 0, 0, 0, 0, 0, false);
    add(this.wheelRight, spokeGeo, matDark, 0, 0, 0, 0, 0, 0, false);

    this.robotGroup.add(this.wheelLeft, this.wheelRight);
    this.scene.add(this.robotGroup);

    this.ghostGroup = new THREE.Group();
    const matGhostFill = new THREE.MeshBasicMaterial({
      color: 0xf59e0b, transparent: true, opacity: 0.14, depthWrite: false
    });
    const matGhostEdge = new THREE.LineBasicMaterial({
      color: 0xfbbf24, transparent: true, opacity: 0.85, depthWrite: false
    });
    const addGhost = (geo, x = 0, y = 0, z = 0) => {
      const m = new THREE.Mesh(geo, matGhostFill);
      m.position.set(x, y, z);
      const e = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 20), matGhostEdge);
      m.add(e);
      this.ghostGroup.add(m);
    };
    addGhost(extrudeY(chamferRectShape(0.36, 0.46, 0.05), 0.18, 0.008), 0, 0.055, 0);
    addGhost(new THREE.CylinderGeometry(0.072, 0.074, 0.11, 16), 0, 0.285, -0.01);
    this.scene.add(this.ghostGroup);
  }

  _initGoalAndPreviewTools() {
    this.goalMarker = new THREE.Group();
    const matGoal = new THREE.MeshStandardMaterial({
      color: 0x10b981, emissive: 0x10b981, emissiveIntensity: 0.85, roughness: 0.3
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.14, 0.19, 28), matGoal);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.032;
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.022, 0.05), matGoal);
    shaft.position.set(0.14, 0.04, 0);
    const head = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.16, 4), matGoal);
    head.rotation.z = -Math.PI / 2;
    head.position.set(0.32, 0.04, 0);
    this.goalMarker.add(ring, shaft, head);
    this.goalMarker.visible = false;
    this.scene.add(this.goalMarker);

    this.wallPreviewMesh = new THREE.Mesh(
      new THREE.BoxGeometry(1, 0.45, 0.08),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.55 })
    );
    this.wallPreviewMesh.visible = false;
    this.scene.add(this.wallPreviewMesh);
  }

  _initPointerHandlers() {
    const dom = this.renderer.domElement;

    const screenToSim = (clientX, clientY) => {
      const rect = dom.getBoundingClientRect();
      this._ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      this._ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      this._raycaster.setFromCamera(this._ndc, this.camera);
      if (!this._raycaster.ray.intersectPlane(this._floorPlane, this._hitPt)) return null;
      return this.worldToSim(this._hitPt.x, this._hitPt.z);
    };

    this._onPointerDown = (e) => {
      if (e.button !== 0 || this.interactionTool === 'orbit') return;
      const pt = screenToSim(e.clientX, e.clientY);
      if (!pt) return;

      this.controls.enabled = false;
      this._dragState = { tool: this.interactionTool, start: pt, end: pt };

      if (this.interactionTool === 'goal') {
        this.setGoalMarker({ x: pt.x, y: pt.y, theta: 0 });
      }
    };

    this._onPointerMove = (e) => {
      if (!this._dragState) return;
      const pt = screenToSim(e.clientX, e.clientY);
      if (!pt) return;
      this._dragState.end = pt;

      if (this._dragState.tool === 'goal') {
        const dx = pt.x - this._dragState.start.x;
        const dy = pt.y - this._dragState.start.y;
        const theta = Math.hypot(dx, dy) > 10 ? Math.atan2(dy, dx) : 0;
        this.setGoalMarker({ x: this._dragState.start.x, y: this._dragState.start.y, theta });
      } else if (this._dragState.tool === 'wall') {
        this._updateWallPreview(this._dragState.start, pt);
      }
    };

    this._onPointerUp = () => {
      if (!this._dragState) return;
      const st = this._dragState;
      this._dragState = null;
      this.controls.enabled = true;
      this.wallPreviewMesh.visible = false;

      if (st.tool === 'goal') {
        const dx = st.end.x - st.start.x;
        const dy = st.end.y - st.start.y;
        const theta = Math.hypot(dx, dy) > 12 ? Math.atan2(dy, dx) : null;
        if (this.callbacks.onGoalSet) {
          this.callbacks.onGoalSet({ x: st.start.x, y: st.start.y, theta });
        }
      } else if (st.tool === 'wall') {
        if (Math.hypot(st.end.x - st.start.x, st.end.y - st.start.y) >= 16) {
          if (this.callbacks.onWallAdded) {
            this.callbacks.onWallAdded({
              x1: Math.round(st.start.x),
              y1: Math.round(st.start.y),
              x2: Math.round(st.end.x),
              y2: Math.round(st.end.y)
            });
          }
        }
      }
    };

    dom.addEventListener('pointerdown', this._onPointerDown);
    window.addEventListener('pointermove', this._onPointerMove);
    window.addEventListener('pointerup', this._onPointerUp);
  }

  _updateWallPreview(a, b) {
    const wa = this.simToWorld(a.x, a.y);
    const wb = this.simToWorld(b.x, b.y);
    const len = Math.hypot(wb.x - wa.x, wb.z - wa.z);
    if (len < 0.05) {
      this.wallPreviewMesh.visible = false;
      return;
    }
    this.wallPreviewMesh.visible = true;
    this.wallPreviewMesh.scale.set(len, 1, 1);
    this.wallPreviewMesh.position.set((wa.x + wb.x) * 0.5, 0.225, (wa.z + wb.z) * 0.5);
    this.wallPreviewMesh.rotation.y = -Math.atan2(wb.z - wa.z, wb.x - wa.x);
  }

  simToWorld(px, py) {
    return {
      x: (px - this.envWidthPx * 0.5) / PX_PER_M,
      z: (py - this.envHeightPx * 0.5) / PX_PER_M
    };
  }

  worldToSim(wx, wz) {
    return {
      x: wx * PX_PER_M + this.envWidthPx * 0.5,
      y: wz * PX_PER_M + this.envHeightPx * 0.5
    };
  }

  setInteractionTool(tool) {
    this.interactionTool = tool;
    this.renderer.domElement.style.cursor = tool === 'orbit' ? 'grab' : 'crosshair';
  }

  setCameraMode(mode, focusPose = null) {
    this.cameraMode = mode;
    if (focusPose) {
      const wp = this.simToWorld(focusPose.x, focusPose.y);
      if (mode === 'top') {
        this.camera.position.set(wp.x, Math.max(8.5, this.envWidthPx / 95), wp.z + 0.01);
        this.controls.target.set(wp.x, 0, wp.z);
      } else if (mode === 'orbit') {
        this.camera.position.set(0, Math.max(6.2, this.envWidthPx / 120), Math.max(5.8, this.envHeightPx / 85));
        this.controls.target.set(0, 0, 0);
      }
    }
  }

  setLayer(name, enabled) {
    this.layers[name] = Boolean(enabled);
    if (name === 'voxels') this.voxelMesh.visible = this.layers.voxels;
    if (name === 'lidar') {
      this.lidarRays.visible = this.layers.lidar;
      this.lidarPoints.visible = this.layers.lidar;
    }
    if (name === 'dwaArcs') this.dwaGroup.visible = this.layers.dwaArcs;
    if (name === 'poseGraph') this.poseGraphGroup.visible = this.layers.poseGraph;
    if (name === 'driftGhost') this.ghostGroup.visible = this.layers.driftGhost;
    if (name === 'ellipse') this.ellipseLine.visible = this.layers.ellipse;
    if (name === 'mclParticles') this.mclCloud.visible = this.layers.mclParticles;
  }

  rebuildEnvironment(env, mapper) {
    this.envWidthPx = env.widthPx;
    this.envHeightPx = env.heightPx;

    while (this.envWallGroup.children.length > 0) {
      const c = this.envWallGroup.children[0];
      c.geometry?.dispose();
      this.envWallGroup.remove(c);
    }

    const wallMat = new THREE.MeshStandardMaterial({
      color: 0x253247, metalness: 0.42, roughness: 0.56
    });
    const capMat = new THREE.MeshStandardMaterial({
      color: 0x3b4d68, metalness: 0.55, roughness: 0.38
    });

    const wallH = 0.52;
    const wallT = 0.08;
    (env.walls || []).forEach((w) => {
      const a = this.simToWorld(w.x1, w.y1);
      const b = this.simToWorld(w.x2, w.y2);
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      if (len < 0.01) return;

      const mesh = new THREE.Mesh(new THREE.BoxGeometry(len + wallT, wallH, wallT), wallMat);
      mesh.position.set((a.x + b.x) * 0.5, wallH * 0.5, (a.z + b.z) * 0.5);
      mesh.rotation.y = -Math.atan2(b.z - a.z, b.x - a.x);
      mesh.castShadow = true;
      mesh.receiveShadow = true;

      const cap = new THREE.Mesh(new THREE.BoxGeometry(len + wallT, 0.022, wallT + 0.012), capMat);
      cap.position.y = wallH * 0.5 + 0.011;
      mesh.add(cap);
      this.envWallGroup.add(mesh);
    });

    if (this.mapPlane) {
      this.scene.remove(this.mapPlane);
      this.mapPlane.geometry.dispose();
      this.mapPlane.material.dispose();
      this.mapTexture?.dispose();
    }

    this.mapRgba = new Uint8ClampedArray(mapper.size * 4);
    this.mapTexture = new THREE.DataTexture(this.mapRgba, mapper.cols, mapper.rows, THREE.RGBAFormat);
    this.mapTexture.magFilter = THREE.NearestFilter;
    this.mapTexture.minFilter = THREE.LinearFilter;
    // flipY = true aligns row 0 (simY = 0) with -Z on a -PI/2 X-rotated PlaneGeometry
    this.mapTexture.flipY = true;
    this.mapTexture.needsUpdate = true;

    const planeW = (mapper.cols * mapper.resolution) / PX_PER_M;
    const planeH = (mapper.rows * mapper.resolution) / PX_PER_M;
    this.mapPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(planeW, planeH),
      new THREE.MeshBasicMaterial({
        map: this.mapTexture,
        transparent: true,
        opacity: 0.88,
        depthWrite: false
      })
    );
    this.mapPlane.rotation.x = -Math.PI / 2;
    this.mapPlane.position.y = 0.008;
    this.scene.add(this.mapPlane);

    this.syncDynamicActors(env);
    this.updateMapLayers(mapper);
  }

  syncDynamicActors(env) {
    while (this.envDynamicGroup.children.length > 0) {
      const c = this.envDynamicGroup.children[0];
      c.geometry?.dispose();
      this.envDynamicGroup.remove(c);
    }

    const matObs = new THREE.MeshStandardMaterial({ color: 0xd97706, metalness: 0.35, roughness: 0.45 });
    const matHuman = new THREE.MeshStandardMaterial({ color: 0x38bdf8, metalness: 0.2, roughness: 0.5 });

    (env.dynamicObstacles || []).forEach((ob) => {
      if (ob.active === false || !Number.isFinite(ob.x)) return;
      const wp = this.simToWorld(ob.x, ob.y);
      const m = new THREE.Mesh(new THREE.BoxGeometry(ob.w / PX_PER_M, 0.46, ob.h / PX_PER_M), matObs);
      m.position.set(wp.x, 0.23, wp.z);
      m.rotation.y = -(ob.angle || 0);
      m.castShadow = true;
      this.envDynamicGroup.add(m);
    });

    (env.dynamicHumans || []).forEach((h) => {
      if (h.active === false) return;
      const wp = this.simToWorld(h.x, h.y);
      const r = (h.radius ?? 15) / PX_PER_M;
      const m = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.85, r, 0.72, 18), matHuman);
      m.position.set(wp.x, 0.36, wp.z);
      m.castShadow = true;
      this.envDynamicGroup.add(m);
    });
  }

  updateMapLayers(mapper) {
    if (!this.mapRgba || !this.mapTexture) return;
    mapper.renderToRGBA(this.mapRgba, {
      occupancy: this.layers.occupancy,
      costmap: this.layers.costmap,
      unknownFog: this.layers.unknownFog
    });
    this.mapTexture.needsUpdate = true;

    this.voxelMesh.visible = this.layers.voxels;
    if (this.layers.voxels) {
      const centers = mapper.extractOccupiedVoxelCenters();
      const count = Math.min(this.maxVoxels, centers.length / 3);
      for (let i = 0; i < count; i++) {
        const wp = this.simToWorld(centers[i * 3], centers[i * 3 + 1]);
        this._dummy.position.set(wp.x, 0.125, wp.z);
        this._dummy.scale.set(1, 1, 1);
        this._dummy.updateMatrix();
        this.voxelMesh.setMatrixAt(i, this._dummy.matrix);
      }
      this.voxelMesh.count = count;
      this.voxelMesh.instanceMatrix.needsUpdate = true;
    }
  }

  updateRobot(kinematics, showGhost) {
    const tp = this.simToWorld(kinematics.truePose.x, kinematics.truePose.y);
    this.robotGroup.position.set(tp.x, 0, tp.z);
    this.robotGroup.rotation.y = -kinematics.truePose.theta - Math.PI / 2;

    this.chassisPitchGroup.rotation.x = -kinematics.chassisPitch;
    this.wheelLeft.rotation.x = -kinematics.wheelAngles.left;
    this.wheelRight.rotation.x = -kinematics.wheelAngles.right;
    this.lidarTurret.rotation.y = kinematics.lidarTurretAngle;

    const driftPx = kinematics.getDriftErrorPx();
    this.ghostGroup.visible = this.layers.driftGhost && Boolean(showGhost) && driftPx > 1.5;
    if (this.ghostGroup.visible) {
      const op = this.simToWorld(kinematics.odomPose.x, kinematics.odomPose.y);
      this.ghostGroup.position.set(op.x, 0, op.z);
      this.ghostGroup.rotation.y = -kinematics.odomPose.theta - Math.PI / 2;
    }
  }

  updateLidarScan(pose, scanHits) {
    const show = this.layers.lidar && Array.isArray(scanHits) && scanHits.length > 0;
    this.lidarRays.visible = show;
    this.lidarPoints.visible = show;
    if (!show) return;

    const origin = this.simToWorld(pose.x, pose.y);
    const yLaser = 0.285;
    const count = Math.min(this.maxLidarRays, scanHits.length);
    let rayVerts = 0;
    let hitPts = 0;

    for (let i = 0; i < count; i++) {
      const h = scanHits[i];
      if (!h || h.tooClose) continue;
      const worldAng = pose.theta + (h.relAngle ?? h.angle ?? 0);
      const endSimX = pose.x + h.distance * Math.cos(worldAng);
      const endSimY = pose.y + h.distance * Math.sin(worldAng);
      const endW = this.simToWorld(endSimX, endSimY);

      if (i % 2 === 0) {
        const base = rayVerts * 3;
        this.lidarLinePositions[base] = origin.x;
        this.lidarLinePositions[base + 1] = yLaser;
        this.lidarLinePositions[base + 2] = origin.z;
        this.lidarLinePositions[base + 3] = endW.x;
        this.lidarLinePositions[base + 4] = yLaser;
        this.lidarLinePositions[base + 5] = endW.z;
        rayVerts += 2;
      }

      if (h.hit) {
        const pb = hitPts * 3;
        this.lidarPtPositions[pb] = endW.x;
        this.lidarPtPositions[pb + 1] = yLaser;
        this.lidarPtPositions[pb + 2] = endW.z;
        hitPts += 1;
      }
    }

    this.lidarRays.geometry.attributes.position.needsUpdate = true;
    this.lidarRays.geometry.setDrawRange(0, rayVerts);
    this.lidarPoints.geometry.attributes.position.needsUpdate = true;
    this.lidarPoints.geometry.setDrawRange(0, hitPts);
  }

  updateEkfVisuals(ekf) {
    const showEll = this.layers.ellipse && ekf.enabled && ekf.showEllipse;
    this.ellipseLine.visible = showEll;
    if (showEll) {
      const ell = ekf.getCovarianceEllipse2Sigma();
      const wp = this.simToWorld(ell.x, ell.y);
      this.ellipseLine.position.set(wp.x, 0.03, wp.z);
      this.ellipseLine.rotation.y = -(ell.angle || 0);
      this.ellipseLine.scale.set(
        Math.max(0.03, (ell.rx || ell.a || 3) / PX_PER_M),
        1,
        Math.max(0.03, (ell.ry || ell.b || 3) / PX_PER_M)
      );
    }

    const lms = ekf.landmarks || [];
    const lmPos = new Float32Array(lms.length * 3);
    for (let i = 0; i < lms.length; i++) {
      const wp = this.simToWorld(lms[i].x, lms[i].y);
      lmPos[i * 3] = wp.x;
      lmPos[i * 3 + 1] = 0.07;
      lmPos[i * 3 + 2] = wp.z;
    }
    this.landmarkPoints.geometry.setAttribute('position', new THREE.BufferAttribute(lmPos, 3));
    this.landmarkPoints.visible = ekf.enabled && lms.length > 0;

    this.mclCloud.visible = this.layers.mclParticles;
    if (this.layers.mclParticles) {
      const ell = ekf.getCovarianceEllipse2Sigma();
      const sx = Math.max(0.025, (ell.rx || 4) / (2 * PX_PER_M));
      const sy = Math.max(0.025, (ell.ry || 4) / (2 * PX_PER_M));
      const ang = ell.angle || 0;
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      const wp = this.simToWorld(ekf.state[0], ekf.state[1]);

      for (let i = 0; i < this.mclCount; i++) {
        const u1 = ((i * 0.6180339887) % 1) + 1e-4;
        const u2 = ((i * 0.3819660113 + 0.17) % 1);
        const rad = Math.sqrt(-2 * Math.log(u1)) * 0.55;
        const a = u2 * Math.PI * 2;
        const lx = Math.cos(a) * rad * sx;
        const lz = Math.sin(a) * rad * sy;
        this.mclPositions[i * 3] = wp.x + lx * ca - lz * sa;
        this.mclPositions[i * 3 + 1] = 0.045;
        this.mclPositions[i * 3 + 2] = wp.z + lx * sa + lz * ca;
      }
      this.mclCloud.geometry.attributes.position.needsUpdate = true;
    }
  }

  updateNavVisuals(navStack) {
    const path = navStack.globalPath || [];
    if (path.length >= 2) {
      const pts = path.map((p) => {
        const w = this.simToWorld(p.x, p.y);
        return new THREE.Vector3(w.x, 0.042, w.z);
      });
      this.pathLine.geometry.dispose();
      this.pathLine.geometry = new THREE.BufferGeometry().setFromPoints(pts);
      this.pathLine.visible = true;
    } else {
      this.pathLine.visible = false;
    }

    while (this.dwaGroup.children.length > 0) {
      const c = this.dwaGroup.children[0];
      c.geometry?.dispose();
      c.material?.dispose();
      this.dwaGroup.remove(c);
    }

    if (this.layers.dwaArcs && navStack.lastRollouts && navStack.lastRollouts.length > 0) {
      const step = Math.max(1, Math.floor(navStack.lastRollouts.length / 18));
      for (let i = 0; i < navStack.lastRollouts.length; i++) {
        const arc = navStack.lastRollouts[i];
        if (!arc.best && i % step !== 0) continue;
        if (!arc.points || arc.points.length < 2) continue;
        const pts = arc.points.map((p) => {
          const w = this.simToWorld(p.x, p.y);
          return new THREE.Vector3(w.x, arc.best ? 0.055 : 0.036, w.z);
        });
        const color = arc.best ? 0x10b981 : (arc.valid ? 0x38bdf8 : 0xef4444);
        const opacity = arc.best ? 0.95 : (arc.valid ? 0.25 : 0.14);
        const line = new THREE.Line(
          new THREE.BufferGeometry().setFromPoints(pts),
          new THREE.LineBasicMaterial({ color, transparent: true, opacity })
        );
        this.dwaGroup.add(line);
      }
    }

    const fr = navStack.frontiers || [];
    const frPos = new Float32Array(fr.length * 3);
    for (let i = 0; i < fr.length; i++) {
      const w = this.simToWorld(fr[i].x, fr[i].y);
      frPos[i * 3] = w.x;
      frPos[i * 3 + 1] = 0.06;
      frPos[i * 3 + 2] = w.z;
    }
    this.frontierPoints.geometry.setAttribute('position', new THREE.BufferAttribute(frPos, 3));
    this.frontierPoints.visible = navStack.exploring && fr.length > 0;

    if (navStack.goal && !navStack.exploring) {
      this.setGoalMarker(navStack.goal);
    } else if (!this._dragState || this._dragState.tool !== 'goal') {
      this.goalMarker.visible = false;
    }
  }

  setGoalMarker(goal) {
    if (!goal) {
      this.goalMarker.visible = false;
      return;
    }
    const wp = this.simToWorld(goal.x, goal.y);
    this.goalMarker.position.set(wp.x, 0, wp.z);
    this.goalMarker.rotation.y = -(goal.theta ?? 0);
    this.goalMarker.visible = true;
  }

  updatePoseGraph(loopClosure) {
    this.poseGraphGroup.visible = this.layers.poseGraph;
    if (!this.layers.poseGraph || !loopClosure) return;

    const { nodes, odomSegments, loopSegments } = loopClosure.getPoseGraphRenderData();

    const nodeArr = new Float32Array(nodes.length * 3);
    for (let i = 0; i < nodes.length; i++) {
      const w = this.simToWorld(nodes[i].x, nodes[i].y);
      nodeArr[i * 3] = w.x;
      nodeArr[i * 3 + 1] = 0.11;
      nodeArr[i * 3 + 2] = w.z;
    }
    this.keyframeDots.geometry.setAttribute('position', new THREE.BufferAttribute(nodeArr, 3));

    const odomArr = new Float32Array(odomSegments.length * 6);
    for (let i = 0; i < odomSegments.length; i++) {
      const a = this.simToWorld(odomSegments[i].from.x, odomSegments[i].from.y);
      const b = this.simToWorld(odomSegments[i].to.x, odomSegments[i].to.y);
      odomArr[i * 6] = a.x; odomArr[i * 6 + 1] = 0.10; odomArr[i * 6 + 2] = a.z;
      odomArr[i * 6 + 3] = b.x; odomArr[i * 6 + 4] = 0.10; odomArr[i * 6 + 5] = b.z;
    }
    this.odomGraphLine.geometry.setAttribute('position', new THREE.BufferAttribute(odomArr, 3));

    const loopArr = new Float32Array(loopSegments.length * 6);
    for (let i = 0; i < loopSegments.length; i++) {
      const a = this.simToWorld(loopSegments[i].from.x, loopSegments[i].from.y);
      const b = this.simToWorld(loopSegments[i].to.x, loopSegments[i].to.y);
      loopArr[i * 6] = a.x; loopArr[i * 6 + 1] = 0.16; loopArr[i * 6 + 2] = a.z;
      loopArr[i * 6 + 3] = b.x; loopArr[i * 6 + 4] = 0.16; loopArr[i * 6 + 5] = b.z;
    }
    this.loopGraphLine.geometry.setAttribute('position', new THREE.BufferAttribute(loopArr, 3));
  }

  render(kinematics) {
    const wp = this.simToWorld(kinematics.truePose.x, kinematics.truePose.y);
    const th = kinematics.truePose.theta;

    if (this.cameraMode === 'follow') {
      const desiredTarget = new THREE.Vector3(wp.x, 0.22, wp.z);
      const backX = -Math.cos(th) * 2.4;
      const backZ = -Math.sin(th) * 2.4;
      const desiredPos = new THREE.Vector3(wp.x + backX, 2.35, wp.z + backZ);
      this.camera.position.lerp(desiredPos, 0.08);
      this.controls.target.lerp(desiredTarget, 0.12);
    } else if (this.cameraMode === 'firstPerson') {
      const eyeX = wp.x + Math.cos(th) * 0.16;
      const eyeZ = wp.z + Math.sin(th) * 0.16;
      this.camera.position.set(eyeX, 0.34, eyeZ);
      this.controls.target.set(wp.x + Math.cos(th) * 2.5, 0.24, wp.z + Math.sin(th) * 2.5);
    }

    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }

  setScrubPreview(frame) {
    if (!frame) {
      this.scrubGroup.visible = false;
      return;
    }
    const wTrue = this.simToWorld(frame.truePx.x, frame.truePx.y);
    const wOdom = this.simToWorld(frame.odomPx.x, frame.odomPx.y);
    const wEkf  = this.simToWorld(frame.ekfPx.x, frame.ekfPx.y);

    this._scrubTrue.position.set(wTrue.x, 0.06, wTrue.z);
    this._scrubOdom.position.set(wOdom.x, 0.062, wOdom.z);
    this._scrubEkf.position.set(wEkf.x, 0.065, wEkf.z);

    const linkPts = new Float32Array([
      wTrue.x, 0.065, wTrue.z,  wOdom.x, 0.065, wOdom.z,
      wTrue.x, 0.068, wTrue.z,  wEkf.x,  0.068, wEkf.z
    ]);
    this._scrubLinkLine.geometry.setAttribute('position', new THREE.BufferAttribute(linkPts, 3));
    this.scrubGroup.visible = true;
  }

  resize() {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  dispose() {
    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this._onPointerDown);
    window.removeEventListener('pointermove', this._onPointerMove);
    window.removeEventListener('pointerup', this._onPointerUp);
    this._resizeObserver.disconnect();
    this.controls.dispose();
    this.renderer.dispose();
  }
}
