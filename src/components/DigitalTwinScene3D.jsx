import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { AlertTriangle, Box } from 'lucide-react';

/**
 * Deterministic spatial coordinates (in scene meters, center = 0,0) for the 6 logical store zones.
 * Store footprint spans roughly X: [-14, 14] (28m width) by Z: [-10, 10] (20m depth).
 */
const ZONE_LAYOUT = {
  Z01: { x: -8.2, z: -2.2, w: 8.4, d: 8.6, color: '#2563EB', kind: 'mens_display' },
  Z02: { x: 8.2, z: -2.2, w: 8.4, d: 8.6, color: '#3B82F6', kind: 'womens_display' },
  Z03: { x: -9.5, z: -8.2, w: 6.2, d: 3.4, color: '#0D9488', kind: 'fitting' },
  Z04: { x: 9.5, z: -8.2, w: 6.2, d: 3.4, color: '#0EA5E9', kind: 'fitting' },
  Z05: { x: 0, z: -1.5, w: 6.0, d: 7.2, color: '#1D4ED8', kind: 'premium' },
  Z06: { x: 0, z: 6.8, w: 10.0, d: 4.2, color: '#16A34A', kind: 'billing' },
};

const CAMERA_PRESETS = {
  overview: { pos: [20.5, 16.5, 21.5], target: [0, 0.8, 0] },
  top: { pos: [0.01, 32.5, 0.4], target: [0, 0, -0.3] },
  display: { pos: [0, 10.5, 13.5], target: [0, 1.0, -1.8] },
  fitting: { pos: [0, 10.5, -1.0], target: [0, 1.2, -8.2] },
  billing: { pos: [9, 7.5, 14.5], target: [0, 1.0, 6.8] },
};

const OUTCOME_HEX = {
  SOLD: '#16A34A',
  TRIED: '#2563EB',
  RETURNED: '#F59E0B',
  UNCLASSIFIED: '#64748B',
};

const GARMENT_HEX_BY_COLOR = {
  obsidian: '#1E293B',
  midnight: '#0F172A',
  noir: '#171717',
  ivory: '#F8FAFC',
  cream: '#FEF3C7',
  champagne: '#FDE68A',
  navy: '#1E3A8A',
  cobalt: '#2563EB',
  emerald: '#059669',
  sage: '#6EE7B7',
  olive: '#4D7C0F',
  aubergine: '#581C87',
  plum: '#7E22CE',
  rose: '#FB7185',
  burgundy: '#881337',
  ruby: '#DC2626',
  charcoal: '#475569',
  camel: '#D97706',
};

function resolveGarmentColor(colorStr = '') {
  const lower = String(colorStr).toLowerCase();
  for (const [k, hex] of Object.entries(GARMENT_HEX_BY_COLOR)) {
    if (lower.includes(k)) return hex;
  }
  return '#60A5FA';
}

function getZonePos(zone, idx) {
  const code = String(zone?.code || '').toUpperCase();
  if (ZONE_LAYOUT[code]) return ZONE_LAYOUT[code];
  const col = idx % 3;
  const row = Math.floor(idx / 3);
  return { x: (col - 1) * 8.2, z: -2 + row * 7.0, w: 6.6, d: 5.2, color: '#3B82F6', kind: 'generic' };
}

function makeTextSprite(title, subtitle = '', accent = '#2563EB') {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 148;
  const ctx = canvas.getContext('2d');

  // Rounded dark-navy/white architectural badge
  ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
  ctx.strokeStyle = accent;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(12, 12, 488, 124, 20);
  ctx.fill();
  ctx.stroke();

  // Accent bar
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.roundRect(24, 28, 10, 92, 5);
  ctx.fill();

  ctx.fillStyle = '#172033';
  ctx.font = '700 32px Inter, Segoe UI, sans-serif';
  ctx.fillText(String(title).slice(0, 26), 50, 68);

  if (subtitle) {
    ctx.fillStyle = '#475569';
    ctx.font = '600 24px Inter, Segoe UI, sans-serif';
    ctx.fillText(String(subtitle).slice(0, 34), 50, 108);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  const mat = new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(4.6, 1.32, 1);
  return sprite;
}

function getHeatColor(ratio) {
  if (ratio >= 0.75) return '#1D4ED8';
  if (ratio >= 0.45) return '#2563EB';
  if (ratio >= 0.2) return '#60A5FA';
  return '#DBEAFE';
}

function getReaderStatusHex(status) {
  const s = String(status || '').toLowerCase();
  if (s === 'online') return '#16A34A';
  if (s === 'simulated') return '#2563EB';
  if (s === 'warning') return '#F59E0B';
  return '#EF4444';
}

function buildGarmentRack(group, x, z, angleY, colors = ['#2563EB', '#1E293B', '#E2E8F0', '#0D9488']) {
  const frameMat = new THREE.MeshStandardMaterial({ color: '#334155', metalness: 0.7, roughness: 0.3 });
  const woodMat = new THREE.MeshStandardMaterial({ color: '#CBD5E1', roughness: 0.6 });
  const rack = new THREE.Group();
  rack.position.set(x, 0, z);
  rack.rotation.y = angleY;

  // Base plinth
  const base = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.08, 0.72), woodMat);
  base.position.y = 0.04;
  base.receiveShadow = true;
  rack.add(base);

  // Uprights & top rail
  for (const px of [-1.02, 1.02]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.55, 8), frameMat);
    post.position.set(px, 0.8, 0);
    post.castShadow = true;
    rack.add(post);
  }
  const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 2.12, 8), frameMat);
  rail.rotation.z = Math.PI / 2;
  rail.position.y = 1.56;
  rack.add(rail);

  // Hanging garments
  const count = 6;
  for (let i = 0; i < count; i += 1) {
    const gx = -0.8 + i * 0.32;
    const gMat = new THREE.MeshStandardMaterial({
      color: colors[i % colors.length],
      roughness: 0.65,
      metalness: 0.05,
    });
    const garment = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.86, 0.42), gMat);
    garment.position.set(gx, 1.06, 0);
    garment.castShadow = true;
    rack.add(garment);
  }

  group.add(rack);
}

function buildDisplayTable(group, x, z, radius = 0.95) {
  const table = new THREE.Group();
  table.position.set(x, 0, z);
  const topMat = new THREE.MeshStandardMaterial({ color: '#FFFFFF', roughness: 0.35, metalness: 0.1 });
  const legMat = new THREE.MeshStandardMaterial({ color: '#64748B', metalness: 0.65, roughness: 0.3 });

  const top = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius * 0.96, 0.12, 24), topMat);
  top.position.y = 0.82;
  top.castShadow = true;
  top.receiveShadow = true;
  table.add(top);

  const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.42, 0.78, 16), legMat);
  ped.position.y = 0.39;
  ped.castShadow = true;
  table.add(ped);

  // Folded garment stacks
  const stackColors = ['#1E3A8A', '#F8FAFC', '#60A5FA'];
  stackColors.forEach((c, idx) => {
    const stack = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.18, 0.34),
      new THREE.MeshStandardMaterial({ color: c, roughness: 0.7 })
    );
    const angle = (idx / stackColors.length) * Math.PI * 2;
    stack.position.set(Math.cos(angle) * 0.36, 0.97, Math.sin(angle) * 0.36);
    stack.castShadow = true;
    table.add(stack);
  });

  group.add(table);
}

function buildFittingSuites(group, x, z, stalls = 3, accent = '#0D9488') {
  const suite = new THREE.Group();
  suite.position.set(x, 0, z);
  const wallMat = new THREE.MeshStandardMaterial({ color: '#F8FAFC', roughness: 0.5 });
  const trimMat = new THREE.MeshStandardMaterial({ color: '#334155', metalness: 0.4, roughness: 0.4 });
  const mirrorMat = new THREE.MeshStandardMaterial({ color: '#DBEAFE', metalness: 0.85, roughness: 0.15 });
  const headerMat = new THREE.MeshStandardMaterial({ color: accent, emissive: accent, emissiveIntensity: 0.25 });

  const totalW = stalls * 1.9;
  const backWall = new THREE.Mesh(new THREE.BoxGeometry(totalW, 2.35, 0.14), wallMat);
  backWall.position.set(0, 1.18, -1.25);
  backWall.castShadow = true;
  suite.add(backWall);

  // Top fascia bar
  const fascia = new THREE.Mesh(new THREE.BoxGeometry(totalW + 0.12, 0.22, 0.22), headerMat);
  fascia.position.set(0, 2.42, 1.15);
  suite.add(fascia);

  for (let i = 0; i <= stalls; i += 1) {
    const px = -totalW / 2 + i * 1.9;
    const div = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.35, 2.45), wallMat);
    div.position.set(px, 1.18, 0);
    div.castShadow = true;
    suite.add(div);

    if (i < stalls) {
      const cx = px + 0.95;
      // Bench
      const bench = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.44, 0.45), trimMat);
      bench.position.set(cx - 0.35, 0.22, -0.78);
      suite.add(bench);
      // Mirror on side wall
      const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.45, 0.9), mirrorMat);
      mirror.position.set(px + 0.09, 1.2, -0.2);
      suite.add(mirror);
      // Portal frame post
      const portal = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.1, 0.12), trimMat);
      portal.position.set(cx, 2.25, 1.15);
      suite.add(portal);
    }
  }
  group.add(suite);
}

function buildCheckoutCounter(group, x, z) {
  const counterGroup = new THREE.Group();
  counterGroup.position.set(x, 0, z);
  const bodyMat = new THREE.MeshStandardMaterial({ color: '#1E293B', roughness: 0.4, metalness: 0.2 });
  const topMat = new THREE.MeshStandardMaterial({ color: '#FFFFFF', roughness: 0.25, metalness: 0.1 });
  const accentMat = new THREE.MeshStandardMaterial({ color: '#16A34A', emissive: '#16A34A', emissiveIntensity: 0.35 });
  const screenMat = new THREE.MeshStandardMaterial({ color: '#0F172A', emissive: '#2563EB', emissiveIntensity: 0.35 });

  // Main counter & side returns
  const main = new THREE.Mesh(new THREE.BoxGeometry(6.8, 1.0, 1.1), bodyMat);
  main.position.y = 0.5;
  main.castShadow = true;
  counterGroup.add(main);

  const counterTop = new THREE.Mesh(new THREE.BoxGeometry(7.0, 0.1, 1.25), topMat);
  counterTop.position.y = 1.05;
  counterTop.castShadow = true;
  counterGroup.add(counterTop);

  // Subtle emerald billing strip
  const strip = new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.08, 0.06), accentMat);
  strip.position.set(0, 0.88, 0.56);
  counterGroup.add(strip);

  // Two POS Terminals
  for (const tx of [-1.7, 1.7]) {
    const stand = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.32, 0.14), bodyMat);
    stand.position.set(tx, 1.24, 0);
    counterGroup.add(stand);
    const monitor = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.44, 0.06), screenMat);
    monitor.position.set(tx, 1.48, 0.02);
    monitor.rotation.x = -0.2;
    counterGroup.add(monitor);
  }

  group.add(counterGroup);
}

function buildPremiumPodium(group, x, z) {
  const podium = new THREE.Group();
  podium.position.set(x, 0, z);
  const marbleMat = new THREE.MeshStandardMaterial({ color: '#F8FAFC', roughness: 0.25, metalness: 0.1 });
  const brassMat = new THREE.MeshStandardMaterial({ color: '#2563EB', metalness: 0.65, roughness: 0.25 });

  const tier1 = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.25, 0.22, 8), marbleMat);
  tier1.position.y = 0.11;
  tier1.receiveShadow = true;
  podium.add(tier1);

  const ring = new THREE.Mesh(new THREE.TorusGeometry(2.05, 0.04, 8, 24), brassMat);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.24;
  podium.add(ring);

  // Two boutique display busts/mannequins
  for (const [mx, mz, col] of [[-0.85, -0.3, '#581C87'], [0.85, 0.35, '#1D4ED8']]) {
    const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.18, 0.72, 12), brassMat);
    stand.position.set(mx, 0.58, mz);
    podium.add(stand);
    const torso = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.28, 0.85, 12),
      new THREE.MeshStandardMaterial({ color: col, roughness: 0.5 })
    );
    torso.position.set(mx, 1.32, mz);
    torso.castShadow = true;
    podium.add(torso);
  }

  group.add(podium);
}

export default function DigitalTwinScene3D({
  data,
  selectedEntity,
  onSelectEntity,
  cameraPreset = 'overview',
  layers = { cones: true, arcs: true, tags: true, heatFloor: true, autoRotate: false },
}) {
  const mountRef = useRef(null);
  const sceneControllerRef = useRef(null);
  const [webglError, setWebglError] = useState(false);

  // Move camera smoothly when preset or focus target changes
  useEffect(() => {
    const ctrl = sceneControllerRef.current;
    if (!ctrl || !cameraPreset) return;
    const preset = typeof cameraPreset === 'object' ? cameraPreset : CAMERA_PRESETS[cameraPreset];
    if (!preset) return;
    ctrl.animateCamera(preset.pos, preset.target);
  }, [cameraPreset]);

  // Update layer toggles dynamically without full scene rebuild
  useEffect(() => {
    const ctrl = sceneControllerRef.current;
    if (!ctrl) return;
    if (ctrl.coneGroup) ctrl.coneGroup.visible = Boolean(layers.cones);
    if (ctrl.arcGroup) ctrl.arcGroup.visible = Boolean(layers.arcs);
    if (ctrl.tagGroup) ctrl.tagGroup.visible = Boolean(layers.tags);
    if (ctrl.heatFloorGroup) ctrl.heatFloorGroup.visible = Boolean(layers.heatFloor);
    if (ctrl.controls) ctrl.controls.autoRotate = Boolean(layers.autoRotate);
  }, [layers]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container || !data) return undefined;

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    } catch {
      setWebglError(true);
      return undefined;
    }
    setWebglError(false);

    const width = Math.max(320, container.clientWidth);
    const height = Math.max(360, container.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#F8FAFC');
    scene.fog = new THREE.Fog('#F8FAFC', 36, 72);

    const camera = new THREE.PerspectiveCamera(44, width / height, 0.2, 140);
    camera.position.set(...CAMERA_PRESETS.overview.pos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.maxPolarAngle = Math.PI / 2 - 0.06;
    controls.minDistance = 7;
    controls.maxDistance = 42;
    controls.autoRotate = Boolean(layers.autoRotate);
    controls.autoRotateSpeed = 0.7;
    controls.target.set(...CAMERA_PRESETS.overview.target);

    // Architectural studio daylight lighting
    const hemiLight = new THREE.HemisphereLight('#FFFFFF', '#CBD5E1', 0.95);
    scene.add(hemiLight);

    const dirLight = new THREE.DirectionalLight('#FFFFFF', 1.15);
    dirLight.position.set(16, 26, 18);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.set(1024, 1024);
    dirLight.shadow.camera.near = 2;
    dirLight.shadow.camera.far = 70;
    dirLight.shadow.camera.left = -20;
    dirLight.shadow.camera.right = 20;
    dirLight.shadow.camera.top = 18;
    dirLight.shadow.camera.bottom = -18;
    scene.add(dirLight);

    // Architectural store slab & perimeter envelope
    const storeShell = new THREE.Group();
    const floorMat = new THREE.MeshStandardMaterial({ color: '#F1F5F9', roughness: 0.78, metalness: 0.05 });
    const slab = new THREE.Mesh(new THREE.BoxGeometry(30, 0.24, 22), floorMat);
    slab.position.y = -0.12;
    slab.receiveShadow = true;
    storeShell.add(slab);

    const grid = new THREE.GridHelper(30, 30, '#CBD5E1', '#E2E8F0');
    grid.position.y = 0.01;
    storeShell.add(grid);

    // Perimeter low architectural walls + rear wall + storefront glass facade
    const wallMat = new THREE.MeshStandardMaterial({ color: '#FFFFFF', roughness: 0.65 });
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(30, 4.4, 0.24), wallMat);
    backWall.position.set(0, 2.2, -10.88);
    backWall.receiveShadow = true;
    storeShell.add(backWall);

    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.24, 3.6, 21.8), wallMat);
    leftWall.position.set(-14.88, 1.8, 0);
    storeShell.add(leftWall);

    const rightWall = new THREE.Mesh(new THREE.BoxGeometry(0.24, 3.6, 21.8), wallMat);
    rightWall.position.set(14.88, 1.8, 0);
    storeShell.add(rightWall);

    // Front glass storefront walls with open central entrance
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: '#DBEAFE',
      transparent: true,
      opacity: 0.34,
      roughness: 0.1,
      metalness: 0.1,
    });
    const mullionMat = new THREE.MeshStandardMaterial({ color: '#1E293B', metalness: 0.7, roughness: 0.3 });
    for (const side of [-1, 1]) {
      const glassPane = new THREE.Mesh(new THREE.BoxGeometry(10.6, 3.4, 0.08), glassMat);
      glassPane.position.set(side * 9.5, 1.7, 10.85);
      storeShell.add(glassPane);
    }
    // Storefront entrance sign beam
    const signBeam = new THREE.Mesh(new THREE.BoxGeometry(9.2, 0.42, 0.25), mullionMat);
    signBeam.position.set(0, 3.45, 10.85);
    storeShell.add(signBeam);
    const brandBanner = makeTextSprite(data.store?.name || 'RetailPulse Store', `${data.store?.code || ''} · 3D Digital Twin`, '#2563EB');
    brandBanner.position.set(-10.2, 4.15, 10.85);
    brandBanner.scale.set(5.2, 1.45, 1);
    storeShell.add(brandBanner);

    // Overhead ceiling trusses for RFID readers
    const trussMat = new THREE.MeshStandardMaterial({ color: '#94A3B8', metalness: 0.75, roughness: 0.25 });
    for (const tz of [-6.5, 0, 6.2]) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(28.5, 0.14, 0.16), trussMat);
      beam.position.set(0, 4.75, tz);
      storeShell.add(beam);
    }
    scene.add(storeShell);

    const interactiveObjects = [];
    const zoneGroup = new THREE.Group();
    const heatFloorGroup = new THREE.Group();
    const fixtureGroup = new THREE.Group();
    const coneGroup = new THREE.Group();
    const readerGroup = new THREE.Group();
    const tagGroup = new THREE.Group();
    const arcGroup = new THREE.Group();

    const zoneCenters = new Map();
    const zones = data.zones || [];

    // Build Logical Zones + Fixtures
    zones.forEach((z, idx) => {
      const spec = getZonePos(z, idx);
      zoneCenters.set(String(z.code).toUpperCase(), spec);

      const isSel = selectedEntity?.type === 'zone' && selectedEntity.data?.id === z.id;
      const heatHex = getHeatColor(z.intensityRatio || 0);

      // Heat floor pad
      const padGeo = new THREE.BoxGeometry(spec.w, 0.05, spec.d);
      const padMat = new THREE.MeshStandardMaterial({
        color: heatHex,
        transparent: true,
        opacity: isSel ? 0.88 : 0.62,
        roughness: 0.45,
      });
      const pad = new THREE.Mesh(padGeo, padMat);
      pad.position.set(spec.x, 0.03, spec.z);
      pad.receiveShadow = true;
      pad.userData = { entityType: 'zone', data: z, focusPos: [spec.x + 7, 9, spec.z + 8], focusTarget: [spec.x, 0.8, spec.z] };
      heatFloorGroup.add(pad);
      interactiveObjects.push(pad);

      // Clean architectural outline border
      const edges = new THREE.EdgesGeometry(new THREE.BoxGeometry(spec.w, 0.06, spec.d));
      const line = new THREE.LineSegments(
        edges,
        new THREE.LineBasicMaterial({ color: isSel ? '#1D4ED8' : '#64748B' })
      );
      line.position.set(spec.x, 0.035, spec.z);
      zoneGroup.add(line);

      // Zone overhead sprite label
      const labelSprite = makeTextSprite(
        `${z.code} · ${z.name}`,
        `${z.sessions} sessions · ${z.avg_duration_sec}s avg`,
        isSel ? '#1D4ED8' : '#2563EB'
      );
      labelSprite.position.set(spec.x, 3.05, spec.z);
      zoneGroup.add(labelSprite);

      // Place realistic fixtures by zone type
      if (spec.kind === 'mens_display') {
        buildGarmentRack(fixtureGroup, spec.x - 1.9, spec.z - 1.7, 0, ['#1E3A8A', '#334155', '#F8FAFC', '#475569']);
        buildGarmentRack(fixtureGroup, spec.x + 1.9, spec.z - 1.7, 0, ['#0F172A', '#1D4ED8', '#CBD5E1']);
        buildGarmentRack(fixtureGroup, spec.x - 1.9, spec.z + 1.8, Math.PI / 2, ['#334155', '#64748B', '#1E40AF']);
        buildDisplayTable(fixtureGroup, spec.x + 1.5, spec.z + 1.7, 0.95);
      } else if (spec.kind === 'womens_display') {
        buildGarmentRack(fixtureGroup, spec.x - 1.9, spec.z - 1.7, 0, ['#FB7185', '#FDE68A', '#7E22CE', '#F8FAFC']);
        buildGarmentRack(fixtureGroup, spec.x + 1.9, spec.z - 1.7, 0, ['#2563EB', '#059669', '#881337']);
        buildGarmentRack(fixtureGroup, spec.x + 1.9, spec.z + 1.8, Math.PI / 2, ['#F472B6', '#F8FAFC', '#60A5FA']);
        buildDisplayTable(fixtureGroup, spec.x - 1.5, spec.z + 1.7, 0.95);
      } else if (spec.kind === 'fitting') {
        buildFittingSuites(fixtureGroup, spec.x, spec.z, z.code === 'Z04' ? 3 : 2, spec.color);
      } else if (spec.kind === 'premium') {
        buildPremiumPodium(fixtureGroup, spec.x, spec.z);
        buildGarmentRack(fixtureGroup, spec.x, spec.z - 2.6, 0, ['#581C87', '#1E293B', '#FDE68A']);
      } else if (spec.kind === 'billing') {
        buildCheckoutCounter(fixtureGroup, spec.x, spec.z);
      } else {
        buildGarmentRack(fixtureGroup, spec.x, spec.z, 0);
      }
    });

    scene.add(heatFloorGroup);
    scene.add(zoneGroup);
    scene.add(fixtureGroup);

    // Build Overhead Virtual RFID Readers & Coverage Cones (supporting many-to-many zones)
    const readers = data.readers || [];
    readers.forEach((reader, rIdx) => {
      const assignedCodes = String(reader.assigned_zone_codes || '')
        .split(',')
        .map((s) => s.trim().toUpperCase())
        .filter((c) => zoneCenters.has(c));

      let rx = -6 + rIdx * 4;
      let rz = -3;
      if (assignedCodes.length > 0) {
        const coords = assignedCodes.map((c) => zoneCenters.get(c));
        rx = coords.reduce((a, b) => a + b.x, 0) / coords.length;
        rz = coords.reduce((a, b) => a + b.z, 0) / coords.length;
      }

      const statusColor = getReaderStatusHex(reader.status);
      const isOffline = reader.status === 'offline' || reader.status === 'disconnected';
      const isSel = selectedEntity?.type === 'reader' && selectedEntity.data?.id === reader.id;

      // Overhead RFID Reader Hardware Chassis
      const chassis = new THREE.Mesh(
        new THREE.BoxGeometry(0.95, 0.22, 0.95),
        new THREE.MeshStandardMaterial({
          color: isSel ? '#1D4ED8' : '#1E293B',
          emissive: statusColor,
          emissiveIntensity: isOffline ? 0.15 : 0.45,
          metalness: 0.6,
          roughness: 0.3,
        })
      );
      chassis.position.set(rx, 4.62, rz);
      chassis.castShadow = true;
      chassis.userData = {
        entityType: 'reader',
        data: reader,
        focusPos: [rx + 6, 8.5, rz + 7],
        focusTarget: [rx, 2.2, rz],
      };
      readerGroup.add(chassis);
      interactiveObjects.push(chassis);

      // Status LED halo ring
      const ledRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.56, 0.04, 8, 24),
        new THREE.MeshBasicMaterial({ color: statusColor })
      );
      ledRing.rotation.x = Math.PI / 2;
      ledRing.position.set(rx, 4.52, rz);
      readerGroup.add(ledRing);

      const readerLabel = makeTextSprite(
        reader.reader_code,
        `${String(reader.status || '').toUpperCase()} · ${assignedCodes.join(', ') || 'No zone'}`,
        statusColor
      );
      readerLabel.scale.set(3.2, 0.96, 1);
      readerLabel.position.set(rx, 5.42, rz);
      readerGroup.add(readerLabel);

      // Coverage beams from reader chassis down to each assigned zone (visualizes many-to-many coverage!)
      if (!isOffline) {
        const targets = assignedCodes.length > 0 ? assignedCodes.map((c) => zoneCenters.get(c)) : [{ x: rx, z: rz, w: 4, d: 4 }];
        targets.forEach((t) => {
          const dx = t.x - rx;
          const dz = t.z - rz;
          const dy = -4.55;
          const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
          const coneMat = new THREE.MeshBasicMaterial({
            color: statusColor,
            transparent: true,
            opacity: isSel ? 0.22 : 0.09,
            side: THREE.DoubleSide,
            depthWrite: false,
          });
          const beamGroup = new THREE.Group();
          beamGroup.position.set(rx, 4.55, rz);
          const coneGeo = new THREE.CylinderGeometry(0.28, Math.min(t.w, t.d) * 0.42, len, 20, 1, true);
          const cone = new THREE.Mesh(coneGeo, coneMat);
          cone.position.y = -len / 2;
          const dirVec = new THREE.Vector3(dx, dy, dz).normalize();
          const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), dirVec);
          beamGroup.quaternion.copy(quat);
          beamGroup.add(cone);
          coneGroup.add(beamGroup);
        });
      }
    });

    scene.add(coneGroup);
    scene.add(readerGroup);

    // Build Live Garment Tag Beacons positioned within their detected zone
    const animatedTags = [];
    const zoneTagSlot = new Map();
    (data.garmentNodes || []).forEach((g) => {
      const zCode = String(g.zone_code || '').toUpperCase();
      const center = zoneCenters.get(zCode) || { x: 0, z: 0, w: 6, d: 6 };
      const slot = zoneTagSlot.get(zCode) || 0;
      zoneTagSlot.set(zCode, slot + 1);

      const angle = slot * 2.39996; // Golden-angle spiral inside zone footprint
      const rad = Math.min(Math.min(center.w, center.d) * 0.34, 0.6 + Math.sqrt(slot) * 0.72);
      const gx = center.x + Math.cos(angle) * rad;
      const gz = center.z + Math.sin(angle) * rad;
      const baseY = center.kind === 'fitting' || center.kind === 'billing' ? 1.85 : 1.75;

      const outcomeColor = OUTCOME_HEX[g.outcome] || OUTCOME_HEX.UNCLASSIFIED;
      const garmentHex = resolveGarmentColor(g.color);
      const isSel = selectedEntity?.type === 'garment' && selectedEntity.data?.session_id === g.session_id;

      // Miniature garment marker + outcome beacon diamond
      const body = new THREE.Mesh(
        new THREE.SphereGeometry(isSel ? 0.24 : 0.17, 14, 14),
        new THREE.MeshStandardMaterial({
          color: outcomeColor,
          emissive: outcomeColor,
          emissiveIntensity: isSel ? 0.75 : 0.35,
          roughness: 0.25,
        })
      );
      body.position.set(gx, baseY, gz);
      body.userData = {
        entityType: 'garment',
        data: g,
        focusPos: [gx + 4.5, 5.2, gz + 5.0],
        focusTarget: [gx, 1.3, gz],
      };
      tagGroup.add(body);
      interactiveObjects.push(body);

      // Tiny garment-color base dot connecting tag to fixture below
      const drop = new THREE.Mesh(
        new THREE.CylinderGeometry(0.03, 0.03, 0.45, 6),
        new THREE.MeshStandardMaterial({ color: garmentHex, roughness: 0.5 })
      );
      drop.position.set(gx, baseY - 0.35, gz);
      tagGroup.add(drop);

      animatedTags.push({ mesh: body, baseY, phase: slot * 0.65 });
    });
    scene.add(tagGroup);

    // Build Inferred Movement Flow Arcs between Zones
    const animatedPulses = [];
    (data.movementArcs || []).forEach((arc, idx) => {
      const from = zoneCenters.get(String(arc.from_code).toUpperCase());
      const to = zoneCenters.get(String(arc.to_code).toUpperCase());
      if (!from || !to) return;

      const start = new THREE.Vector3(from.x, 0.45, from.z);
      const end = new THREE.Vector3(to.x, 0.45, to.z);
      const mid = start.clone().lerp(end, 0.5);
      mid.y = 2.6 + (idx % 4) * 0.42;

      const curve = new THREE.QuadraticBezierCurve3(start, mid, end);
      const tube = new THREE.Mesh(
        new THREE.TubeGeometry(curve, 24, idx < 3 ? 0.055 : 0.035, 8, false),
        new THREE.MeshBasicMaterial({ color: '#2563EB', transparent: true, opacity: 0.42 })
      );
      arcGroup.add(tube);

      const pulse = new THREE.Mesh(
        new THREE.SphereGeometry(0.11, 10, 10),
        new THREE.MeshBasicMaterial({ color: '#0D9488' })
      );
      arcGroup.add(pulse);
      animatedPulses.push({ curve, mesh: pulse, offset: (idx * 0.17) % 1, speed: 0.28 + Math.min(0.35, arc.transition_count / 300) });
    });
    scene.add(arcGroup);

    // Initial visibility state
    coneGroup.visible = Boolean(layers.cones);
    arcGroup.visible = Boolean(layers.arcs);
    tagGroup.visible = Boolean(layers.tags);
    heatFloorGroup.visible = Boolean(layers.heatFloor);

    // Smooth camera animation state
    let camAnim = null;
    sceneControllerRef.current = {
      coneGroup,
      arcGroup,
      tagGroup,
      heatFloorGroup,
      controls,
      animateCamera(pos, target) {
        camAnim = {
          startPos: camera.position.clone(),
          endPos: new THREE.Vector3(...pos),
          startTarget: controls.target.clone(),
          endTarget: new THREE.Vector3(...target),
          progress: 0,
        };
      },
    };

    // Raycaster for 3D selection (Zone, Reader, Garment Tag)
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let pointerDownXY = { x: 0, y: 0 };

    const onPointerDown = (e) => {
      pointerDownXY = { x: e.clientX, y: e.clientY };
    };

    const onPointerMove = (e) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(interactiveObjects, false);
      renderer.domElement.style.cursor = hits.length > 0 ? 'pointer' : 'grab';
    };

    const onPointerUp = (e) => {
      const dist = Math.hypot(e.clientX - pointerDownXY.x, e.clientY - pointerDownXY.y);
      if (dist > 6) return; // Ignore orbit drag
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(interactiveObjects, false);
      if (hits.length > 0) {
        const hit = hits[0].object;
        const { entityType, data: entityData, focusPos, focusTarget } = hit.userData || {};
        if (entityType && onSelectEntity) {
          onSelectEntity({ type: entityType, data: entityData });
        }
        if (focusPos && focusTarget) {
          sceneControllerRef.current?.animateCamera(focusPos, focusTarget);
        }
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    // Responsive ResizeObserver
    const resizeObserver = new ResizeObserver(() => {
      if (!container) return;
      const w = Math.max(300, container.clientWidth);
      const h = Math.max(340, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObserver.observe(container);

    // Animation loop
    let rafId;
    const clock = new THREE.Clock();
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const t = clock.getElapsedTime();

      if (camAnim) {
        camAnim.progress = Math.min(1, camAnim.progress + 0.055);
        const ease = 1 - Math.pow(1 - camAnim.progress, 3);
        camera.position.lerpVectors(camAnim.startPos, camAnim.endPos, ease);
        controls.target.lerpVectors(camAnim.startTarget, camAnim.endTarget, ease);
        if (camAnim.progress >= 1) camAnim = null;
      }

      for (const tag of animatedTags) {
        tag.mesh.position.y = tag.baseY + Math.sin(t * 2.2 + tag.phase) * 0.08;
      }

      for (const p of animatedPulses) {
        const u = (p.offset + t * p.speed) % 1;
        p.curve.getPoint(u, p.mesh.position);
      }

      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      controls.dispose();
      scene.traverse((obj) => {
        if (obj.geometry) obj.geometry.dispose();
        if (obj.material) {
          if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
          else {
            if (obj.material.map) obj.material.map.dispose();
            obj.material.dispose();
          }
        }
      });
      renderer.dispose();
      sceneControllerRef.current = null;
    };
  }, [data]);

  if (webglError) {
    return (
      <div className="h-full min-h-[420px] flex flex-col items-center justify-center p-6 bg-[#F8FAFC] border border-dashed border-[#CBD5E1] rounded-xl text-center">
        <div className="w-11 h-11 rounded-xl bg-[#EFF6FF] text-[#2563EB] flex items-center justify-center mb-3">
          <AlertTriangle className="w-5 h-5" />
        </div>
        <h4 className="text-[14px] font-semibold text-[#172033]">WebGL 3D Context Unavailable</h4>
        <p className="text-[12px] text-[#64748B] mt-1 max-w-md">
          Your browser environment disabled WebGL hardware/software rendering. Switch to Zone Heatmap or inspect live zone and reader metrics in the side panel.
        </p>
      </div>
    );
  }

  return (
    <div
      ref={mountRef}
      data-testid="digital-twin-canvas"
      className="w-full h-full min-h-[460px] rounded-xl overflow-hidden bg-[#F8FAFC] relative select-none"
      aria-label="Interactive 3D Retail Store Digital Twin"
    >
      <div className="absolute inset-0 flex items-center justify-center pointer-events-none text-[#94A3B8] text-[12px] gap-2">
        <Box className="w-4 h-4 animate-pulse" />
        <span>Initializing 3D store world...</span>
      </div>
    </div>
  );
}
