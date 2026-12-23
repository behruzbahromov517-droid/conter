import * as THREE from 'three';
import { MAP_LOOKUP } from './data';
import {
  createBuildingFacadePbr,
  createContainerPbr,
  createCratePbr,
  createGroundPbr,
  createHelipadTexture,
  createSiteDecalTexture,
  createSkyDomeTexture,
  createSmokeTexture,
  createTargetTexture,
} from './textures';
import { BoxCollider, MapDef, MapId } from './types';

export interface TrainingTargetEntity {
  id: string;
  mesh: THREE.Group;
  hitMeshes: THREE.Mesh[];
  baseX: number;
  baseZ: number;
  moveAmp: number;
  moveSpeed: number;
  phase: number;
  downUntil: number;
}

export interface BuiltMap {
  def: MapDef;
  group: THREE.Group;
  colliders: BoxCollider[];
  raycastMeshes: THREE.Object3D[];
  trainingTargets: TrainingTargetEntity[];
  bombMesh: THREE.Group;
  update: (dt: number, elapsed: number) => void;
  dispose: () => void;
}

function makeBox(
  parent: THREE.Group,
  colliders: BoxCollider[],
  raycastMeshes: THREE.Object3D[],
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  material: THREE.Material,
  options?: { collide?: boolean; castShadow?: boolean; receiveShadow?: boolean },
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.position.set(x, y + h / 2, z);
  mesh.castShadow = options?.castShadow ?? true;
  mesh.receiveShadow = options?.receiveShadow ?? true;
  parent.add(mesh);
  raycastMeshes.push(mesh);

  if (options?.collide !== false) {
    colliders.push({
      minX: x - w / 2,
      maxX: x + w / 2,
      minY: y,
      maxY: y + h,
      minZ: z - d / 2,
      maxZ: z + d / 2,
    });
  }
  return mesh;
}

function addCrateStack(
  parent: THREE.Group,
  colliders: BoxCollider[],
  raycastMeshes: THREE.Object3D[],
  x: number,
  z: number,
  mat: THREE.Material,
  tall = false,
) {
  makeBox(parent, colliders, raycastMeshes, 2.2, 1.85, 2.2, x, 0, z, mat);
  if (tall) {
    makeBox(parent, colliders, raycastMeshes, 1.75, 1.55, 1.75, x + 0.14, 1.85, z - 0.1, mat);
  }
}

function addBarrelsCluster(
  parent: THREE.Group,
  x: number,
  z: number,
  colorHex: number,
) {
  const mat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.48, metalness: 0.55 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0x1e242c, roughness: 0.35, metalness: 0.8 });
  const offsets: Array<[number, number]> = [[0, 0], [0.85, 0.35], [0.3, 0.92]];
  offsets.forEach(([ox, oz]) => {
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 1.12, 14), mat);
    drum.position.set(x + ox, 0.56, z + oz);
    drum.castShadow = true;
    drum.receiveShadow = true;
    parent.add(drum);
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.37, 0.025, 6, 14), rimMat);
    band.rotation.x = Math.PI / 2;
    band.position.set(x + ox, 0.82, z + oz);
    parent.add(band);
  });
}

function addTacticalVehicle(
  parent: THREE.Group,
  colliders: BoxCollider[],
  raycastMeshes: THREE.Object3D[],
  x: number,
  z: number,
  rotY: number,
  bodyHex: number,
) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = rotY;

  const hullMat = new THREE.MeshStandardMaterial({ color: bodyHex, roughness: 0.62, metalness: 0.38 });
  const armorMat = new THREE.MeshStandardMaterial({ color: 0x1b2026, roughness: 0.42, metalness: 0.72 });
  const glassMat = new THREE.MeshPhysicalMaterial({ color: 0x3b5266, roughness: 0.08, metalness: 0.4, clearcoat: 1 });
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x14161a, roughness: 0.9, metalness: 0.05 });

  // Lower chassis
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.95, 5.2), hullMat);
  chassis.position.set(0, 0.95, 0);
  chassis.castShadow = true;
  chassis.receiveShadow = true;
  g.add(chassis);

  // Upper armored cab
  const cab = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.92, 3.0), hullMat);
  cab.position.set(0, 1.82, -0.3);
  cab.castShadow = true;
  g.add(cab);

  // Windshield
  const shield = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.56, 0.12), glassMat);
  shield.position.set(0, 1.84, 1.22);
  shield.rotation.x = -0.22;
  g.add(shield);

  // Roof hatch / spare rack
  const hatch = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.5, 0.2, 12), armorMat);
  hatch.position.set(0, 2.36, -0.35);
  g.add(hatch);

  // Front bullbar
  const bull = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.52, 0.25), armorMat);
  bull.position.set(0, 0.88, 2.68);
  g.add(bull);

  // Headlights
  const hlMat = new THREE.MeshBasicMaterial({ color: 0xfff3c4 });
  for (const sx of [-0.9, 0.9]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.18, 0.08), hlMat);
    hl.position.set(sx, 1.15, 2.62);
    g.add(hl);
  }

  // 4 chunky tactical tires
  const tirePos: Array<[number, number]> = [[-1.32, 1.6], [1.32, 1.6], [-1.32, -1.6], [1.32, -1.6]];
  tirePos.forEach(([tx, tz]) => {
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.42, 14), wheelMat);
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(tx, 0.55, tz);
    wheel.castShadow = true;
    g.add(wheel);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.46, 10), armorMat);
    hub.rotation.z = Math.PI / 2;
    hub.position.set(tx, 0.55, tz);
    g.add(hub);
  });

  parent.add(g);
  raycastMeshes.push(chassis, cab);

  // Axis-aligned collider sized cleanly
  const isTurned = Math.abs(Math.sin(rotY)) > 0.7;
  const hw = isTurned ? 2.6 : 1.45;
  const hd = isTurned ? 1.45 : 2.6;
  colliders.push({
    minX: x - hw,
    maxX: x + hw,
    minY: 0,
    maxY: 2.35,
    minZ: z - hd,
    maxZ: z + hd,
  });
}

function addHelicopter(parent: THREE.Group, x: number, z: number): THREE.Group {
  const heli = new THREE.Group();
  heli.position.set(x, 0, z);
  heli.rotation.y = 0.55;

  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x262d36, roughness: 0.42, metalness: 0.65 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xe5a00d, roughness: 0.35, metalness: 0.5 });
  const glassMat = new THREE.MeshPhysicalMaterial({ color: 0x1e3a5f, roughness: 0.08, metalness: 0.5, clearcoat: 1, transparent: true, opacity: 0.85 });

  // Landing skids
  for (const sx of [-1.25, 1.25]) {
    const skid = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 4.6, 8), bodyMat);
    skid.rotation.x = Math.PI / 2;
    skid.position.set(sx, 0.12, 0.2);
    heli.add(skid);
    for (const sz of [-1.1, 1.1]) {
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.9, 0.14), bodyMat);
      strut.position.set(sx * 0.82, 0.55, sz);
      strut.rotation.z = sx > 0 ? 0.35 : -0.35;
      heli.add(strut);
    }
  }

  // Fuselage pod
  const hull = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.75, 4.6), bodyMat);
  hull.position.set(0, 1.65, 0);
  hull.castShadow = true;
  heli.add(hull);

  // Cockpit nose glass
  const nose = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.35, 1.6), glassMat);
  nose.position.set(0, 1.65, 2.5);
  nose.rotation.x = 0.28;
  heli.add(nose);

  // Stripe accent
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.16, 0.18, 4.2), trimMat);
  stripe.position.set(0, 1.38, 0);
  heli.add(stripe);

  // Tail boom
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.62, 5.2), bodyMat);
  tail.position.set(0, 1.9, -4.6);
  heli.add(tail);

  const fin = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.9, 1.1), trimMat);
  fin.position.set(0, 2.45, -6.9);
  fin.rotation.x = -0.25;
  heli.add(fin);

  // Main rotor mast + spinning blades
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.95, 10), bodyMat);
  mast.position.set(0, 2.85, 0.1);
  heli.add(mast);

  const rotor = new THREE.Group();
  rotor.position.set(0, 3.3, 0.1);
  const b1 = new THREE.Mesh(new THREE.BoxGeometry(10.5, 0.06, 0.34), bodyMat);
  const b2 = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.06, 10.5), bodyMat);
  rotor.add(b1, b2);
  heli.add(rotor);

  // Navigation strobe LEDs
  const redLed = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 8), new THREE.MeshBasicMaterial({ color: 0xef4444 }));
  redLed.position.set(-1.15, 1.5, 0.6);
  const grnLed = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 8), new THREE.MeshBasicMaterial({ color: 0x22c55e }));
  grnLed.position.set(1.15, 1.5, 0.6);
  heli.add(redLed, grnLed);

  parent.add(heli);
  return rotor;
}

function addPalmTree(parent: THREE.Group, x: number, z: number, height = 7.5) {
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6e5136, roughness: 0.92, metalness: 0.02 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x3b6938, roughness: 0.85, metalness: 0.02, side: THREE.DoubleSide });
  const g = new THREE.Group();
  g.position.set(x, 0, z);

  for (let i = 0; i < 6; i++) {
    const seg = new THREE.Mesh(new THREE.CylinderGeometry(0.22 - i * 0.02, 0.28 - i * 0.02, height / 6 + 0.2, 8), trunkMat);
    seg.position.set(Math.sin(i * 0.3) * 0.3, (i + 0.5) * (height / 6), 0);
    seg.rotation.z = -0.06;
    seg.castShadow = true;
    g.add(seg);
  }

  for (let i = 0; i < 7; i++) {
    const angle = (i / 7) * Math.PI * 2;
    const frond = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.06, 3.2), leafMat);
    frond.position.set(Math.cos(angle) * 1.35 + 0.2, height + 0.1, Math.sin(angle) * 1.35);
    frond.rotation.y = angle + Math.PI / 2;
    frond.rotation.x = 0.42;
    frond.castShadow = true;
    g.add(frond);
  }
  parent.add(g);
}

function addPineTree(parent: THREE.Group, x: number, z: number, snowCap = true) {
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x453224, roughness: 0.92 });
  const leafMat = new THREE.MeshStandardMaterial({ color: snowCap ? 0x2a4542 : 0x2c4f30, roughness: 0.88 });
  const snowMat = new THREE.MeshStandardMaterial({ color: 0xe6f0fa, roughness: 0.9 });
  const g = new THREE.Group();
  g.position.set(x, 0, z);

  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.34, 2.2, 8), trunkMat);
  trunk.position.y = 1.1;
  trunk.castShadow = true;
  g.add(trunk);

  for (let i = 0; i < 3; i++) {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(2.3 - i * 0.52, 2.8, 7), leafMat);
    cone.position.y = 2.6 + i * 1.65;
    cone.castShadow = true;
    g.add(cone);
    if (snowCap) {
      const cap = new THREE.Mesh(new THREE.ConeGeometry(1.75 - i * 0.4, 0.95, 7), snowMat);
      cap.position.y = 3.55 + i * 1.65;
      g.add(cap);
    }
  }
  parent.add(g);
}

function buildBombSiteDecal(
  parent: THREE.Group,
  site: 'A' | 'B',
  pos: [number, number, number],
  color: string,
) {
  const tex = createSiteDecalTexture(site, color);
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(6.8, 6.8), mat);
  plane.rotation.x = -Math.PI / 2;
  plane.position.set(pos[0], 0.04, pos[2]);
  parent.add(plane);

  // Subtle vertical tactical beacon pole
  const pillarMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(color),
    emissive: new THREE.Color(color),
    emissiveIntensity: 0.45,
    roughness: 0.3,
    metalness: 0.7,
  });
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 3.4, 8), pillarMat);
  pole.position.set(pos[0] + 3.1, 1.7, pos[2] + 3.1);
  parent.add(pole);
  const beacon = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), pillarMat);
  beacon.position.set(pos[0] + 3.1, 3.65, pos[2] + 3.1);
  parent.add(beacon);
}

function buildTrainingTargets(
  parent: THREE.Group,
  targetTex: THREE.CanvasTexture,
): TrainingTargetEntity[] {
  const list: TrainingTargetEntity[] = [];
  const standMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.75, roughness: 0.32 });
  const headMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.42, metalness: 0.18 });
  const boardMat = new THREE.MeshStandardMaterial({ map: targetTex, roughness: 0.65, metalness: 0.05 });

  const positions: Array<[number, number, number, number]> = [
    [-11, -8, 0, 0],
    [-4.5, -13, 3.8, 1.4],
    [4.5, -13, 3.8, 1.9],
    [11, -8, 0, 0],
    [-12, 2, 0, 0],
    [0, 6, 6.5, 1.7],
    [12, 2, 0, 0],
    [-6, 18, 4.8, 2.2],
    [6, 18, 4.8, 2.6],
  ];

  positions.forEach(([x, z, amp, spd], idx) => {
    const id = `target-${idx}`;
    const g = new THREE.Group();
    g.position.set(x, 0, z);

    const base = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.14, 0.75), standMat);
    base.position.y = 0.07;
    g.add(base);

    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.0, 8), standMat);
    pole.position.y = 0.55;
    g.add(pole);

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.92, 1.06, 0.12), boardMat);
    torso.position.y = 1.25;
    torso.userData = { entityId: id, hitZone: 'body', isTrainingTarget: true };
    g.add(torso);

    const head = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.14, 16), headMat);
    head.rotation.x = Math.PI / 2;
    head.position.y = 1.98;
    head.userData = { entityId: id, hitZone: 'head', isTrainingTarget: true };
    g.add(head);

    parent.add(g);
    list.push({
      id,
      mesh: g,
      hitMeshes: [torso, head],
      baseX: x,
      baseZ: z,
      moveAmp: amp,
      moveSpeed: spd,
      phase: idx * 0.9,
      downUntil: 0,
    });
  });

  return list;
}

export function buildMapScene(
  mapId: MapId,
  scene: THREE.Scene,
  anisotropy: number,
  options?: { isTraining?: boolean; shadowsEnabled?: boolean },
): BuiltMap {
  const def = MAP_LOOKUP[mapId];
  const group = new THREE.Group();
  const colliders: BoxCollider[] = [];
  const raycastMeshes: THREE.Object3D[] = [];
  const disposables: Array<{ dispose: () => void }> = [];
  const animators: Array<(dt: number, elapsed: number) => void> = [];

  // Atmospheric Sky Dome Sphere with sun glow / clouds / night stars
  const skyMode =
    mapId === 'night_district'
      ? 'night'
      : mapId === 'skyline'
      ? 'sunset'
      : mapId === 'industrial_zone'
      ? 'overcast'
      : mapId === 'snow_base'
      ? 'snow'
      : 'day';
  const skyTex = createSkyDomeTexture(def.skyTop, def.skyBottom, def.sunColor, skyMode);
  const skyDome = new THREE.Mesh(
    new THREE.SphereGeometry(210, 32, 20),
    new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false }),
  );
  group.add(skyDome);
  disposables.push(skyTex);

  scene.background = new THREE.Color(def.fogColor);
  scene.fog = new THREE.FogExp2(def.fogColor, mapId === 'night_district' ? 0.0145 : mapId === 'snow_base' ? 0.0105 : 0.0085);

  // Studio-balanced 3-point warm/cool outdoor lighting rig
  const hemi = new THREE.HemisphereLight(def.hemiSky, def.hemiGround, def.hemiIntensity);
  group.add(hemi);

  const sun = new THREE.DirectionalLight(def.sunColor, def.sunIntensity);
  sun.position.set(...def.sunPosition);
  sun.castShadow = options?.shadowsEnabled !== false;
  sun.shadow.mapSize.width = 2048;
  sun.shadow.mapSize.height = 2048;
  sun.shadow.camera.near = 4;
  sun.shadow.camera.far = 170;
  const sd = 52;
  sun.shadow.camera.left = -sd;
  sun.shadow.camera.right = sd;
  sun.shadow.camera.top = sd;
  sun.shadow.camera.bottom = -sd;
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.03;
  group.add(sun);

  const rim = new THREE.DirectionalLight(def.hemiSky, 0.52);
  rim.position.set(-def.sunPosition[0], 28, -def.sunPosition[2]);
  group.add(rim);

  const half = def.size / 2;

  // PBR surface materials WITH bump maps for tangible sunlight relief
  let groundPbr: { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture };
  let wallMat: THREE.MeshStandardMaterial;
  let trimMat: THREE.MeshStandardMaterial;
  let coverMat: THREE.MeshStandardMaterial;
  let coverAltMat: THREE.MeshStandardMaterial;
  let outerGroundHex = '#8c7252';

  if (mapId === 'desert_town') {
    groundPbr = createGroundPbr('#c8a77b', '#dfbe91', '#9c7d55', false, 18, anisotropy);
    const facade = createBuildingFacadePbr('#d4b48a', '#3b332b', '#f2cf94', 0.16, anisotropy);
    const crate = createCratePbr('#e5a00d', anisotropy);
    disposables.push(facade.map, facade.bumpMap, crate.map, crate.bumpMap);
    wallMat = new THREE.MeshStandardMaterial({ map: facade.map, bumpMap: facade.bumpMap, bumpScale: 0.16, roughness: 0.88, metalness: 0.02 });
    trimMat = new THREE.MeshStandardMaterial({ color: 0xb39166, roughness: 0.9, metalness: 0.02 });
    coverMat = new THREE.MeshStandardMaterial({ map: crate.map, bumpMap: crate.bumpMap, bumpScale: 0.14, roughness: 0.82, metalness: 0.06 });
    coverAltMat = new THREE.MeshStandardMaterial({ color: 0x997954, roughness: 0.92, metalness: 0.02 });
    outerGroundHex = '#c2a072';
  } else if (mapId === 'industrial_zone') {
    groundPbr = createGroundPbr('#41474f', '#555d68', '#2a2f36', true, 16, anisotropy);
    const cRed = createContainerPbr('#8f3830', anisotropy);
    const cBlue = createContainerPbr('#2a4f73', anisotropy);
    const facade = createBuildingFacadePbr('#4d555f', '#1d2229', '#eab308', 0.28, anisotropy);
    disposables.push(cRed.map, cRed.bumpMap, cBlue.map, cBlue.bumpMap, facade.map, facade.bumpMap);
    wallMat = new THREE.MeshStandardMaterial({ map: facade.map, bumpMap: facade.bumpMap, bumpScale: 0.16, roughness: 0.72, metalness: 0.28 });
    trimMat = new THREE.MeshStandardMaterial({ color: 0x646e78, roughness: 0.48, metalness: 0.62 });
    coverMat = new THREE.MeshStandardMaterial({ map: cRed.map, bumpMap: cRed.bumpMap, bumpScale: 0.22, roughness: 0.56, metalness: 0.48 });
    coverAltMat = new THREE.MeshStandardMaterial({ map: cBlue.map, bumpMap: cBlue.bumpMap, bumpScale: 0.22, roughness: 0.56, metalness: 0.48 });
    outerGroundHex = '#383e45';
  } else if (mapId === 'snow_base') {
    groundPbr = createGroundPbr('#dce6f0', '#f1f7fc', '#b3c4d4', false, 16, anisotropy);
    const facade = createBuildingFacadePbr('#556372', '#1e2a38', '#93c5fd', 0.36, anisotropy);
    const crate = createCratePbr('#38bdf8', anisotropy);
    disposables.push(facade.map, facade.bumpMap, crate.map, crate.bumpMap);
    wallMat = new THREE.MeshStandardMaterial({ map: facade.map, bumpMap: facade.bumpMap, bumpScale: 0.16, roughness: 0.68, metalness: 0.25 });
    trimMat = new THREE.MeshStandardMaterial({ color: 0xc8d8e6, roughness: 0.85, metalness: 0.05 });
    coverMat = new THREE.MeshStandardMaterial({ map: crate.map, bumpMap: crate.bumpMap, bumpScale: 0.14, roughness: 0.72, metalness: 0.15 });
    coverAltMat = new THREE.MeshStandardMaterial({ color: 0x4b5968, roughness: 0.48, metalness: 0.52 });
    outerGroundHex = '#cfdce8';
  } else if (mapId === 'city_strike') {
    groundPbr = createGroundPbr('#585d63', '#6e757e', '#3d4248', true, 18, anisotropy);
    const facade = createBuildingFacadePbr('#9a9286', '#283442', '#fde68a', 0.24, anisotropy);
    const crate = createCratePbr('#e5a00d', anisotropy);
    disposables.push(facade.map, facade.bumpMap, crate.map, crate.bumpMap);
    wallMat = new THREE.MeshStandardMaterial({ map: facade.map, bumpMap: facade.bumpMap, bumpScale: 0.16, roughness: 0.82, metalness: 0.08 });
    trimMat = new THREE.MeshStandardMaterial({ color: 0x7b756c, roughness: 0.85, metalness: 0.08 });
    coverMat = new THREE.MeshStandardMaterial({ map: crate.map, bumpMap: crate.bumpMap, bumpScale: 0.14, roughness: 0.78, metalness: 0.08 });
    coverAltMat = new THREE.MeshStandardMaterial({ color: 0x6b7280, roughness: 0.76, metalness: 0.18 });
    outerGroundHex = '#51565c';
  } else if (mapId === 'night_district') {
    groundPbr = createGroundPbr('#222831', '#343d4b', '#14181f', true, 18, anisotropy);
    const facade = createBuildingFacadePbr('#252c36', '#11161d', '#f59e0b', 0.52, anisotropy);
    const cBlue = createContainerPbr('#2a364a', anisotropy);
    disposables.push(facade.map, facade.bumpMap, cBlue.map, cBlue.bumpMap);
    wallMat = new THREE.MeshStandardMaterial({ map: facade.map, bumpMap: facade.bumpMap, bumpScale: 0.16, roughness: 0.6, metalness: 0.25 });
    trimMat = new THREE.MeshStandardMaterial({ color: 0x3b4452, roughness: 0.44, metalness: 0.48 });
    coverMat = new THREE.MeshStandardMaterial({ map: cBlue.map, bumpMap: cBlue.bumpMap, bumpScale: 0.2, roughness: 0.48, metalness: 0.45 });
    coverAltMat = new THREE.MeshStandardMaterial({ color: 0x2c323b, roughness: 0.52, metalness: 0.4 });
    outerGroundHex = '#191e26';
  } else {
    groundPbr = createGroundPbr('#454c57', '#586170', '#313740', true, 14, anisotropy);
    const facade = createBuildingFacadePbr('#2f3c4f', '#1c2636', '#fbbf24', 0.44, anisotropy);
    const cGray = createContainerPbr('#475569', anisotropy);
    disposables.push(facade.map, facade.bumpMap, cGray.map, cGray.bumpMap);
    wallMat = new THREE.MeshStandardMaterial({ map: facade.map, bumpMap: facade.bumpMap, bumpScale: 0.14, roughness: 0.38, metalness: 0.68 });
    trimMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.22, metalness: 0.8 });
    coverMat = new THREE.MeshStandardMaterial({ map: cGray.map, bumpMap: cGray.bumpMap, bumpScale: 0.18, roughness: 0.4, metalness: 0.58 });
    coverAltMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.34, metalness: 0.65 });
    outerGroundHex = '#2a3340';
  }
  disposables.push(groundPbr.map, groundPbr.bumpMap, wallMat, trimMat, coverMat, coverAltMat);

  // Extended distant horizon ground plane
  const outerGeo = new THREE.PlaneGeometry(360, 360);
  const outerMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(outerGroundHex), roughness: 0.96, metalness: 0 });
  const outerFloor = new THREE.Mesh(outerGeo, outerMat);
  outerFloor.rotation.x = -Math.PI / 2;
  outerFloor.position.y = -0.09;
  group.add(outerFloor);
  disposables.push(outerGeo, outerMat);

  // Playable textured PBR floor with bump relief
  const floorGeo = new THREE.PlaneGeometry(def.size + 4, def.size + 4);
  const floorMat = new THREE.MeshStandardMaterial({
    map: groundPbr.map,
    bumpMap: groundPbr.bumpMap,
    bumpScale: 0.12,
    roughness: mapId === 'night_district' ? 0.3 : mapId === 'industrial_zone' ? 0.52 : 0.86,
    metalness: mapId === 'night_district' ? 0.38 : 0.05,
  });
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  group.add(floor);
  raycastMeshes.push(floor);
  disposables.push(floorGeo, floorMat);

  // Perimeter walls with cornice caps
  const perimH = mapId === 'skyline' ? 1.8 : 7.5;
  const perimMat = mapId === 'skyline'
    ? new THREE.MeshPhysicalMaterial({ color: 0x94a3b8, transparent: true, opacity: 0.42, roughness: 0.08, metalness: 0.3, clearcoat: 1 })
    : wallMat;
  makeBox(group, colliders, raycastMeshes, def.size + 2, perimH, 1.8, 0, 0, -half, perimMat);
  makeBox(group, colliders, raycastMeshes, def.size + 2, perimH, 1.8, 0, 0, half, perimMat);
  makeBox(group, colliders, raycastMeshes, 1.8, perimH, def.size + 2, -half, 0, 0, perimMat);
  makeBox(group, colliders, raycastMeshes, 1.8, perimH, def.size + 2, half, 0, 0, perimMat);

  // Distant horizon skyline towers / mountain ranges
  if (mapId === 'skyline' || mapId === 'city_strike' || mapId === 'night_district') {
    const towerMat = new THREE.MeshStandardMaterial({
      color: mapId === 'skyline' ? 0x3b485b : mapId === 'night_district' ? 0x161d28 : 0x626b75,
      roughness: 0.58,
      metalness: 0.45,
    });
    const litWindowMat = new THREE.MeshBasicMaterial({ color: mapId === 'night_district' ? 0xf59e0b : 0xfde68a });
    disposables.push(towerMat, litWindowMat);
    for (let i = 0; i < 32; i++) {
      const angle = (i / 32) * Math.PI * 2;
      const dist = half + 26 + (i % 3) * 18;
      const w = 10 + (i % 4) * 3.5;
      const h = mapId === 'skyline' ? 45 + (i % 5) * 12 : 24 + (i % 4) * 9;
      const tx = Math.cos(angle) * dist;
      const tz = Math.sin(angle) * dist;
      const tower = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), towerMat);
      tower.position.set(tx, mapId === 'skyline' ? h / 2 - 42 : h / 2, tz);
      group.add(tower);
      // Aviation beacon light on tall towers
      if (i % 4 === 0) {
        const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.45, 6, 6), new THREE.MeshBasicMaterial({ color: 0xef4444 }));
        beacon.position.set(tx, (mapId === 'skyline' ? h - 42 : h) + 0.8, tz);
        group.add(beacon);
      }
    }
  } else {
    const peakMat = new THREE.MeshStandardMaterial({
      color: mapId === 'snow_base' ? 0xaec4d8 : mapId === 'desert_town' ? 0xb8966b : 0x454d58,
      roughness: 0.92,
      metalness: 0.02,
    });
    disposables.push(peakMat);
    for (let i = 0; i < 20; i++) {
      const angle = (i / 20) * Math.PI * 2;
      const dist = half + 32 + (i % 3) * 12;
      const r = 18 + (i % 4) * 5;
      const h = 24 + (i % 5) * 7;
      const cone = new THREE.Mesh(new THREE.ConeGeometry(r, h, 7), peakMat);
      cone.position.set(Math.cos(angle) * dist, h / 2 - 2, Math.sin(angle) * dist);
      group.add(cone);
    }
  }

  // Atmospheric Streetlamps + soft volumetric light cones
  if (mapId === 'night_district' || mapId === 'snow_base' || mapId === 'industrial_zone') {
    const lampColor = mapId === 'night_district' ? 0xf59e0b : mapId === 'snow_base' ? 0xbae6fd : 0xfbbf24;
    const lampPositions: Array<[number, number]> = [[-16, -16], [16, -16], [-16, 16], [16, 16], [0, 0]];
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x1e252e, metalness: 0.82, roughness: 0.28 });
    const bulbMat = new THREE.MeshBasicMaterial({ color: lampColor });
    const coneMat = new THREE.MeshBasicMaterial({
      color: lampColor,
      transparent: true,
      opacity: mapId === 'night_district' ? 0.09 : 0.045,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    disposables.push(poleMat, bulbMat, coneMat);
    lampPositions.forEach(([lx, lz]) => {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 7.2, 8), poleMat);
      pole.position.set(lx, 3.6, lz);
      group.add(pole);
      const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.24, 0.52), bulbMat);
      bulb.position.set(lx, 7.25, lz);
      group.add(bulb);
      const cone = new THREE.Mesh(new THREE.ConeGeometry(4.2, 7.0, 14, 1, true), coneMat);
      cone.position.set(lx, 3.65, lz);
      group.add(cone);
      const pl = new THREE.PointLight(lampColor, mapId === 'night_district' ? 42 : 24, 28, 1.8);
      pl.position.set(lx, 6.8, lz);
      group.add(pl);
    });
  }

  // Unique Rich 3D Landmarks & Architecture per Map
  if (options?.isTraining) {
    makeBox(group, colliders, raycastMeshes, 38, 1.15, 0.7, 0, 0, -20, coverAltMat);
    addCrateStack(group, colliders, raycastMeshes, -18, -8, coverMat, true);
    addCrateStack(group, colliders, raycastMeshes, 18, -8, coverMat, true);
    addBarrelsCluster(group, -15, -16, 0xb91c1c);
    addBarrelsCluster(group, 15, -16, 0xca8a04);
    addCrateStack(group, colliders, raycastMeshes, 0, 26, coverMat, true);
    makeBox(group, colliders, raycastMeshes, 36, 4.5, 1.2, 0, 0, 28, wallMat);
  } else if (mapId === 'desert_town') {
    makeBox(group, colliders, raycastMeshes, 10, 6.4, 5.5, -13, 0, -10, wallMat);
    makeBox(group, colliders, raycastMeshes, 10, 6.4, 5.5, 13, 0, 10, wallMat);
    // Arch bridge over mid
    makeBox(group, colliders, raycastMeshes, 3.2, 5.8, 3.2, -5.5, 0, 0, trimMat);
    makeBox(group, colliders, raycastMeshes, 3.2, 5.8, 3.2, 5.5, 0, 0, trimMat);
    makeBox(group, colliders, raycastMeshes, 14.8, 1.9, 3.5, 0, 5.2, 0, trimMat);
    // Market fabric awnings
    const awningMat = new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.92, side: THREE.DoubleSide });
    const awning1 = new THREE.Mesh(new THREE.BoxGeometry(6, 0.14, 3.6), awningMat);
    awning1.position.set(-13, 3.8, -5.5);
    awning1.rotation.x = 0.2;
    group.add(awning1);
    const awning2 = awning1.clone();
    awning2.position.set(13, 3.8, 5.5);
    awning2.rotation.x = -0.2;
    group.add(awning2);

    addCrateStack(group, colliders, raycastMeshes, -1, 0, coverMat, false);
    addCrateStack(group, colliders, raycastMeshes, -21, 14, coverMat, true);
    addCrateStack(group, colliders, raycastMeshes, 21, -12, coverMat, true);
    addCrateStack(group, colliders, raycastMeshes, -14, 18, coverAltMat, false);
    addCrateStack(group, colliders, raycastMeshes, 14, -18, coverAltMat, false);
    addBarrelsCluster(group, -18, 2, 0x92400e);
    addTacticalVehicle(group, colliders, raycastMeshes, 16, -21, Math.PI / 2.2, 0x9e835c);
    addPalmTree(group, -28, -26, 8.2);
    addPalmTree(group, 27, 25, 7.6);
    addPalmTree(group, -29, 22, 7.0);
    // Landmark minaret tower
    makeBox(group, colliders, raycastMeshes, 5.5, 22, 5.5, 32, 0, -32, trimMat, { collide: false });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(2.6, 12, 10), coverAltMat);
    dome.position.set(32, 22.8, -32);
    group.add(dome);
    makeBox(group, colliders, raycastMeshes, 4, 4.2, 12, -26, 0, -6, wallMat);
    makeBox(group, colliders, raycastMeshes, 4, 4.2, 12, 26, 0, 6, wallMat);
  } else if (mapId === 'industrial_zone') {
    makeBox(group, colliders, raycastMeshes, 10, 3.4, 3.8, -14, 0, -10, coverMat);
    makeBox(group, colliders, raycastMeshes, 10, 3.4, 3.8, -14, 3.4, -10, coverAltMat);
    makeBox(group, colliders, raycastMeshes, 10, 3.4, 3.8, 14, 0, 10, coverMat);
    makeBox(group, colliders, raycastMeshes, 10, 3.4, 3.8, 14, 3.4, 10, coverAltMat);
    makeBox(group, colliders, raycastMeshes, 3.8, 3.4, 10, -24, 0, 12, coverAltMat);
    makeBox(group, colliders, raycastMeshes, 3.8, 3.4, 10, 24, 0, -12, coverMat);
    makeBox(group, colliders, raycastMeshes, 12, 4.8, 6, 0, 0, 0, wallMat);
    makeBox(group, colliders, raycastMeshes, 12.6, 0.5, 6.6, 0, 4.8, 0, trimMat);
    // Overhead steel gantry crane beam
    const craneMat = new THREE.MeshStandardMaterial({ color: 0xca8a04, roughness: 0.48, metalness: 0.62 });
    const craneBeam = new THREE.Mesh(new THREE.BoxGeometry(58, 1.4, 1.8), craneMat);
    craneBeam.position.set(0, 12.5, 0);
    group.add(craneBeam);
    for (const cx of [-28, 28]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(1.4, 13, 1.4), craneMat);
      leg.position.set(cx, 6.5, 0);
      group.add(leg);
    }
    addTacticalVehicle(group, colliders, raycastMeshes, -18, 22, 0.35, 0x3b4958);
    addBarrelsCluster(group, 9, -8, 0xb91c1c);
    addBarrelsCluster(group, -9, 10, 0xd97706);
    addCrateStack(group, colliders, raycastMeshes, -9, 18, coverMat, false);
    addCrateStack(group, colliders, raycastMeshes, 9, -18, coverAltMat, false);
    // Twin industrial smokestacks + drifting smoke plumes
    const stackMat = new THREE.MeshStandardMaterial({ color: 0x3b4048, roughness: 0.7, metalness: 0.45 });
    const smokeTex = createSmokeTexture();
    const smokePuffs: Array<{ sprite: THREE.Sprite; baseX: number; phase: number }> = [];
    for (const sx of [-26, -15]) {
      const stack = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 3.1, 34, 12), stackMat);
      stack.position.set(sx, 17, 46);
      group.add(stack);
      for (let p = 0; p < 4; p++) {
        const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTex, transparent: true, opacity: 0.42, depthWrite: false }));
        sp.scale.set(9, 9, 1);
        sp.position.set(sx, 36 + p * 4, 46);
        group.add(sp);
        smokePuffs.push({ sprite: sp, baseX: sx, phase: p * 1.4 });
      }
    }
    animators.push((_dt, elapsed) => {
      for (const puff of smokePuffs) {
        const t = (elapsed * 0.4 + puff.phase) % 4;
        puff.sprite.position.y = 35 + t * 5.2;
        puff.sprite.position.x = puff.baseX + t * 3.1;
        const s = 6 + t * 2.8;
        puff.sprite.scale.set(s, s, 1);
        (puff.sprite.material as THREE.SpriteMaterial).opacity = Math.max(0, 0.45 - t * 0.11);
      }
    });
  } else if (mapId === 'snow_base') {
    makeBox(group, colliders, raycastMeshes, 7, 3.2, 7, 0, 0, 0, coverAltMat);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.85, 16, 8), trimMat);
    mast.position.set(0, 11, 0);
    group.add(mast);
    // Rotating 3D radar dish!
    const radarPivot = new THREE.Group();
    radarPivot.position.set(0, 18.6, 0);
    const dish = new THREE.Mesh(new THREE.BoxGeometry(7.2, 2.3, 0.65), coverMat);
    const dishRim = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.25, 0.9), trimMat);
    dishRim.position.y = 1.15;
    radarPivot.add(dish, dishRim);
    group.add(radarPivot);
    animators.push((dt) => {
      radarPivot.rotation.y += dt * 0.95;
    });

    makeBox(group, colliders, raycastMeshes, 12, 4.5, 6, -18, 0, -14, wallMat);
    makeBox(group, colliders, raycastMeshes, 12, 4.5, 6, 18, 0, 14, wallMat);
    makeBox(group, colliders, raycastMeshes, 8, 2.2, 3, -12, 0, 16, coverAltMat);
    makeBox(group, colliders, raycastMeshes, 8, 2.2, 3, 12, 0, -16, coverAltMat);
    addTacticalVehicle(group, colliders, raycastMeshes, -21, -22, Math.PI / 3, 0xd8e4ef);
    addPineTree(group, 28, -24, true);
    addPineTree(group, -29, 25, true);
    addPineTree(group, 27, 22, true);
    addPineTree(group, -26, -2, true);
    addCrateStack(group, colliders, raycastMeshes, -21, 5, coverMat, false);
    addCrateStack(group, colliders, raycastMeshes, 21, -5, coverMat, false);
  } else if (mapId === 'city_strike') {
    makeBox(group, colliders, raycastMeshes, 12, 8.8, 10, -17, 0, -14, wallMat);
    makeBox(group, colliders, raycastMeshes, 12, 8.8, 10, 17, 0, 14, wallMat);
    makeBox(group, colliders, raycastMeshes, 6.4, 2.1, 6.4, 0, 0, 0, trimMat);
    makeBox(group, colliders, raycastMeshes, 2.1, 6.4, 2.1, 0, 2.1, 0, coverAltMat);
    makeBox(group, colliders, raycastMeshes, 7, 1.5, 1.2, -10, 0, 10, coverAltMat);
    makeBox(group, colliders, raycastMeshes, 7, 1.5, 1.2, 10, 0, -10, coverAltMat);
    addTacticalVehicle(group, colliders, raycastMeshes, -23, 6, 0.15, 0x3f4c5c);
    addTacticalVehicle(group, colliders, raycastMeshes, 23, -6, Math.PI - 0.15, 0x6b5c42);
    addPineTree(group, -28, 24, false);
    addPineTree(group, 28, -24, false);
    addCrateStack(group, colliders, raycastMeshes, -8, -22, coverMat, false);
    addCrateStack(group, colliders, raycastMeshes, 8, 22, coverMat, false);
  } else if (mapId === 'night_district') {
    makeBox(group, colliders, raycastMeshes, 9, 9.2, 9, -15, 0, -8, wallMat);
    makeBox(group, colliders, raycastMeshes, 9, 9.2, 9, 15, 0, 8, wallMat);
    makeBox(group, colliders, raycastMeshes, 5, 5.4, 5, 0, 0, 0, wallMat);
    makeBox(group, colliders, raycastMeshes, 11, 2.8, 3.4, -22, 0, 15, coverMat);
    makeBox(group, colliders, raycastMeshes, 11, 2.8, 3.4, 22, 0, -15, coverMat);
    addCrateStack(group, colliders, raycastMeshes, -8, 17, coverAltMat, true);
    addCrateStack(group, colliders, raycastMeshes, 8, -17, coverAltMat, true);
    addBarrelsCluster(group, 10, -12, 0x1e293b);
    addTacticalVehicle(group, colliders, raycastMeshes, -22, -20, 0.85, 0x1f2630);
    // Warm amber & cool ice illuminated storefront signage
    const signA = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.9, 0.18), new THREE.MeshBasicMaterial({ color: 0xf59e0b }));
    signA.position.set(-10.35, 4.6, -8);
    signA.rotation.y = Math.PI / 2;
    group.add(signA);
    const signB = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.9, 0.18), new THREE.MeshBasicMaterial({ color: 0x38bdf8 }));
    signB.position.set(10.35, 4.6, 8);
    signB.rotation.y = Math.PI / 2;
    group.add(signB);
  } else {
    // SKYLINE: Helipad deck + animated tactical helicopter!
    const heliTex = createHelipadTexture();
    disposables.push(heliTex);
    const heliPad = new THREE.Mesh(
      new THREE.PlaneGeometry(17, 17),
      new THREE.MeshBasicMaterial({
        map: heliTex,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
    );
    heliPad.rotation.x = -Math.PI / 2;
    heliPad.position.y = 0.03;
    group.add(heliPad);

    const heliRotor = addHelicopter(group, 2, -2);
    animators.push((dt) => {
      heliRotor.rotation.y += dt * 4.5;
    });

    makeBox(group, colliders, raycastMeshes, 9, 4.8, 5, -18, 0, -14, wallMat);
    makeBox(group, colliders, raycastMeshes, 9, 4.8, 5, 18, 0, 14, wallMat);
    makeBox(group, colliders, raycastMeshes, 6.2, 2.3, 3.6, -12, 0, 10, coverMat);
    makeBox(group, colliders, raycastMeshes, 6.2, 2.3, 3.6, 12, 0, -10, coverMat);
    makeBox(group, colliders, raycastMeshes, 4.5, 1.5, 1.6, 0, 0, -14, coverAltMat);
    makeBox(group, colliders, raycastMeshes, 4.5, 1.5, 1.6, 0, 0, 14, coverAltMat);
    addCrateStack(group, colliders, raycastMeshes, -22, 0, coverAltMat, false);
    addCrateStack(group, colliders, raycastMeshes, 22, 0, coverAltMat, false);
  }

  // Dynamic 3D Weather & Atmospheric Particle Field per map
  const pCount = mapId === 'night_district' || mapId === 'snow_base' ? 520 : 220;
  const pGeo = new THREE.BufferGeometry();
  const pPos = new Float32Array(pCount * 3);
  for (let i = 0; i < pCount; i++) {
    pPos[i * 3] = (Math.random() - 0.5) * (def.size + 14);
    pPos[i * 3 + 1] = Math.random() * 24;
    pPos[i * 3 + 2] = (Math.random() - 0.5) * (def.size + 14);
  }
  pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
  const pMat = new THREE.PointsMaterial({
    color:
      mapId === 'snow_base'
        ? 0xf1f5f9
        : mapId === 'night_district'
        ? 0x93c5fd
        : mapId === 'desert_town'
        ? 0xf5d6a7
        : mapId === 'skyline'
        ? 0xfed7aa
        : 0xcbd5e1,
    size: mapId === 'snow_base' ? 0.24 : mapId === 'night_district' ? 0.14 : 0.16,
    transparent: true,
    opacity: mapId === 'night_district' ? 0.58 : mapId === 'snow_base' ? 0.78 : 0.35,
    depthWrite: false,
  });
  const weatherPoints = new THREE.Points(pGeo, pMat);
  group.add(weatherPoints);
  disposables.push(pGeo, pMat);

  animators.push((dt) => {
    const arr = pGeo.attributes.position.array as Float32Array;
    const fallSpeed = mapId === 'night_district' ? 18 : mapId === 'snow_base' ? 2.6 : 0.45;
    const driftX = mapId === 'desert_town' ? 3.2 : mapId === 'snow_base' ? 1.4 : 0.6;
    const bound = (def.size + 14) * 0.5;
    for (let i = 0; i < pCount; i++) {
      let x = arr[i * 3] + driftX * dt;
      let y = arr[i * 3 + 1] - fallSpeed * dt;
      if (y < 0) y = 24;
      if (x > bound) x = -bound;
      arr[i * 3] = x;
      arr[i * 3 + 1] = y;
    }
    pGeo.attributes.position.needsUpdate = true;
  });

  // Bomb Site A / B decals
  if (!options?.isTraining) {
    buildBombSiteDecal(group, 'A', def.bombSites.A, '#e5a00d');
    buildBombSiteDecal(group, 'B', def.bombSites.B, '#ef4444');
  }

  let trainingTargets: TrainingTargetEntity[] = [];
  if (options?.isTraining) {
    const targetTex = createTargetTexture();
    disposables.push(targetTex);
    trainingTargets = buildTrainingTargets(group, targetTex);
  }

  // Detailed C4 Charge Mesh
  const bombMesh = new THREE.Group();
  const c4Body = new THREE.Mesh(
    new THREE.BoxGeometry(0.46, 0.16, 0.3),
    new THREE.MeshStandardMaterial({ color: 0x2f363f, metalness: 0.48, roughness: 0.55 }),
  );
  c4Body.position.y = 0.08;
  bombMesh.add(c4Body);
  const c4Led = new THREE.Mesh(
    new THREE.BoxGeometry(0.14, 0.06, 0.12),
    new THREE.MeshBasicMaterial({ color: 0xef4444 }),
  );
  c4Led.position.set(0, 0.17, 0);
  bombMesh.add(c4Led);
  bombMesh.visible = false;
  group.add(bombMesh);

  scene.add(group);

  return {
    def,
    group,
    colliders,
    raycastMeshes,
    trainingTargets,
    bombMesh,
    update: (dt: number, elapsed: number) => {
      for (const fn of animators) fn(dt, elapsed);
    },
    dispose: () => {
      scene.remove(group);
      disposables.forEach((d) => d.dispose());
    },
  };
}
