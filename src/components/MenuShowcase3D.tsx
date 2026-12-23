import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { OPERATOR_LOOKUP, SKIN_LOOKUP, WEAPON_LOOKUP } from '../game/data';
import { buildOperatorModel } from '../game/operator3d';
import { createGroundPbr } from '../game/textures';
import { buildWeaponModel } from '../game/weapons3d';

interface Props {
  mode: 'menu' | 'weapon' | 'operator';
  weaponId?: string;
  skinId?: string;
  operatorId?: string;
  interactive?: boolean;
  className?: string;
}

function isSoftwareWebGL(): boolean {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const gpu = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export function MenuShowcase3D({
  mode,
  weaponId = 'vx47',
  skinId = 'gilded_damascus',
  operatorId = 'warden',
  interactive = false,
  className = 'w-full h-full',
}: Props) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const subjectRef = useRef<THREE.Group | null>(null);
  const rotRef = useRef({ yaw: mode === 'weapon' ? 0.68 : -0.34, pitch: 0.08, dragging: false, lastX: 0, lastY: 0 });
  const sceneRef = useRef<THREE.Scene | null>(null);

  const buildSubject = (scene: THREE.Scene) => {
    if (subjectRef.current) {
      scene.remove(subjectRef.current);
      subjectRef.current = null;
    }

    const holder = new THREE.Group();
    if (mode === 'weapon') {
      const w = WEAPON_LOOKUP[weaponId] || WEAPON_LOOKUP.vx47;
      const s = SKIN_LOOKUP[skinId] || SKIN_LOOKUP.factory;
      const built = buildWeaponModel(w, s);
      built.group.scale.setScalar(2.6);
      holder.add(built.group);
      holder.position.set(0, 0.25, 0);
    } else {
      const op = OPERATOR_LOOKUP[operatorId] || OPERATOR_LOOKUP.warden;
      const built = buildOperatorModel(op, op.faction);
      const px = mode === 'menu' ? 1.45 : 0;
      const pz = mode === 'menu' ? -0.35 : 0;
      built.group.position.set(px, -1.04, pz);
      built.group.scale.setScalar(1.26);
      holder.add(built.group);

      // Tactical pedestal with glowing rim ring
      const ped = new THREE.Mesh(
        new THREE.CylinderGeometry(1.18, 1.4, 0.16, 36),
        new THREE.MeshStandardMaterial({ color: 0x161c24, metalness: 0.78, roughness: 0.28 }),
      );
      ped.position.set(px, -1.12, pz);
      holder.add(ped);

      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(1.22, 0.028, 10, 56),
        new THREE.MeshStandardMaterial({ color: 0xe5a00d, emissive: 0xe5a00d, emissiveIntensity: 0.55 }),
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.set(px, -1.03, pz);
      holder.add(ring);
    }

    scene.add(holder);
    subjectRef.current = holder;
  };

  useEffect(() => {
    if (sceneRef.current) buildSubject(sceneRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, weaponId, skinId, operatorId]);

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;
    const swGl = isSoftwareWebGL();

    const renderer = new THREE.WebGLRenderer({ antialias: !swGl, alpha: true, powerPreference: 'high-performance' });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.18;
    renderer.setPixelRatio(swGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(el.clientWidth || 640, el.clientHeight || 480);
    el.innerHTML = '';
    el.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    sceneRef.current = scene;
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

    let dustPoints: THREE.Points | null = null;
    if (mode === 'menu') {
      scene.background = new THREE.Color('#090c10');
      scene.fog = new THREE.FogExp2('#090c10', 0.045);

      const floorPbr = createGroundPbr('#131921', '#1e2733', '#0b0e13', true, 10, renderer.capabilities.getMaxAnisotropy());
      const floor = new THREE.Mesh(
        new THREE.PlaneGeometry(42, 42),
        new THREE.MeshStandardMaterial({
          map: floorPbr.map,
          bumpMap: floorPbr.bumpMap,
          bumpScale: 0.08,
          roughness: 0.34,
          metalness: 0.52,
        }),
      );
      floor.rotation.x = -Math.PI / 2;
      floor.position.y = -1.2;
      scene.add(floor);

      // Hangar structural steel ribs & warm amber overhead light bars
      const pillarMat = new THREE.MeshStandardMaterial({ color: 0x161d26, roughness: 0.65, metalness: 0.45 });
      const stripMat = new THREE.MeshBasicMaterial({ color: 0xe5a00d });
      for (const px of [-6.8, -2.4, 3.6, 7.8]) {
        const p = new THREE.Mesh(new THREE.BoxGeometry(0.85, 11, 0.9), pillarMat);
        p.position.set(px, 4.2, -8.5);
        scene.add(p);
        const strip = new THREE.Mesh(new THREE.BoxGeometry(0.12, 4.8, 0.12), stripMat);
        strip.position.set(px, 2.2, -8.0);
        scene.add(strip);
      }

      // Soft volumetric spotlight cone descending over the operator pedestal
      const beam = new THREE.Mesh(
        new THREE.ConeGeometry(2.8, 8.2, 24, 1, true),
        new THREE.MeshBasicMaterial({
          color: 0xffe4b0,
          transparent: true,
          opacity: 0.055,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
        }),
      );
      beam.position.set(1.45, 2.9, -0.35);
      scene.add(beam);

      // Floating dust motes catching hangar light
      const dCount = 120;
      const dGeo = new THREE.BufferGeometry();
      const dArr = new Float32Array(dCount * 3);
      for (let i = 0; i < dCount; i++) {
        dArr[i * 3] = (Math.random() - 0.5) * 14;
        dArr[i * 3 + 1] = -0.8 + Math.random() * 6;
        dArr[i * 3 + 2] = -6 + Math.random() * 9;
      }
      dGeo.setAttribute('position', new THREE.BufferAttribute(dArr, 3));
      dustPoints = new THREE.Points(
        dGeo,
        new THREE.PointsMaterial({ color: 0xfde68a, size: 0.055, transparent: true, opacity: 0.42, depthWrite: false }),
      );
      scene.add(dustPoints);
    }

    const camera = new THREE.PerspectiveCamera(42, (el.clientWidth || 640) / Math.max(1, el.clientHeight || 480), 0.1, 60);
    camera.position.set(0, mode === 'weapon' ? 0.35 : 0.42, mode === 'weapon' ? 3.2 : 4.65);

    const key = new THREE.DirectionalLight(0xffe8c2, 2.6);
    key.position.set(4, 6, 5);
    scene.add(key);

    const fill = new THREE.HemisphereLight(0x9bc4e8, 0x1e2228, 1.05);
    scene.add(fill);

    const rim = new THREE.DirectionalLight(0x38bdf8, 1.8);
    rim.position.set(-5, 3, -4);
    scene.add(rim);

    const amberRim = new THREE.PointLight(0xe5a00d, 14, 16, 1.5);
    amberRim.position.set(2.5, 2.5, 1.5);
    scene.add(amberRim);

    buildSubject(scene);

    const onDown = (e: PointerEvent) => {
      if (!interactive) return;
      rotRef.current.dragging = true;
      rotRef.current.lastX = e.clientX;
      rotRef.current.lastY = e.clientY;
    };
    const onMove = (e: PointerEvent) => {
      if (!rotRef.current.dragging) return;
      const dx = e.clientX - rotRef.current.lastX;
      const dy = e.clientY - rotRef.current.lastY;
      rotRef.current.lastX = e.clientX;
      rotRef.current.lastY = e.clientY;
      rotRef.current.yaw += dx * 0.01;
      rotRef.current.pitch = THREE.MathUtils.clamp(rotRef.current.pitch + dy * 0.006, -0.5, 0.5);
    };
    const onUp = () => {
      rotRef.current.dragging = false;
    };

    const onResize = () => {
      const w = el.clientWidth || 640;
      const h = Math.max(1, el.clientHeight || 480);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };

    renderer.domElement.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('resize', onResize);

    let frameId = 0;
    let disposed = false;
    let t = 0;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl?.fenceSync) {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const st = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (st === gl.UNSIGNALED) frameId = window.setTimeout(poll, 5);
        else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const tick = () => {
      if (disposed) return;
      t += 0.014;
      if (subjectRef.current) {
        if (!rotRef.current.dragging) {
          if (mode === 'weapon') rotRef.current.yaw += 0.006;
          else if (mode === 'operator') rotRef.current.yaw += 0.004;
          else rotRef.current.yaw = -0.3 + Math.sin(t * 0.42) * 0.22;
        }
        subjectRef.current.rotation.y = rotRef.current.yaw;
        subjectRef.current.rotation.x = mode === 'weapon' ? rotRef.current.pitch : 0;
        if (mode === 'weapon') {
          subjectRef.current.position.y = 0.22 + Math.sin(t * 1.15) * 0.045;
        }
      }
      if (dustPoints) {
        dustPoints.rotation.y = t * 0.02;
      }
      renderer.render(scene, camera);
      if (swGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    };

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      renderer.domElement.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('resize', onResize);
      pmrem.dispose();
      renderer.dispose();
      sceneRef.current = null;
      subjectRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, interactive]);

  return <div ref={mountRef} className={`${className} ${interactive ? 'cursor-grab active:cursor-grabbing touch-none-strict' : 'pointer-events-none'}`} />;
}
