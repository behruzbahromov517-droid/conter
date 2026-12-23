import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProd = process.env.NODE_ENV === 'production';

type Team = 'vanguard' | 'phantom';
type GameModeId = 'competitive' | 'duel' | 'tdm' | 'ffa' | 'bomb' | 'training';
type MapId = 'desert_town' | 'industrial_zone' | 'snow_base' | 'city_strike' | 'night_district' | 'skyline';

interface PlayerSession {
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
  lastShotAt: number;
  lastMoveAt: number;
  connected: boolean;
  socket: WebSocket | null;
}

interface RoomState {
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
  roundEndAt: number;
  bomb: {
    planted: boolean;
    site: 'A' | 'B' | null;
    x: number;
    y: number;
    z: number;
    explodeAt: number;
    planterId: string | null;
  };
  createdAt: number;
  players: Map<string, PlayerSession>;
  chat: Array<{ id: string; username: string; team: Team; text: string; ts: number }>;
}

interface LeaderboardEntry {
  playerId: string;
  username: string;
  rank: string;
  rating: number;
  wins: number;
  losses: number;
  kills: number;
  deaths: number;
  headshots: number;
  matches: number;
  updatedAt: number;
}

const VALID_MODES = new Set<GameModeId>(['competitive', 'duel', 'tdm', 'ffa', 'bomb', 'training']);
const VALID_MAPS = new Set<MapId>(['desert_town', 'industrial_zone', 'snow_base', 'city_strike', 'night_district', 'skyline']);

const rooms = new Map<string, RoomState>();
const socketToMeta = new Map<WebSocket, { playerId: string; roomCode: string | null }>();
const matchmakingQueue = new Map<string, { playerId: string; username: string; rank: string; rating: number; mode: GameModeId; mapId: MapId; operatorId: string; weaponId: string; skinId: string; socket: WebSocket; joinedAt: number }>();

const leaderboard = new Map<string, LeaderboardEntry>();

function sanitizeString(input: unknown, maxLen: number, fallback: string): string {
  if (typeof input !== 'string') return fallback;
  const cleaned = input.replace(/[<>]/g, '').trim().slice(0, maxLen);
  return cleaned || fallback;
}

function clampNumber(val: unknown, min: number, max: number, fallback: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, val));
}

function getRankName(rating: number): string {
  if (rating >= 2800) return 'Elite';
  if (rating >= 2300) return 'Master';
  if (rating >= 1850) return 'Diamond';
  if (rating >= 1450) return 'Platinum';
  if (rating >= 1100) return 'Gold';
  if (rating >= 800) return 'Silver';
  return 'Bronze';
}

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  const full = `EW-${code}`;
  if (rooms.has(full)) return generateRoomCode();
  return full;
}

function serializeRoom(room: RoomState) {
  return {
    code: room.code,
    name: room.name,
    mode: room.mode,
    mapId: room.mapId,
    maxPlayers: room.maxPlayers,
    fillWithBots: room.fillWithBots,
    status: room.status,
    round: room.round,
    maxRounds: room.maxRounds,
    scores: room.scores,
    bomb: room.bomb,
    players: Array.from(room.players.values()).map((p) => ({
      id: p.id,
      username: p.username,
      rank: p.rank,
      rating: p.rating,
      operatorId: p.operatorId,
      weaponId: p.weaponId,
      skinId: p.skinId,
      team: p.team,
      ready: p.ready,
      isHost: p.isHost,
      alive: p.alive,
      hp: p.hp,
      maxHp: p.maxHp,
      kills: p.kills,
      deaths: p.deaths,
      assists: p.assists,
      score: p.score,
      headshots: p.headshots,
      x: p.x,
      y: p.y,
      z: p.z,
      yaw: p.yaw,
      pitch: p.pitch,
      crouching: p.crouching,
      connected: p.connected,
    })),
    chat: room.chat.slice(-24),
  };
}

function broadcastRoom(room: RoomState, payload: unknown, excludeId?: string) {
  const encoded = JSON.stringify(payload);
  for (const player of room.players.values()) {
    if (excludeId && player.id === excludeId) continue;
    if (player.socket && player.socket.readyState === WebSocket.OPEN) {
      player.socket.send(encoded);
    }
  }
}

function sendJson(ws: WebSocket | null | undefined, payload: unknown) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcastAll(payload: unknown) {
  const encoded = JSON.stringify(payload);
  for (const ws of socketToMeta.keys()) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(encoded);
    }
  }
}

function broadcastRoomsChanged() {
  broadcastAll({
    type: 'rooms:changed',
    onlineCount: socketToMeta.size,
    queueCount: matchmakingQueue.size,
  });
}

function createRoom(options: {
  name: string;
  mode: GameModeId;
  mapId: MapId;
  host: { id: string; username: string; rank: string; rating: number; operatorId: string; weaponId: string; skinId: string; socket: WebSocket };
  fillWithBots?: boolean;
}): RoomState {
  const code = generateRoomCode();
  const maxPlayers = options.mode === 'duel' ? 2 : options.mode === 'ffa' ? 8 : 10;
  const maxRounds = options.mode === 'duel' ? 5 : options.mode === 'competitive' ? 7 : options.mode === 'bomb' ? 7 : 1;

  const room: RoomState = {
    code,
    name: sanitizeString(options.name, 32, `${options.host.username}'s Lobby`),
    mode: VALID_MODES.has(options.mode) ? options.mode : 'competitive',
    mapId: VALID_MAPS.has(options.mapId) ? options.mapId : 'desert_town',
    maxPlayers,
    fillWithBots: Boolean(options.fillWithBots ?? true),
    status: 'lobby',
    round: 1,
    maxRounds,
    scores: { vanguard: 0, phantom: 0 },
    roundEndAt: 0,
    bomb: { planted: false, site: null, x: 0, y: 0, z: 0, explodeAt: 0, planterId: null },
    createdAt: Date.now(),
    players: new Map(),
    chat: [],
  };

  const hostSession: PlayerSession = {
    id: options.host.id,
    username: sanitizeString(options.host.username, 20, 'Operator'),
    rank: sanitizeString(options.host.rank, 16, 'Silver'),
    rating: clampNumber(options.host.rating, 0, 6000, 950),
    operatorId: sanitizeString(options.host.operatorId, 32, 'warden'),
    weaponId: sanitizeString(options.host.weaponId, 32, 'vx47'),
    skinId: sanitizeString(options.host.skinId, 32, 'factory'),
    team: 'vanguard',
    ready: true,
    isHost: true,
    alive: true,
    hp: 100,
    maxHp: 100,
    kills: 0,
    deaths: 0,
    assists: 0,
    score: 0,
    headshots: 0,
    x: 0,
    y: 0,
    z: -24,
    yaw: Math.PI,
    pitch: 0,
    crouching: false,
    lastShotAt: 0,
    lastMoveAt: Date.now(),
    connected: true,
    socket: options.host.socket,
  };

  room.players.set(hostSession.id, hostSession);
  rooms.set(code, room);
  socketToMeta.set(options.host.socket, { playerId: hostSession.id, roomCode: code });
  return room;
}

function removePlayerFromRoom(playerId: string, roomCode: string, permanent = false) {
  const room = rooms.get(roomCode);
  if (!room) return;
  const player = room.players.get(playerId);
  if (!player) return;

  if (permanent) {
    room.players.delete(playerId);
    if (player.isHost && room.players.size > 0) {
      const next = room.players.values().next().value;
      if (next) next.isHost = true;
    }
    if (room.players.size === 0) {
      rooms.delete(roomCode);
      broadcastRoomsChanged();
      return;
    }
    broadcastRoom(room, { type: 'room:update', room: serializeRoom(room) });
    broadcastRoomsChanged();
  } else {
    player.connected = false;
    player.socket = null;
    broadcastRoom(room, { type: 'room:update', room: serializeRoom(room) });
    // Remove stale disconnected players after 45s
    setTimeout(() => {
      const currentRoom = rooms.get(roomCode);
      if (!currentRoom) return;
      const p = currentRoom.players.get(playerId);
      if (p && !p.connected) {
        removePlayerFromRoom(playerId, roomCode, true);
      }
    }, 45000);
  }
}

function checkRoundVictory(room: RoomState) {
  if (room.status !== 'playing') return;
  if (room.mode === 'tdm') {
    if (room.scores.vanguard >= 25 || room.scores.phantom >= 25) {
      room.status = 'ended';
      broadcastRoom(room, {
        type: 'match:ended',
        winner: room.scores.vanguard >= 25 ? 'vanguard' : 'phantom',
        room: serializeRoom(room),
      });
    }
    return;
  }

  if (room.mode === 'ffa') {
    const leader = Array.from(room.players.values()).find((p) => p.kills >= 15);
    if (leader) {
      room.status = 'ended';
      broadcastRoom(room, {
        type: 'match:ended',
        winner: leader.id,
        room: serializeRoom(room),
      });
    }
    return;
  }

  if (room.mode === 'competitive' || room.mode === 'duel' || room.mode === 'bomb') {
    // Only auto-resolve multi-human eliminations when at least 2 real humans are present
    const players = Array.from(room.players.values()).filter((p) => p.connected);
    const vanPlayers = players.filter((p) => p.team === 'vanguard');
    const phanPlayers = players.filter((p) => p.team === 'phantom');
    if (vanPlayers.length === 0 || phanPlayers.length === 0) return;

    const vanAlive = vanPlayers.some((p) => p.alive);
    const phanAlive = phanPlayers.some((p) => p.alive);

    if (!vanAlive || !phanAlive) {
      const winner: Team = vanAlive ? 'vanguard' : 'phantom';
      room.scores[winner] += 1;
      const matchWon = room.scores[winner] >= room.maxRounds;

      if (matchWon) {
        room.status = 'ended';
        broadcastRoom(room, {
          type: 'match:ended',
          winner,
          room: serializeRoom(room),
        });
      } else {
        room.round += 1;
        room.bomb = { planted: false, site: null, x: 0, y: 0, z: 0, explodeAt: 0, planterId: null };
        for (const p of room.players.values()) {
          p.alive = true;
          p.hp = p.maxHp;
        }
        broadcastRoom(room, {
          type: 'round:ended',
          winner,
          nextRound: room.round,
          room: serializeRoom(room),
        });
      }
    }
  }
}

function tryMatchmaking() {
  const byKey = new Map<string, typeof matchmakingQueue extends Map<string, infer V> ? V[] : never>();
  for (const entry of matchmakingQueue.values()) {
    if (entry.socket.readyState !== WebSocket.OPEN) {
      matchmakingQueue.delete(entry.playerId);
      continue;
    }
    const key = `${entry.mode}:${entry.mapId}`;
    const list = byKey.get(key) || [];
    list.push(entry);
    byKey.set(key, list);
  }

  for (const [, list] of byKey) {
    if (list.length >= 2) {
      const host = list[0];
      const guest = list[1];
      matchmakingQueue.delete(host.playerId);
      matchmakingQueue.delete(guest.playerId);

      const room = createRoom({
        name: `${host.mode.toUpperCase()} Match`,
        mode: host.mode,
        mapId: host.mapId,
        host: {
          id: host.playerId,
          username: host.username,
          rank: host.rank,
          rating: host.rating,
          operatorId: host.operatorId,
          weaponId: host.weaponId,
          skinId: host.skinId,
          socket: host.socket,
        },
        fillWithBots: host.mode === 'competitive' || host.mode === 'bomb' || host.mode === 'tdm',
      });

      const guestSession: PlayerSession = {
        id: guest.playerId,
        username: sanitizeString(guest.username, 20, 'Operator'),
        rank: sanitizeString(guest.rank, 16, 'Silver'),
        rating: clampNumber(guest.rating, 0, 6000, 950),
        operatorId: sanitizeString(guest.operatorId, 32, 'wraith'),
        weaponId: sanitizeString(guest.weaponId, 32, 'vx47'),
        skinId: sanitizeString(guest.skinId, 32, 'factory'),
        team: 'phantom',
        ready: true,
        isHost: false,
        alive: true,
        hp: 100,
        maxHp: 100,
        kills: 0,
        deaths: 0,
        assists: 0,
        score: 0,
        headshots: 0,
        x: 0,
        y: 0,
        z: 24,
        yaw: 0,
        pitch: 0,
        crouching: false,
        lastShotAt: 0,
        lastMoveAt: Date.now(),
        connected: true,
        socket: guest.socket,
      };
      room.players.set(guestSession.id, guestSession);
      socketToMeta.set(guest.socket, { playerId: guestSession.id, roomCode: room.code });

      broadcastRoom(room, { type: 'matchmaking:found', room: serializeRoom(room) });
    }
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      connectedClients: socketToMeta.size,
      activeRooms: rooms.size,
      queueSize: matchmakingQueue.size,
    });
  });

  app.get('/api/rooms', (_req, res) => {
    const publicRooms = Array.from(rooms.values())
      .filter((r) => r.status === 'lobby' || r.status === 'playing')
      .map((r) => {
        const playerCount = Array.from(r.players.values()).filter((p) => p.connected).length;
        return {
          code: r.code,
          name: r.name,
          mode: r.mode,
          mapId: r.mapId,
          playerCount,
          maxPlayers: r.maxPlayers,
          fillWithBots: r.fillWithBots,
          status: r.status,
        };
      })
      .filter((r) => r.playerCount > 0 && r.playerCount < r.maxPlayers);
    res.json({
      rooms: publicRooms,
      onlineCount: socketToMeta.size,
      queueCount: matchmakingQueue.size,
    });
  });

  app.get('/api/leaderboard', (_req, res) => {
    const entries = Array.from(leaderboard.values())
      .sort((a, b) => b.rating - a.rating)
      .slice(0, 50);
    res.json({ entries });
  });

  app.post('/api/leaderboard/report', (req, res) => {
    const body = req.body ?? {};
    const playerId = sanitizeString(body.playerId, 64, '');
    if (!playerId) {
      res.status(400).json({ error: 'Missing playerId' });
      return;
    }
    const existing = leaderboard.get(playerId);
    const rating = clampNumber(body.rating, 100, 6000, existing?.rating ?? 950);
    const entry: LeaderboardEntry = {
      playerId,
      username: sanitizeString(body.username, 20, existing?.username ?? 'Operator'),
      rank: getRankName(rating),
      rating,
      wins: clampNumber(body.wins, 0, 100000, existing?.wins ?? 0),
      losses: clampNumber(body.losses, 0, 100000, existing?.losses ?? 0),
      kills: clampNumber(body.kills, 0, 1000000, existing?.kills ?? 0),
      deaths: clampNumber(body.deaths, 0, 1000000, existing?.deaths ?? 0),
      headshots: clampNumber(body.headshots, 0, 1000000, existing?.headshots ?? 0),
      matches: clampNumber(body.matches, 0, 200000, existing?.matches ?? 0),
      updatedAt: Date.now(),
    };
    leaderboard.set(playerId, entry);
    res.json({ ok: true, entry });
  });

  const server = http.createServer(app);

  // Real-time WebSocket server attached on the same port
  const wss = new WebSocketServer({ server, path: '/ws' });

  // Authoritative bomb timer loop
  setInterval(() => {
    const now = Date.now();
    for (const room of rooms.values()) {
      if (room.status === 'playing' && room.bomb.planted && now >= room.bomb.explodeAt) {
        room.bomb.planted = false;
        room.scores.phantom += 1;
        const matchWon = room.scores.phantom >= room.maxRounds;
        if (matchWon) {
          room.status = 'ended';
          broadcastRoom(room, { type: 'bomb:exploded', room: serializeRoom(room) });
          broadcastRoom(room, { type: 'match:ended', winner: 'phantom', room: serializeRoom(room) });
        } else {
          room.round += 1;
          for (const p of room.players.values()) {
            p.alive = true;
            p.hp = p.maxHp;
          }
          broadcastRoom(room, { type: 'bomb:exploded', room: serializeRoom(room) });
          broadcastRoom(room, { type: 'round:ended', winner: 'phantom', nextRound: room.round, room: serializeRoom(room) });
        }
      }
    }
  }, 500);

  wss.on('connection', (ws) => {
    let playerId = `p-${Math.random().toString(36).slice(2, 10)}`;
    socketToMeta.set(ws, { playerId, roomCode: null });

    sendJson(ws, {
      type: 'connected',
      playerId,
      onlineCount: socketToMeta.size,
    });
    broadcastRoomsChanged();

    ws.on('message', (raw) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(raw));
      } catch {
        return;
      }

      const meta = socketToMeta.get(ws);
      if (!meta) return;

      const type = String(msg.type || '');
      if (type === 'ping') {
        sendJson(ws, { type: 'pong', ts: Date.now(), onlineCount: socketToMeta.size });
        return;
      }

      if (type === 'identity') {
        const requestedId = sanitizeString(msg.playerId, 64, '');
        if (requestedId) {
          playerId = requestedId;
          meta.playerId = requestedId;
        }
        // Check reconnect to any existing room
        for (const room of rooms.values()) {
          const existing = room.players.get(playerId);
          if (existing) {
            existing.socket = ws;
            existing.connected = true;
            existing.username = sanitizeString(msg.username, 20, existing.username);
            meta.roomCode = room.code;
            sendJson(ws, { type: 'room:joined', room: serializeRoom(room), reconnected: true });
            broadcastRoom(room, { type: 'room:update', room: serializeRoom(room) }, playerId);
            return;
          }
        }
        sendJson(ws, { type: 'presence:stats', onlineCount: socketToMeta.size, queueCount: matchmakingQueue.size });
        return;
      }

      if (type === 'room:create') {
        if (meta.roomCode) {
          removePlayerFromRoom(meta.playerId, meta.roomCode, true);
          meta.roomCode = null;
        }
        const room = createRoom({
          name: sanitizeString(msg.name, 32, 'Tactical Lobby'),
          mode: VALID_MODES.has(msg.mode as GameModeId) ? (msg.mode as GameModeId) : 'competitive',
          mapId: VALID_MAPS.has(msg.mapId as MapId) ? (msg.mapId as MapId) : 'desert_town',
          fillWithBots: msg.fillWithBots !== false,
          host: {
            id: meta.playerId,
            username: sanitizeString(msg.username, 20, 'Operator'),
            rank: sanitizeString(msg.rank, 16, 'Silver'),
            rating: clampNumber(msg.rating, 100, 6000, 950),
            operatorId: sanitizeString(msg.operatorId, 32, 'warden'),
            weaponId: sanitizeString(msg.weaponId, 32, 'vx47'),
            skinId: sanitizeString(msg.skinId, 32, 'factory'),
            socket: ws,
          },
        });
        sendJson(ws, { type: 'room:joined', room: serializeRoom(room) });
        broadcastRoomsChanged();
        return;
      }

      if (type === 'room:join') {
        const rawCode = sanitizeString(msg.code, 12, '').toUpperCase().replace(/[^A-Z0-9-]/g, '');
        const code = rawCode.startsWith('EW-') ? rawCode : rawCode.length === 4 ? `EW-${rawCode}` : rawCode;
        const room = rooms.get(code);
        if (!room) {
          sendJson(ws, { type: 'room:error', message: `Room ${code} not found.` });
          return;
        }
        const existing = room.players.get(meta.playerId);
        if (existing) {
          existing.connected = true;
          existing.socket = ws;
          meta.roomCode = room.code;
          sendJson(ws, { type: 'room:joined', room: serializeRoom(room), reconnected: true });
          broadcastRoom(room, { type: 'room:update', room: serializeRoom(room) }, meta.playerId);
          return;
        }
        if (room.players.size >= room.maxPlayers) {
          sendJson(ws, { type: 'room:error', message: 'Lobby is full.' });
          return;
        }
        if (meta.roomCode && meta.roomCode !== code) {
          removePlayerFromRoom(meta.playerId, meta.roomCode, true);
        }
        const vanCount = Array.from(room.players.values()).filter((p) => p.team === 'vanguard').length;
        const phanCount = Array.from(room.players.values()).filter((p) => p.team === 'phantom').length;
        const team: Team = vanCount <= phanCount ? 'vanguard' : 'phantom';

        const player: PlayerSession = {
          id: meta.playerId,
          username: sanitizeString(msg.username, 20, 'Operator'),
          rank: sanitizeString(msg.rank, 16, 'Silver'),
          rating: clampNumber(msg.rating, 100, 6000, 950),
          operatorId: sanitizeString(msg.operatorId, 32, 'warden'),
          weaponId: sanitizeString(msg.weaponId, 32, 'vx47'),
          skinId: sanitizeString(msg.skinId, 32, 'factory'),
          team,
          ready: false,
          isHost: false,
          alive: true,
          hp: 100,
          maxHp: 100,
          kills: 0,
          deaths: 0,
          assists: 0,
          score: 0,
          headshots: 0,
          x: 0,
          y: 0,
          z: team === 'vanguard' ? -24 : 24,
          yaw: team === 'vanguard' ? Math.PI : 0,
          pitch: 0,
          crouching: false,
          lastShotAt: 0,
          lastMoveAt: Date.now(),
          connected: true,
          socket: ws,
        };
        room.players.set(player.id, player);
        meta.roomCode = room.code;
        sendJson(ws, { type: 'room:joined', room: serializeRoom(room) });
        broadcastRoom(room, { type: 'room:update', room: serializeRoom(room) }, meta.playerId);
        broadcastRoomsChanged();
        return;
      }

      if (type === 'room:leave') {
        if (meta.roomCode) {
          removePlayerFromRoom(meta.playerId, meta.roomCode, true);
          meta.roomCode = null;
        }
        sendJson(ws, { type: 'room:left' });
        return;
      }

      if (type === 'matchmaking:join') {
        const mode = VALID_MODES.has(msg.mode as GameModeId) ? (msg.mode as GameModeId) : 'competitive';
        const mapId = VALID_MAPS.has(msg.mapId as MapId) ? (msg.mapId as MapId) : 'desert_town';
        matchmakingQueue.set(meta.playerId, {
          playerId: meta.playerId,
          username: sanitizeString(msg.username, 20, 'Operator'),
          rank: sanitizeString(msg.rank, 16, 'Silver'),
          rating: clampNumber(msg.rating, 100, 6000, 950),
          mode,
          mapId,
          operatorId: sanitizeString(msg.operatorId, 32, 'warden'),
          weaponId: sanitizeString(msg.weaponId, 32, 'vx47'),
          skinId: sanitizeString(msg.skinId, 32, 'factory'),
          socket: ws,
          joinedAt: Date.now(),
        });
        sendJson(ws, { type: 'matchmaking:status', queued: true, queueCount: matchmakingQueue.size });
        tryMatchmaking();
        return;
      }

      if (type === 'matchmaking:leave') {
        matchmakingQueue.delete(meta.playerId);
        sendJson(ws, { type: 'matchmaking:status', queued: false, queueCount: matchmakingQueue.size });
        return;
      }

      if (!meta.roomCode) return;
      const room = rooms.get(meta.roomCode);
      if (!room) return;
      const player = room.players.get(meta.playerId);
      if (!player) return;

      if (type === 'room:switchTeam') {
        const nextTeam: Team = player.team === 'vanguard' ? 'phantom' : 'vanguard';
        player.team = nextTeam;
        broadcastRoom(room, { type: 'room:update', room: serializeRoom(room) });
        return;
      }

      if (type === 'room:ready') {
        player.ready = !player.ready;
        broadcastRoom(room, { type: 'room:update', room: serializeRoom(room) });
        return;
      }

      if (type === 'room:settings' && player.isHost && room.status === 'lobby') {
        if (VALID_MODES.has(msg.mode as GameModeId)) room.mode = msg.mode as GameModeId;
        if (VALID_MAPS.has(msg.mapId as MapId)) room.mapId = msg.mapId as MapId;
        if (typeof msg.fillWithBots === 'boolean') room.fillWithBots = msg.fillWithBots;
        broadcastRoom(room, { type: 'room:update', room: serializeRoom(room) });
        return;
      }

      if (type === 'room:start' && player.isHost) {
        room.status = 'playing';
        room.round = 1;
        room.scores = { vanguard: 0, phantom: 0 };
        room.bomb = { planted: false, site: null, x: 0, y: 0, z: 0, explodeAt: 0, planterId: null };
        for (const p of room.players.values()) {
          p.alive = true;
          p.hp = p.maxHp;
          p.kills = 0;
          p.deaths = 0;
          p.score = 0;
          p.headshots = 0;
        }
        broadcastRoom(room, { type: 'match:started', room: serializeRoom(room) });
        broadcastRoomsChanged();
        return;
      }

      if (type === 'chat:send') {
        const text = sanitizeString(msg.text, 140, '');
        if (!text) return;
        const entry = {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          username: player.username,
          team: player.team,
          text,
          ts: Date.now(),
        };
        room.chat.push(entry);
        if (room.chat.length > 40) room.chat.shift();
        broadcastRoom(room, { type: 'chat:message', entry });
        return;
      }

      if (type === 'player:state' && room.status === 'playing') {
        const now = Date.now();
        const dt = Math.max(0.016, Math.min(0.5, (now - player.lastMoveAt) / 1000));
        const nx = clampNumber(msg.x, -85, 85, player.x);
        const ny = clampNumber(msg.y, -2, 20, player.y);
        const nz = clampNumber(msg.z, -85, 85, player.z);
        // Basic server-side anti-cheat speed validation (allows jump/sprint tolerance)
        const dist = Math.hypot(nx - player.x, nz - player.z);
        const maxAllowed = Math.max(6, dt * 28);
        if (dist <= maxAllowed) {
          player.x = nx;
          player.y = ny;
          player.z = nz;
        }
        player.yaw = clampNumber(msg.yaw, -100, 100, player.yaw);
        player.pitch = clampNumber(msg.pitch, -1.55, 1.55, player.pitch);
        player.crouching = Boolean(msg.crouching);
        if (typeof msg.weaponId === 'string') player.weaponId = sanitizeString(msg.weaponId, 32, player.weaponId);
        player.lastMoveAt = now;

        broadcastRoom(
          room,
          {
            type: 'player:moved',
            id: player.id,
            x: player.x,
            y: player.y,
            z: player.z,
            yaw: player.yaw,
            pitch: player.pitch,
            crouching: player.crouching,
            weaponId: player.weaponId,
          },
          player.id,
        );
        return;
      }

      if (type === 'player:shoot' && room.status === 'playing' && player.alive) {
        const now = Date.now();
        // Server-side minimum fire-rate cooldown guard (50ms)
        if (now - player.lastShotAt < 50) return;
        player.lastShotAt = now;
        broadcastRoom(
          room,
          {
            type: 'player:fired',
            id: player.id,
            ox: clampNumber(msg.ox, -90, 90, player.x),
            oy: clampNumber(msg.oy, -2, 22, player.y + 1.5),
            oz: clampNumber(msg.oz, -90, 90, player.z),
            dx: clampNumber(msg.dx, -2, 2, 0),
            dy: clampNumber(msg.dy, -2, 2, 0),
            dz: clampNumber(msg.dz, -2, 2, -1),
            weaponId: player.weaponId,
          },
          player.id,
        );
        return;
      }

      if (type === 'player:hit' && room.status === 'playing' && player.alive) {
        const targetId = sanitizeString(msg.targetId, 64, '');
        const target = room.players.get(targetId);
        if (!target || !target.alive || target.id === player.id) return;
        if (room.mode !== 'ffa' && target.team === player.team) return;

        // Server-authoritative distance and damage cap validation
        const distance = Math.hypot(target.x - player.x, target.z - player.z);
        if (distance > 160) return;
        const rawDamage = clampNumber(msg.damage, 1, 130, 20);
        const headshot = Boolean(msg.headshot);
        const finalDamage = Math.round(rawDamage);

        target.hp = Math.max(0, target.hp - finalDamage);
        broadcastRoom(room, {
          type: 'player:damaged',
          attackerId: player.id,
          attackerName: player.username,
          targetId: target.id,
          targetName: target.username,
          damage: finalDamage,
          hp: target.hp,
          headshot,
        });

        if (target.hp <= 0) {
          target.alive = false;
          target.deaths += 1;
          player.kills += 1;
          player.score += headshot ? 150 : 100;
          if (headshot) player.headshots += 1;
          if (room.mode === 'tdm') {
            room.scores[player.team] += 1;
          }
          broadcastRoom(room, {
            type: 'player:killed',
            attackerId: player.id,
            attackerName: player.username,
            targetId: target.id,
            targetName: target.username,
            weaponId: player.weaponId,
            headshot,
            scores: room.scores,
          });
          if (room.mode === 'tdm' || room.mode === 'ffa') {
            setTimeout(() => {
              if (room.status === 'playing' && target.connected) {
                target.alive = true;
                target.hp = target.maxHp;
                broadcastRoom(room, { type: 'player:respawned', id: target.id });
              }
            }, 2200);
          }
          checkRoundVictory(room);
        }
        return;
      }

      if (type === 'bomb:plant' && room.status === 'playing' && room.mode === 'bomb') {
        if (room.bomb.planted || player.team !== 'phantom' || !player.alive) return;
        room.bomb = {
          planted: true,
          site: msg.site === 'B' ? 'B' : 'A',
          x: clampNumber(msg.x, -80, 80, player.x),
          y: clampNumber(msg.y, 0, 10, player.y),
          z: clampNumber(msg.z, -80, 80, player.z),
          explodeAt: Date.now() + 40000,
          planterId: player.id,
        };
        broadcastRoom(room, { type: 'bomb:planted', bomb: room.bomb, planterName: player.username });
        return;
      }

      if (type === 'bomb:defuse' && room.status === 'playing' && room.mode === 'bomb') {
        if (!room.bomb.planted || player.team !== 'vanguard' || !player.alive) return;
        room.bomb.planted = false;
        room.scores.vanguard += 1;
        const matchWon = room.scores.vanguard >= room.maxRounds;
        broadcastRoom(room, { type: 'bomb:defused', defuserName: player.username, scores: room.scores });
        if (matchWon) {
          room.status = 'ended';
          broadcastRoom(room, { type: 'match:ended', winner: 'vanguard', room: serializeRoom(room) });
        } else {
          room.round += 1;
          for (const p of room.players.values()) {
            p.alive = true;
            p.hp = p.maxHp;
          }
          broadcastRoom(room, { type: 'round:ended', winner: 'vanguard', nextRound: room.round, room: serializeRoom(room) });
        }
      }
    });

    ws.on('close', () => {
      const meta = socketToMeta.get(ws);
      if (meta) {
        matchmakingQueue.delete(meta.playerId);
        if (meta.roomCode) {
          removePlayerFromRoom(meta.playerId, meta.roomCode, false);
        }
        socketToMeta.delete(ws);
        broadcastRoomsChanged();
      }
    });
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`ELITE WARFARE server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
