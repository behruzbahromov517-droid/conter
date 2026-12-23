import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GameAudio } from './audio';
import {
  GAME_MODE_MAP,
  OPERATOR_LOOKUP,
  SKIN_LOOKUP,
  WEAPON_LOOKUP,
  WEAPONS,
} from './data';
import { buildMapScene, BuiltMap } from './maps3d';
import { MultiplayerClient } from './net';
import { buildOperatorModel, BuiltOperator } from './operator3d';
import { createBulletHoleTexture } from './textures';
import {
  GameModeId,
  GameSettings,
  HudSnapshot,
  KillfeedEntry,
  MapId,
  MatchSummary,
  MinimapEntity,
  PlayerProfile,
  RoomInfo,
  ScoreboardPlayer,
  Team,
  WeaponDef,
} from './types';
import { buildWeaponModel, BuiltWeapon } from './weapons3d';

interface ActorEntity {
  id: string;
  username: string;
  team: Team;
  isBot: boolean;
  isRemoteHuman: boolean;
  operatorId: string;
  weaponId: string;
  x: number;
  y: number;
  z: number;
  targetX: number;
  targetY: number;
  targetZ: number;
  yaw: number;
  pitch: number;
  crouching: boolean;
  alive: boolean;
  hp: number;
  maxHp: number;
  kills: number;
  deaths: number;
  headshots: number;
  score: number;
  respawnAt: number;
  nextShotAt: number;
  nextDecisionAt: number;
  patrolX: number;
  patrolZ: number;
  strafeDir: number;
  walkPhase: number;
  model: BuiltOperator;
}

interface TracerBeam {
  mesh: THREE.Line;
  expiresAt: number;
}

interface SparkParticle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  spin?: number;
  gravity?: number;
  bounce?: boolean;
}

const BOT_NAMES_VANGUARD = ['K. Novak [BOT]', 'T. Sato [BOT]', 'M. Carter [BOT]', 'L. Becker [BOT]', 'S. Verma [BOT]'];
const BOT_NAMES_PHANTOM = ['R. Silva [BOT]', 'D. Volkov [BOT]', 'N. Haddad [BOT]', 'J. Park [BOT]', 'A. Rossi [BOT]'];

const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _normal = new THREE.Vector3();
const _zAxis = new THREE.Vector3(0, 0, 1);

function detectSoftwareGl(): boolean {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export interface EngineLaunchOptions {
  mode: GameModeId;
  mapId: MapId;
  team: Team;
  profile: PlayerProfile;
  settings: GameSettings;
  audio: GameAudio;
  net?: MultiplayerClient | null;
  room?: RoomInfo | null;
  isMultiplayer?: boolean;
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onMatchEnd: (summary: MatchSummary) => void;
}

export class EliteWarfareEngine {
  private container: HTMLElement;
  private opts: EngineLaunchOptions;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private pmrem: THREE.PMREMGenerator;
  private isSoftwareGl: boolean;
  private builtMap!: BuiltMap;

  // Viewmodel rig attached to camera
  private weaponPivot = new THREE.Group();
  private currentViewWeapon: BuiltWeapon | null = null;
  private primaryWeaponId: string;
  private secondaryWeaponId: string;
  private activeSlot: 'primary' | 'secondary' = 'primary';
  private activeWeapon: WeaponDef;

  // Ammo & combat state
  private ammoState: Record<'primary' | 'secondary', { mag: number; reserve: number }>;
  private reloading = false;
  private reloadStartAt = 0;
  private inspecting = false;
  private inspectStartAt = 0;
  private lastShotAt = 0;
  private muzzleFlashUntil = 0;
  private recoilKickZ = 0;
  private recoilPitchVel = 0;
  private recoilYawVel = 0;
  private ads = false;
  private adsLerp = 0;

  // Local player physics
  private px = 0;
  private py = 0;
  private pz = -28;
  private pvx = 0;
  private pvy = 0;
  private pvz = 0;
  private yaw = Math.PI;
  private pitch = 0;
  private onGround = true;
  private crouching = false;
  private sprinting = false;
  private playerHp = 100;
  private readonly maxHp = 100;
  private playerAlive = true;
  private respawnAt = 0;
  private walkBobTime = 0;
  private footstepTimer = 0;

  // Match stats
  private localKills = 0;
  private localDeaths = 0;
  private localHeadshots = 0;
  private localScore = 0;
  private round = 1;
  private scores = { vanguard: 0, phantom: 0 };
  private timeLeftSec: number;
  private phase: 'active' | 'roundEnd' | 'ended' = 'active';
  private roundBanner: string | null = null;
  private roundEndResumeAt = 0;

  // Bomb objective
  private bombPlanted = false;
  private bombSite: 'A' | 'B' | null = null;
  private bombPos = new THREE.Vector3();
  private bombExplodeAt = 0;
  private bombBeepAt = 0;
  private interactHold = false;
  private interactProgress = 0;
  private interactKind: 'plant' | 'defuse' | null = null;

  // Training metrics
  private trainingShots = 0;
  private trainingHits = 0;
  private trainingHeadshots = 0;
  private trainingStreak = 0;

  // Feedback
  private hitMarker: 'none' | 'hit' | 'headshot' | 'kill' = 'none';
  private hitMarkerUntil = 0;
  private damageFlash = 0;
  private damageDir = 0;
  private killfeed: KillfeedEntry[] = [];

  // Actors & VFX
  private actors = new Map<string, ActorEntity>();
  private tracers: TracerBeam[] = [];
  private sparks: SparkParticle[] = [];
  private bulletHoles: THREE.Mesh[] = [];
  private muzzleLight = new THREE.PointLight(0xffb84d, 0, 14, 2);
  private raycaster = new THREE.Raycaster();
  private sharedSparkGeo = new THREE.BoxGeometry(0.075, 0.075, 0.075);
  private sharedSparkMat = new THREE.MeshBasicMaterial({ color: 0xfbbf24 });
  private sharedBloodMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
  private sharedGoldMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
  private sharedShellGeo = new THREE.CylinderGeometry(0.014, 0.014, 0.048, 6);
  private sharedShellMat = new THREE.MeshStandardMaterial({ color: 0xd9a441, metalness: 0.9, roughness: 0.22 });
  private bulletHoleGeo = new THREE.PlaneGeometry(0.16, 0.16);
  private bulletHoleMat = new THREE.MeshBasicMaterial({
    map: createBulletHoleTexture(),
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  private boltKick = 0;
  private landDip = 0;
  private switchDip = 0;
  private camRoll = 0;
  private sprintFovBoost = 0;
  private elapsedSec = 0;
  private wasOnGround = true;
  private multiKillCount = 0;
  private multiKillUntil = 0;
  private killStreakBanner: string | null = null;
  private killStreakBannerUntil = 0;

  // Input state (desktop + mobile)
  private keys = new Set<string>();
  private mouseDown = false;
  private touchMoveX = 0;
  private touchMoveY = 0;
  private touchFiring = false;
  private pointerLocked = false;

  // Loop & housekeeping
  private frameId = 0;
  private lastTime = performance.now();
  private lastHudPush = 0;
  private lastNetPush = 0;
  private fpsSamples = 0;
  private fpsTimer = 0;
  private currentFps = 60;
  private disposed = false;
  private netUnsub: (() => void) | null = null;
  private boundKeyDown: (e: KeyboardEvent) => void;
  private boundKeyUp: (e: KeyboardEvent) => void;
  private boundMouseMove: (e: MouseEvent) => void;
  private boundMouseDown: (e: MouseEvent) => void;
  private boundMouseUp: (e: MouseEvent) => void;
  private boundContextMenu: (e: MouseEvent) => void;
  private boundPointerLock: () => void;
  private boundResize: () => void;
  private boundContextLost: (e: Event) => void;

  constructor(container: HTMLElement, opts: EngineLaunchOptions) {
    this.container = container;
    this.opts = opts;
    this.isSoftwareGl = detectSoftwareGl();

    const modeDef = GAME_MODE_MAP[opts.mode];
    this.timeLeftSec = modeDef.roundTimeSec;

    this.primaryWeaponId = opts.profile.equippedPrimary || 'vx47';
    this.secondaryWeaponId = opts.profile.equippedSecondary || 'm9t';
    this.activeWeapon = WEAPON_LOOKUP[this.primaryWeaponId] || WEAPONS[0];
    const secWeapon = WEAPON_LOOKUP[this.secondaryWeaponId] || WEAPONS[8];
    this.ammoState = {
      primary: { mag: this.activeWeapon.magazine, reserve: this.activeWeapon.reserveAmmo },
      secondary: { mag: secWeapon.magazine, reserve: secWeapon.reserveAmmo },
    };

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl && opts.settings.graphicsPreset !== 'low',
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    const presetScale =
      opts.settings.graphicsPreset === 'low' ? 0.75 :
      opts.settings.graphicsPreset === 'medium' ? 0.9 :
      opts.settings.graphicsPreset === 'ultra' ? 1.25 : 1.0;
    const dpr = this.isSoftwareGl
      ? 1
      : Math.min(window.devicePixelRatio || 1, 2) * Math.min(1.25, opts.settings.resolutionScale * presetScale);
    this.renderer.setPixelRatio(Math.max(0.65, Math.min(2, dpr)));
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && opts.settings.shadowQuality !== 'low';
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    container.innerHTML = '';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = this.pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

    this.camera = new THREE.PerspectiveCamera(
      opts.settings.fov || 75,
      (container.clientWidth || window.innerWidth) / Math.max(1, container.clientHeight || window.innerHeight),
      0.08,
      280,
    );
    this.camera.rotation.order = 'YXZ';
    this.scene.add(this.camera);
    this.camera.add(this.weaponPivot);
    this.muzzleLight.position.set(0, 0.1, -0.8);
    this.camera.add(this.muzzleLight);

    // Build map
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.builtMap = buildMapScene(opts.mapId, this.scene, maxAniso, {
      isTraining: opts.mode === 'training',
      shadowsEnabled: this.renderer.shadowMap.enabled,
    });

    // Attach weapon viewmodel
    this.rebuildViewWeapon();

    // Spawn local player & bots / remote players
    this.spawnLocalPlayer();
    this.setupMatchEntities();

    // Start ambient audio
    opts.audio.unlock();
    opts.audio.startAmbience(this.builtMap.def.ambientType);

    // Pre-warm shaders on real GPUs
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Bind network listeners
    if (opts.isMultiplayer && opts.net) {
      this.netUnsub = opts.net.subscribe((msg) => this.handleNetMessage(msg));
    }

    // Bind DOM events
    this.boundKeyDown = (e) => this.onKeyDown(e);
    this.boundKeyUp = (e) => this.onKeyUp(e);
    this.boundMouseMove = (e) => this.onMouseMove(e);
    this.boundMouseDown = (e) => this.onMouseDown(e);
    this.boundMouseUp = (e) => this.onMouseUp(e);
    this.boundContextMenu = (e) => e.preventDefault();
    this.boundPointerLock = () => {
      this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
      if (!this.pointerLocked) this.mouseDown = false;
    };
    this.boundResize = () => this.onResize();
    this.boundContextLost = (e) => e.preventDefault();

    window.addEventListener('keydown', this.boundKeyDown);
    window.addEventListener('keyup', this.boundKeyUp);
    window.addEventListener('mousemove', this.boundMouseMove);
    this.renderer.domElement.addEventListener('mousedown', this.boundMouseDown);
    window.addEventListener('mouseup', this.boundMouseUp);
    this.renderer.domElement.addEventListener('contextmenu', this.boundContextMenu);
    document.addEventListener('pointerlockchange', this.boundPointerLock);
    window.addEventListener('resize', this.boundResize);
    this.renderer.domElement.addEventListener('webglcontextlost', this.boundContextLost);

    this.pushHud(true);
    this.lastTime = performance.now();
    this.tick();
  }

  public requestPointerLock(): void {
    try {
      this.opts.audio.unlock();
      if (this.renderer.domElement.requestPointerLock) {
        this.renderer.domElement.requestPointerLock();
      }
    } catch {
      // mobile browsers don't support pointer lock — touch controls handle aim
    }
  }

  public releasePointerLock(): void {
    if (document.pointerLockElement === this.renderer.domElement) {
      document.exitPointerLock?.();
    }
  }

  public updateSettings(settings: GameSettings): void {
    this.opts.settings = settings;
    this.opts.audio.updateSettings(settings);
    this.camera.fov = this.ads ? this.activeWeapon.adsFov : settings.fov;
    this.camera.updateProjectionMatrix();
  }

  // Mobile / Touch API
  public setTouchMove(x: number, y: number): void {
    this.touchMoveX = Math.max(-1, Math.min(1, x));
    this.touchMoveY = Math.max(-1, Math.min(1, y));
  }

  public addLookDelta(dx: number, dy: number, isTouch = true): void {
    if (!this.playerAlive || this.phase === 'ended') return;
    const sens = isTouch ? this.opts.settings.touchSensitivity * 0.0052 : this.opts.settings.mouseSensitivity * 0.0024;
    const adsMult = this.ads ? 0.55 : 1;
    const ySign = this.opts.settings.invertY ? -1 : 1;
    this.yaw -= dx * sens * adsMult;
    this.pitch = THREE.MathUtils.clamp(this.pitch - dy * sens * adsMult * ySign, -1.48, 1.48);
  }

  public setTouchFire(firing: boolean): void {
    this.touchFiring = firing;
    if (firing) this.opts.audio.unlock();
  }

  public toggleAds(): void {
    this.ads = !this.ads;
  }

  public triggerReload(): void {
    this.startReload();
  }

  public triggerJump(): void {
    if (this.onGround && this.playerAlive) {
      this.pvy = 7.4;
      this.onGround = false;
      this.opts.audio.playFootstep(true);
    }
  }

  public toggleCrouch(): void {
    this.crouching = !this.crouching;
  }

  public triggerInspect(): void {
    if (this.reloading || !this.playerAlive) return;
    this.inspecting = true;
    this.inspectStartAt = performance.now();
    this.opts.audio.playInspect();
  }

  public switchSlot(slot: 'primary' | 'secondary'): void {
    if (slot === this.activeSlot) return;
    this.activeSlot = slot;
    const wid = slot === 'primary' ? this.primaryWeaponId : this.secondaryWeaponId;
    this.activeWeapon = WEAPON_LOOKUP[wid] || WEAPONS[0];
    this.reloading = false;
    this.inspecting = false;
    this.ads = false;
    this.switchDip = 0.16;
    this.rebuildViewWeapon();
    this.opts.audio.playUiClick();
  }

  public selectWeaponById(weaponId: string): void {
    const w = WEAPON_LOOKUP[weaponId];
    if (!w) return;
    if (w.slot === 'primary') {
      this.primaryWeaponId = w.id;
      this.ammoState.primary = { mag: w.magazine, reserve: w.reserveAmmo };
      this.activeSlot = 'primary';
    } else {
      this.secondaryWeaponId = w.id;
      this.ammoState.secondary = { mag: w.magazine, reserve: w.reserveAmmo };
      this.activeSlot = 'secondary';
    }
    this.activeWeapon = w;
    this.reloading = false;
    this.inspecting = false;
    this.rebuildViewWeapon();
    this.opts.audio.playUiClick();
  }

  public setInteractHold(holding: boolean): void {
    this.interactHold = holding;
  }

  private rebuildViewWeapon(): void {
    if (this.currentViewWeapon) {
      this.weaponPivot.remove(this.currentViewWeapon.group);
    }
    const skinId = this.opts.profile.equippedSkins[this.activeWeapon.id] || 'factory';
    const skin = SKIN_LOOKUP[skinId] || SKIN_LOOKUP.factory;
    const operator = OPERATOR_LOOKUP[this.opts.profile.equippedOperator];
    this.currentViewWeapon = buildWeaponModel(this.activeWeapon, skin, { includeArms: true, operator });
    this.weaponPivot.add(this.currentViewWeapon.group);
  }

  private spawnLocalPlayer(): void {
    const spawns = this.builtMap.def.spawns[this.opts.team];
    const [sx, sy, sz] = this.opts.mode === 'training' ? [0, 0, -25] : spawns[0];
    this.px = sx;
    this.py = sy;
    this.pz = sz;
    this.pvx = 0;
    this.pvy = 0;
    this.pvz = 0;
    this.yaw = this.opts.team === 'vanguard' || this.opts.mode === 'training' ? Math.PI : 0;
    this.pitch = 0;
    this.playerHp = this.maxHp;
    this.playerAlive = true;
    this.crouching = false;
    const pW = WEAPON_LOOKUP[this.primaryWeaponId] || WEAPONS[0];
    const sW = WEAPON_LOOKUP[this.secondaryWeaponId] || WEAPONS[8];
    this.ammoState = {
      primary: { mag: pW.magazine, reserve: pW.reserveAmmo },
      secondary: { mag: sW.magazine, reserve: sW.reserveAmmo },
    };
    this.reloading = false;
    this.multiKillCount = 0;
    this.killStreakBanner = null;
  }

  private setupMatchEntities(): void {
    // Clear existing actors
    for (const actor of this.actors.values()) {
      this.scene.remove(actor.model.group);
    }
    this.actors.clear();

    const modeDef = GAME_MODE_MAP[this.opts.mode];
    if (this.opts.mode === 'training') return;

    const myTeam = this.opts.team;
    const enemyTeam: Team = myTeam === 'vanguard' ? 'phantom' : 'vanguard';

    // Spawn remote human players from multiplayer room
    const remotePlayers = this.opts.room?.players.filter((p) => p.id !== this.opts.profile.playerId) ?? [];
    remotePlayers.forEach((rp) => {
      this.createActor({
        id: rp.id,
        username: rp.username,
        team: rp.team,
        isBot: false,
        isRemoteHuman: true,
        operatorId: rp.operatorId || 'wraith',
        weaponId: rp.weaponId || 'vx47',
        x: rp.x,
        y: rp.y,
        z: rp.z,
        yaw: rp.yaw,
      });
    });

    const allowBots = !this.opts.isMultiplayer || Boolean(this.opts.room?.fillWithBots);
    if (!allowBots) return;

    const opPool = Object.keys(OPERATOR_LOOKUP);
    const botWeaponPool = ['vx47', 'mk14', 'viper9x', 'kestrel', 'breacher12'];

    if (this.opts.mode === 'ffa') {
      const totalBots = Math.max(0, 7 - remotePlayers.length);
      for (let i = 0; i < totalBots; i++) {
        const angle = (i / Math.max(1, totalBots)) * Math.PI * 2;
        const r = 20 + (i % 2) * 8;
        this.createActor({
          id: `bot-ffa-${i}`,
          username: [...BOT_NAMES_PHANTOM, ...BOT_NAMES_VANGUARD][i % 10],
          team: 'phantom',
          isBot: true,
          isRemoteHuman: false,
          operatorId: opPool[i % opPool.length],
          weaponId: botWeaponPool[i % botWeaponPool.length],
          x: Math.cos(angle) * r,
          y: 0,
          z: Math.sin(angle) * r,
          yaw: angle + Math.PI / 2,
        });
      }
      return;
    }

    const desiredPerTeam = modeDef.id === 'duel' ? 1 : 5;
    const myHumanCount = 1 + remotePlayers.filter((p) => p.team === myTeam).length;
    const enemyHumanCount = remotePlayers.filter((p) => p.team === enemyTeam).length;

    const allyBotsNeeded = Math.max(0, desiredPerTeam - myHumanCount);
    const enemyBotsNeeded = Math.max(0, desiredPerTeam - enemyHumanCount);

    const allySpawns = this.builtMap.def.spawns[myTeam];
    const enemySpawns = this.builtMap.def.spawns[enemyTeam];

    for (let i = 0; i < allyBotsNeeded; i++) {
      const [sx, sy, sz] = allySpawns[(i + 1) % allySpawns.length];
      this.createActor({
        id: `bot-ally-${i}`,
        username: BOT_NAMES_VANGUARD[i % BOT_NAMES_VANGUARD.length],
        team: myTeam,
        isBot: true,
        isRemoteHuman: false,
        operatorId: opPool[i % 3],
        weaponId: botWeaponPool[i % botWeaponPool.length],
        x: sx,
        y: sy,
        z: sz,
        yaw: myTeam === 'vanguard' ? Math.PI : 0,
      });
    }

    for (let i = 0; i < enemyBotsNeeded; i++) {
      const [sx, sy, sz] = enemySpawns[i % enemySpawns.length];
      this.createActor({
        id: `bot-enemy-${i}`,
        username: BOT_NAMES_PHANTOM[i % BOT_NAMES_PHANTOM.length],
        team: enemyTeam,
        isBot: true,
        isRemoteHuman: false,
        operatorId: opPool[3 + (i % 3)],
        weaponId: botWeaponPool[(i + 1) % botWeaponPool.length],
        x: sx,
        y: sy,
        z: sz,
        yaw: enemyTeam === 'vanguard' ? Math.PI : 0,
      });
    }
  }

  private createActor(params: {
    id: string;
    username: string;
    team: Team;
    isBot: boolean;
    isRemoteHuman: boolean;
    operatorId: string;
    weaponId: string;
    x: number;
    y: number;
    z: number;
    yaw: number;
  }): ActorEntity {
    const op = OPERATOR_LOOKUP[params.operatorId] || OPERATOR_LOOKUP.wraith;
    const model = buildOperatorModel(op, params.team, {
      entityId: params.id,
      label: params.username.replace(' [BOT]', ''),
    });
    model.group.position.set(params.x, params.y, params.z);
    model.group.rotation.y = params.yaw;
    this.scene.add(model.group);

    const actor: ActorEntity = {
      id: params.id,
      username: params.username,
      team: params.team,
      isBot: params.isBot,
      isRemoteHuman: params.isRemoteHuman,
      operatorId: params.operatorId,
      weaponId: params.weaponId,
      x: params.x,
      y: params.y,
      z: params.z,
      targetX: params.x,
      targetY: params.y,
      targetZ: params.z,
      yaw: params.yaw,
      pitch: 0,
      crouching: false,
      alive: true,
      hp: 100,
      maxHp: 100,
      kills: 0,
      deaths: 0,
      headshots: 0,
      score: 0,
      respawnAt: 0,
      nextShotAt: performance.now() + 900 + Math.random() * 600,
      nextDecisionAt: performance.now() + 500 + Math.random() * 1000,
      patrolX: (Math.random() - 0.5) * 32,
      patrolZ: (Math.random() - 0.5) * 32,
      strafeDir: Math.random() > 0.5 ? 1 : -1,
      walkPhase: Math.random() * Math.PI * 2,
      model,
    };

    this.actors.set(actor.id, actor);
    return actor;
  }

  private handleNetMessage(msg: Record<string, unknown>): void {
    const type = String(msg.type || '');
    if (type === 'player:moved') {
      const id = String(msg.id || '');
      const actor = this.actors.get(id);
      if (actor && actor.isRemoteHuman) {
        actor.targetX = Number(msg.x ?? actor.x);
        actor.targetY = Number(msg.y ?? actor.y);
        actor.targetZ = Number(msg.z ?? actor.z);
        actor.yaw = Number(msg.yaw ?? actor.yaw);
        actor.pitch = Number(msg.pitch ?? actor.pitch);
        actor.crouching = Boolean(msg.crouching);
      }
      return;
    }

    if (type === 'player:fired') {
      const ox = Number(msg.ox || 0);
      const oy = Number(msg.oy || 1.5);
      const oz = Number(msg.oz || 0);
      const dx = Number(msg.dx || 0);
      const dy = Number(msg.dy || 0);
      const dz = Number(msg.dz || -1);
      const wid = String(msg.weaponId || 'vx47');
      const w = WEAPON_LOOKUP[wid] || WEAPONS[0];
      const dist = Math.hypot(ox - this.px, oz - this.pz);
      this.opts.audio.playShot(w.category, Math.max(0.08, 1 - dist / 65));
      this.spawnTracer(new THREE.Vector3(ox, oy, oz), new THREE.Vector3(ox + dx * 45, oy + dy * 45, oz + dz * 45), 0xfbbf24);
      return;
    }

    if (type === 'player:damaged') {
      const targetId = String(msg.targetId || '');
      if (targetId === this.opts.profile.playerId) {
        this.playerHp = Number(msg.hp ?? this.playerHp);
        this.damageFlash = 0.75;
        this.opts.audio.playDamageTaken();
      } else {
        const actor = this.actors.get(targetId);
        if (actor) {
          actor.hp = Number(msg.hp ?? actor.hp);
          actor.model.updateHp(actor.hp, actor.maxHp);
          actor.model.flashHit();
        }
      }
      return;
    }

    if (type === 'player:killed') {
      const killerId = String(msg.attackerId || '');
      const targetId = String(msg.targetId || '');
      const killerName = String(msg.attackerName || 'Player');
      const targetName = String(msg.targetName || 'Player');
      const hs = Boolean(msg.headshot);
      const wid = String(msg.weaponId || 'vx47');

      if (targetId === this.opts.profile.playerId) {
        this.playerAlive = false;
        this.localDeaths += 1;
        if (GAME_MODE_MAP[this.opts.mode].respawn) {
          this.respawnAt = performance.now() + 2200;
        }
      } else {
        const victim = this.actors.get(targetId);
        if (victim) {
          victim.alive = false;
          victim.deaths += 1;
          victim.model.group.visible = false;
        }
      }

      if (killerId === this.opts.profile.playerId) {
        this.localKills += 1;
        this.localScore += hs ? 150 : 100;
        if (hs) this.localHeadshots += 1;
        this.registerKillStreak(hs);
        this.setHitMarker('kill');
        this.opts.audio.playHitmarker(hs, true);
      } else {
        const killer = this.actors.get(killerId);
        if (killer) {
          killer.kills += 1;
          killer.score += hs ? 150 : 100;
        }
      }

      if (msg.scores && typeof msg.scores === 'object') {
        const s = msg.scores as { vanguard: number; phantom: number };
        this.scores = { vanguard: s.vanguard, phantom: s.phantom };
      }

      this.pushKillfeed({
        id: `${Date.now()}-${Math.random()}`,
        killer: killerName,
        killerTeam: this.actors.get(killerId)?.team ?? this.opts.team,
        victim: targetName,
        victimTeam: this.actors.get(targetId)?.team ?? (this.opts.team === 'vanguard' ? 'phantom' : 'vanguard'),
        weaponName: WEAPON_LOOKUP[wid]?.name ?? 'Rifle',
        headshot: hs,
        ts: Date.now(),
      });
      return;
    }

    if (type === 'player:respawned') {
      const id = String(msg.id || '');
      if (id === this.opts.profile.playerId) {
        this.spawnLocalPlayer();
      } else {
        const actor = this.actors.get(id);
        if (actor) {
          actor.alive = true;
          actor.hp = actor.maxHp;
          actor.model.updateHp(actor.hp, actor.maxHp);
          actor.model.group.visible = true;
        }
      }
      return;
    }

    if (type === 'room:update' && msg.room && typeof msg.room === 'object') {
      const room = msg.room as RoomInfo;
      if (room.players && Array.isArray(room.players)) {
        const remoteIds = new Set<string>();
        for (const rp of room.players) {
          if (rp.id === this.opts.profile.playerId) continue;
          remoteIds.add(rp.id);
          const existing = this.actors.get(rp.id);
          if (!existing) {
            this.createActor({
              id: rp.id,
              username: rp.username,
              team: rp.team,
              isBot: false,
              isRemoteHuman: true,
              operatorId: rp.operatorId || 'wraith',
              weaponId: rp.weaponId || 'vx47',
              x: rp.x,
              y: rp.y,
              z: rp.z,
              yaw: rp.yaw,
            });
          } else if (existing.isRemoteHuman) {
            existing.username = rp.username;
            existing.team = rp.team;
            existing.alive = rp.alive;
            existing.hp = rp.hp;
            existing.model.updateHp(existing.hp, existing.maxHp);
            existing.model.group.visible = rp.alive && rp.connected !== false;
          }
        }
        // Remove remote humans who permanently left the room
        for (const [id, actor] of this.actors.entries()) {
          if (actor.isRemoteHuman && !remoteIds.has(id)) {
            this.scene.remove(actor.model.group);
            this.actors.delete(id);
          }
        }
      }
      return;
    }

    if (type === 'bomb:exploded') {
      this.bombPlanted = false;
      this.builtMap.bombMesh.visible = false;
      this.roundBanner = 'CHARGE DETONATED';
      this.opts.audio.playExplosion();
      return;
    }

    if (type === 'bomb:planted') {
      const b = msg.bomb as { site: 'A' | 'B'; x: number; y: number; z: number; explodeAt: number };
      this.bombPlanted = true;
      this.bombSite = b.site;
      this.bombPos.set(b.x, b.y, b.z);
      this.bombExplodeAt = b.explodeAt;
      this.builtMap.bombMesh.position.set(b.x, b.y, b.z);
      this.builtMap.bombMesh.visible = true;
      this.roundBanner = `CHARGE PLANTED — SITE ${b.site}`;
      this.opts.audio.playBombBeep(true);
      return;
    }

    if (type === 'bomb:defused') {
      this.bombPlanted = false;
      this.builtMap.bombMesh.visible = false;
      this.roundBanner = 'CHARGE DEFUSED';
      this.opts.audio.playRoundEnd(this.opts.team === 'vanguard');
      return;
    }

    if (type === 'round:ended') {
      const winner = msg.winner as Team;
      const room = msg.room as RoomInfo | undefined;
      if (room) {
        this.scores = { ...room.scores };
        this.round = room.round;
      }
      this.startNextRound(winner === this.opts.team);
      return;
    }

    if (type === 'match:ended') {
      const winner = msg.winner as Team | string;
      const room = msg.room as RoomInfo | undefined;
      if (room) this.scores = { ...room.scores };
      const won = this.opts.mode === 'ffa' ? winner === this.opts.profile.playerId : winner === this.opts.team;
      this.finishMatch(won);
    }
  }

  private onKeyDown(e: KeyboardEvent): void {
    const code = e.code;
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(code)) {
      e.preventDefault();
    }
    this.keys.add(code);

    if (code === 'KeyR') this.startReload();
    if (code === 'KeyF') this.triggerInspect();
    if (code === 'KeyC' || code === 'ControlLeft') this.crouching = true;
    if (code === 'KeyE') this.interactHold = true;
    if (code === 'Digit1') this.switchSlot('primary');
    if (code === 'Digit2') this.switchSlot('secondary');
    if (code === 'Space' && this.onGround && this.playerAlive) {
      this.pvy = 7.4;
      this.onGround = false;
      this.opts.audio.playFootstep(true);
    }
  }

  private onKeyUp(e: KeyboardEvent): void {
    this.keys.delete(e.code);
    if (e.code === 'KeyC' || e.code === 'ControlLeft') this.crouching = false;
    if (e.code === 'KeyE') this.interactHold = false;
  }

  private onMouseMove(e: MouseEvent): void {
    if (this.opts.settings.touchMode === 'on') return;
    if (!this.pointerLocked || !this.playerAlive || this.phase === 'ended') return;
    this.addLookDelta(e.movementX, e.movementY, false);
  }

  private onMouseDown(e: MouseEvent): void {
    // Prevent synthetic mobile tap events from double-firing or requesting pointer lock
    if (this.opts.settings.touchMode === 'on' || (this.opts.settings.touchMode === 'auto' && this.isTouchDevice())) {
      return;
    }
    if (e.button === 0) {
      if (!this.pointerLocked && !this.isTouchDevice()) {
        this.requestPointerLock();
      }
      this.mouseDown = true;
      if (this.playerAlive && this.phase === 'active') {
        this.tryFire();
      }
    } else if (e.button === 2) {
      this.ads = true;
    }
  }

  private onMouseUp(e: MouseEvent): void {
    if (e.button === 0) this.mouseDown = false;
    if (e.button === 2) this.ads = false;
  }

  private isTouchDevice(): boolean {
    return typeof window !== 'undefined' && ('ontouchstart' in window || navigator.maxTouchPoints > 0);
  }

  private onResize(): void {
    if (this.disposed) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  private startReload(): void {
    const st = this.ammoState[this.activeSlot];
    if (this.reloading || st.mag >= this.activeWeapon.magazine || (st.reserve <= 0 && this.opts.mode !== 'training')) return;
    this.reloading = true;
    this.inspecting = false;
    this.ads = false;
    this.reloadStartAt = performance.now();
    this.opts.audio.playReload();
  }

  private setHitMarker(kind: 'hit' | 'headshot' | 'kill'): void {
    this.hitMarker = kind;
    this.hitMarkerUntil = performance.now() + (kind === 'kill' ? 300 : 180);
  }

  private registerKillStreak(headshot: boolean): void {
    const now = performance.now();
    if (now < this.multiKillUntil) {
      this.multiKillCount += 1;
    } else {
      this.multiKillCount = 1;
    }
    this.multiKillUntil = now + 5500;
    const label =
      this.multiKillCount >= 5 ? 'RAMPAGE' :
      this.multiKillCount === 4 ? 'QUADRA KILL' :
      this.multiKillCount === 3 ? 'TRIPLE KILL' :
      this.multiKillCount === 2 ? 'DOUBLE KILL' :
      headshot ? 'HEADSHOT' : null;
    if (label) {
      this.killStreakBanner = label;
      this.killStreakBannerUntil = now + 1850;
    }
  }

  private pushKillfeed(entry: KillfeedEntry): void {
    this.killfeed.unshift(entry);
    if (this.killfeed.length > 5) this.killfeed.pop();
  }

  private spawnTracer(from: THREE.Vector3, to: THREE.Vector3, colorHex: number): void {
    const geo = new THREE.BufferGeometry().setFromPoints([from.clone(), to.clone()]);
    const mat = new THREE.LineBasicMaterial({ color: colorHex, transparent: true, opacity: 0.72 });
    const line = new THREE.Line(geo, mat);
    this.scene.add(line);
    this.tracers.push({ mesh: line, expiresAt: performance.now() + 70 });
  }

  private spawnSparks(pos: THREE.Vector3, count = 4, matOverride?: THREE.Material): void {
    if (this.opts.settings.effectsQuality === 'low') return;
    const n = this.opts.settings.effectsQuality === 'medium' ? Math.min(2, count) : count;
    const mat = matOverride || this.sharedSparkMat;
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(this.sharedSparkGeo, mat);
      m.position.copy(pos);
      this.scene.add(m);
      this.sparks.push({
        mesh: m,
        vx: (Math.random() - 0.5) * 7,
        vy: 1.8 + Math.random() * 4.5,
        vz: (Math.random() - 0.5) * 7,
        life: 0,
        maxLife: 0.24 + Math.random() * 0.18,
        gravity: 16,
      });
    }
  }

  private spawnBulletHole(hit: THREE.Intersection): void {
    if (!hit.face) return;
    const decal = new THREE.Mesh(this.bulletHoleGeo, this.bulletHoleMat);
    _normal.copy(hit.face.normal).transformDirection(hit.object.matrixWorld);
    decal.position.copy(hit.point).addScaledVector(_normal, 0.014);
    decal.quaternion.setFromUnitVectors(_zAxis, _normal);
    decal.rotateZ(Math.random() * Math.PI * 2);
    this.scene.add(decal);
    this.bulletHoles.push(decal);
    if (this.bulletHoles.length > 60) {
      const old = this.bulletHoles.shift();
      if (old) this.scene.remove(old);
    }
  }

  private spawnShellCasing(): void {
    if (!this.currentViewWeapon || this.opts.settings.effectsQuality === 'low') return;
    const shell = new THREE.Mesh(this.sharedShellGeo, this.sharedShellMat);
    this.currentViewWeapon.ejectionPort.getWorldPosition(shell.position);
    this.scene.add(shell);
    _right.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    _forward.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const speed = 2.6 + Math.random() * 1.4;
    this.sparks.push({
      mesh: shell,
      vx: _right.x * speed + _forward.x * 0.5,
      vy: 2.2 + Math.random() * 1.2,
      vz: _right.z * speed + _forward.z * 0.5,
      life: 0,
      maxLife: 1.4,
      spin: 18,
      gravity: 15,
      bounce: true,
    });
  }

  private tryFire(): void {
    const now = performance.now();
    if (!this.playerAlive || this.reloading || this.phase !== 'active') return;
    if (now - this.lastShotAt < this.activeWeapon.fireRateMs) return;

    const st = this.ammoState[this.activeSlot];
    if (st.mag <= 0) {
      this.startReload();
      return;
    }

    this.lastShotAt = now;
    if (this.opts.mode !== 'training') st.mag -= 1;
    else {
      this.trainingShots += 1;
      st.mag = Math.max(1, st.mag - 1);
      if (st.mag <= 1) st.mag = this.activeWeapon.magazine;
    }

    this.inspecting = false;
    this.muzzleFlashUntil = now + 48;
    this.muzzleLight.intensity = this.activeWeapon.category === 'sniper' ? 28 : 18;
    this.boltKick = 0.065;
    // Purely horizontal micro kick — ZERO upward weapon climb or camera drift
    this.recoilKickZ = Math.min(0.022, this.recoilKickZ + 0.012);
    this.recoilPitchVel = 0;
    this.recoilYawVel = 0;
    this.spawnShellCasing();

    this.opts.audio.playShot(this.activeWeapon.category, 1);

    const moving = Math.hypot(this.pvx, this.pvz) > 1.2;
    const baseSpread = this.ads
      ? this.activeWeapon.category === 'shotgun'
        ? this.activeWeapon.spread * 0.65
        : 0.0012
      : moving
      ? this.activeWeapon.moveSpread * 0.45
      : this.activeWeapon.spread * 0.45;

    // Collect shootable targets
    const targetMeshes: THREE.Object3D[] = [...this.builtMap.raycastMeshes];
    if (this.opts.mode === 'training') {
      for (const tt of this.builtMap.trainingTargets) {
        if (now >= tt.downUntil) targetMeshes.push(...tt.hitMeshes);
      }
    }
    for (const actor of this.actors.values()) {
      if (!actor.alive) continue;
      if (this.opts.mode !== 'ffa' && actor.team === this.opts.team) continue;
      targetMeshes.push(...actor.model.hitMeshes);
    }

    let muzzleWorld = new THREE.Vector3();
    if (this.currentViewWeapon) {
      this.currentViewWeapon.muzzlePoint.getWorldPosition(muzzleWorld);
    } else {
      muzzleWorld.copy(this.camera.position);
    }

    // Broadcast shot event in multiplayer
    if (this.opts.isMultiplayer && this.opts.net) {
      this.camera.getWorldDirection(_dir);
      this.opts.net.send({
        type: 'player:shoot',
        ox: muzzleWorld.x,
        oy: muzzleWorld.y,
        oz: muzzleWorld.z,
        dx: _dir.x,
        dy: _dir.y,
        dz: _dir.z,
        weaponId: this.activeWeapon.id,
      });
    }

    let hitAnyTraining = false;
    for (let p = 0; p < this.activeWeapon.pellets; p++) {
      const sx = (Math.random() - 0.5) * 2 * baseSpread;
      const sy = (Math.random() - 0.5) * 2 * baseSpread;
      this.raycaster.setFromCamera(new THREE.Vector2(sx, sy), this.camera);
      this.raycaster.far = this.activeWeapon.range;

      const hits = this.raycaster.intersectObjects(targetMeshes, false);
      if (hits.length === 0) {
        _vecA.copy(this.raycaster.ray.origin).addScaledVector(this.raycaster.ray.direction, 65);
        this.spawnTracer(muzzleWorld, _vecA, 0xfde68a);
        continue;
      }

      const first = hits[0];
      this.spawnTracer(muzzleWorld, first.point, 0xfde68a);

      const ud = first.object.userData as {
        entityId?: string;
        hitZone?: 'head' | 'body';
        isTrainingTarget?: boolean;
      };

      if (ud?.entityId) {
        this.spawnSparks(first.point, ud.hitZone === 'head' ? 7 : 5, ud.hitZone === 'head' ? this.sharedGoldMat : this.sharedBloodMat);
      } else {
        this.spawnSparks(first.point, 4, this.sharedSparkMat);
        this.spawnBulletHole(first);
      }

      if (ud?.isTrainingTarget && ud.entityId) {
        const tt = this.builtMap.trainingTargets.find((t) => t.id === ud.entityId);
        if (tt && now >= tt.downUntil) {
          hitAnyTraining = true;
          const hs = ud.hitZone === 'head';
          this.trainingHits += 1;
          this.trainingStreak += 1;
          if (hs) this.trainingHeadshots += 1;
          tt.downUntil = now + 1800;
          this.localKills += 1;
          this.localScore += hs ? 150 : 100;
          this.setHitMarker(hs ? 'headshot' : 'hit');
          this.opts.audio.playHitmarker(hs, true);
        }
        continue;
      }

      if (ud?.entityId) {
        const actor = this.actors.get(ud.entityId);
        if (!actor || !actor.alive) continue;
        const hs = ud.hitZone === 'head';
        const distFalloff = Math.max(0.55, 1 - first.distance / (this.activeWeapon.range * 1.4));
        const dmg = Math.round(this.activeWeapon.damage * (hs ? this.activeWeapon.headshotMult : 1) * distFalloff);

        if (actor.isRemoteHuman && this.opts.net) {
          this.opts.net.send({
            type: 'player:hit',
            targetId: actor.id,
            damage: dmg,
            headshot: hs,
          });
          this.setHitMarker(hs ? 'headshot' : 'hit');
          this.opts.audio.playHitmarker(hs, false);
        } else {
          this.damageActor(actor, dmg, hs, this.opts.profile.username, this.opts.team, true);
        }
      }
    }

    if (this.opts.mode === 'training' && !hitAnyTraining) {
      this.trainingStreak = 0;
    }

    if (st.mag === 0) {
      this.startReload();
    }
  }

  private damageActor(
    actor: ActorEntity,
    damage: number,
    headshot: boolean,
    attackerName: string,
    attackerTeam: Team,
    isLocalAttacker: boolean,
  ): void {
    if (!actor.alive) return;
    actor.hp = Math.max(0, actor.hp - damage);
    actor.model.updateHp(actor.hp, actor.maxHp);
    actor.model.flashHit();
    const killed = actor.hp <= 0;

    if (isLocalAttacker) {
      this.setHitMarker(killed ? 'kill' : headshot ? 'headshot' : 'hit');
      this.opts.audio.playHitmarker(headshot, killed);
      if (killed) {
        this.registerKillStreak(headshot);
      }
    }

    if (killed) {
      actor.alive = false;
      actor.deaths += 1;
      actor.model.group.visible = false;
      if (GAME_MODE_MAP[this.opts.mode].respawn) {
        actor.respawnAt = performance.now() + 2400;
      }

      if (isLocalAttacker) {
        this.localKills += 1;
        this.localScore += headshot ? 150 : 100;
        if (headshot) this.localHeadshots += 1;
      }

      if (this.opts.mode === 'tdm') {
        this.scores[attackerTeam] += 1;
      }

      this.pushKillfeed({
        id: `${Date.now()}-${Math.random()}`,
        killer: attackerName,
        killerTeam: attackerTeam,
        victim: actor.username,
        victimTeam: actor.team,
        weaponName: isLocalAttacker ? this.activeWeapon.name : WEAPON_LOOKUP[actor.weaponId]?.name || 'VX-47',
        headshot,
        ts: Date.now(),
      });

      this.checkMatchRules();
    }
  }

  private damageLocalPlayer(damage: number, attackerName: string, attackerTeam: Team, fromX: number, fromZ: number): void {
    if (!this.playerAlive || this.phase !== 'active' || this.opts.mode === 'training') return;
    this.playerHp = Math.max(0, this.playerHp - damage);
    this.damageFlash = 0.85;
    this.damageDir = Math.atan2(fromX - this.px, fromZ - this.pz) - this.yaw;
    this.opts.audio.playDamageTaken();

    if (this.playerHp <= 0) {
      this.playerAlive = false;
      this.localDeaths += 1;
      if (GAME_MODE_MAP[this.opts.mode].respawn) {
        this.respawnAt = performance.now() + 2200;
      }
      if (this.opts.mode === 'tdm') {
        this.scores[attackerTeam] += 1;
      }
      this.pushKillfeed({
        id: `${Date.now()}-${Math.random()}`,
        killer: attackerName,
        killerTeam: attackerTeam,
        victim: this.opts.profile.username,
        victimTeam: this.opts.team,
        weaponName: 'VX-47 Sovereign',
        headshot: false,
        ts: Date.now(),
      });
      this.checkMatchRules();
    }
  }

  private checkMatchRules(): void {
    if (this.phase !== 'active' || this.opts.mode === 'training') return;
    const modeDef = GAME_MODE_MAP[this.opts.mode];

    if (this.opts.mode === 'tdm') {
      if (this.scores.vanguard >= modeDef.scoreLimit || this.scores.phantom >= modeDef.scoreLimit) {
        const won = this.scores[this.opts.team] >= modeDef.scoreLimit;
        this.finishMatch(won);
      }
      return;
    }

    if (this.opts.mode === 'ffa') {
      if (this.localKills >= modeDef.scoreLimit) {
        this.finishMatch(true);
        return;
      }
      for (const a of this.actors.values()) {
        if (a.kills >= modeDef.scoreLimit) {
          this.finishMatch(false);
          return;
        }
      }
      return;
    }

    // Round-based modes (competitive, duel, bomb)
    const vanAlive = (this.opts.team === 'vanguard' && this.playerAlive) || Array.from(this.actors.values()).some((a) => a.team === 'vanguard' && a.alive);
    const phanAlive = (this.opts.team === 'phantom' && this.playerAlive) || Array.from(this.actors.values()).some((a) => a.team === 'phantom' && a.alive);

    if (!vanAlive || !phanAlive) {
      // If bomb is planted and Phantom died, Vanguard still needs to defuse unless already defused!
      if (this.bombPlanted && !phanAlive && vanAlive) {
        return;
      }
      const winner: Team = vanAlive ? 'vanguard' : 'phantom';
      this.scores[winner] += 1;
      if (this.scores[winner] >= modeDef.maxRounds) {
        this.finishMatch(winner === this.opts.team);
      } else {
        this.phase = 'roundEnd';
        this.roundBanner = winner === this.opts.team ? 'ROUND WON' : 'ROUND LOST';
        this.roundEndResumeAt = performance.now() + 2600;
        this.opts.audio.playRoundEnd(winner === this.opts.team);
      }
    }
  }

  private startNextRound(_won: boolean): void {
    this.round += 1;
    this.phase = 'active';
    this.roundBanner = null;
    this.bombPlanted = false;
    this.bombSite = null;
    this.builtMap.bombMesh.visible = false;
    this.timeLeftSec = GAME_MODE_MAP[this.opts.mode].roundTimeSec;
    this.spawnLocalPlayer();

    const allySpawns = this.builtMap.def.spawns[this.opts.team];
    const enemyTeam: Team = this.opts.team === 'vanguard' ? 'phantom' : 'vanguard';
    const enemySpawns = this.builtMap.def.spawns[enemyTeam];
    let ai = 1;
    let ei = 0;

    // Clear bullet hole decals from previous round
    for (const decal of this.bulletHoles) {
      this.scene.remove(decal);
    }
    this.bulletHoles = [];

    for (const actor of this.actors.values()) {
      actor.alive = true;
      actor.hp = actor.maxHp;
      actor.model.updateHp(actor.hp, actor.maxHp);
      actor.model.group.visible = true;
      const list = actor.team === this.opts.team ? allySpawns : enemySpawns;
      const idx = actor.team === this.opts.team ? ai++ : ei++;
      const [sx, sy, sz] = list[idx % list.length];
      actor.x = sx;
      actor.y = sy;
      actor.z = sz;
      actor.targetX = sx;
      actor.targetY = sy;
      actor.targetZ = sz;
      actor.model.group.position.set(sx, sy, sz);
    }
  }

  public endMatchEarly(): void {
    if (this.phase === 'ended') return;
    const won = this.scores[this.opts.team] > this.scores[this.opts.team === 'vanguard' ? 'phantom' : 'vanguard'];
    this.finishMatch(won);
  }

  private finishMatch(won: boolean): void {
    if (this.phase === 'ended') return;
    this.phase = 'ended';
    this.releasePointerLock();
    const isPractice = this.opts.mode === 'training';
    const ratingDelta = isPractice
      ? 0
      : this.opts.mode === 'competitive'
      ? (won ? 28 + Math.min(18, this.localKills * 2) : -18 + Math.min(8, Math.floor(this.localKills / 2)))
      : won ? 14 : -8;
    const xpEarned = isPractice ? this.localKills * 10 : (won ? 180 : 90) + this.localKills * 22 + this.localHeadshots * 15;

    this.opts.onMatchEnd({
      mode: this.opts.mode,
      mapId: this.opts.mapId,
      won,
      isPractice,
      isMultiplayer: Boolean(this.opts.isMultiplayer),
      scores: { ...this.scores },
      kills: this.localKills,
      deaths: this.localDeaths,
      headshots: this.localHeadshots,
      score: this.localScore,
      ratingDelta,
      xpEarned,
      scoreboard: this.buildScoreboard(),
    });
  }

  private collidesAt(x: number, y: number, z: number, radius = 0.48, height = 1.65): boolean {
    for (const c of this.builtMap.colliders) {
      if (y + height <= c.minY + 0.05 || y >= c.maxY - 0.05) continue;
      if (x + radius > c.minX && x - radius < c.maxX && z + radius > c.minZ && z - radius < c.maxZ) {
        return true;
      }
    }
    return false;
  }

  private updatePlayer(dt: number, now: number): void {
    if (!this.playerAlive) {
      if (GAME_MODE_MAP[this.opts.mode].respawn && now >= this.respawnAt) {
        this.spawnLocalPlayer();
      }
      return;
    }

    // Read movement input (keyboard + mobile joystick)
    let ix = this.touchMoveX;
    let iz = this.touchMoveY;
    if (this.keys.has('KeyA')) ix -= 1;
    if (this.keys.has('KeyD')) ix += 1;
    if (this.keys.has('KeyW')) iz += 1;
    if (this.keys.has('KeyS')) iz -= 1;

    const inputMag = Math.hypot(ix, iz);
    if (inputMag > 1) {
      ix /= inputMag;
      iz /= inputMag;
    }

    this.sprinting = (this.keys.has('ShiftLeft') || iz > 0.88) && !this.crouching && !this.ads && inputMag > 0.2;
    const baseSpeed = 7.4 * this.activeWeapon.moveSpeedMult;
    const speed = this.crouching ? baseSpeed * 0.56 : this.ads ? baseSpeed * 0.68 : this.sprinting ? baseSpeed * 1.24 : baseSpeed;

    _forward.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    _right.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    _vecA.set(0, 0, 0).addScaledVector(_forward, iz).addScaledVector(_right, ix).multiplyScalar(speed);

    this.pvx = THREE.MathUtils.damp(this.pvx, _vecA.x, 12, dt);
    this.pvz = THREE.MathUtils.damp(this.pvz, _vecA.z, 12, dt);

    // Axis-separated horizontal collision for silky wall sliding
    const nextX = this.px + this.pvx * dt;
    if (!this.collidesAt(nextX, this.py, this.pz)) this.px = nextX;
    else this.pvx = 0;

    const nextZ = this.pz + this.pvz * dt;
    if (!this.collidesAt(this.px, this.py, nextZ)) this.pz = nextZ;
    else this.pvz = 0;

    // Gravity & ground clamp + landing camera dip
    this.pvy -= 21 * dt;
    this.py += this.pvy * dt;
    if (this.py <= 0) {
      if (!this.wasOnGround) {
        this.landDip = Math.min(0.16, Math.abs(this.pvy) * 0.018);
        this.opts.audio.playFootstep(true);
      }
      this.py = 0;
      this.pvy = 0;
      this.onGround = true;
    }
    this.wasOnGround = this.onGround;
    this.landDip = THREE.MathUtils.damp(this.landDip, 0, 12, dt);

    // Keep aim locked rock-steady — zero permanent upward recoil drift
    this.recoilPitchVel = 0;
    this.recoilYawVel = 0;

    // Camera height (crouch + subtle land dip) with locked level horizon (no wobble/roll)
    const targetEye = this.py + (this.crouching ? 1.12 : 1.62) - this.landDip * 0.4;
    this.camera.position.x = this.px;
    this.camera.position.z = this.pz;
    this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y || targetEye, targetEye, 16, dt);
    this.camRoll = 0;
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');

    // ADS + Sprint dynamic FOV interpolation
    this.adsLerp = THREE.MathUtils.damp(this.adsLerp, this.ads ? 1 : 0, 16, dt);
    this.sprintFovBoost = THREE.MathUtils.damp(this.sprintFovBoost, this.sprinting && !this.ads ? 4 : 0, 10, dt);
    const targetFov = THREE.MathUtils.lerp((this.opts.settings.fov || 75) + this.sprintFovBoost, this.activeWeapon.adsFov, this.adsLerp);
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = targetFov;
      this.camera.updateProjectionMatrix();
    }

    // Walk bob & footstep audio
    const horizSpeed = Math.hypot(this.pvx, this.pvz);
    if (this.onGround && horizSpeed > 0.9) {
      this.walkBobTime += dt * (this.sprinting ? 13 : 9);
      this.footstepTimer -= dt;
      if (this.footstepTimer <= 0) {
        this.footstepTimer = this.sprinting ? 0.31 : 0.44;
        this.opts.audio.playFootstep(this.sprinting);
      }
    }

    // Automatic firing
    if ((this.mouseDown || this.touchFiring) && (this.activeWeapon.automatic || now - this.lastShotAt > this.activeWeapon.fireRateMs + 40)) {
      this.tryFire();
    }

    // Reload completion
    if (this.reloading && now - this.reloadStartAt >= this.activeWeapon.reloadMs) {
      const st = this.ammoState[this.activeSlot];
      const needed = this.activeWeapon.magazine - st.mag;
      const take = this.opts.mode === 'training' ? needed : Math.min(needed, st.reserve);
      st.mag += take;
      if (this.opts.mode !== 'training') st.reserve -= take;
      this.reloading = false;
    }

    // Inspect duration
    if (this.inspecting && now - this.inspectStartAt > 1800) {
      this.inspecting = false;
    }

    // Bomb plant / defuse interaction
    this.updateBombInteraction(dt, now);

    // Weapon viewmodel positioning + animations
    this.updateViewWeapon(dt, now, horizSpeed);

    // Sync local state over WebSocket (~20Hz)
    if (this.opts.isMultiplayer && this.opts.net && now - this.lastNetPush >= 50) {
      this.lastNetPush = now;
      this.opts.net.send({
        type: 'player:state',
        x: this.px,
        y: this.py,
        z: this.pz,
        yaw: this.yaw,
        pitch: this.pitch,
        crouching: this.crouching,
        weaponId: this.activeWeapon.id,
      });
    }
  }

  private getNearestSite(): 'A' | 'B' | null {
    const a = this.builtMap.def.bombSites.A;
    const b = this.builtMap.def.bombSites.B;
    if (Math.hypot(this.px - a[0], this.pz - a[2]) < 4.4) return 'A';
    if (Math.hypot(this.px - b[0], this.pz - b[2]) < 4.4) return 'B';
    return null;
  }

  private updateBombInteraction(dt: number, now: number): void {
    const modeDef = GAME_MODE_MAP[this.opts.mode];
    if (!modeDef.hasBomb) {
      this.interactProgress = 0;
      this.interactKind = null;
      return;
    }

    if (this.bombPlanted) {
      if (now >= this.bombBeepAt) {
        const left = Math.max(0, (this.bombExplodeAt - now) / 1000);
        this.opts.audio.playBombBeep(left < 10);
        this.bombBeepAt = now + Math.max(180, Math.min(1000, left * 42));
      }
      if (!this.opts.isMultiplayer && now >= this.bombExplodeAt) {
        this.bombPlanted = false;
        this.builtMap.bombMesh.visible = false;
        this.opts.audio.playExplosion();
        this.scores.phantom += 1;
        if (this.scores.phantom >= modeDef.maxRounds) {
          this.finishMatch(this.opts.team === 'phantom');
        } else {
          this.phase = 'roundEnd';
          this.roundBanner = 'CHARGE DETONATED';
          this.roundEndResumeAt = now + 2600;
        }
      }
    }

    const canPlant = !this.bombPlanted && this.opts.team === 'phantom' && this.getNearestSite() !== null;
    const canDefuse = this.bombPlanted && this.opts.team === 'vanguard' && Math.hypot(this.px - this.bombPos.x, this.pz - this.bombPos.z) < 4.2;

    if (this.interactHold && (canPlant || canDefuse)) {
      this.interactKind = canPlant ? 'plant' : 'defuse';
      const duration = canPlant ? 2.4 : 3.2;
      this.interactProgress = Math.min(1, this.interactProgress + dt / duration);

      if (this.interactProgress >= 1) {
        this.interactProgress = 0;
        if (canPlant) {
          const site = this.getNearestSite() || 'A';
          if (this.opts.isMultiplayer && this.opts.net) {
            this.opts.net.send({ type: 'bomb:plant', site, x: this.px, y: this.py, z: this.pz });
          } else {
            this.bombPlanted = true;
            this.bombSite = site;
            this.bombPos.set(this.px, 0, this.pz);
            this.bombExplodeAt = now + 40000;
            this.builtMap.bombMesh.position.set(this.px, 0, this.pz);
            this.builtMap.bombMesh.visible = true;
            this.roundBanner = `CHARGE PLANTED — SITE ${site}`;
            this.opts.audio.playBombBeep(true);
          }
        } else if (canDefuse) {
          if (this.opts.isMultiplayer && this.opts.net) {
            this.opts.net.send({ type: 'bomb:defuse' });
          } else {
            this.bombPlanted = false;
            this.builtMap.bombMesh.visible = false;
            this.scores.vanguard += 1;
            this.opts.audio.playRoundEnd(this.opts.team === 'vanguard');
            if (this.scores.vanguard >= modeDef.maxRounds) {
              this.finishMatch(this.opts.team === 'vanguard');
            } else {
              this.phase = 'roundEnd';
              this.roundBanner = 'CHARGE DEFUSED';
              this.roundEndResumeAt = now + 2600;
            }
          }
        }
      }
    } else {
      this.interactProgress = 0;
      this.interactKind = null;
    }
  }

  private updateViewWeapon(dt: number, now: number, _horizSpeed: number): void {
    if (!this.currentViewWeapon) return;
    this.recoilKickZ = THREE.MathUtils.damp(this.recoilKickZ, 0, 26, dt);

    const isSniperAds = this.activeWeapon.category === 'sniper' && this.adsLerp > 0.55;
    this.currentViewWeapon.group.visible = !isSniperAds;

    // Rock-steady weapon placement: zero sway, zero bob, zero upward tilt.
    // In ADS, weapon sits cleanly below the center optic overlay so the reticle is 100% unobstructed.
    this.switchDip = THREE.MathUtils.damp(this.switchDip, 0, 14, dt);
    let targetX = THREE.MathUtils.lerp(0.24, 0, this.adsLerp);
    let targetY = THREE.MathUtils.lerp(-0.22, -0.255, this.adsLerp) - this.switchDip;
    let targetZ = THREE.MathUtils.lerp(-0.42, -0.35, this.adsLerp) + this.recoilKickZ;
    let rotX = 0;
    let rotY = 0;
    let rotZ = 0;

    if (this.reloading) {
      const p = Math.min(1, (now - this.reloadStartAt) / this.activeWeapon.reloadMs);
      const dip = Math.sin(p * Math.PI);
      targetY -= dip * 0.14;
      rotX += dip * 0.32;
      rotZ -= dip * 0.2;
      // Animated magazine drop & insert
      this.currentViewWeapon.magazine.position.y = this.currentViewWeapon.magBaseY - dip * 0.22;
    } else {
      this.currentViewWeapon.magazine.position.y = THREE.MathUtils.damp(
        this.currentViewWeapon.magazine.position.y,
        this.currentViewWeapon.magBaseY,
        18,
        dt,
      );
      if (this.inspecting) {
        const p = Math.min(1, (now - this.inspectStartAt) / 1800);
        const wave = Math.sin(p * Math.PI);
        targetX -= wave * 0.1;
        targetY += wave * 0.04;
        rotY += wave * 0.78;
        rotZ += wave * 0.42;
      }
    }

    // Animated bolt blowback on fire
    this.boltKick = THREE.MathUtils.damp(this.boltKick, 0, 28, dt);
    this.currentViewWeapon.boltHandle.position.z = this.currentViewWeapon.boltBaseZ + this.boltKick;

    this.weaponPivot.position.x = THREE.MathUtils.damp(this.weaponPivot.position.x, targetX, 20, dt);
    this.weaponPivot.position.y = THREE.MathUtils.damp(this.weaponPivot.position.y, targetY, 20, dt);
    this.weaponPivot.position.z = THREE.MathUtils.damp(this.weaponPivot.position.z, targetZ, 28, dt);
    this.weaponPivot.rotation.x = THREE.MathUtils.damp(this.weaponPivot.rotation.x, rotX, 20, dt);
    this.weaponPivot.rotation.y = THREE.MathUtils.damp(this.weaponPivot.rotation.y, rotY, 16, dt);
    this.weaponPivot.rotation.z = THREE.MathUtils.damp(this.weaponPivot.rotation.z, rotZ, 16, dt);

    this.currentViewWeapon.muzzleFlash.visible = now < this.muzzleFlashUntil;
    if (this.currentViewWeapon.muzzleFlash.visible) {
      this.currentViewWeapon.muzzleFlash.rotation.z = Math.random() * Math.PI;
      const sc = 0.8 + Math.random() * 0.35;
      this.currentViewWeapon.muzzleFlash.scale.set(sc, sc, sc);
    }
    this.muzzleLight.intensity = THREE.MathUtils.damp(this.muzzleLight.intensity, 0, 42, dt);
  }

  private updateActors(dt: number, now: number): void {
    // Animate training targets
    if (this.opts.mode === 'training') {
      for (const tt of this.builtMap.trainingTargets) {
        if (tt.moveAmp > 0) {
          tt.mesh.position.x = tt.baseX + Math.sin(now * 0.001 * tt.moveSpeed + tt.phase) * tt.moveAmp;
        }
        const isDown = now < tt.downUntil;
        tt.mesh.rotation.x = THREE.MathUtils.damp(tt.mesh.rotation.x, isDown ? -Math.PI / 2 : 0, 12, dt);
      }
      return;
    }

    for (const actor of this.actors.values()) {
      if (!actor.alive) {
        if (actor.isBot && GAME_MODE_MAP[this.opts.mode].respawn && now >= actor.respawnAt) {
          actor.alive = true;
          actor.hp = actor.maxHp;
          actor.model.updateHp(actor.hp, actor.maxHp);
          actor.model.group.visible = true;
          const sp = this.builtMap.def.spawns[actor.team];
          const [sx, , sz] = sp[Math.floor(Math.random() * sp.length)];
          actor.x = sx + (Math.random() - 0.5) * 3;
          actor.z = sz + (Math.random() - 0.5) * 3;
        }
        continue;
      }

      if (actor.isRemoteHuman) {
        actor.x = THREE.MathUtils.damp(actor.x, actor.targetX, 14, dt);
        actor.y = THREE.MathUtils.damp(actor.y, actor.targetY, 14, dt);
        actor.z = THREE.MathUtils.damp(actor.z, actor.targetZ, 14, dt);
        actor.model.group.position.set(actor.x, actor.y, actor.z);
        actor.model.group.rotation.y = actor.yaw;
        if (actor.model.hpBarGroup) {
          actor.model.hpBarGroup.lookAt(this.camera.position);
        }
        continue;
      }

      // Tactical AI Bot behavior
      let nearestDist = Infinity;
      let targetX = 0;
      let targetZ = 0;
      let targetIsLocal = false;
      let targetActor: ActorEntity | null = null;

      // Consider local player
      if (this.playerAlive && (this.opts.mode === 'ffa' || actor.team !== this.opts.team)) {
        const d = Math.hypot(this.px - actor.x, this.pz - actor.z);
        if (d < nearestDist) {
          nearestDist = d;
          targetX = this.px;
          targetZ = this.pz;
          targetIsLocal = true;
          targetActor = null;
        }
      }

      // Consider rival bots/players
      for (const other of this.actors.values()) {
        if (!other.alive || other.id === actor.id) continue;
        if (this.opts.mode !== 'ffa' && other.team === actor.team) continue;
        const d = Math.hypot(other.x - actor.x, other.z - actor.z);
        if (d < nearestDist) {
          nearestDist = d;
          targetX = other.x;
          targetZ = other.z;
          targetIsLocal = false;
          targetActor = other;
        }
      }

      const hasLineOfSight = nearestDist < 42 && this.checkLos(actor.x, 1.4, actor.z, targetX, 1.4, targetZ);

      let moveSpeed = 3.8;
      if (hasLineOfSight) {
        // Face target
        actor.yaw = Math.atan2(actor.x - targetX, actor.z - targetZ);

        // Tactical strafe
        if (now >= actor.nextDecisionAt) {
          actor.strafeDir = Math.random() > 0.5 ? 1 : -1;
          actor.nextDecisionAt = now + 700 + Math.random() * 900;
        }
        const sx = Math.cos(actor.yaw) * actor.strafeDir * moveSpeed * 0.65 * dt;
        const sz = -Math.sin(actor.yaw) * actor.strafeDir * moveSpeed * 0.65 * dt;
        if (!this.collidesAt(actor.x + sx, 0, actor.z + sz, 0.45)) {
          actor.x += sx;
          actor.z += sz;
        }

        // Fire burst with fair human-like reaction
        if (now >= actor.nextShotAt && this.phase === 'active') {
          actor.nextShotAt = now + 380 + Math.random() * 440;
          const distFactor = Math.max(0.1, 1 - nearestDist / 58);
          this.opts.audio.playShot(WEAPON_LOOKUP[actor.weaponId]?.category || 'ar', distFactor * 0.65);

          _vecA.set(actor.x, 1.38, actor.z);
          _vecB.set(targetX + (Math.random() - 0.5) * 1.4, 1.3 + (Math.random() - 0.5) * 0.6, targetZ + (Math.random() - 0.5) * 1.4);
          this.spawnTracer(_vecA, _vecB, actor.team === 'vanguard' ? 0x7dd3fc : 0xfca5a5);

          const hitChance = Math.max(0.14, 0.42 - nearestDist * 0.008);
          if (Math.random() < hitChance) {
            const dmg = 8 + Math.floor(Math.random() * 8);
            if (targetIsLocal) {
              this.damageLocalPlayer(dmg, actor.username, actor.team, actor.x, actor.z);
            } else if (targetActor) {
              this.damageActor(targetActor, dmg, Math.random() < 0.14, actor.username, actor.team, false);
            }
          }
        }
      } else {
        // Patrol toward objective / enemy side
        const distPatrol = Math.hypot(actor.patrolX - actor.x, actor.patrolZ - actor.z);
        if (distPatrol < 2.2 || now >= actor.nextDecisionAt) {
          const half = this.builtMap.def.size / 2 - 6;
          actor.patrolX = (Math.random() - 0.5) * half * 1.6;
          actor.patrolZ = (Math.random() - 0.5) * half * 1.6;
          actor.nextDecisionAt = now + 3200 + Math.random() * 2400;
        }
        const dx = actor.patrolX - actor.x;
        const dz = actor.patrolZ - actor.z;
        const len = Math.max(0.01, Math.hypot(dx, dz));
        const stepX = (dx / len) * moveSpeed * dt;
        const stepZ = (dz / len) * moveSpeed * dt;
        actor.yaw = Math.atan2(-dx, -dz);

        if (!this.collidesAt(actor.x + stepX, 0, actor.z + stepZ, 0.45)) {
          actor.x += stepX;
          actor.z += stepZ;
        } else {
          // Pick a fresh route immediately if blocked
          actor.nextDecisionAt = 0;
        }
      }

      actor.walkPhase += dt * 7;
      actor.model.leftLeg.rotation.x = Math.sin(actor.walkPhase) * 0.42;
      actor.model.rightLeg.rotation.x = -Math.sin(actor.walkPhase) * 0.42;
      actor.model.group.position.set(actor.x, actor.y, actor.z);
      actor.model.group.rotation.y = actor.yaw;
      if (actor.model.hpBarGroup) {
        actor.model.hpBarGroup.lookAt(this.camera.position);
      }
    }
  }

  private checkLos(x1: number, y1: number, z1: number, x2: number, y2: number, z2: number): boolean {
    _vecA.set(x1, y1, z1);
    _vecB.set(x2, y2, z2).sub(_vecA);
    const dist = _vecB.length();
    if (dist < 0.5) return true;
    _vecB.divideScalar(dist);
    this.raycaster.set(_vecA, _vecB);
    this.raycaster.far = dist - 0.6;
    const hits = this.raycaster.intersectObjects(this.builtMap.raycastMeshes, false);
    return hits.length === 0;
  }

  private updateVfx(dt: number, now: number): void {
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const t = this.tracers[i];
      if (now >= t.expiresAt) {
        this.scene.remove(t.mesh);
        t.mesh.geometry.dispose();
        (t.mesh.material as THREE.Material).dispose();
        this.tracers.splice(i, 1);
      }
    }

    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i];
      s.life += dt;
      if (s.life >= s.maxLife) {
        this.scene.remove(s.mesh);
        this.sparks.splice(i, 1);
        continue;
      }
      s.vy -= (s.gravity ?? 14) * dt;
      s.mesh.position.x += s.vx * dt;
      s.mesh.position.y += s.vy * dt;
      s.mesh.position.z += s.vz * dt;
      if (s.spin) {
        s.mesh.rotation.x += s.spin * dt;
        s.mesh.rotation.z += s.spin * 0.7 * dt;
      }
      if (s.bounce && s.mesh.position.y < 0.025) {
        s.mesh.position.y = 0.025;
        s.vy = -s.vy * 0.38;
        s.vx *= 0.65;
        s.vz *= 0.65;
      }
    }

    if (this.damageFlash > 0) {
      this.damageFlash = Math.max(0, this.damageFlash - dt * 2.2);
    }
  }

  private buildScoreboard(): ScoreboardPlayer[] {
    const list: ScoreboardPlayer[] = [
      {
        id: this.opts.profile.playerId,
        username: this.opts.profile.username,
        team: this.opts.team,
        isBot: false,
        isLocal: true,
        alive: this.playerAlive,
        hp: this.playerHp,
        kills: this.localKills,
        deaths: this.localDeaths,
        headshots: this.localHeadshots,
        score: this.localScore,
      },
    ];
    for (const a of this.actors.values()) {
      list.push({
        id: a.id,
        username: a.username,
        team: a.team,
        isBot: a.isBot,
        isLocal: false,
        alive: a.alive,
        hp: a.hp,
        kills: a.kills,
        deaths: a.deaths,
        headshots: a.headshots,
        score: a.score,
      });
    }
    return list.sort((a, b) => b.kills - a.kills || b.score - a.score);
  }

  private pushHud(force = false): void {
    const now = performance.now();
    if (!force && now - this.lastHudPush < 66) return;
    this.lastHudPush = now;

    const st = this.ammoState[this.activeSlot];
    const modeDef = GAME_MODE_MAP[this.opts.mode];
    const minimap: MinimapEntity[] = [
      { id: 'self', x: this.px, z: this.pz, yaw: this.yaw, kind: 'self' },
    ];
    if (!this.opts.mode.includes('training')) {
      const a = this.builtMap.def.bombSites.A;
      const b = this.builtMap.def.bombSites.B;
      minimap.push({ id: 'siteA', x: a[0], z: a[2], yaw: 0, kind: 'siteA' });
      minimap.push({ id: 'siteB', x: b[0], z: b[2], yaw: 0, kind: 'siteB' });
    }
    if (this.bombPlanted) {
      minimap.push({ id: 'bomb', x: this.bombPos.x, z: this.bombPos.z, yaw: 0, kind: 'bomb' });
    }
    for (const actor of this.actors.values()) {
      if (!actor.alive) continue;
      if (this.opts.mode !== 'ffa' && actor.team === this.opts.team) {
        minimap.push({ id: actor.id, x: actor.x, z: actor.z, yaw: actor.yaw, kind: 'ally' });
      } else if (Math.hypot(actor.x - this.px, actor.z - this.pz) < 30) {
        minimap.push({ id: actor.id, x: actor.x, z: actor.z, yaw: actor.yaw, kind: 'enemy' });
      }
    }

    const canPlant = modeDef.hasBomb && !this.bombPlanted && this.opts.team === 'phantom' && this.getNearestSite() !== null;
    const canDefuse = modeDef.hasBomb && this.bombPlanted && this.opts.team === 'vanguard' && Math.hypot(this.px - this.bombPos.x, this.pz - this.bombPos.z) < 4.2;

    this.opts.onHudUpdate({
      hp: Math.ceil(this.playerHp),
      maxHp: this.maxHp,
      ammo: st.mag,
      reserveAmmo: this.opts.mode === 'training' ? 999 : st.reserve,
      weaponId: this.activeWeapon.id,
      weaponName: this.activeWeapon.name,
      weaponSlot: this.activeSlot,
      reloading: this.reloading,
      reloadProgress: this.reloading ? Math.min(1, (now - this.reloadStartAt) / this.activeWeapon.reloadMs) : 0,
      inspecting: this.inspecting,
      ads: this.ads,
      crouching: this.crouching,
      alive: this.playerAlive,
      respawnTimer: this.playerAlive ? 0 : Math.max(0, (this.respawnAt - now) / 1000),
      round: this.round,
      maxRounds: modeDef.maxRounds,
      timeLeftSec: Math.max(0, this.timeLeftSec),
      scores: { ...this.scores },
      phase: this.phase,
      roundBanner: this.roundBanner,
      bombPlanted: this.bombPlanted,
      bombSite: this.bombSite,
      bombTimeLeft: this.bombPlanted ? Math.max(0, (this.bombExplodeAt - now) / 1000) : 0,
      canPlant,
      canDefuse,
      interactionProgress: this.interactProgress,
      interactionLabel: this.interactKind === 'plant' ? 'PLANTING CHARGE...' : this.interactKind === 'defuse' ? 'DEFUSING CHARGE...' : null,
      hitMarker: now < this.hitMarkerUntil ? this.hitMarker : 'none',
      damageFlash: this.damageFlash,
      damageDir: this.damageDir,
      pointerLocked: this.pointerLocked,
      scoreboard: this.buildScoreboard(),
      killfeed: this.killfeed.filter((k) => Date.now() - k.ts < 6000),
      minimap,
      mapSize: this.builtMap.def.size,
      fps: this.currentFps,
      trainingShots: this.trainingShots,
      trainingHits: this.trainingHits,
      trainingHeadshots: this.trainingHeadshots,
      trainingStreak: this.trainingStreak,
      killStreakBanner: now < this.killStreakBannerUntil ? this.killStreakBanner : null,
    });
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || !gl.fenceSync) {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = (): void => {
    if (this.disposed) return;
    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;
    this.elapsedSec += dt;

    // Live 3D map animations (radar dish, helicopter rotor, smoke plumes, weather particles)
    this.builtMap.update(dt, this.elapsedSec);

    this.fpsSamples += 1;
    this.fpsTimer += dt;
    if (this.fpsTimer >= 0.5) {
      this.currentFps = Math.round(this.fpsSamples / this.fpsTimer);
      this.fpsSamples = 0;
      this.fpsTimer = 0;
    }

    if (this.phase === 'roundEnd' && now >= this.roundEndResumeAt) {
      this.startNextRound(true);
    }

    if (this.phase === 'active') {
      if (this.opts.mode !== 'training' && !this.bombPlanted) {
        this.timeLeftSec = Math.max(0, this.timeLeftSec - dt);
        if (this.timeLeftSec <= 0) {
          const modeDef = GAME_MODE_MAP[this.opts.mode];
          if (modeDef.hasBomb) {
            this.scores.vanguard += 1;
            if (this.scores.vanguard >= modeDef.maxRounds) this.finishMatch(this.opts.team === 'vanguard');
            else {
              this.phase = 'roundEnd';
              this.roundBanner = 'TIME EXPIRED — VANGUARD WINS';
              this.roundEndResumeAt = now + 2400;
            }
          } else {
            this.finishMatch(this.scores[this.opts.team] >= this.scores[this.opts.team === 'vanguard' ? 'phantom' : 'vanguard']);
          }
        }
      }
      this.updatePlayer(dt, now);
      this.updateActors(dt, now);
    }

    this.updateVfx(dt, now);
    this.renderer.render(this.scene, this.camera);
    this.pushHud();

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    this.releasePointerLock();
    this.netUnsub?.();
    this.opts.audio.stopAmbience();

    window.removeEventListener('keydown', this.boundKeyDown);
    window.removeEventListener('keyup', this.boundKeyUp);
    window.removeEventListener('mousemove', this.boundMouseMove);
    this.renderer.domElement.removeEventListener('mousedown', this.boundMouseDown);
    window.removeEventListener('mouseup', this.boundMouseUp);
    this.renderer.domElement.removeEventListener('contextmenu', this.boundContextMenu);
    document.removeEventListener('pointerlockchange', this.boundPointerLock);
    window.removeEventListener('resize', this.boundResize);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.boundContextLost);

    this.builtMap.dispose();
    this.pmrem.dispose();
    this.sharedSparkGeo.dispose();
    this.sharedSparkMat.dispose();
    this.sharedBloodMat.dispose();
    this.sharedGoldMat.dispose();
    this.sharedShellGeo.dispose();
    this.sharedShellMat.dispose();
    for (const decal of this.bulletHoles) {
      this.scene.remove(decal);
    }
    this.bulletHoles = [];
    this.bulletHoleGeo.dispose();
    this.bulletHoleMat.map?.dispose();
    this.bulletHoleMat.dispose();
    this.renderer.dispose();
  }
}
