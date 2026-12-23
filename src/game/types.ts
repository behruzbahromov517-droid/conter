export type Team = 'vanguard' | 'phantom';

export type GameModeId =
  | 'competitive'
  | 'duel'
  | 'tdm'
  | 'ffa'
  | 'bomb'
  | 'training';

export type MapId =
  | 'desert_town'
  | 'industrial_zone'
  | 'snow_base'
  | 'city_strike'
  | 'night_district'
  | 'skyline';

export type WeaponCategory = 'ar' | 'smg' | 'sniper' | 'shotgun' | 'pistol';

export type Rarity = 'Common' | 'Uncommon' | 'Rare' | 'Epic' | 'Legendary' | 'Elite';

export type RankName =
  | 'Bronze'
  | 'Silver'
  | 'Gold'
  | 'Platinum'
  | 'Diamond'
  | 'Master'
  | 'Elite';

export type GraphicsPreset = 'low' | 'medium' | 'high' | 'ultra';

export type ScreenId =
  | 'menu'
  | 'play'
  | 'lobby'
  | 'inventory'
  | 'collection'
  | 'operators'
  | 'ranking'
  | 'profile'
  | 'settings'
  | 'ingame'
  | 'results'
  | 'exited';

export interface GameModeDef {
  id: GameModeId;
  name: string;
  shortName: string;
  description: string;
  playersLabel: string;
  roundTimeSec: number;
  maxRounds: number;
  scoreLimit: number;
  respawn: boolean;
  isTeam: boolean;
  hasBomb: boolean;
  defaultBotsPerTeam: number;
}

export interface MapDef {
  id: MapId;
  name: string;
  region: string;
  description: string;
  image: string;
  skyTop: string;
  skyBottom: string;
  fogColor: string;
  fogNear: number;
  fogFar: number;
  sunColor: string;
  sunIntensity: number;
  sunPosition: [number, number, number];
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  ambientType: 'desert' | 'industrial' | 'snow' | 'city' | 'night' | 'skyline';
  size: number;
  bombSites: {
    A: [number, number, number];
    B: [number, number, number];
  };
  spawns: {
    vanguard: Array<[number, number, number]>;
    phantom: Array<[number, number, number]>;
  };
}

export interface WeaponDef {
  id: string;
  name: string;
  category: WeaponCategory;
  categoryLabel: string;
  description: string;
  slot: 'primary' | 'secondary';
  damage: number;
  headshotMult: number;
  fireRateMs: number;
  automatic: boolean;
  magazine: number;
  reserveAmmo: number;
  reloadMs: number;
  spread: number;
  moveSpread: number;
  recoilPitch: number;
  recoilYaw: number;
  pellets: number;
  range: number;
  adsFov: number;
  moveSpeedMult: number;
  penetration: number;
  mobility: number;
  accuracy: number;
  control: number;
  color: string;
  accent: string;
  rarity: Rarity;
}

export interface SkinDef {
  id: string;
  name: string;
  rarity: Rarity;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  metalness: number;
  roughness: number;
  description: string;
}

export interface OperatorDef {
  id: string;
  name: string;
  callsign: string;
  faction: Team;
  role: string;
  bio: string;
  suitColor: string;
  armorColor: string;
  accentColor: string;
  visorColor: string;
  skinTone: string;
  gloveColor: string;
  rarity: Rarity;
}

export interface RankTierDef {
  name: RankName;
  minRating: number;
  maxRating: number;
  color: string;
  accent: string;
}

export interface MatchHistoryRecord {
  id: string;
  ts: number;
  mode: GameModeId;
  mapId: MapId;
  result: 'win' | 'loss' | 'practice';
  kills: number;
  deaths: number;
  headshots: number;
  score: number;
  scoreText: string;
  ratingDelta: number;
  isMultiplayer: boolean;
}

export interface AchievementDef {
  id: string;
  name: string;
  description: string;
  progress: (p: PlayerProfile) => number;
  target: number;
}

export interface PlayerProfile {
  playerId: string;
  username: string;
  avatarId: string;
  level: number;
  xp: number;
  rating: number;
  wins: number;
  losses: number;
  kills: number;
  deaths: number;
  headshots: number;
  matches: number;
  equippedPrimary: string;
  equippedSecondary: string;
  equippedSkins: Record<string, string>;
  unlockedSkins: string[];
  equippedOperator: string;
  history: MatchHistoryRecord[];
  achievementsUnlocked: string[];
}

export interface GameSettings {
  graphicsPreset: GraphicsPreset;
  resolutionScale: number;
  shadowQuality: GraphicsPreset;
  effectsQuality: GraphicsPreset;
  textureQuality: GraphicsPreset;
  vsync: boolean;
  fullscreen: boolean;
  masterVolume: number;
  musicVolume: number;
  sfxVolume: number;
  mouseSensitivity: number;
  touchSensitivity: number;
  invertY: boolean;
  fov: number;
  touchMode: 'auto' | 'on' | 'off';
  crosshairStyle: 'classic' | 'dot' | 't-shape' | 'dynamic';
  crosshairColor: string;
  crosshairSize: number;
  crosshairGap: number;
  showFps: boolean;
  showMinimap: boolean;
  showKillfeed: boolean;
  reducedMotion: boolean;
}

export interface LeaderboardEntry {
  playerId: string;
  username: string;
  rank: RankName | string;
  rating: number;
  wins: number;
  losses: number;
  kills: number;
  deaths: number;
  headshots: number;
  matches: number;
  updatedAt: number;
}

export interface ScoreboardPlayer {
  id: string;
  username: string;
  team: Team;
  isBot: boolean;
  isLocal: boolean;
  alive: boolean;
  hp: number;
  kills: number;
  deaths: number;
  headshots: number;
  score: number;
  ping?: number;
}

export interface KillfeedEntry {
  id: string;
  killer: string;
  killerTeam: Team;
  victim: string;
  victimTeam: Team;
  weaponName: string;
  headshot: boolean;
  ts: number;
}

export interface MinimapEntity {
  id: string;
  x: number;
  z: number;
  yaw: number;
  kind: 'self' | 'ally' | 'enemy' | 'bomb' | 'siteA' | 'siteB';
}

export interface HudSnapshot {
  hp: number;
  maxHp: number;
  ammo: number;
  reserveAmmo: number;
  weaponId: string;
  weaponName: string;
  weaponSlot: 'primary' | 'secondary';
  reloading: boolean;
  reloadProgress: number;
  inspecting: boolean;
  ads: boolean;
  crouching: boolean;
  alive: boolean;
  respawnTimer: number;
  round: number;
  maxRounds: number;
  timeLeftSec: number;
  scores: { vanguard: number; phantom: number };
  phase: 'active' | 'roundEnd' | 'ended';
  roundBanner: string | null;
  bombPlanted: boolean;
  bombSite: 'A' | 'B' | null;
  bombTimeLeft: number;
  canPlant: boolean;
  canDefuse: boolean;
  interactionProgress: number;
  interactionLabel: string | null;
  hitMarker: 'none' | 'hit' | 'headshot' | 'kill';
  damageFlash: number;
  damageDir: number;
  pointerLocked: boolean;
  scoreboard: ScoreboardPlayer[];
  killfeed: KillfeedEntry[];
  minimap: MinimapEntity[];
  mapSize: number;
  fps: number;
  trainingShots: number;
  trainingHits: number;
  trainingHeadshots: number;
  trainingStreak: number;
  killStreakBanner?: string | null;
}

export interface MatchSummary {
  mode: GameModeId;
  mapId: MapId;
  won: boolean;
  isPractice: boolean;
  isMultiplayer: boolean;
  scores: { vanguard: number; phantom: number };
  kills: number;
  deaths: number;
  headshots: number;
  score: number;
  ratingDelta: number;
  xpEarned: number;
  scoreboard: ScoreboardPlayer[];
}

export interface RoomPlayerInfo {
  id: string;
  username: string;
  rank: string;
  rating: number;
  operatorId: string;
  weaponId: string;
  skinId: string;
  team: Team;
  ready: boolean;
  isHost: boolean;
  alive: boolean;
  hp: number;
  maxHp: number;
  kills: number;
  deaths: number;
  assists: number;
  score: number;
  headshots: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  crouching: boolean;
  connected: boolean;
}

export interface RoomInfo {
  code: string;
  name: string;
  mode: GameModeId;
  mapId: MapId;
  maxPlayers: number;
  fillWithBots: boolean;
  status: 'lobby' | 'playing' | 'ended';
  round: number;
  maxRounds: number;
  scores: { vanguard: number; phantom: number };
  bomb: {
    planted: boolean;
    site: 'A' | 'B' | null;
    x: number;
    y: number;
    z: number;
    explodeAt: number;
    planterId: string | null;
  };
  players: RoomPlayerInfo[];
  chat: Array<{ id: string; username: string; team: Team; text: string; ts: number }>;
}

export interface PublicRoomSummary {
  code: string;
  name: string;
  mode: GameModeId;
  mapId: MapId;
  playerCount: number;
  maxPlayers: number;
  fillWithBots: boolean;
  status?: 'lobby' | 'playing' | 'ended';
}

export interface BoxCollider {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  walkable?: boolean;
}
