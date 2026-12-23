import { useState } from 'react';
import {
  Pause,
  Users,
  Crosshair,
  Shield,
  Volume2,
  VolumeX,
  Wrench,
  Maximize2,
  Minimize2,
} from 'lucide-react';
import { GAME_MODE_MAP, MAP_LOOKUP, WEAPON_LOOKUP, WEAPONS } from '../game/data';
import { EliteWarfareEngine } from '../game/engine';
import { GameModeId, GameSettings, HudSnapshot, MapId, Team } from '../game/types';
import { MobileControls } from './MobileControls';

interface Props {
  hud: HudSnapshot;
  mode: GameModeId;
  mapId: MapId;
  team: Team;
  settings: GameSettings;
  isTouch: boolean;
  engineRef: React.RefObject<EliteWarfareEngine | null>;
  paused: boolean;
  setPaused: (v: boolean) => void;
  showScoreboard: boolean;
  setShowScoreboard: (v: boolean) => void;
  onOpenSettings: () => void;
  onLeaveMatch: () => void;
  onToggleMute: () => void;
  muted: boolean;
}

function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${rem.toString().padStart(2, '0')}`;
}

export function GameHud({
  hud,
  mode,
  mapId,
  team,
  settings,
  isTouch,
  engineRef,
  paused,
  setPaused,
  showScoreboard,
  setShowScoreboard,
  onOpenSettings,
  onLeaveMatch,
  onToggleMute,
  muted,
}: Props) {
  const [trainingArmoryOpen, setTrainingArmoryOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const toggleFullscreen = () => {
    try {
      const orientation = screen.orientation as { lock?: (mode: string) => Promise<void>; unlock?: () => void } | undefined;
      if (!document.fullscreenElement) {
        document.documentElement
          .requestFullscreen?.()
          .then(() => {
            setIsFullscreen(true);
            orientation?.lock?.('landscape').catch(() => undefined);
          })
          .catch(() => undefined);
      } else {
        document
          .exitFullscreen?.()
          .then(() => {
            setIsFullscreen(false);
            orientation?.unlock?.();
          })
          .catch(() => undefined);
      }
    } catch {
      // fullscreen unsupported in this container
    }
  };
  const modeDef = GAME_MODE_MAP[mode];
  const mapDef = MAP_LOOKUP[mapId];
  const activeWeaponDef = WEAPON_LOOKUP[hud.weaponId];
  const isSniperAds = activeWeaponDef?.category === 'sniper' && hud.ads;
  const showTouchControls =
    !paused &&
    !showScoreboard &&
    !trainingArmoryOpen &&
    (settings.touchMode === 'on' || (settings.touchMode === 'auto' && isTouch));

  const chColor = settings.crosshairColor || '#22c55e';
  const chSize = settings.crosshairSize || 8;
  const chGap = (settings.crosshairGap || 4) + (hud.ads ? -2 : 0);

  return (
    <div className="pointer-events-none fixed inset-0 z-20 overflow-hidden">
      {/* Directional damage vignette + red arc pointing toward attacker */}
      {hud.damageFlash > 0.02 && (
        <>
          <div
            className="pointer-events-none fixed inset-0"
            style={{
              background: `radial-gradient(circle at center, transparent 48%, rgba(220,38,38,${Math.min(
                0.55,
                hud.damageFlash * 0.65,
              )}) 100%)`,
            }}
          />
          <div className="pointer-events-none fixed inset-0 flex items-center justify-center">
            <div
              className="relative h-48 w-48 sm:h-60 sm:w-60"
              style={{
                transform: `rotate(${Math.round(180 - (hud.damageDir * 180) / Math.PI)}deg)`,
                opacity: Math.min(1, hud.damageFlash * 1.15),
              }}
            >
              <svg
                className="w-full h-full"
                viewBox="0 0 120 120"
                fill="none"
              >
                <path
                  d="M36 22 A48 48 0 0 1 84 22"
                  stroke="#ef4444"
                  strokeWidth="6"
                  strokeLinecap="round"
                />
                <path
                  d="M60 8 L54 18 H66 Z"
                  fill="#fca5a5"
                />
              </svg>
            </div>
          </div>
        </>
      )}

      {/* Full tactical Sniper Scope overlay when ADS */}
      {!paused && hud.alive && isSniperAds && (
        <div className="pointer-events-none fixed inset-0 flex items-center justify-center">
          <div className="relative h-[min(78vmin,88vw)] w-[min(78vmin,88vw)] rounded-full border-[3px] border-slate-900 shadow-[0_0_0_120vmax_rgba(5,7,11,0.96)] flex items-center justify-center">
            {/* Crosshair lines */}
            <div className="absolute inset-x-0 top-1/2 h-[1.5px] -translate-y-1/2 bg-black/85" />
            <div className="absolute inset-y-0 left-1/2 w-[1.5px] -translate-x-1/2 bg-black/85" />
            {/* Heavy outer stadia bars */}
            <div className="absolute left-0 top-1/2 h-[4px] w-[26%] -translate-y-1/2 bg-black" />
            <div className="absolute right-0 top-1/2 h-[4px] w-[26%] -translate-y-1/2 bg-black" />
            <div className="absolute bottom-0 left-1/2 w-[4px] h-[26%] -translate-x-1/2 bg-black" />
            {/* Mil-dot ticks */}
            {[-24, -16, -8, 8, 16, 24].map((offset) => (
              <div
                key={`mx-${offset}`}
                className="absolute top-1/2 w-[2px] h-2.5 -translate-y-1/2 bg-black/90"
                style={{ left: `calc(50% + ${offset}%)` }}
              />
            ))}
            {[8, 16, 24].map((offset) => (
              <div
                key={`my-${offset}`}
                className="absolute left-1/2 h-[2px] w-2.5 -translate-x-1/2 bg-black/90"
                style={{ top: `calc(50% + ${offset}%)` }}
              />
            ))}
            {/* Subtle glowing red center reticle */}
            <div className="h-2 w-2 rounded-full bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.95)]" />
            <span className="absolute bottom-5 text-[10px] font-mono-num tracking-widest text-amber-300/80 bg-black/50 px-2 py-0.5 rounded">
              4x OPTIC
            </span>
          </div>
        </div>
      )}

      {/* Holographic / Red-Dot / Reflex / Spread ADS Sight Overlay for non-snipers */}
      {!paused && hud.alive && hud.ads && !isSniperAds && (
        <div className="pointer-events-none fixed inset-0 flex items-center justify-center">
          {(activeWeaponDef?.category === 'ar' || activeWeaponDef?.category === 'smg') && (
            <div className="relative h-40 w-40 sm:h-48 sm:w-48 rounded-full border-2 border-slate-950/90 bg-cyan-400/[0.03] shadow-[0_0_0_1px_rgba(56,189,248,0.35),inset_0_0_24px_rgba(14,165,233,0.12)] flex items-center justify-center">
              {/* Outer holo ring */}
              <div className="h-14 w-14 rounded-full border border-red-500/80 shadow-[0_0_8px_rgba(239,68,68,0.55)] relative flex items-center justify-center">
                <div className="absolute -top-2 left-1/2 -translate-x-1/2 w-[2px] h-2.5 bg-red-500/90" />
                <div className="absolute -bottom-2 left-1/2 -translate-x-1/2 w-[2px] h-2.5 bg-red-500/90" />
                <div className="absolute -left-2 top-1/2 -translate-y-1/2 h-[2px] w-2.5 bg-red-500/90" />
                <div className="absolute -right-2 top-1/2 -translate-y-1/2 h-[2px] w-2.5 bg-red-500/90" />
                <div className="h-2 w-2 rounded-full bg-red-500 shadow-[0_0_10px_rgba(239,68,68,1)]" />
              </div>
              <span className="absolute bottom-2 text-[9px] font-mono-num tracking-widest text-sky-200/75">
                HOLO 1x
              </span>
            </div>
          )}

          {activeWeaponDef?.category === 'shotgun' && (
            <div className="relative h-28 w-28 rounded-full border-2 border-amber-400/75 shadow-[0_0_10px_rgba(245,158,11,0.35)] flex items-center justify-center">
              <div className="absolute -top-1.5 left-1/2 -translate-x-1/2 w-[2px] h-3 bg-amber-300" />
              <div className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 w-[2px] h-3 bg-amber-300" />
              <div className="absolute -left-1.5 top-1/2 -translate-y-1/2 h-[2px] w-3 bg-amber-300" />
              <div className="absolute -right-1.5 top-1/2 -translate-y-1/2 h-[2px] w-3 bg-amber-300" />
              <div className="h-2 w-2 rounded-full bg-amber-400 shadow-[0_0_8px_rgba(245,158,11,0.95)]" />
            </div>
          )}

          {activeWeaponDef?.category === 'pistol' && (
            <div className="relative h-24 w-28 flex items-center justify-center">
              <div className="absolute left-0 top-1/2 -translate-y-1/2 w-5 h-[3px] bg-emerald-400/90 shadow-[0_0_6px_rgba(52,211,153,0.8)]" />
              <div className="absolute right-0 top-1/2 -translate-y-1/2 w-5 h-[3px] bg-emerald-400/90 shadow-[0_0_6px_rgba(52,211,153,0.8)]" />
              <div className="absolute bottom-2 left-1/2 -translate-x-1/2 h-4 w-[3px] bg-emerald-400/90 shadow-[0_0_6px_rgba(52,211,153,0.8)]" />
              <div className="h-2.5 w-2.5 rounded-full bg-red-500 shadow-[0_0_10px_rgba(239,68,68,1)]" />
            </div>
          )}
        </div>
      )}

      {/* Center Crosshair (hipfire) */}
      {!paused && hud.alive && !hud.ads && (
        <div className="pointer-events-none fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
          {settings.crosshairStyle !== 'dot' && (
            <>
              <div
                className="absolute left-1/2 -translate-x-1/2"
                style={{ width: 2, height: chSize, top: -(chGap + chSize), backgroundColor: chColor }}
              />
              {settings.crosshairStyle !== 't-shape' && (
                <div
                  className="absolute left-1/2 -translate-x-1/2"
                  style={{ width: 2, height: chSize, top: chGap, backgroundColor: chColor }}
                />
              )}
              <div
                className="absolute top-1/2 -translate-y-1/2"
                style={{ height: 2, width: chSize, left: -(chGap + chSize), backgroundColor: chColor }}
              />
              <div
                className="absolute top-1/2 -translate-y-1/2"
                style={{ height: 2, width: chSize, left: chGap, backgroundColor: chColor }}
              />
            </>
          )}
          <div
            className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full"
            style={{ width: settings.crosshairStyle === 'dot' ? 5 : 3, height: settings.crosshairStyle === 'dot' ? 5 : 3, backgroundColor: chColor }}
          />
        </div>
      )}

      {/* Hitmarker flash (wrapped so CSS scale doesn't break centering) */}
      {hud.hitMarker !== 'none' && (
        <div className="pointer-events-none fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
          <div className="ew-hit-pop">
            <svg width="34" height="34" viewBox="0 0 34 34" fill="none">
              <path
                d="M7 7L13 13M27 7L21 13M7 27L13 21M27 27L21 21"
                stroke={hud.hitMarker === 'headshot' ? '#ef4444' : hud.hitMarker === 'kill' ? '#f59e0b' : '#ffffff'}
                strokeWidth="2.6"
                strokeLinecap="round"
              />
            </svg>
          </div>
        </div>
      )}

      {/* Subtle reload progress indicator near crosshair */}
      {!paused && hud.alive && hud.reloading && (
        <div className="pointer-events-none fixed left-1/2 top-[calc(50%+36px)] -translate-x-1/2 flex flex-col items-center gap-1">
          <div className="w-20 h-1 rounded bg-white/20 overflow-hidden">
            <div
              className="h-full bg-amber-400"
              style={{ width: `${Math.round(hud.reloadProgress * 100)}%` }}
            />
          </div>
          <span className="font-mono-num text-[10px] font-bold tracking-widest text-amber-300 bg-[#090c10]/60 px-1.5 rounded">
            RELOAD {Math.round(hud.reloadProgress * 100)}%
          </span>
        </div>
      )}

      {/* Kill streak / headshot micro banner */}
      {!paused && hud.killStreakBanner && (
        <div className="pointer-events-none fixed left-1/2 top-[22%] -translate-x-1/2 ew-enter">
          <div className="px-4 py-1 rounded bg-[#090c10]/85 border border-amber-400/60 shadow-[0_0_20px_rgba(245,158,11,0.3)]">
            <span className="font-display text-2xl sm:text-3xl font-extrabold tracking-[0.14em] text-amber-300 whitespace-nowrap">
              {hud.killStreakBanner}
            </span>
          </div>
        </div>
      )}

      {/* Top Center Match Bar (mobile-safe width) */}
      <div className="fixed top-[max(0.5rem,env(safe-area-inset-top))] left-1/2 -translate-x-1/2 flex items-center gap-2 sm:gap-3 px-3 sm:px-4 py-1 sm:py-1.5 rounded-lg bg-[#090c10]/85 border border-white/10 max-w-[calc(100vw-110px)]">
        {mode === 'training' ? (
          <div className="flex items-center gap-2.5 sm:gap-4 text-[11px] sm:text-xs whitespace-nowrap overflow-hidden">
            <span className="font-display text-xs sm:text-sm font-bold tracking-wider text-amber-400">RANGE</span>
            <span className="text-slate-400 hidden sm:inline">{mapDef.name}</span>
            <span className="font-mono-num text-slate-200">{hud.trainingHits}/{hud.trainingShots}</span>
            <span className="font-mono-num text-amber-300">HS {hud.trainingHeadshots}</span>
            <span className="font-mono-num text-sky-300 hidden xs:inline">×{hud.trainingStreak}</span>
          </div>
        ) : (
          <>
            <div className="flex items-center gap-1.5 sm:gap-2">
              <span className="text-[10px] sm:text-[11px] font-semibold tracking-wider text-sky-400">VAN</span>
              <span className="font-mono-num text-base sm:text-lg font-bold text-white">{hud.scores.vanguard}</span>
            </div>
            <div className="flex flex-col items-center px-2 border-x border-white/10 min-w-[66px] sm:min-w-[78px]">
              <span className={`font-mono-num text-sm sm:text-base font-bold leading-tight ${hud.bombPlanted ? 'text-red-400' : 'text-slate-100'}`}>
                {hud.bombPlanted ? formatClock(hud.bombTimeLeft) : formatClock(hud.timeLeftSec)}
              </span>
              <span className="text-[9px] sm:text-[10px] tracking-wider text-slate-400 leading-tight">
                {hud.bombPlanted ? `SITE ${hud.bombSite} C4` : modeDef.maxRounds > 1 ? `R${hud.round}/${modeDef.maxRounds}` : modeDef.shortName}
              </span>
            </div>
            <div className="flex items-center gap-1.5 sm:gap-2">
              <span className="font-mono-num text-base sm:text-lg font-bold text-white">{hud.scores.phantom}</span>
              <span className="text-[10px] sm:text-[11px] font-semibold tracking-wider text-red-400">PHN</span>
            </div>
          </>
        )}
      </div>

      {/* Top Left Tactical Minimap + Optional FPS */}
      {settings.showMinimap && (
        <div className="fixed top-[max(0.5rem,env(safe-area-inset-top))] left-[max(0.5rem,env(safe-area-inset-left))] flex flex-col gap-1">
          <div className="relative h-20 w-20 sm:h-28 sm:w-28 rounded-lg bg-[#090c10]/80 border border-white/12 overflow-hidden">
            {/* Radar crosshair rings */}
            <div className="absolute inset-0 flex items-center justify-center opacity-20">
              <div className="h-14 w-14 rounded-full border border-white" />
              <div className="absolute inset-x-0 h-px bg-white" />
              <div className="absolute inset-y-0 w-px bg-white" />
            </div>
            {hud.minimap.map((e) => {
              const nx = 50 + (e.x / (hud.mapSize / 2)) * 42;
              const nz = 50 + (e.z / (hud.mapSize / 2)) * 42;
              if (e.kind === 'siteA' || e.kind === 'siteB') {
                return (
                  <span
                    key={e.id}
                    className={`absolute -translate-x-1/2 -translate-y-1/2 text-[9px] font-bold ${
                      e.kind === 'siteA' ? 'text-amber-400' : 'text-red-400'
                    }`}
                    style={{ left: `${nx}%`, top: `${nz}%` }}
                  >
                    {e.kind === 'siteA' ? 'A' : 'B'}
                  </span>
                );
              }
              if (e.kind === 'self') {
                return (
                  <div
                    key={e.id}
                    className="absolute -translate-x-1/2 -translate-y-1/2"
                    style={{
                      left: `${nx}%`,
                      top: `${nz}%`,
                      transform: `translate(-50%, -50%) rotate(${Math.round((-e.yaw * 180) / Math.PI)}deg)`,
                    }}
                  >
                    <svg width="13" height="13" viewBox="0 0 12 12" fill="none">
                      <path d="M6 0.5L10.5 11L6 8.2L1.5 11L6 0.5Z" fill="#34d399" stroke="#062c22" strokeWidth="1" />
                    </svg>
                  </div>
                );
              }
              const color =
                e.kind === 'ally'
                  ? 'bg-sky-400 h-2 w-2'
                  : e.kind === 'bomb'
                  ? 'bg-amber-400 h-2.5 w-2.5'
                  : 'bg-red-500 h-2 w-2';
              return (
                <div
                  key={e.id}
                  className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full ${color}`}
                  style={{ left: `${nx}%`, top: `${nz}%` }}
                />
              );
            })}
          </div>
          {settings.showFps && (
            <div className="font-mono-num text-[11px] text-amber-300 bg-[#090c10]/75 px-2 py-0.5 rounded w-fit border border-white/10">
              {hud.fps} FPS
            </div>
          )}
        </div>
      )}

      {/* Top Right Quick Controls & Killfeed */}
      <div className="pointer-events-auto fixed top-[max(0.5rem,env(safe-area-inset-top))] right-[max(0.5rem,env(safe-area-inset-right))] flex flex-col items-end gap-2">
        <div className="flex items-center gap-1.5">
          {mode === 'training' && (
            <button
              type="button"
              onClick={() => {
                setTrainingArmoryOpen((v) => !v);
                engineRef.current?.releasePointerLock();
              }}
              className="min-h-[38px] px-3 rounded-lg bg-[#090c10]/85 border border-amber-500/40 text-amber-300 text-xs font-semibold flex items-center gap-1.5 hover:bg-amber-500/20"
            >
              <Wrench className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Weapons</span>
            </button>
          )}
          <button
            type="button"
            onClick={toggleFullscreen}
            aria-label={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
            className="h-9.5 w-9.5 rounded-lg bg-[#090c10]/85 border border-white/12 text-slate-200 flex items-center justify-center hover:bg-white/10"
          >
            {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'Unmute' : 'Mute'}
            className="h-9.5 w-9.5 rounded-lg bg-[#090c10]/85 border border-white/12 text-slate-200 flex items-center justify-center hover:bg-white/10"
          >
            {muted ? <VolumeX className="h-4 w-4 text-red-400" /> : <Volume2 className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={() => setShowScoreboard(!showScoreboard)}
            aria-label="Scoreboard"
            className="h-9.5 w-9.5 rounded-lg bg-[#090c10]/85 border border-white/12 text-slate-200 flex items-center justify-center hover:bg-white/10"
          >
            <Users className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              const next = !paused;
              setPaused(next);
              if (next) engineRef.current?.releasePointerLock();
            }}
            aria-label="Pause"
            className="h-9.5 w-9.5 rounded-lg bg-[#090c10]/85 border border-white/12 text-slate-200 flex items-center justify-center hover:bg-white/10"
          >
            <Pause className="h-4 w-4" />
          </button>
        </div>

        {/* Killfeed */}
        {settings.showKillfeed && hud.killfeed.length > 0 && (
          <div className="pointer-events-none flex flex-col items-end gap-1 mt-1 max-w-[260px]">
            {hud.killfeed.map((k) => (
              <div
                key={k.id}
                className="flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#090c10]/80 border border-white/10 text-[11px] font-medium"
              >
                <span className={k.killerTeam === 'vanguard' ? 'text-sky-300' : 'text-red-300'}>
                  {k.killer.replace(' [BOT]', '')}
                </span>
                <span className="text-slate-400">{k.headshot ? 'HS' : '·'}</span>
                <span className="text-slate-300">{k.weaponName.split(' ')[0]}</span>
                <span className="text-slate-500">→</span>
                <span className={k.victimTeam === 'vanguard' ? 'text-sky-300' : 'text-red-300'}>
                  {k.victim.replace(' [BOT]', '')}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Round / Bomb Banner */}
      {hud.roundBanner && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 px-6 py-2 rounded-lg bg-[#090c10]/90 border border-amber-500/50">
          <p className="font-display text-2xl font-bold tracking-widest text-amber-300 whitespace-nowrap">
            {hud.roundBanner}
          </p>
        </div>
      )}

      {/* Interaction progress bar (Plant / Defuse) */}
      {hud.interactionLabel && (
        <div className="fixed bottom-28 left-1/2 -translate-x-1/2 w-64 px-4 py-2 rounded-lg bg-[#090c10]/90 border border-amber-400/50">
          <p className="text-xs font-semibold text-amber-300 text-center mb-1.5">{hud.interactionLabel}</p>
          <div className="h-2 w-full rounded bg-white/15 overflow-hidden">
            <div className="h-full bg-amber-400" style={{ width: `${Math.round(hud.interactionProgress * 100)}%` }} />
          </div>
        </div>
      )}

      {/* Desktop contextual plant/defuse hint */}
      {!showTouchControls && (hud.canPlant || hud.canDefuse) && !hud.interactionLabel && (
        <div className="fixed bottom-28 left-1/2 -translate-x-1/2 px-4 py-2 rounded-lg bg-[#090c10]/85 border border-amber-500/40 text-xs font-semibold text-amber-200 flex items-center gap-2">
          <Shield className="h-4 w-4 text-amber-400" />
          Hold [E] to {hud.canPlant ? 'Plant Charge' : 'Defuse Charge'}
        </div>
      )}

      {/* Respawn overlay */}
      {!hud.alive && (
        <div className="fixed inset-0 flex items-center justify-center bg-black/45">
          <div className="text-center px-6 py-4 rounded-xl bg-[#090c10]/90 border border-white/12">
            <p className="font-display text-3xl font-bold tracking-wider text-red-400">ELIMINATED</p>
            <p className="text-sm text-slate-300 mt-1 font-mono-num">
              {modeDef.respawn ? `Respawning in ${hud.respawnTimer.toFixed(1)}s` : 'Waiting for round end'}
            </p>
          </div>
        </div>
      )}

      {/* Health HUD (landscape-safe positioning beside minimap on short screens) */}
      <div
        className={`fixed flex flex-col gap-1 px-3 py-1.5 rounded-lg bg-[#090c10]/80 border border-white/10 ${
          showTouchControls
            ? 'left-[max(0.75rem,env(safe-area-inset-left))] top-[6.2rem] sm:top-[8rem] [@media(max-height:520px)]:top-[max(0.5rem,env(safe-area-inset-top))] [@media(max-height:520px)]:left-[calc(max(0.5rem,env(safe-area-inset-left))+5.6rem)]'
            : 'left-[max(0.75rem,env(safe-area-inset-left))] bottom-4 sm:bottom-5'
        }`}
      >
        <div className="flex items-baseline gap-2">
          <span className={`font-mono-num text-xl sm:text-3xl font-bold leading-none ${hud.hp <= 30 ? 'text-red-400' : 'text-white'}`}>
            {hud.hp}
          </span>
          <span className="text-[10px] font-medium text-slate-400">HP</span>
          <span className={`ml-1 text-[10px] font-semibold ${team === 'vanguard' ? 'text-sky-400' : 'text-red-400'}`}>
            {team === 'vanguard' ? 'VAN' : 'PHN'}
          </span>
        </div>
        <div className="h-1.5 w-28 sm:w-40 bg-white/12 rounded overflow-hidden">
          <div
            className={`h-full transition-all duration-150 ${hud.hp <= 30 ? 'bg-red-500' : 'bg-emerald-400'}`}
            style={{ width: `${Math.max(0, Math.min(100, (hud.hp / hud.maxHp) * 100))}%` }}
          />
        </div>
      </div>

      {/* Ammo & Weapon HUD */}
      <div
        className={`fixed right-[max(0.75rem,env(safe-area-inset-right))] flex flex-col items-end gap-0.5 px-3 py-1.5 rounded-lg bg-[#090c10]/80 border border-white/10 ${
          showTouchControls ? 'top-[3.6rem]' : 'bottom-4 sm:bottom-5'
        }`}
      >
        <div className="flex items-baseline gap-1.5">
          <span className={`font-mono-num text-xl sm:text-3xl font-bold leading-none ${hud.ammo <= 5 ? 'text-amber-400' : 'text-white'}`}>
            {hud.ammo}
          </span>
          <span className="font-mono-num text-xs sm:text-sm text-slate-400">
            / {mode === 'training' ? '∞' : hud.reserveAmmo}
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          {hud.ads && (
            <span className="text-[9px] font-bold tracking-wider text-sky-300 bg-sky-500/20 px-1.5 py-0.5 rounded">
              ADS
            </span>
          )}
          <span className="text-[11px] font-medium text-slate-300 whitespace-nowrap">{hud.weaponName}</span>
        </div>
        {hud.reloading && (
          <div className="h-1 w-24 sm:w-28 bg-white/15 rounded overflow-hidden mt-0.5">
            <div className="h-full bg-amber-400" style={{ width: `${Math.round(hud.reloadProgress * 100)}%` }} />
          </div>
        )}
      </div>

      {/* Desktop Pointer Lock Resume Banner */}
      {!isTouch && !hud.pointerLocked && !paused && !showScoreboard && !trainingArmoryOpen && settings.touchMode !== 'on' && (
        <div className="pointer-events-auto fixed bottom-20 left-1/2 -translate-x-1/2">
          <button
            type="button"
            onClick={() => engineRef.current?.requestPointerLock()}
            className="flex items-center gap-2 px-5 py-2.5 rounded-lg bg-amber-500 text-slate-950 font-semibold text-sm hover:bg-amber-400 transition-colors cursor-pointer"
          >
            <Crosshair className="h-4 w-4" />
            Click to Lock Aim & Play
          </button>
          <p className="text-[11px] text-slate-300 text-center mt-1.5 bg-[#090c10]/70 px-3 py-0.5 rounded">
            WASD Move · Mouse Aim/Fire · RMB ADS · R Reload · F Inspect · 1/2 Swap · C Crouch · Tab Board
          </p>
        </div>
      )}

      {/* Mobile Dual-Thumb Controls */}
      {showTouchControls && (
        <MobileControls
          engineRef={engineRef}
          activeSlot={hud.weaponSlot}
          ads={hud.ads}
          crouching={hud.crouching}
          canPlant={hud.canPlant}
          canDefuse={hud.canDefuse}
        />
      )}

      {/* Training Range Instant Weapon Switcher */}
      {trainingArmoryOpen && (
        <div className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-2xl rounded-xl bg-[#11161d] border border-white/15 p-5 max-h-[85vh] overflow-y-auto ew-scroll">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display text-2xl font-bold tracking-wide text-white">Range Weapon Rack</h3>
              <button
                type="button"
                onClick={() => setTrainingArmoryOpen(false)}
                className="px-4 py-1.5 rounded-lg bg-white/10 text-sm text-white hover:bg-white/20"
              >
                Close
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {WEAPONS.map((w) => (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => {
                    engineRef.current?.selectWeaponById(w.id);
                    setTrainingArmoryOpen(false);
                  }}
                  className={`flex items-center justify-between p-3 rounded-lg border text-left transition-colors ${
                    hud.weaponId === w.id
                      ? 'border-amber-400 bg-amber-500/15'
                      : 'border-white/10 bg-[#171e27] hover:border-white/30'
                  }`}
                >
                  <div>
                    <p className="font-semibold text-sm text-white">{w.name}</p>
                    <p className="text-xs text-slate-400">{w.categoryLabel} · {w.damage} DMG</p>
                  </div>
                  <span className="text-xs font-mono-num text-amber-300">{w.magazine} MAG</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Scoreboard Overlay */}
      {showScoreboard && (
        <div className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-black/65 p-4">
          <div className="w-full max-w-2xl rounded-xl bg-[#11161d] border border-white/15 p-5 max-h-[85vh] overflow-y-auto ew-scroll">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="font-display text-2xl font-bold tracking-wide text-white">
                  {modeDef.name} — {mapDef.name}
                </h3>
                <p className="text-xs text-slate-400">
                  Vanguard {hud.scores.vanguard} · Phantom {hud.scores.phantom}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowScoreboard(false)}
                className="px-4 py-1.5 rounded-lg bg-white/10 text-sm text-white hover:bg-white/20"
              >
                Close
              </button>
            </div>
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="text-xs text-slate-400 border-b border-white/10">
                  <th className="py-2 pr-2">Operator</th>
                  <th className="py-2 px-2">Team</th>
                  <th className="py-2 px-2 text-right font-mono-num">K</th>
                  <th className="py-2 px-2 text-right font-mono-num">D</th>
                  <th className="py-2 px-2 text-right font-mono-num">HS</th>
                  <th className="py-2 pl-2 text-right font-mono-num">Score</th>
                </tr>
              </thead>
              <tbody>
                {hud.scoreboard.map((row) => (
                  <tr
                    key={row.id}
                    className={`border-b border-white/5 ${row.isLocal ? 'bg-amber-500/10' : ''}`}
                  >
                    <td className="py-2 pr-2 font-medium text-white">
                      {row.username}
                      {row.isLocal ? ' (You)' : ''}
                    </td>
                    <td className={`py-2 px-2 text-xs font-semibold ${row.team === 'vanguard' ? 'text-sky-400' : 'text-red-400'}`}>
                      {row.team === 'vanguard' ? 'Vanguard' : 'Phantom'}
                    </td>
                    <td className="py-2 px-2 text-right font-mono-num text-white">{row.kills}</td>
                    <td className="py-2 px-2 text-right font-mono-num text-slate-400">{row.deaths}</td>
                    <td className="py-2 px-2 text-right font-mono-num text-amber-300">{row.headshots}</td>
                    <td className="py-2 pl-2 text-right font-mono-num text-slate-200">{row.score}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Pause Menu */}
      {paused && (
        <div className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-sm rounded-xl bg-[#11161d] border border-white/15 p-6 flex flex-col gap-3">
            <h3 className="font-display text-3xl font-bold tracking-wider text-white text-center mb-1">
              Match Paused
            </h3>
            <p className="text-xs text-slate-400 text-center mb-2">
              {modeDef.name} · {mapDef.name}
            </p>
            <button
              type="button"
              onClick={() => {
                setPaused(false);
                if (!isTouch) engineRef.current?.requestPointerLock();
              }}
              className="min-h-[44px] w-full rounded-lg bg-amber-500 text-slate-950 font-semibold text-sm hover:bg-amber-400 transition-colors"
            >
              Resume Match
            </button>
            <button
              type="button"
              onClick={onOpenSettings}
              className="min-h-[44px] w-full rounded-lg bg-white/10 text-white font-medium text-sm hover:bg-white/15 transition-colors"
            >
              Settings
            </button>
            <button
              type="button"
              onClick={onLeaveMatch}
              className="min-h-[44px] w-full rounded-lg border border-red-500/40 bg-red-500/15 text-red-300 font-medium text-sm hover:bg-red-500/25 transition-colors"
            >
              Leave Match
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
