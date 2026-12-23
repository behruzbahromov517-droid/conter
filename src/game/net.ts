import {
  GameModeId,
  LeaderboardEntry,
  MapId,
  PlayerProfile,
  PublicRoomSummary,
  RoomInfo,
} from './types';
import { getRankName } from './data';

type NetEventHandler = (msg: Record<string, unknown>) => void;

export class MultiplayerClient {
  private ws: WebSocket | null = null;
  private listeners = new Set<NetEventHandler>();
  private profile: PlayerProfile | null = null;
  private reconnectTimer: number | null = null;
  private pingTimer: number | null = null;
  private shouldReconnect = true;
  public connected = false;
  public onlineCount = 1;
  public queueCount = 0;

  public subscribe(handler: NetEventHandler): () => void {
    this.listeners.add(handler);
    return () => this.listeners.delete(handler);
  }

  private emit(msg: Record<string, unknown>) {
    this.listeners.forEach((fn) => fn(msg));
  }

  public connect(profile: PlayerProfile): void {
    this.profile = profile;
    this.shouldReconnect = true;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      this.sendIdentity();
      return;
    }

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${proto}//${window.location.host}/ws`;

    try {
      this.ws = new WebSocket(url);
    } catch {
      this.scheduleReconnect();
      return;
    }

    this.ws.onopen = () => {
      this.connected = true;
      this.sendIdentity();
      if (this.pingTimer !== null) window.clearInterval(this.pingTimer);
      this.pingTimer = window.setInterval(() => {
        if (this.ws && this.ws.readyState === WebSocket.OPEN) {
          this.ws.send(JSON.stringify({ type: 'ping' }));
        }
      }, 20000);
      this.emit({ type: 'ws:status', connected: true });
    };

    this.ws.onmessage = (evt) => {
      try {
        const msg = JSON.parse(String(evt.data)) as Record<string, unknown>;
        if (msg.type === 'pong') return;
        if (typeof msg.onlineCount === 'number') this.onlineCount = msg.onlineCount;
        if (typeof msg.queueCount === 'number') this.queueCount = msg.queueCount;
        this.emit(msg);
      } catch {
        // ignore malformed packets
      }
    };

    this.ws.onclose = () => {
      this.connected = false;
      if (this.pingTimer !== null) {
        window.clearInterval(this.pingTimer);
        this.pingTimer = null;
      }
      this.emit({ type: 'ws:status', connected: false });
      this.scheduleReconnect();
    };

    this.ws.onerror = () => {
      this.connected = false;
    };
  }

  private scheduleReconnect() {
    if (!this.shouldReconnect || this.reconnectTimer !== null) return;
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      if (this.profile && this.shouldReconnect) {
        this.connect(this.profile);
      }
    }, 3000);
  }

  public updateProfile(profile: PlayerProfile): void {
    this.profile = profile;
    if (this.connected) this.sendIdentity();
  }

  private sendIdentity(): void {
    if (!this.profile) return;
    this.send({
      type: 'identity',
      playerId: this.profile.playerId,
      username: this.profile.username,
      rank: getRankName(this.profile.rating),
      rating: this.profile.rating,
    });
  }

  public send(payload: Record<string, unknown>): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
    }
  }

  public createRoom(mode: GameModeId, mapId: MapId, fillWithBots: boolean, name?: string): void {
    if (!this.profile) return;
    this.send({
      type: 'room:create',
      name: name || `${this.profile.username}'s Lobby`,
      mode,
      mapId,
      fillWithBots,
      username: this.profile.username,
      rank: getRankName(this.profile.rating),
      rating: this.profile.rating,
      operatorId: this.profile.equippedOperator,
      weaponId: this.profile.equippedPrimary,
      skinId: this.profile.equippedSkins[this.profile.equippedPrimary] || 'factory',
    });
  }

  public joinRoom(code: string): void {
    if (!this.profile) return;
    const raw = code.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
    const normalized = raw.startsWith('EW-') ? raw : raw.length === 4 ? `EW-${raw}` : raw;
    this.send({
      type: 'room:join',
      code: normalized,
      username: this.profile.username,
      rank: getRankName(this.profile.rating),
      rating: this.profile.rating,
      operatorId: this.profile.equippedOperator,
      weaponId: this.profile.equippedPrimary,
      skinId: this.profile.equippedSkins[this.profile.equippedPrimary] || 'factory',
    });
  }

  public leaveRoom(): void {
    this.send({ type: 'room:leave' });
  }

  public joinMatchmaking(mode: GameModeId, mapId: MapId): void {
    if (!this.profile) return;
    this.send({
      type: 'matchmaking:join',
      mode,
      mapId,
      username: this.profile.username,
      rank: getRankName(this.profile.rating),
      rating: this.profile.rating,
      operatorId: this.profile.equippedOperator,
      weaponId: this.profile.equippedPrimary,
      skinId: this.profile.equippedSkins[this.profile.equippedPrimary] || 'factory',
    });
  }

  public leaveMatchmaking(): void {
    this.send({ type: 'matchmaking:leave' });
  }

  public disconnect(): void {
    this.shouldReconnect = false;
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    this.ws?.close();
    this.ws = null;
  }
}

export async function fetchPublicRooms(): Promise<{ rooms: PublicRoomSummary[]; onlineCount: number; queueCount: number }> {
  const res = await fetch('/api/rooms');
  if (!res.ok) throw new Error('Failed to load rooms');
  return res.json();
}

export async function fetchLeaderboard(): Promise<LeaderboardEntry[]> {
  const res = await fetch('/api/leaderboard');
  if (!res.ok) throw new Error('Failed to load leaderboard');
  const data = (await res.json()) as { entries: LeaderboardEntry[] };
  return data.entries || [];
}

export async function reportLeaderboard(profile: PlayerProfile): Promise<void> {
  try {
    await fetch('/api/leaderboard/report', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        playerId: profile.playerId,
        username: profile.username,
        rating: profile.rating,
        wins: profile.wins,
        losses: profile.losses,
        kills: profile.kills,
        deaths: profile.deaths,
        headshots: profile.headshots,
        matches: profile.matches,
      }),
    });
  } catch {
    // offline safe
  }
}

export function isRoomInfo(val: unknown): val is RoomInfo {
  return Boolean(val && typeof val === 'object' && 'code' in val && 'players' in val);
}
