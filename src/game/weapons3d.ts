import * as THREE from 'three';
import { OperatorDef, SkinDef, WeaponDef } from './types';
import { createMuzzleFlashTexture } from './textures';

export interface BuiltWeapon {
  group: THREE.Group;
  muzzlePoint: THREE.Object3D;
  ejectionPort: THREE.Object3D;
  muzzleFlash: THREE.Group;
  magazine: THREE.Mesh;
  boltHandle: THREE.Mesh;
  magBaseY: number;
  boltBaseZ: number;
}

const sharedFlashTex = createMuzzleFlashTexture();

export function buildWeaponModel(
  weapon: WeaponDef,
  skin: SkinDef,
  options?: { includeArms?: boolean; operator?: OperatorDef },
): BuiltWeapon {
  const group = new THREE.Group();

  const primaryMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(skin.primaryColor),
    metalness: skin.metalness,
    roughness: skin.roughness,
    clearcoat: skin.rarity === 'Legendary' || skin.rarity === 'Elite' || skin.rarity === 'Epic' ? 0.55 : 0.15,
    clearcoatRoughness: 0.25,
  });

  const secondaryMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(skin.secondaryColor),
    metalness: Math.min(0.92, skin.metalness + 0.14),
    roughness: Math.max(0.18, skin.roughness - 0.1),
  });

  const accentMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(skin.accentColor),
    metalness: Math.max(0.75, skin.metalness),
    roughness: 0.18,
    clearcoat: 0.4,
  });

  const darkSteelMat = new THREE.MeshStandardMaterial({
    color: 0x15181d,
    metalness: 0.88,
    roughness: 0.3,
  });

  const rubberMat = new THREE.MeshStandardMaterial({
    color: 0x121418,
    metalness: 0.05,
    roughness: 0.88,
  });

  const opticGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0x67e8f9,
    metalness: 0.08,
    roughness: 0.04,
    transparent: true,
    opacity: 0.22,
    emissive: 0x0ea5e9,
    emissiveIntensity: 0.28,
  });

  const isPistol = weapon.category === 'pistol';
  const isSmg = weapon.category === 'smg';
  const isSniper = weapon.category === 'sniper';
  const isShotgun = weapon.category === 'shotgun';

  const recLen = isPistol ? 0.25 : isSmg ? 0.39 : isSniper ? 0.58 : isShotgun ? 0.52 : 0.5;
  const recH = isPistol ? 0.072 : isSniper ? 0.095 : 0.09;
  const recW = isPistol ? 0.044 : isShotgun ? 0.07 : 0.062;

  // Lower receiver
  const lower = new THREE.Mesh(new THREE.BoxGeometry(recW * 0.94, recH * 0.56, recLen * 0.9), secondaryMat);
  lower.position.set(0, -recH * 0.22, 0.02);
  lower.castShadow = true;
  group.add(lower);

  // Upper receiver
  const receiver = new THREE.Mesh(new THREE.BoxGeometry(recW, recH * 0.58, recLen), primaryMat);
  receiver.position.set(0, recH * 0.24, 0);
  receiver.castShadow = true;
  group.add(receiver);

  // Machined chamfer side ribs
  const sideRibL = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.022, recLen * 0.78), accentMat);
  sideRibL.position.set(-recW * 0.5 - 0.002, 0.018, -0.01);
  group.add(sideRibL);
  const sideRibR = sideRibL.clone();
  sideRibR.position.x = recW * 0.5 + 0.002;
  group.add(sideRibR);

  // Picatinny rail teeth along top
  const railBase = new THREE.Mesh(new THREE.BoxGeometry(recW * 0.54, 0.014, recLen * 0.94), darkSteelMat);
  railBase.position.set(0, recH * 0.54, -0.02);
  group.add(railBase);

  const teethCount = isPistol ? 0 : 8;
  for (let i = 0; i < teethCount; i++) {
    const tooth = new THREE.Mesh(new THREE.BoxGeometry(recW * 0.58, 0.009, 0.018), darkSteelMat);
    tooth.position.set(0, recH * 0.555, -recLen * 0.42 + i * (recLen * 0.8 / teethCount));
    group.add(tooth);
  }

  // Barrel & muzzle assembly
  const barrelLen = isPistol ? 0.14 : isSmg ? 0.25 : isSniper ? 0.72 : isShotgun ? 0.44 : 0.4;
  const barrelRadius = isShotgun ? 0.022 : isSniper ? 0.016 : 0.0135;

  const barrel = new THREE.Mesh(
    new THREE.CylinderGeometry(barrelRadius, barrelRadius * 1.15, barrelLen, 14),
    darkSteelMat,
  );
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.02, -recLen * 0.5 - barrelLen * 0.5 + 0.04);
  group.add(barrel);

  // Handguard + cooling vents + foregrip / laser module
  if (!isPistol) {
    const hgLen = isSmg ? 0.18 : isSniper ? 0.34 : isShotgun ? 0.3 : 0.28;
    const handguard = new THREE.Mesh(
      new THREE.BoxGeometry(recW * 0.92, recH * 0.72, hgLen),
      primaryMat,
    );
    handguard.position.set(0, 0.008, -recLen * 0.5 - hgLen * 0.42);
    group.add(handguard);

    // Side venting slots
    for (let v = 0; v < 3; v++) {
      const slot = new THREE.Mesh(new THREE.BoxGeometry(recW * 0.98, 0.016, 0.042), darkSteelMat);
      slot.position.set(0, 0.008, -recLen * 0.5 - 0.04 - v * 0.072);
      group.add(slot);
    }

    // Tactical laser / light box (PEQ style) on right rail for AR & SMG
    if (weapon.category === 'ar' || weapon.category === 'smg') {
      const peq = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.028, 0.085), secondaryMat);
      peq.position.set(recW * 0.5 + 0.014, 0.026, -recLen * 0.5 - 0.16);
      group.add(peq);

      const lensDot = new THREE.Mesh(
        new THREE.CircleGeometry(0.007, 8),
        new THREE.MeshBasicMaterial({ color: 0x22c55e }),
      );
      lensDot.rotation.y = Math.PI;
      lensDot.position.set(recW * 0.5 + 0.014, 0.026, -recLen * 0.5 - 0.204);
      group.add(lensDot);

      // Vertical tactical grip
      const foregrip = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.115, 0.04), rubberMat);
      foregrip.position.set(0, -0.078, -recLen * 0.5 - 0.13);
      foregrip.rotation.x = 0.12;
      group.add(foregrip);
    } else if (isShotgun) {
      const pump = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.19, 12), rubberMat);
      pump.rotation.x = Math.PI / 2;
      pump.position.set(0, -0.03, -recLen * 0.5 - 0.19);
      group.add(pump);
    } else if (isSniper) {
      // Folded bipod legs under barrel
      for (const side of [-1, 1]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.22, 8), darkSteelMat);
        leg.rotation.x = Math.PI / 2 + 0.08;
        leg.position.set(side * 0.032, -0.032, -recLen * 0.5 - 0.26);
        group.add(leg);
      }
    }
  }

  // Suppressor or fluted muzzle brake
  const hasSuppressor = weapon.id === 'mk14' || weapon.id === 'm9t';
  const muzzleZ = -recLen * 0.5 - barrelLen + 0.03;
  const muzzleDevice = new THREE.Mesh(
    new THREE.CylinderGeometry(
      hasSuppressor ? 0.023 : barrelRadius * 1.55,
      hasSuppressor ? 0.023 : barrelRadius * 1.35,
      hasSuppressor ? 0.19 : 0.068,
      14,
    ),
    hasSuppressor ? secondaryMat : accentMat,
  );
  muzzleDevice.rotation.x = Math.PI / 2;
  muzzleDevice.position.set(0, 0.02, muzzleZ - (hasSuppressor ? 0.06 : 0));
  group.add(muzzleDevice);

  // Pistol grip with rubberized texture block
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.155, 0.056), rubberMat);
  grip.position.set(0, -0.105, isPistol ? 0.06 : 0.115);
  grip.rotation.x = -0.26;
  group.add(grip);

  // Trigger guard
  const guard = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.038, 0.084), darkSteelMat);
  guard.position.set(0, -0.06, isPistol ? 0.005 : 0.048);
  group.add(guard);

  // Magazine
  let magazine: THREE.Mesh;
  if (isPistol) {
    magazine = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.11, 0.042), darkSteelMat);
    magazine.position.set(0, -0.105, 0.065);
    magazine.rotation.x = -0.26;
  } else if (isShotgun) {
    magazine = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.017, 0.36, 12), accentMat);
    magazine.rotation.x = Math.PI / 2;
    magazine.position.set(0, -0.026, -recLen * 0.5 - 0.13);
  } else {
    const magH = isSniper ? 0.125 : isSmg ? 0.23 : 0.21;
    magazine = new THREE.Mesh(new THREE.BoxGeometry(0.038, magH, 0.072), secondaryMat);
    magazine.position.set(0, -0.12, -0.055);
    magazine.rotation.x = weapon.id === 'vx47' ? 0.24 : 0.08;
    // Accent floorplate
    const basePlate = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.02, 0.076), accentMat);
    basePlate.position.set(0, -magH * 0.5, 0);
    magazine.add(basePlate);
  }
  const magBaseY = magazine.position.y;
  group.add(magazine);

  // Stock
  if (!isPistol) {
    const stockLen = isSmg ? 0.19 : 0.29;
    const stock = new THREE.Mesh(
      new THREE.BoxGeometry(recW * 0.72, 0.072, stockLen),
      primaryMat,
    );
    stock.position.set(0, 0.0, recLen * 0.5 + stockLen * 0.48);
    group.add(stock);

    const buttpad = new THREE.Mesh(
      new THREE.BoxGeometry(recW * 0.86, 0.135, 0.032),
      rubberMat,
    );
    buttpad.position.set(0, -0.02, recLen * 0.5 + stockLen - 0.01);
    group.add(buttpad);

    const cheek = new THREE.Mesh(
      new THREE.BoxGeometry(recW * 0.76, 0.032, stockLen * 0.5),
      accentMat,
    );
    cheek.position.set(0, 0.044, recLen * 0.5 + stockLen * 0.35);
    group.add(cheek);
  }

  // Optics
  if (isSniper) {
    const mount = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.04, 0.19), darkSteelMat);
    mount.position.set(0, recH * 0.5 + 0.026, -0.01);
    group.add(mount);

    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.028, 0.36, 18), darkSteelMat);
    tube.rotation.x = Math.PI / 2;
    tube.position.set(0, recH * 0.5 + 0.068, -0.02);
    group.add(tube);

    const bell = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.032, 0.088, 18), accentMat);
    bell.rotation.x = Math.PI / 2;
    bell.position.set(0, recH * 0.5 + 0.068, -0.18);
    group.add(bell);

    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.01, 18), opticGlassMat);
    lens.rotation.x = Math.PI / 2;
    lens.position.set(0, recH * 0.5 + 0.068, -0.22);
    group.add(lens);

    // Elevation & windage adjustment turrets
    const turretTop = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.028, 12), accentMat);
    turretTop.position.set(0, recH * 0.5 + 0.1, -0.01);
    group.add(turretTop);
  } else if (weapon.category === 'ar' || weapon.category === 'smg') {
    const holoBase = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.022, 0.09), darkSteelMat);
    holoBase.position.set(0, recH * 0.5 + 0.02, 0.03);
    group.add(holoBase);

    const hoodL = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.05, 0.058), darkSteelMat);
    hoodL.position.set(-0.025, recH * 0.5 + 0.052, 0.03);
    group.add(hoodL);
    const hoodR = hoodL.clone();
    hoodR.position.x = 0.025;
    group.add(hoodR);

    const hoodTop = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.009, 0.058), accentMat);
    hoodTop.position.set(0, recH * 0.5 + 0.076, 0.03);
    group.add(hoodTop);

    const glass = new THREE.Mesh(new THREE.PlaneGeometry(0.042, 0.042), opticGlassMat);
    glass.position.set(0, recH * 0.5 + 0.052, 0.02);
    group.add(glass);

    const dot = new THREE.Mesh(
      new THREE.SphereGeometry(0.0055, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0xff2a2a }),
    );
    dot.position.set(0, recH * 0.5 + 0.052, 0.02);
    group.add(dot);
  } else {
    const front = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.026, 0.016), accentMat);
    front.position.set(0, recH * 0.5 + 0.02, -recLen * 0.45);
    group.add(front);
    const rear = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.022, 0.016), darkSteelMat);
    rear.position.set(0, recH * 0.5 + 0.018, recLen * 0.36);
    group.add(rear);
  }

  // Animated bolt / charging handle & shell ejection port
  const boltHandle = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.016, 0.028), accentMat);
  boltHandle.position.set(recW * 0.5 + 0.02, 0.022, 0.04);
  const boltBaseZ = boltHandle.position.z;
  group.add(boltHandle);

  const ejectionPort = new THREE.Object3D();
  ejectionPort.position.set(recW * 0.5 + 0.04, 0.025, 0.0);
  group.add(ejectionPort);

  // Muzzle anchor + multi-plane radial flash
  const muzzlePoint = new THREE.Object3D();
  muzzlePoint.position.set(0, 0.02, muzzleZ - (hasSuppressor ? 0.16 : 0.045));
  group.add(muzzlePoint);

  const muzzleFlash = new THREE.Group();
  muzzleFlash.position.copy(muzzlePoint.position);
  const flashMat = new THREE.MeshBasicMaterial({
    map: sharedFlashTex,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const fSize = isSniper ? 0.55 : isShotgun ? 0.62 : 0.38;
  const f1 = new THREE.Mesh(new THREE.PlaneGeometry(fSize, fSize), flashMat);
  const f2 = new THREE.Mesh(new THREE.PlaneGeometry(fSize * 1.1, fSize * 0.6), flashMat);
  f2.rotation.y = Math.PI / 2;
  const f3 = new THREE.Mesh(new THREE.PlaneGeometry(fSize * 1.1, fSize * 0.6), flashMat);
  f3.rotation.x = Math.PI / 2;
  muzzleFlash.add(f1, f2, f3);
  muzzleFlash.visible = false;
  group.add(muzzleFlash);

  // First-person gloved arms + tactical watch
  if (options?.includeArms) {
    const op = options.operator;
    const sleeveMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(op?.suitColor ?? '#2d3b4a'),
      roughness: 0.86,
      metalness: 0.04,
    });
    const gloveMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(op?.gloveColor ?? '#181c22'),
      roughness: 0.6,
      metalness: 0.2,
    });
    const patchMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(op?.accentColor ?? '#38bdf8'),
      roughness: 0.35,
      metalness: 0.35,
    });

    // Right arm & glove
    const rArm = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.095, 0.44), sleeveMat);
    rArm.position.set(0.11, -0.17, 0.34);
    rArm.rotation.set(0.24, -0.26, 0.08);
    group.add(rArm);

    const rHand = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.068, 0.115), gloveMat);
    rHand.position.set(0.02, -0.1, 0.12);
    group.add(rHand);

    // Knuckle guard
    const rKnuckle = new THREE.Mesh(new THREE.BoxGeometry(0.074, 0.018, 0.032), darkSteelMat);
    rKnuckle.position.set(0.02, -0.065, 0.11);
    group.add(rKnuckle);

    // Left arm & tactical wristwatch
    const lArm = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.09, 0.46), sleeveMat);
    lArm.position.set(-0.17, -0.16, 0.06);
    lArm.rotation.set(0.18, 0.62, -0.12);
    group.add(lArm);

    const watchBand = new THREE.Mesh(new THREE.BoxGeometry(0.098, 0.098, 0.028), darkSteelMat);
    watchBand.position.set(-0.082, -0.115, -0.095);
    watchBand.rotation.set(0.18, 0.62, -0.12);
    group.add(watchBand);

    const watchFace = new THREE.Mesh(
      new THREE.BoxGeometry(0.036, 0.01, 0.036),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8 }),
    );
    watchFace.position.set(-0.082, -0.064, -0.095);
    watchFace.rotation.set(0.18, 0.62, -0.12);
    group.add(watchFace);

    const lHand = new THREE.Mesh(new THREE.BoxGeometry(0.074, 0.064, 0.115), gloveMat);
    lHand.position.set(-0.02, -0.056, isPistol ? 0.04 : -0.22);
    group.add(lHand);

    const cuff = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.025, 0.032), patchMat);
    cuff.position.set(0.075, -0.135, 0.18);
    cuff.rotation.set(0.24, -0.26, 0.08);
    group.add(cuff);
  }

  return {
    group,
    muzzlePoint,
    ejectionPort,
    muzzleFlash,
    magazine,
    boltHandle,
    magBaseY,
    boltBaseZ,
  };
}
