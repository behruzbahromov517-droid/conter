import * as THREE from 'three';
import { OperatorDef, Team } from './types';
import { createContactShadowTexture } from './textures';

export interface BuiltOperator {
  group: THREE.Group;
  headMesh: THREE.Mesh;
  bodyMesh: THREE.Mesh;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  rightArm: THREE.Group;
  leftArm: THREE.Group;
  hitMeshes: THREE.Mesh[];
  nameSprite?: THREE.Sprite;
  hpBarGroup?: THREE.Group;
  hpBarFill?: THREE.Mesh;
  updateHp: (hp: number, maxHp: number) => void;
  flashHit: () => void;
}

const sharedShadowTex = createContactShadowTexture();

function createLabelSprite(text: string, color: string): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 56;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 56);

  ctx.fillStyle = 'rgba(9,12,16,0.78)';
  ctx.fillRect(22, 10, 212, 36);
  ctx.strokeStyle = color;
  ctx.lineWidth = 3;
  ctx.strokeRect(22, 10, 212, 36);

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 21px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text.slice(0, 14), 128, 28);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(1.28, 0.28, 1);
  return sprite;
}

export function buildOperatorModel(
  operator: OperatorDef,
  team: Team,
  options?: { entityId?: string; label?: string; showHp?: boolean },
): BuiltOperator {
  const group = new THREE.Group();
  const teamAccent = team === 'vanguard' ? '#38bdf8' : '#ef4444';

  const suitMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(operator.suitColor),
    roughness: 0.84,
    metalness: 0.06,
  });

  const armorMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(operator.armorColor),
    roughness: 0.42,
    metalness: 0.48,
  });

  const accentMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(teamAccent),
    roughness: 0.3,
    metalness: 0.35,
    emissive: new THREE.Color(teamAccent),
    emissiveIntensity: 0.35,
  });

  const visorMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(operator.visorColor),
    roughness: 0.1,
    metalness: 0.92,
    clearcoat: 1.0,
    emissive: new THREE.Color(operator.visorColor),
    emissiveIntensity: 0.6,
  });

  const skinMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(operator.skinTone),
    roughness: 0.72,
    metalness: 0.02,
  });

  const gunMat = new THREE.MeshStandardMaterial({
    color: 0x191e24,
    roughness: 0.32,
    metalness: 0.82,
  });

  const hitMeshes: THREE.Mesh[] = [];
  const tagHit = (mesh: THREE.Mesh, zone: 'head' | 'body') => {
    mesh.userData = {
      entityId: options?.entityId ?? '',
      hitZone: zone,
    };
    hitMeshes.push(mesh);
  };

  // Ground contact shadow
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.25, 1.25),
    new THREE.MeshBasicMaterial({
      map: sharedShadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.62,
    }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.025;
  group.add(shadow);

  // Articulated legs with knee pads and combat boots
  const makeLeg = (xOffset: number) => {
    const legGroup = new THREE.Group();
    legGroup.position.set(xOffset, 0.85, 0);

    const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.44, 0.24), suitMat);
    thigh.position.set(0, -0.22, 0);
    thigh.castShadow = true;
    tagHit(thigh, 'body');
    legGroup.add(thigh);

    // Thigh holster / utility pouch
    const pouch = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.18, 0.14), armorMat);
    pouch.position.set(xOffset < 0 ? -0.12 : 0.12, -0.22, 0);
    legGroup.add(pouch);

    const kneePad = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 0.09), armorMat);
    kneePad.position.set(0, -0.44, -0.115);
    legGroup.add(kneePad);

    const shin = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.36, 0.22), suitMat);
    shin.position.set(0, -0.6, 0);
    shin.castShadow = true;
    tagHit(shin, 'body');
    legGroup.add(shin);

    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.15, 0.32), armorMat);
    boot.position.set(0, -0.78, -0.05);
    boot.castShadow = true;
    legGroup.add(boot);

    return legGroup;
  };

  const leftLeg = makeLeg(-0.14);
  const rightLeg = makeLeg(0.14);
  group.add(leftLeg, rightLeg);

  // Utility battle belt
  const belt = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.14, 0.31), armorMat);
  belt.position.set(0, 0.89, 0);
  group.add(belt);

  // Torso
  const bodyMesh = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.56, 0.3), suitMat);
  bodyMesh.position.set(0, 1.21, 0);
  bodyMesh.castShadow = true;
  tagHit(bodyMesh, 'body');
  group.add(bodyMesh);

  // Ballistic plate carrier + chest mag pouches
  const vest = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.45, 0.36), armorMat);
  vest.position.set(0, 1.22, 0);
  vest.castShadow = true;
  tagHit(vest, 'body');
  group.add(vest);

  for (let m = -1; m <= 1; m++) {
    const magPouch = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.14, 0.08), suitMat);
    magPouch.position.set(m * 0.13, 1.11, -0.19);
    group.add(magPouch);
  }

  // Radio backpack + antenna whip
  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.4, 0.18), armorMat);
  pack.position.set(0, 1.24, 0.25);
  pack.castShadow = true;
  group.add(pack);
  const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.014, 0.52, 6), gunMat);
  antenna.position.set(0.12, 1.62, 0.28);
  group.add(antenna);

  // Glowing team ID bar
  const chestStripe = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.05, 0.025), accentMat);
  chestStripe.position.set(0, 1.35, -0.19);
  group.add(chestStripe);

  // Head, ballistic helmet, NVG mount, visor & comms mic
  const headMesh = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.3, 0.28), skinMat);
  headMesh.position.set(0, 1.66, 0);
  headMesh.castShadow = true;
  tagHit(headMesh, 'head');
  group.add(headMesh);

  const mask = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.14, 0.29), suitMat);
  mask.position.set(0, 1.56, -0.01);
  tagHit(mask, 'head');
  group.add(mask);

  const helmet = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.21, 0.35), armorMat);
  helmet.position.set(0, 1.76, 0.01);
  helmet.castShadow = true;
  tagHit(helmet, 'head');
  group.add(helmet);

  // Helmet side rails + NVG binocular mount
  const nvgMount = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.08, 0.09), gunMat);
  nvgMount.position.set(0, 1.78, -0.19);
  group.add(nvgMount);
  const nvgL = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.1, 10), gunMat);
  nvgL.rotation.x = Math.PI / 2;
  nvgL.position.set(-0.045, 1.81, -0.23);
  group.add(nvgL);
  const nvgR = nvgL.clone();
  nvgR.position.x = 0.045;
  group.add(nvgR);

  const helmetBand = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.036, 0.36), accentMat);
  helmetBand.position.set(0, 1.74, 0.01);
  group.add(helmetBand);

  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.095, 0.05), visorMat);
  visor.position.set(0, 1.67, -0.145);
  tagHit(visor, 'head');
  group.add(visor);

  // Right arm + carried rifle with optic & suppressor
  const rightArm = new THREE.Group();
  rightArm.position.set(0.34, 1.42, 0);
  const rShoulder = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.17, 0.23), armorMat);
  rightArm.add(rShoulder);
  const rTrim = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.045, 0.15), accentMat);
  rTrim.position.set(0, 0.02, 0);
  rightArm.add(rTrim);
  const rSleeve = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.44, 0.15), suitMat);
  rSleeve.position.set(0, -0.22, -0.12);
  rSleeve.rotation.x = 1.05;
  tagHit(rSleeve, 'body');
  rightArm.add(rSleeve);

  const rifleBody = new THREE.Mesh(new THREE.BoxGeometry(0.064, 0.095, 0.72), gunMat);
  rifleBody.position.set(-0.14, -0.24, -0.45);
  rightArm.add(rifleBody);
  const rifleOptic = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.045, 0.1), armorMat);
  rifleOptic.position.set(-0.14, -0.17, -0.35);
  rightArm.add(rifleOptic);
  const rifleMag = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.17, 0.06), gunMat);
  rifleMag.position.set(-0.14, -0.34, -0.38);
  rightArm.add(rifleMag);
  const rifleSupp = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.2, 10), gunMat);
  rifleSupp.rotation.x = Math.PI / 2;
  rifleSupp.position.set(-0.14, -0.22, -0.88);
  rightArm.add(rifleSupp);
  group.add(rightArm);

  // Left arm
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.34, 1.42, 0);
  const lShoulder = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.17, 0.23), armorMat);
  leftArm.add(lShoulder);
  const lTrim = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.045, 0.15), accentMat);
  lTrim.position.set(0, 0.02, 0);
  leftArm.add(lTrim);
  const lSleeve = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.44, 0.15), suitMat);
  lSleeve.position.set(0.1, -0.24, -0.18);
  lSleeve.rotation.set(1.05, -0.35, 0);
  tagHit(lSleeve, 'body');
  leftArm.add(lSleeve);
  group.add(leftArm);

  // Name sprite & compact world HP bar
  let nameSprite: THREE.Sprite | undefined;
  let hpBarGroup: THREE.Group | undefined;
  let hpBarFill: THREE.Mesh | undefined;

  if (options?.label) {
    nameSprite = createLabelSprite(options.label, teamAccent);
    nameSprite.position.set(0, 2.28, 0);
    group.add(nameSprite);

    if (options.showHp !== false) {
      hpBarGroup = new THREE.Group();
      hpBarGroup.position.set(0, 2.08, 0);
      const bg = new THREE.Mesh(
        new THREE.PlaneGeometry(0.86, 0.085),
        new THREE.MeshBasicMaterial({ color: 0x090c10, transparent: true, opacity: 0.78, side: THREE.DoubleSide }),
      );
      hpBarFill = new THREE.Mesh(
        new THREE.PlaneGeometry(0.82, 0.055),
        new THREE.MeshBasicMaterial({ color: team === 'vanguard' ? 0x38bdf8 : 0xef4444, side: THREE.DoubleSide }),
      );
      hpBarFill.position.z = 0.005;
      hpBarGroup.add(bg, hpBarFill);
      group.add(hpBarGroup);
    }
  }

  const hpFillMat = hpBarFill?.material as THREE.MeshBasicMaterial | undefined;
  const baseTeamColor = team === 'vanguard' ? 0x38bdf8 : 0xef4444;

  const updateHp = (hp: number, maxHp: number) => {
    if (!hpBarFill || !hpBarGroup) return;
    const ratio = Math.max(0.01, Math.min(1, hp / Math.max(1, maxHp)));
    hpBarFill.scale.x = ratio;
    hpBarFill.position.x = -(1 - ratio) * 0.41;
    if (hpFillMat) {
      hpFillMat.color.setHex(ratio <= 0.3 ? 0xff2a2a : ratio <= 0.6 ? 0xf59e0b : baseTeamColor);
    }
  };

  let flashTimer: number | null = null;
  const flashHit = () => {
    armorMat.emissive.setHex(0xffffff);
    armorMat.emissiveIntensity = 0.7;
    suitMat.emissive.setHex(0xef4444);
    suitMat.emissiveIntensity = 0.35;
    if (flashTimer !== null) window.clearTimeout(flashTimer);
    flashTimer = window.setTimeout(() => {
      armorMat.emissive.setHex(0x000000);
      armorMat.emissiveIntensity = 0;
      suitMat.emissive.setHex(0x000000);
      suitMat.emissiveIntensity = 0;
      flashTimer = null;
    }, 95);
  };

  return {
    group,
    headMesh,
    bodyMesh,
    leftLeg,
    rightLeg,
    rightArm,
    leftArm,
    hitMeshes,
    nameSprite,
    hpBarGroup,
    hpBarFill,
    updateHp,
    flashHit,
  };
}
