import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Copy,
  Crosshair,
  LogOut,
  Play,
  RefreshCw,
  Send,
  Share2,
  Shield,
  Swords,
  Target,
  Users,
} from 'lucide-react';
import { ArmoryPanels } from './components/ArmoryPanels';
import { GameHud } from './components/GameHud';
import { MenuShowcase3D } from './components/MenuShowcase3D';
import { ProfilePanel, RankingPanel, SettingsPanel } from './components/MetaPanels';
import { GameAudio } from './game/audio';
import {
  ACHIEVEMENTS,
  AVATAR_OPTIONS,
  GAME_MODE_MAP,
  GAME_MODES,
  getRankTier,
  loadProfile,
  loadSettings,
  MAP_LOOKUP,
  MAPS,
  OPERATOR_LOOKUP,
  saveProfile,
  saveSettings,
} from './game/data';
import { EliteWarfareEngine } from './game/engine';
import {
  fetchPublicRooms,
  isRoomInfo,
  MultiplayerClient,
  reportLeaderboard,
} from './game/net';
import {
  GameModeId,
  GameSettings,
  HudSnapshot,
  MapId,
  MatchSummary,
  PlayerProfile,
  PublicRoomSummary,
  RoomInfo,
  ScreenId,
  Team,
} from './game/types';

function detectTouch(): boolean {
  if (typeof window === 'undefined') return false;
  return 'ontouchstart' in window || navigator.maxTouchPoints > 0 || window.matchMedia?.('(pointer: coarse)').matches;
}

export default function App() {
  const [profile, setProfile] = useState<PlayerProfile>(() => loadProfile());
  const [settings, setSettings] = useState<GameSettings>(() => loadSettings());
  const [screen, setScreen] = useState<ScreenId>('menu');
  const [settingsReturn, setSettingsReturn] = useState<ScreenId>('menu');

  // Match launcher selection
  const [selectedMode, setSelectedMode] = useState<GameModeId>('competitive');
  const [selectedMap, setSelectedMap] = useState<MapId>('desert_town');
  const [selectedTeam, setSelectedTeam] = useState<Team>('vanguard');
  const [activeMatchMultiplayer, setActiveMatchMultiplayer] = useState(false);

  // Multiplayer state
  const [wsConnected, setWsConnected] = useState(false);
  const [onlineCount, setOnlineCount] = useState(1);
  const [publicRooms, setPublicRooms] = useState<PublicRoomSummary[]>([]);
  const [roomCodeInput, setRoomCodeInput] = useState('');
  const [currentRoom, setCurrentRoom] = useState<RoomInfo | null>(null);
  const [roomError, setRoomError] = useState<string | null>(null);
  const [matchmakingQueued, setMatchmakingQueued] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  // Live game state
  const [hud, setHud] = useState<HudSnapshot | null>(null);
  const [paused, setPaused] = useState(false);
  const [showScoreboard, setShowScoreboard] = useState(false);
  const [matchSummary, setMatchSummary] = useState<MatchSummary | null>(null);
  const [muted, setMuted] = useState(false);
  const [isTouch, setIsTouch] = useState(detectTouch);

  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<EliteWarfareEngine | null>(null);
  const audioRef = useRef<GameAudio | null>(null);
  const netRef = useRef<MultiplayerClient | null>(null);
  const launchRoomRef = useRef<RoomInfo | null>(null);
  const profileRef = useRef(profile);
  const pendingInviteCodeRef = useRef<string | null>(null);

  if (!audioRef.current) {
    audioRef.current = new GameAudio();
  }
  if (!netRef.current) {
    netRef.current = new MultiplayerClient();
  }

  // Persist profile & sync audio
  useEffect(() => {
    profileRef.current = profile;
    saveProfile(profile);
    netRef.current?.updateProfile(profile);
  }, [profile]);

  useEffect(() => {
    saveSettings(settings);
    audioRef.current?.updateSettings(muted ? { ...settings, masterVolume: 0 } : settings);
    engineRef.current?.updateSettings(muted ? { ...settings, masterVolume: 0 } : settings);
  }, [settings, muted]);

  // Listen to touch capability changes
  useEffect(() => {
    const onResize = () => setIsTouch(detectTouch());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Connect real WebSocket multiplayer client + support ?room=EW-XXXX invite links
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const invite = params.get('room');
    if (invite && invite.trim().length >= 4) {
      pendingInviteCodeRef.current = invite.trim().toUpperCase();
    }

    const net = netRef.current!;
    const unsub = net.subscribe((msg) => {
      const type = String(msg.type || '');
      if (type === 'ws:status') {
        const connected = Boolean(msg.connected);
        setWsConnected(connected);
        if (connected && pendingInviteCodeRef.current) {
          const code = pendingInviteCodeRef.current;
          pendingInviteCodeRef.current = null;
          net.joinRoom(code);
          // Clean invite query param without reloading
          const cleanUrl = window.location.pathname + window.location.hash;
          window.history.replaceState({}, '', cleanUrl);
        }
      }
      if (typeof msg.onlineCount === 'number') setOnlineCount(msg.onlineCount);
      if (type === 'rooms:changed') {
        fetchPublicRooms()
          .then((res) => {
            setPublicRooms(res.rooms || []);
            setOnlineCount(res.onlineCount || 1);
          })
          .catch(() => undefined);
      }
      if (type === 'room:joined' || type === 'room:update' || type === 'matchmaking:found') {
        if (isRoomInfo(msg.room)) {
          setCurrentRoom(msg.room);
          launchRoomRef.current = msg.room;
          setRoomError(null);
          if (type === 'room:joined' || type === 'matchmaking:found') {
            setMatchmakingQueued(false);
            // If joining a live match already in progress, jump straight into action
            if (type === 'room:joined' && msg.room.status === 'playing') {
              const me = msg.room.players.find((p) => p.id === profileRef.current.playerId);
              startMatch({
                mode: msg.room.mode,
                mapId: msg.room.mapId,
                team: me?.team || 'vanguard',
                multiplayer: true,
                room: msg.room,
              });
            } else {
              setScreen('lobby');
            }
          }
        }
      }
      if (type === 'room:left') {
        setCurrentRoom(null);
        launchRoomRef.current = null;
        setScreen('play');
      }
      if (type === 'room:error') {
        setRoomError(String(msg.message || 'Lobby error'));
      }
      if (type === 'matchmaking:status') {
        setMatchmakingQueued(Boolean(msg.queued));
      }
      if (type === 'match:started' && isRoomInfo(msg.room)) {
        setCurrentRoom(msg.room);
        launchRoomRef.current = msg.room;
        const me = msg.room.players.find((p) => p.id === profileRef.current.playerId);
        startMatch({
          mode: msg.room.mode,
          mapId: msg.room.mapId,
          team: me?.team || 'vanguard',
          multiplayer: true,
          room: msg.room,
        });
      }
      if (type === 'chat:message' && msg.entry) {
        setCurrentRoom((prev) =>
          prev
            ? { ...prev, chat: [...prev.chat.slice(-24), msg.entry as RoomInfo['chat'][number]] }
            : prev,
        );
      }
    });

    net.connect(profile);
    return () => {
      unsub();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Poll public rooms when on Play modal
  useEffect(() => {
    if (screen !== 'play') return;
    let active = true;
    const load = () => {
      fetchPublicRooms()
        .then((res) => {
          if (!active) return;
          setPublicRooms(res.rooms || []);
          setOnlineCount(res.onlineCount || 1);
        })
        .catch(() => undefined);
    };
    load();
    const id = window.setInterval(load, 4000);
    return () => {
      active = false;
      window.clearInterval(id);
    };
  }, [screen]);

  // Global in-game keyboard shortcuts (Esc pause, Tab scoreboard)
  useEffect(() => {
    if (screen !== 'ingame') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        setPaused((p) => {
          const next = !p;
          if (next) engineRef.current?.releasePointerLock();
          return next;
        });
      } else if (e.code === 'Tab') {
        e.preventDefault();
        setShowScoreboard(true);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Tab') setShowScoreboard(false);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [screen]);

  // Mount Three.js FPS Engine when entering 'ingame'
  useEffect(() => {
    if (screen !== 'ingame' || !canvasMountRef.current) return;
    if (engineRef.current) {
      engineRef.current.dispose();
      engineRef.current = null;
    }

    const effectiveSettings = muted ? { ...settings, masterVolume: 0 } : settings;
    const engine = new EliteWarfareEngine(canvasMountRef.current, {
      mode: selectedMode,
      mapId: selectedMap,
      team: selectedTeam,
      profile,
      settings: effectiveSettings,
      audio: audioRef.current!,
      net: netRef.current,
      room: activeMatchMultiplayer ? launchRoomRef.current : null,
      isMultiplayer: activeMatchMultiplayer,
      onHudUpdate: (snap) => setHud(snap),
      onMatchEnd: (summary) => handleMatchEnd(summary),
    });
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screen, selectedMode, selectedMap, selectedTeam, activeMatchMultiplayer]);

  const clickSound = () => audioRef.current?.playUiClick();

  const startMatch = (opts?: {
    mode?: GameModeId;
    mapId?: MapId;
    team?: Team;
    multiplayer?: boolean;
    room?: RoomInfo | null;
  }) => {
    clickSound();
    const m = opts?.mode ?? selectedMode;
    const mp = opts?.mapId ?? selectedMap;
    const t = opts?.team ?? selectedTeam;
    setSelectedMode(m);
    setSelectedMap(mp);
    setSelectedTeam(t);
    setActiveMatchMultiplayer(Boolean(opts?.multiplayer));
    if (opts?.room) launchRoomRef.current = opts.room;
    setPaused(false);
    setShowScoreboard(false);
    setMatchSummary(null);
    setScreen('ingame');
  };

  const handleMatchEnd = (summary: MatchSummary) => {
    setMatchSummary(summary);
    setPaused(false);
    setShowScoreboard(false);
    setScreen('results');

    // Update persistent player profile & stats
    setProfile((prev) => {
      const nextRating = Math.max(100, prev.rating + summary.ratingDelta);
      let nextXp = prev.xp + summary.xpEarned;
      let nextLevel = prev.level;
      while (nextXp >= nextLevel * 500) {
        nextXp -= nextLevel * 500;
        nextLevel += 1;
      }

      const record = {
        id: `m-${Date.now()}`,
        ts: Date.now(),
        mode: summary.mode,
        mapId: summary.mapId,
        result: summary.isPractice ? ('practice' as const) : summary.won ? ('win' as const) : ('loss' as const),
        kills: summary.kills,
        deaths: summary.deaths,
        headshots: summary.headshots,
        score: summary.score,
        scoreText: summary.isPractice ? `${summary.kills} targets` : `${summary.scores.vanguard} - ${summary.scores.phantom}`,
        ratingDelta: summary.ratingDelta,
        isMultiplayer: summary.isMultiplayer,
      };

      const updated: PlayerProfile = {
        ...prev,
        rating: nextRating,
        xp: nextXp,
        level: nextLevel,
        wins: prev.wins + (!summary.isPractice && summary.won ? 1 : 0),
        losses: prev.losses + (!summary.isPractice && !summary.won ? 1 : 0),
        kills: prev.kills + summary.kills,
        deaths: prev.deaths + summary.deaths,
        headshots: prev.headshots + summary.headshots,
        matches: prev.matches + (summary.isPractice ? 0 : 1),
        history: [record, ...prev.history].slice(0, 30),
        achievementsUnlocked: prev.achievementsUnlocked,
      };

      updated.achievementsUnlocked = ACHIEVEMENTS.filter((a) => a.progress(updated) >= a.target).map((a) => a.id);
      if (!summary.isPractice) {
        reportLeaderboard(updated);
      }
      return updated;
    });
  };

  const leaveMatch = () => {
    clickSound();
    engineRef.current?.releasePointerLock();
    if (activeMatchMultiplayer) {
      netRef.current?.leaveRoom();
      setCurrentRoom(null);
      launchRoomRef.current = null;
    }
    setPaused(false);
    setShowScoreboard(false);
    setScreen('menu');
  };

  const tier = getRankTier(profile.rating);
  const avatar = AVATAR_OPTIONS.find((a) => a.id === profile.avatarId) || AVATAR_OPTIONS[0];
  const equippedOp = OPERATOR_LOOKUP[profile.equippedOperator] || OPERATOR_LOOKUP.warden;
  const isHost = Boolean(currentRoom?.players.find((p) => p.id === profile.playerId)?.isHost);

  return (
    <div className="relative h-[100dvh] w-screen overflow-hidden bg-[#090c10] text-slate-100 select-none">
      {/* Live 3D FPS Canvas container (mounted only in-game) */}
      {screen === 'ingame' && (
        <div ref={canvasMountRef} className="fixed inset-0 z-10 w-full h-full" />
      )}

      {/* In-Game HUD & Touch Controls */}
      {screen === 'ingame' && hud && (
        <GameHud
          hud={hud}
          mode={selectedMode}
          mapId={selectedMap}
          team={selectedTeam}
          settings={settings}
          isTouch={isTouch}
          engineRef={engineRef}
          paused={paused}
          setPaused={setPaused}
          showScoreboard={showScoreboard}
          setShowScoreboard={setShowScoreboard}
          onOpenSettings={() => {
            setSettingsReturn('ingame');
            setScreen('settings');
          }}
          onLeaveMatch={leaveMatch}
          onToggleMute={() => setMuted((m) => !m)}
          muted={muted}
        />
      )}

      {/* MAIN MENU with live 3D hangar showcase */}
      {screen === 'menu' && (
        <div className="relative h-full w-full overflow-hidden">
          <div className="fixed inset-0 z-0 opacity-95">
            <MenuShowcase3D mode="menu" operatorId={profile.equippedOperator} />
          </div>
          {/* Contrast scrim on left for razor-sharp typography */}
          <div className="pointer-events-none fixed inset-0 z-[1] bg-gradient-to-r from-[#090c10]/95 via-[#090c10]/65 to-transparent" />
          <div className="pointer-events-none fixed inset-0 z-[1] bg-gradient-to-t from-[#090c10]/90 via-transparent to-[#090c10]/50" />

          <div className="relative z-10 h-full w-full flex flex-col justify-between p-5 sm:p-8 lg:px-12 overflow-y-auto ew-scroll">
            {/* Top bar */}
            <header className="flex items-center justify-between gap-4 shrink-0">
              <div className="flex items-center gap-3">
                <div className="h-9 w-9 rounded-lg bg-amber-500 flex items-center justify-center shrink-0">
                  <Crosshair className="h-5 w-5 text-slate-950" />
                </div>
                <span className="font-display text-2xl sm:text-3xl font-extrabold tracking-[0.12em] text-white whitespace-nowrap">
                  ELITE WARFARE
                </span>
              </div>

              <button
                type="button"
                onClick={() => {
                  clickSound();
                  setScreen('profile');
                }}
                className="flex items-center gap-3 px-3 py-1.5 rounded-xl bg-[#11161d]/85 border border-white/12 hover:border-amber-400/50 transition-colors"
              >
                <div
                  className="h-8 w-8 rounded-lg flex items-center justify-center shrink-0"
                  style={{ backgroundColor: avatar.bg, color: avatar.fg }}
                >
                  <Shield className="h-4 w-4" />
                </div>
                <div className="text-left hidden sm:block">
                  <p className="text-xs font-semibold text-white leading-tight">{profile.username}</p>
                  <p className="text-[11px] leading-tight" style={{ color: tier.color }}>
                    {tier.name} · Lv.{profile.level}
                  </p>
                </div>
              </button>
            </header>

            {/* Primary Menu Column */}
            <div className="my-auto py-6 max-w-md w-full flex flex-col gap-5">
              <div>
                <p className="text-xs font-medium text-amber-400 tracking-wide mb-1">
                  Competitive Tactical FPS · Desktop & Mobile
                </p>
                <h1 className="font-display text-5xl sm:text-6xl font-extrabold tracking-wide text-white leading-[0.95] text-balance">
                  Lock Angles. Own the Arena.
                </h1>
                <p className="text-sm text-slate-300 mt-3 max-w-sm">
                  Operator {equippedOp.callsign} ready. Six tactical maps, six modes, live WebSocket lobbies, and dual-thumb touch controls.
                </p>
              </div>

              {/* Primary Play Action */}
              <div className="flex flex-col sm:flex-row gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    clickSound();
                    setScreen('play');
                  }}
                  className="min-h-[52px] px-8 rounded-xl bg-amber-500 text-slate-950 font-display text-2xl font-extrabold tracking-wider flex items-center justify-center gap-2.5 hover:bg-amber-400 active:scale-[0.98] transition-all"
                >
                  <Play className="h-5 w-5 fill-slate-950" />
                  <span>PLAY</span>
                </button>
                <button
                  type="button"
                  onClick={() => startMatch({ mode: 'training', mapId: selectedMap, multiplayer: false })}
                  className="min-h-[52px] px-5 rounded-xl bg-[#11161d]/90 border border-white/15 text-white font-display text-xl font-bold tracking-wider flex items-center justify-center gap-2 hover:border-amber-400/60 transition-colors"
                >
                  <Target className="h-5 w-5 text-amber-400" />
                  <span>TRAINING</span>
                </button>
              </div>

              {/* Quick Mode Shortcuts */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    clickSound();
                    setSelectedMode('competitive');
                    setScreen('play');
                  }}
                  className="min-h-[46px] px-4 rounded-lg bg-[#11161d]/85 border border-white/10 hover:border-amber-400/50 text-left flex items-center justify-between transition-colors"
                >
                  <span className="font-display text-lg font-bold tracking-wide text-white">COMPETITIVE</span>
                  <Swords className="h-4 w-4 text-amber-400" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    clickSound();
                    setSelectedMode('duel');
                    setScreen('play');
                  }}
                  className="min-h-[46px] px-4 rounded-lg bg-[#11161d]/85 border border-white/10 hover:border-amber-400/50 text-left flex items-center justify-between transition-colors"
                >
                  <span className="font-display text-lg font-bold tracking-wide text-white">DUEL 1v1</span>
                  <Crosshair className="h-4 w-4 text-sky-400" />
                </button>
              </div>

              {/* Quick Join Friend by Room Code right from Main Menu */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!wsConnected || !roomCodeInput.trim()) return;
                  clickSound();
                  netRef.current?.joinRoom(roomCodeInput);
                }}
                className="flex items-center gap-2"
              >
                <input
                  value={roomCodeInput}
                  onChange={(e) => setRoomCodeInput(e.target.value.toUpperCase())}
                  placeholder="Room Code: EW-XXXX"
                  className="flex-1 min-h-[42px] rounded-lg bg-[#11161d]/90 border border-white/15 px-3 text-sm font-mono-num text-white uppercase tracking-wider focus:outline-none focus:border-sky-400"
                />
                <button
                  type="submit"
                  disabled={!wsConnected || !roomCodeInput.trim()}
                  className="min-h-[42px] px-5 rounded-lg bg-sky-500 text-slate-950 font-display text-lg font-bold tracking-wider hover:bg-sky-400 disabled:opacity-40 transition-colors shrink-0"
                >
                  JOIN
                </button>
              </form>
              {roomError && screen === 'menu' && (
                <p className="text-xs text-red-400 -mt-3">{roomError}</p>
              )}

              {/* Complete Navigation Grid */}
              <nav className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-1.5 pt-2 border-t border-white/10 text-sm">
                {[
                  { label: 'INVENTORY', target: 'inventory' as ScreenId },
                  { label: 'COLLECTION', target: 'collection' as ScreenId },
                  { label: 'OPERATORS', target: 'operators' as ScreenId },
                  { label: 'RANKING', target: 'ranking' as ScreenId },
                  { label: 'PROFILE', target: 'profile' as ScreenId },
                  { label: 'SETTINGS', target: 'settings' as ScreenId },
                ].map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() => {
                      clickSound();
                      if (item.target === 'settings') setSettingsReturn('menu');
                      setScreen(item.target);
                    }}
                    className="min-h-[40px] text-left font-display text-lg font-semibold tracking-wider text-slate-300 hover:text-amber-400 transition-colors"
                  >
                    {item.label}
                  </button>
                ))}
              </nav>
            </div>

            {/* Quiet footer */}
            <footer className="flex items-center justify-between gap-4 pt-3 text-xs text-slate-400 shrink-0">
              <span>
                {wsConnected ? `Connected · ${onlineCount} online` : 'Offline ready · Bots available'}
              </span>
              <button
                type="button"
                onClick={() => {
                  clickSound();
                  setScreen('exited');
                }}
                className="flex items-center gap-1.5 text-slate-400 hover:text-red-400 transition-colors min-h-[36px] px-2"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>EXIT</span>
              </button>
            </footer>
          </div>
        </div>
      )}

      {/* PLAY / MATCH LAUNCHER & MULTIPLAYER BROWSER */}
      {screen === 'play' && (
        <div className="ew-enter fixed inset-0 z-30 flex flex-col bg-[#090c10]">
          <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-white/10 shrink-0">
            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={() => {
                  clickSound();
                  setScreen('menu');
                }}
                className="min-h-[40px] px-3 rounded-lg bg-white/8 hover:bg-white/14 text-sm text-slate-200 flex items-center gap-2"
              >
                <ArrowLeft className="h-4 w-4" />
                <span>Back</span>
              </button>
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-wider text-white">
                Deploy & Matchmaking
              </h2>
            </div>
            <span className="text-xs text-slate-400 hidden sm:inline">
              {wsConnected ? `${onlineCount} connected player${onlineCount === 1 ? '' : 's'}` : 'Local Practice Ready'}
            </span>
          </div>

          <div className="flex-1 overflow-y-auto ew-scroll p-5 sm:p-8 max-w-7xl w-full mx-auto space-y-6">
            {/* Quick Create or Join Multiplayer Lobby (prominent at the top — zero scrolling needed) */}
            <section className="p-4 rounded-xl bg-[#11161d] border border-sky-500/35 flex flex-col lg:flex-row lg:items-center gap-3">
              <div className="flex-1 min-w-0">
                <h3 className="text-sm font-semibold text-white">Online Multiplayer — Create or Join Room</h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Tap <span className="text-amber-300 font-semibold">Create Lobby</span> to get a code, or paste a friend&apos;s <span className="font-mono-num text-amber-300">EW-XXXX</span> code to join.
                </p>
                {roomError && <p className="text-xs text-red-400 mt-1">{roomError}</p>}
              </div>
              <div className="flex flex-col sm:flex-row gap-2 w-full lg:w-auto">
                <button
                  type="button"
                  disabled={!wsConnected}
                  onClick={() => {
                    clickSound();
                    netRef.current?.createRoom(selectedMode, selectedMap, true);
                  }}
                  className="min-h-[44px] px-5 rounded-lg bg-amber-500 text-slate-950 font-semibold text-sm hover:bg-amber-400 disabled:opacity-40 shrink-0"
                >
                  Create Lobby
                </button>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!wsConnected || !roomCodeInput.trim()) return;
                    clickSound();
                    netRef.current?.joinRoom(roomCodeInput);
                  }}
                  className="flex gap-2 flex-1 sm:flex-initial"
                >
                  <input
                    value={roomCodeInput}
                    onChange={(e) => setRoomCodeInput(e.target.value.toUpperCase())}
                    placeholder="EW-XXXX"
                    className="flex-1 sm:w-36 min-h-[44px] rounded-lg bg-[#090c10] border border-white/15 px-3 text-sm font-mono-num text-white uppercase tracking-wider focus:outline-none focus:border-sky-400"
                  />
                  <button
                    type="submit"
                    disabled={!wsConnected || !roomCodeInput.trim()}
                    className="min-h-[44px] px-6 rounded-lg bg-sky-500 text-slate-950 font-semibold text-sm hover:bg-sky-400 disabled:opacity-40 shrink-0"
                  >
                    Join
                  </button>
                </form>
              </div>
            </section>

            {/* Step 1: Game Modes */}
            <section>
              <h3 className="text-sm font-semibold text-white mb-3">1. Select Game Mode</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {GAME_MODES.map((m) => {
                  const active = selectedMode === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        clickSound();
                        setSelectedMode(m.id);
                      }}
                      className={`p-4 rounded-xl border text-left transition-colors ${
                        active
                          ? 'border-amber-400 bg-amber-500/12'
                          : 'border-white/10 bg-[#11161d] hover:border-white/25'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-display text-xl font-bold tracking-wide text-white">{m.name}</span>
                        <span className="font-mono-num text-xs text-amber-300">{m.playersLabel}</span>
                      </div>
                      <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">{m.description}</p>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Step 2: Maps (6 generated photorealistic thumbnails) */}
            <section>
              <h3 className="text-sm font-semibold text-white mb-3">2. Select Tactical Map</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {MAPS.map((map) => {
                  const active = selectedMap === map.id;
                  return (
                    <button
                      key={map.id}
                      type="button"
                      onClick={() => {
                        clickSound();
                        setSelectedMap(map.id);
                      }}
                      className={`group rounded-xl border overflow-hidden text-left transition-all ${
                        active
                          ? 'border-amber-400 ring-1 ring-amber-400/50'
                          : 'border-white/10 bg-[#11161d] hover:border-white/30'
                      }`}
                    >
                      <div className="relative h-36 w-full bg-gradient-to-br from-slate-800 to-slate-950 overflow-hidden">
                        <img
                          src={map.image}
                          alt={map.name}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-[#090c10]/90 via-transparent to-transparent" />
                        <div className="absolute bottom-2.5 left-3 right-3 flex items-end justify-between">
                          <div>
                            <p className="font-display text-2xl font-bold text-white leading-none">{map.name}</p>
                            <p className="text-[11px] text-slate-300 mt-0.5">{map.region}</p>
                          </div>
                          {active && (
                            <span className="text-xs font-semibold text-amber-300">Selected</span>
                          )}
                        </div>
                      </div>
                      <p className="p-3 text-xs text-slate-400 bg-[#11161d] leading-relaxed">
                        {map.description}
                      </p>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Step 3: Team + Launch / Multiplayer */}
            <section className="grid grid-cols-1 lg:grid-cols-2 gap-5 pt-2">
              <div className="p-5 rounded-xl bg-[#11161d] border border-white/10 space-y-4">
                <h3 className="text-sm font-semibold text-white">Offline / Solo Deployment</h3>
                <div className="flex items-center gap-2">
                  {(['vanguard', 'phantom'] as Team[]).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => {
                        clickSound();
                        setSelectedTeam(t);
                      }}
                      className={`flex-1 min-h-[42px] rounded-lg border text-sm font-semibold capitalize transition-colors ${
                        selectedTeam === t
                          ? t === 'vanguard'
                            ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                            : 'border-red-400 bg-red-500/20 text-red-200'
                          : 'border-white/10 bg-[#090c10] text-slate-400'
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => startMatch({ multiplayer: false })}
                  className="min-h-[50px] w-full rounded-xl bg-amber-500 text-slate-950 font-display text-2xl font-extrabold tracking-wider flex items-center justify-center gap-2 hover:bg-amber-400 transition-colors"
                >
                  <Play className="h-5 w-5 fill-slate-950" />
                  <span>
                    {selectedMode === 'training' ? 'ENTER RANGE' : 'PLAY VS AI BOTS'}
                  </span>
                </button>
              </div>

              <div className="p-5 rounded-xl bg-[#11161d] border border-white/10 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-white">Online Multiplayer Lobbies</h3>
                  <span className="text-xs text-slate-400">
                    {wsConnected ? 'Server Ready' : 'Reconnecting...'}
                  </span>
                </div>

                {roomError && <p className="text-xs text-red-400">{roomError}</p>}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    disabled={!wsConnected}
                    onClick={() => {
                      clickSound();
                      netRef.current?.createRoom(selectedMode, selectedMap, true);
                    }}
                    className="min-h-[44px] px-4 rounded-lg bg-sky-500 text-slate-950 font-semibold text-sm hover:bg-sky-400 disabled:opacity-40 transition-colors"
                  >
                    Create Lobby
                  </button>
                  <button
                    type="button"
                    disabled={!wsConnected}
                    onClick={() => {
                      clickSound();
                      if (matchmakingQueued) netRef.current?.leaveMatchmaking();
                      else netRef.current?.joinMatchmaking(selectedMode, selectedMap);
                    }}
                    className={`min-h-[44px] px-4 rounded-lg font-semibold text-sm disabled:opacity-40 transition-colors ${
                      matchmakingQueued
                        ? 'bg-red-500/20 border border-red-400/50 text-red-200'
                        : 'bg-white/10 text-white hover:bg-white/16'
                    }`}
                  >
                    {matchmakingQueued ? 'Cancel Queue...' : 'Find Online Match'}
                  </button>
                </div>

                <div className="flex gap-2">
                  <input
                    value={roomCodeInput}
                    onChange={(e) => setRoomCodeInput(e.target.value.toUpperCase())}
                    placeholder="Enter Room Code (e.g. EW-4F2K)"
                    className="flex-1 min-h-[42px] rounded-lg bg-[#090c10] border border-white/15 px-3 text-sm text-white uppercase focus:outline-none focus:border-amber-400"
                  />
                  <button
                    type="button"
                    disabled={!wsConnected || !roomCodeInput.trim()}
                    onClick={() => {
                      clickSound();
                      netRef.current?.joinRoom(roomCodeInput);
                    }}
                    className="min-h-[42px] px-5 rounded-lg bg-white/12 text-white text-sm font-semibold hover:bg-white/20 disabled:opacity-40"
                  >
                    Join
                  </button>
                </div>

                {publicRooms.length > 0 ? (
                  <div className="space-y-2 max-h-40 overflow-y-auto ew-scroll">
                    {publicRooms.map((r) => (
                      <div
                        key={r.code}
                        className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-[#090c10] border border-white/10 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-white truncate">{r.name}</span>
                            {r.status === 'playing' && (
                              <span className="text-[10px] font-bold text-emerald-400">LIVE</span>
                            )}
                          </div>
                          <span className="text-slate-400 block truncate">
                            {r.code} · {GAME_MODE_MAP[r.mode]?.shortName} · {MAP_LOOKUP[r.mapId]?.name} · {r.playerCount}/{r.maxPlayers}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => netRef.current?.joinRoom(r.code)}
                          className="shrink-0 px-3 py-1.5 rounded bg-sky-500 text-slate-950 font-semibold hover:bg-sky-400"
                        >
                          {r.status === 'playing' ? 'Join Live' : 'Join'}
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-slate-400">
                    No other public lobbies open right now. Create a lobby and share the invite link or room code with friends to play together.
                  </p>
                )}
              </div>
            </section>
          </div>
        </div>
      )}

      {/* LIVE MULTIPLAYER LOBBY */}
      {screen === 'lobby' && currentRoom && (
        <div className="ew-enter fixed inset-0 z-30 flex flex-col bg-[#090c10]">
          <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-white/10 shrink-0">
            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={() => {
                  clickSound();
                  netRef.current?.leaveRoom();
                }}
                className="min-h-[40px] px-3 rounded-lg bg-white/8 hover:bg-white/14 text-sm text-slate-200 flex items-center gap-2"
              >
                <ArrowLeft className="h-4 w-4" />
                <span>Leave</span>
              </button>
              <div>
                <h2 className="font-display text-2xl font-bold text-white leading-none">{currentRoom.name}</h2>
                <p className="text-xs text-slate-400 mt-1">
                  {GAME_MODE_MAP[currentRoom.mode]?.name} · {MAP_LOOKUP[currentRoom.mapId]?.name}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const inviteUrl = `${window.location.origin}${window.location.pathname}?room=${currentRoom.code}`;
                  navigator.clipboard?.writeText(inviteUrl).catch(() => undefined);
                  setCopiedLink(true);
                  window.setTimeout(() => setCopiedLink(false), 1800);
                }}
                className="min-h-[40px] px-3 sm:px-4 rounded-lg bg-sky-500/20 border border-sky-400/40 hover:bg-sky-500/30 text-xs font-semibold text-sky-200 flex items-center gap-1.5"
              >
                <Share2 className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{copiedLink ? 'LINK COPIED!' : 'Copy Invite Link'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(currentRoom.code).catch(() => undefined);
                  setCopiedCode(true);
                  window.setTimeout(() => setCopiedCode(false), 1800);
                }}
                className="min-h-[40px] px-3 sm:px-4 rounded-lg bg-white/10 hover:bg-white/16 text-xs font-mono-num text-amber-300 flex items-center gap-1.5"
              >
                <Copy className="h-3.5 w-3.5" />
                <span>{copiedCode ? 'COPIED!' : currentRoom.code}</span>
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto ew-scroll p-5 sm:p-8 max-w-6xl w-full mx-auto grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Teams */}
            <div className="lg:col-span-8 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {(['vanguard', 'phantom'] as Team[]).map((t) => {
                  const members = currentRoom.players.filter((p) => p.team === t);
                  return (
                    <div key={t} className="rounded-xl bg-[#11161d] border border-white/10 p-4">
                      <div className="flex items-center justify-between mb-3">
                        <h3 className={`font-display text-xl font-bold uppercase ${t === 'vanguard' ? 'text-sky-400' : 'text-red-400'}`}>
                          {t}
                        </h3>
                        <span className="text-xs font-mono-num text-slate-400">{members.length} player{members.length === 1 ? '' : 's'}</span>
                      </div>
                      <div className="space-y-2">
                        {members.map((p) => (
                          <div key={p.id} className="flex items-center justify-between p-2.5 rounded-lg bg-[#090c10] border border-white/8 text-sm">
                            <div>
                              <span className="font-semibold text-white">{p.username}</span>
                              <span className="text-xs text-slate-400 ml-2">{p.rank}</span>
                              {p.isHost && <span className="text-[11px] text-amber-400 ml-2">Host</span>}
                            </div>
                            <span className={`text-xs font-semibold ${p.ready ? 'text-emerald-400' : 'text-slate-500'}`}>
                              {p.ready ? 'Ready' : 'Not Ready'}
                            </span>
                          </div>
                        ))}
                        {members.length === 0 && (
                          <p className="text-xs text-slate-500 py-3 text-center">
                            {currentRoom.fillWithBots ? 'Empty slots will be filled with AI bots.' : 'Waiting for players...'}
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => netRef.current?.send({ type: 'room:switchTeam' })}
                  className="min-h-[44px] px-4 rounded-lg bg-white/10 hover:bg-white/16 text-sm font-medium text-white flex items-center gap-2"
                >
                  <Users className="h-4 w-4" />
                  Switch Team
                </button>
                <button
                  type="button"
                  onClick={() => netRef.current?.send({ type: 'room:ready' })}
                  className="min-h-[44px] px-5 rounded-lg bg-white/10 hover:bg-white/16 text-sm font-medium text-white"
                >
                  Toggle Ready
                </button>
                {isHost && (
                  <>
                    <div className="w-full grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-white/10">
                      <label className="flex flex-col gap-1 text-[11px] text-slate-400">
                        <span>Lobby Mode</span>
                        <select
                          value={currentRoom.mode}
                          onChange={(e) =>
                            netRef.current?.send({
                              type: 'room:settings',
                              mode: e.target.value as GameModeId,
                            })
                          }
                          className="min-h-[40px] rounded-lg bg-[#11161d] border border-white/15 px-3 text-xs text-white focus:outline-none focus:border-amber-400"
                        >
                          {GAME_MODES.filter((m) => m.id !== 'training').map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.name} ({m.playersLabel})
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="flex flex-col gap-1 text-[11px] text-slate-400">
                        <span>Lobby Map</span>
                        <select
                          value={currentRoom.mapId}
                          onChange={(e) =>
                            netRef.current?.send({
                              type: 'room:settings',
                              mapId: e.target.value as MapId,
                            })
                          }
                          className="min-h-[40px] rounded-lg bg-[#11161d] border border-white/15 px-3 text-xs text-white focus:outline-none focus:border-amber-400"
                        >
                          {MAPS.map((map) => (
                            <option key={map.id} value={map.id}>
                              {map.name} — {map.region}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        netRef.current?.send({
                          type: 'room:settings',
                          fillWithBots: !currentRoom.fillWithBots,
                        })
                      }
                      className={`min-h-[44px] px-4 rounded-lg border text-xs font-semibold ${
                        currentRoom.fillWithBots
                          ? 'border-amber-400/50 bg-amber-500/15 text-amber-200'
                          : 'border-white/15 bg-white/5 text-slate-300'
                      }`}
                    >
                      Fill Empty Slots with AI Bots: {currentRoom.fillWithBots ? 'ON' : 'OFF'}
                    </button>
                    <button
                      type="button"
                      onClick={() => netRef.current?.send({ type: 'room:start' })}
                      className="min-h-[46px] px-8 rounded-xl bg-amber-500 text-slate-950 font-display text-2xl font-extrabold tracking-wider hover:bg-amber-400 ml-auto"
                    >
                      START MATCH
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* Room Chat */}
            <div className="lg:col-span-4 rounded-xl bg-[#11161d] border border-white/10 p-4 flex flex-col h-80 lg:h-auto">
              <h4 className="text-xs font-semibold text-slate-300 mb-3">Lobby Chat</h4>
              <div className="flex-1 overflow-y-auto ew-scroll space-y-2 mb-3">
                {currentRoom.chat.length === 0 ? (
                  <p className="text-xs text-slate-500">Say hello to your lobby...</p>
                ) : (
                  currentRoom.chat.map((c) => (
                    <div key={c.id} className="text-xs">
                      <span className={c.team === 'vanguard' ? 'text-sky-400 font-semibold' : 'text-red-400 font-semibold'}>
                        {c.username}:
                      </span>{' '}
                      <span className="text-slate-200">{c.text}</span>
                    </div>
                  ))
                )}
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!chatInput.trim()) return;
                  netRef.current?.send({ type: 'chat:send', text: chatInput });
                  setChatInput('');
                }}
                className="flex gap-2"
              >
                <input
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder="Message..."
                  maxLength={140}
                  className="flex-1 rounded-lg bg-[#090c10] border border-white/15 px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-400"
                />
                <button
                  type="submit"
                  aria-label="Send"
                  className="px-3 rounded-lg bg-amber-500 text-slate-950"
                >
                  <Send className="h-4 w-4" />
                </button>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* INVENTORY / COLLECTION / OPERATORS */}
      {(screen === 'inventory' || screen === 'collection' || screen === 'operators') && (
        <ArmoryPanels
          profile={profile}
          onUpdateProfile={setProfile}
          onBack={() => setScreen('menu')}
          onClickSound={clickSound}
          initialTab={screen}
        />
      )}

      {/* RANKING */}
      {screen === 'ranking' && (
        <RankingPanel profile={profile} onBack={() => setScreen('menu')} onClickSound={clickSound} />
      )}

      {/* PROFILE */}
      {screen === 'profile' && (
        <ProfilePanel
          profile={profile}
          onUpdateProfile={setProfile}
          onBack={() => setScreen('menu')}
          onClickSound={clickSound}
        />
      )}

      {/* SETTINGS */}
      {screen === 'settings' && (
        <SettingsPanel
          settings={settings}
          onUpdateSettings={setSettings}
          onBack={() => setScreen(settingsReturn)}
          onClickSound={clickSound}
        />
      )}

      {/* MATCH RESULTS */}
      {screen === 'results' && matchSummary && (
        <div className="ew-enter fixed inset-0 z-40 flex items-center justify-center bg-[#090c10]/95 p-4 overflow-y-auto">
          <div className="w-full max-w-3xl rounded-2xl bg-[#11161d] border border-white/12 p-6 sm:p-8 space-y-6">
            <div className="text-center">
              <p className="text-xs text-slate-400 uppercase tracking-wider">
                {GAME_MODE_MAP[matchSummary.mode]?.name} · {MAP_LOOKUP[matchSummary.mapId]?.name}
              </p>
              <h2
                className={`font-display text-5xl sm:text-6xl font-extrabold tracking-wider mt-1 ${
                  matchSummary.isPractice
                    ? 'text-sky-400'
                    : matchSummary.won
                    ? 'text-amber-400'
                    : 'text-red-400'
                }`}
              >
                {matchSummary.isPractice ? 'SESSION COMPLETE' : matchSummary.won ? 'VICTORY' : 'DEFEAT'}
              </h2>
              {!matchSummary.isPractice && (
                <p className="font-mono-num text-2xl font-bold text-white mt-2">
                  <span className="text-sky-400">{matchSummary.scores.vanguard}</span>
                  <span className="mx-3 text-slate-500">—</span>
                  <span className="text-red-400">{matchSummary.scores.phantom}</span>
                </p>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
              <div className="p-3 rounded-lg bg-[#090c10] border border-white/8">
                <p className="text-[11px] text-slate-400">Eliminations</p>
                <p className="font-mono-num text-2xl font-bold text-white">{matchSummary.kills}</p>
              </div>
              <div className="p-3 rounded-lg bg-[#090c10] border border-white/8">
                <p className="text-[11px] text-slate-400">Deaths</p>
                <p className="font-mono-num text-2xl font-bold text-slate-300">{matchSummary.deaths}</p>
              </div>
              <div className="p-3 rounded-lg bg-[#090c10] border border-white/8">
                <p className="text-[11px] text-slate-400">XP Earned</p>
                <p className="font-mono-num text-2xl font-bold text-sky-400">+{matchSummary.xpEarned}</p>
              </div>
              <div className="p-3 rounded-lg bg-[#090c10] border border-white/8">
                <p className="text-[11px] text-slate-400">Rating</p>
                <p className={`font-mono-num text-2xl font-bold ${matchSummary.ratingDelta >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                  {matchSummary.ratingDelta >= 0 ? `+${matchSummary.ratingDelta}` : matchSummary.ratingDelta}
                </p>
              </div>
            </div>

            <div className="max-h-56 overflow-y-auto ew-scroll rounded-lg border border-white/10">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#090c10]">
                  <tr className="text-slate-400">
                    <th className="py-2.5 px-3">Operator</th>
                    <th className="py-2.5 px-3">Team</th>
                    <th className="py-2.5 px-3 text-right font-mono-num">K</th>
                    <th className="py-2.5 px-3 text-right font-mono-num">D</th>
                    <th className="py-2.5 px-3 text-right font-mono-num">HS</th>
                  </tr>
                </thead>
                <tbody>
                  {matchSummary.scoreboard.map((r) => (
                    <tr key={r.id} className={`border-t border-white/6 ${r.isLocal ? 'bg-amber-500/10' : ''}`}>
                      <td className="py-2 px-3 font-medium text-white">{r.username}</td>
                      <td className={`py-2 px-3 ${r.team === 'vanguard' ? 'text-sky-400' : 'text-red-400'}`}>
                        {r.team === 'vanguard' ? 'Vanguard' : 'Phantom'}
                      </td>
                      <td className="py-2 px-3 text-right font-mono-num text-white">{r.kills}</td>
                      <td className="py-2 px-3 text-right font-mono-num text-slate-400">{r.deaths}</td>
                      <td className="py-2 px-3 text-right font-mono-num text-amber-300">{r.headshots}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex flex-col sm:flex-row gap-3">
              <button
                type="button"
                onClick={() => {
                  if (matchSummary.isMultiplayer && currentRoom) {
                    clickSound();
                    setScreen('lobby');
                  } else if (matchSummary.isMultiplayer) {
                    clickSound();
                    setScreen('play');
                  } else {
                    startMatch({ multiplayer: false });
                  }
                }}
                className="flex-1 min-h-[48px] rounded-xl bg-amber-500 text-slate-950 font-display text-xl font-extrabold tracking-wider flex items-center justify-center gap-2 hover:bg-amber-400"
              >
                <RefreshCw className="h-4 w-4" />
                {matchSummary.isMultiplayer ? (currentRoom ? 'Back to Lobby' : 'Find Match') : 'Play Again'}
              </button>
              <button
                type="button"
                onClick={() => {
                  clickSound();
                  setScreen('menu');
                }}
                className="flex-1 min-h-[48px] rounded-xl bg-white/10 text-white font-semibold text-sm hover:bg-white/16"
              >
                Return to Menu
              </button>
            </div>
          </div>
        </div>
      )}

      {/* EXITED SESSION SCREEN */}
      {screen === 'exited' && (
        <div className="ew-enter fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#090c10] p-6 text-center gap-5">
          <div className="h-14 w-14 rounded-xl bg-amber-500/15 border border-amber-500/40 flex items-center justify-center">
            <Crosshair className="h-7 w-7 text-amber-400" />
          </div>
          <div>
            <h2 className="font-display text-4xl font-extrabold tracking-widest text-white">ELITE WARFARE</h2>
            <p className="text-sm text-slate-400 mt-1">Session paused. Your profile, loadouts, and match history are saved locally.</p>
          </div>
          <button
            type="button"
            onClick={() => {
              clickSound();
              setScreen('menu');
            }}
            className="min-h-[46px] px-8 rounded-xl bg-amber-500 text-slate-950 font-semibold text-sm hover:bg-amber-400"
          >
            Resume Session
          </button>
        </div>
      )}

    </div>
  );
}
