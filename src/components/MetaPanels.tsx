import { useEffect, useState } from 'react';
import { ArrowLeft, Trophy, Shield, RefreshCw } from 'lucide-react';
import {
  ACHIEVEMENTS,
  AVATAR_OPTIONS,
  GAME_MODE_MAP,
  getRankTier,
  MAP_LOOKUP,
  RANK_TIERS,
} from '../game/data';
import { fetchLeaderboard } from '../game/net';
import {
  GameSettings,
  GraphicsPreset,
  LeaderboardEntry,
  PlayerProfile,
} from '../game/types';

interface RankingProps {
  profile: PlayerProfile;
  onBack: () => void;
  onClickSound: () => void;
}

export function RankingPanel({ profile, onBack, onClickSound }: RankingProps) {
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const tier = getRankTier(profile.rating);
  const nextTier = RANK_TIERS.find((t) => t.minRating > profile.rating);
  const progress = nextTier
    ? Math.max(0, Math.min(100, ((profile.rating - tier.minRating) / (nextTier.minRating - tier.minRating)) * 100))
    : 100;

  const loadBoard = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchLeaderboard();
      setEntries(data);
    } catch {
      setError('Could not load seasonal leaderboard.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadBoard();
  }, []);

  return (
    <div className="ew-enter fixed inset-0 z-30 flex flex-col bg-[#090c10]">
      <div className="flex items-center justify-between px-5 py-4 border-b border-white/10 shrink-0">
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={() => {
              onClickSound();
              onBack();
            }}
            className="min-h-[40px] px-3 rounded-lg bg-white/8 hover:bg-white/14 text-sm text-slate-200 flex items-center gap-2"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back</span>
          </button>
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-wider text-white">
            Ranking & Seasonal Ladder
          </h2>
        </div>
        <button
          type="button"
          onClick={() => {
            onClickSound();
            loadBoard();
          }}
          className="min-h-[38px] px-3 rounded-lg bg-white/8 hover:bg-white/14 text-xs text-slate-200 flex items-center gap-1.5"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh
        </button>
      </div>

      <div className="flex-1 overflow-y-auto ew-scroll p-5 sm:p-8 max-w-6xl w-full mx-auto space-y-8">
        {/* Player Rank Card */}
        <div className="p-6 rounded-xl bg-[#11161d] border border-white/10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="flex items-center gap-5">
            <div
              className="h-16 w-16 rounded-xl border border-white/15 flex items-center justify-center shrink-0"
              style={{ backgroundColor: `${tier.color}20`, color: tier.color }}
            >
              <Trophy className="h-8 w-8" />
            </div>
            <div>
              <p className="text-xs text-slate-400">Current Competitive Standing</p>
              <h3 className="font-display text-4xl font-bold tracking-wide" style={{ color: tier.color }}>
                {tier.name}
              </h3>
              <p className="font-mono-num text-sm text-slate-200 mt-0.5">{profile.rating} Rating</p>
            </div>
          </div>
          <div className="w-full md:max-w-sm">
            <div className="flex justify-between text-xs text-slate-400 mb-2">
              <span>{tier.name}</span>
              <span>{nextTier ? `Next: ${nextTier.name} (${nextTier.minRating})` : 'Maximum Tier Reached'}</span>
            </div>
            <div className="h-2 w-full rounded bg-white/10 overflow-hidden">
              <div className="h-full transition-all" style={{ width: `${progress}%`, backgroundColor: tier.color }} />
            </div>
          </div>
        </div>

        {/* All 7 Rank Tiers */}
        <div>
          <h4 className="text-sm font-semibold text-white mb-3">Competitive Tiers</h4>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
            {RANK_TIERS.map((rt) => {
              const current = rt.name === tier.name;
              return (
                <div
                  key={rt.name}
                  className={`p-3 rounded-lg border text-center ${
                    current ? 'border-amber-400 bg-amber-500/10' : 'border-white/10 bg-[#11161d]'
                  }`}
                >
                  <p className="font-display text-xl font-bold" style={{ color: rt.color }}>
                    {rt.name}
                  </p>
                  <p className="font-mono-num text-[11px] text-slate-400 mt-0.5">
                    {rt.minRating}+
                  </p>
                </div>
              );
            })}
          </div>
        </div>

        {/* Shared Server Leaderboard */}
        <div>
          <h4 className="text-sm font-semibold text-white mb-3">Seasonal Leaderboard</h4>
          <div className="rounded-xl bg-[#11161d] border border-white/10 overflow-x-auto">
            {loading ? (
              <p className="p-6 text-sm text-slate-400 text-center">Loading leaderboard...</p>
            ) : error ? (
              <p className="p-6 text-sm text-red-400 text-center">{error}</p>
            ) : entries.length === 0 ? (
              <p className="p-8 text-sm text-slate-400 text-center">
                No completed ranked records on this server yet. Finish a match to claim the #1 spot.
              </p>
            ) : (
              <table className="w-full text-left text-sm min-w-[520px]">
                <thead>
                  <tr className="text-xs text-slate-400 border-b border-white/10">
                    <th className="py-3 px-4">#</th>
                    <th className="py-3 px-4">Operator</th>
                    <th className="py-3 px-4">Rank</th>
                    <th className="py-3 px-4 text-right font-mono-num">Rating</th>
                    <th className="py-3 px-4 text-right font-mono-num">W / L</th>
                    <th className="py-3 px-4 text-right font-mono-num">K / D</th>
                  </tr>
                </thead>
                <tbody>
                  {entries.map((row, idx) => (
                    <tr
                      key={row.playerId}
                      className={`border-b border-white/5 ${
                        row.playerId === profile.playerId ? 'bg-amber-500/10' : ''
                      }`}
                    >
                      <td className="py-3 px-4 font-mono-num text-slate-400">{idx + 1}</td>
                      <td className="py-3 px-4 font-semibold text-white">{row.username}</td>
                      <td className="py-3 px-4 text-xs font-semibold" style={{ color: getRankTier(row.rating).color }}>
                        {row.rank}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num text-white">{row.rating}</td>
                      <td className="py-3 px-4 text-right font-mono-num text-slate-300">
                        {row.wins} / {row.losses}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num text-slate-300">
                        {(row.kills / Math.max(1, row.deaths)).toFixed(2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

interface ProfileProps {
  profile: PlayerProfile;
  onUpdateProfile: (next: PlayerProfile) => void;
  onBack: () => void;
  onClickSound: () => void;
}

export function ProfilePanel({ profile, onUpdateProfile, onBack, onClickSound }: ProfileProps) {
  const [nameInput, setNameInput] = useState(profile.username);
  const tier = getRankTier(profile.rating);
  const kd = (profile.kills / Math.max(1, profile.deaths)).toFixed(2);
  const winRate = profile.matches > 0 ? Math.round((profile.wins / profile.matches) * 100) : 0;
  const hsRate = profile.kills > 0 ? Math.round((profile.headshots / profile.kills) * 100) : 0;
  const xpNeeded = profile.level * 500;
  const xpPct = Math.min(100, (profile.xp / xpNeeded) * 100);
  const activeAv = AVATAR_OPTIONS.find((a) => a.id === profile.avatarId) || AVATAR_OPTIONS[0];

  const saveName = () => {
    const cleaned = nameInput.trim().slice(0, 20);
    if (!cleaned) return;
    onClickSound();
    onUpdateProfile({ ...profile, username: cleaned });
  };

  return (
    <div className="ew-enter fixed inset-0 z-30 flex flex-col bg-[#090c10]">
      <div className="flex items-center gap-4 px-5 py-4 border-b border-white/10 shrink-0">
        <button
          type="button"
          onClick={() => {
            onClickSound();
            onBack();
          }}
          className="min-h-[40px] px-3 rounded-lg bg-white/8 hover:bg-white/14 text-sm text-slate-200 flex items-center gap-2"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Back</span>
        </button>
        <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-wider text-white">
          Operator Profile
        </h2>
      </div>

      <div className="flex-1 overflow-y-auto ew-scroll p-5 sm:p-8 max-w-6xl w-full mx-auto space-y-8">
        {/* Identity row */}
        <div className="p-6 rounded-xl bg-[#11161d] border border-white/10 grid grid-cols-1 lg:grid-cols-2 gap-6 items-center">
          <div className="flex items-center gap-5">
            <div
              className="h-20 w-20 rounded-xl border border-white/20 flex items-center justify-center shrink-0"
              style={{ backgroundColor: activeAv.bg, color: activeAv.fg }}
            >
              <Shield className="h-10 w-10" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2">
                <input
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  maxLength={20}
                  aria-label="Username"
                  className="bg-[#090c10] border border-white/15 rounded-lg px-3 py-2 text-white font-semibold text-base w-44 sm:w-56 focus:outline-none focus:border-amber-400"
                />
                <button
                  type="button"
                  onClick={saveName}
                  className="min-h-[40px] px-4 rounded-lg bg-amber-500 text-slate-950 text-xs font-semibold hover:bg-amber-400"
                >
                  Save
                </button>
              </div>
              <p className="text-xs text-slate-400 mt-2">
                Level {profile.level} · <span style={{ color: tier.color }}>{tier.name}</span> · {profile.rating} Rating
              </p>
              <div className="h-1.5 w-full max-w-xs rounded bg-white/10 overflow-hidden mt-2">
                <div className="h-full bg-amber-400" style={{ width: `${xpPct}%` }} />
              </div>
            </div>
          </div>

          <div>
            <p className="text-xs text-slate-400 mb-2">Choose Emblem</p>
            <div className="flex flex-wrap gap-2">
              {AVATAR_OPTIONS.map((av) => (
                <button
                  key={av.id}
                  type="button"
                  title={av.label}
                  onClick={() => {
                    onClickSound();
                    onUpdateProfile({ ...profile, avatarId: av.id });
                  }}
                  className={`h-11 w-11 rounded-lg border flex items-center justify-center transition-colors ${
                    profile.avatarId === av.id ? 'border-amber-400 scale-105' : 'border-white/15 opacity-75 hover:opacity-100'
                  }`}
                  style={{ backgroundColor: av.bg, color: av.fg }}
                >
                  <Shield className="h-5 w-5" />
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Stat Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            { label: 'Matches', val: profile.matches },
            { label: 'Win Rate', val: `${winRate}%` },
            { label: 'K / D Ratio', val: kd },
            { label: 'Headshot %', val: `${hsRate}%` },
          ].map((s) => (
            <div key={s.label} className="p-4 rounded-xl bg-[#11161d] border border-white/10">
              <p className="text-xs text-slate-400">{s.label}</p>
              <p className="font-mono-num text-3xl font-bold text-white mt-1">{s.val}</p>
            </div>
          ))}
        </div>

        {/* Achievements */}
        <div>
          <h4 className="text-sm font-semibold text-white mb-3">Achievements</h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {ACHIEVEMENTS.map((a) => {
              const cur = Math.min(a.target, a.progress(profile));
              const done = cur >= a.target;
              return (
                <div
                  key={a.id}
                  className={`p-4 rounded-xl border ${
                    done ? 'border-amber-500/50 bg-amber-500/8' : 'border-white/10 bg-[#11161d]'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <p className="font-semibold text-sm text-white">{a.name}</p>
                    <span className={`font-mono-num text-xs ${done ? 'text-amber-300' : 'text-slate-400'}`}>
                      {cur} / {a.target}
                    </span>
                  </div>
                  <p className="text-xs text-slate-400 mt-1">{a.description}</p>
                  <div className="h-1.5 w-full bg-white/10 rounded overflow-hidden mt-3">
                    <div
                      className={`h-full ${done ? 'bg-amber-400' : 'bg-sky-400'}`}
                      style={{ width: `${Math.round((cur / a.target) * 100)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Match History */}
        <div>
          <h4 className="text-sm font-semibold text-white mb-3">Recent Match History</h4>
          <div className="rounded-xl bg-[#11161d] border border-white/10 overflow-x-auto">
            {profile.history.length === 0 ? (
              <p className="p-6 text-sm text-slate-400 text-center">No matches played yet.</p>
            ) : (
              <table className="w-full text-left text-sm min-w-[540px]">
                <thead>
                  <tr className="text-xs text-slate-400 border-b border-white/10">
                    <th className="py-3 px-4">Result</th>
                    <th className="py-3 px-4">Mode</th>
                    <th className="py-3 px-4">Map</th>
                    <th className="py-3 px-4 text-right font-mono-num">Score</th>
                    <th className="py-3 px-4 text-right font-mono-num">K / D</th>
                    <th className="py-3 px-4 text-right font-mono-num">Rating</th>
                  </tr>
                </thead>
                <tbody>
                  {profile.history.slice(0, 15).map((h) => (
                    <tr key={h.id} className="border-b border-white/5">
                      <td
                        className={`py-2.5 px-4 text-xs font-bold ${
                          h.result === 'win'
                            ? 'text-emerald-400'
                            : h.result === 'practice'
                            ? 'text-sky-400'
                            : 'text-red-400'
                        }`}
                      >
                        {h.result === 'win' ? 'Victory' : h.result === 'practice' ? 'Training' : 'Defeat'}
                      </td>
                      <td className="py-2.5 px-4 text-slate-200">{GAME_MODE_MAP[h.mode]?.shortName}</td>
                      <td className="py-2.5 px-4 text-slate-300">{MAP_LOOKUP[h.mapId]?.name}</td>
                      <td className="py-2.5 px-4 text-right font-mono-num text-slate-200">{h.scoreText}</td>
                      <td className="py-2.5 px-4 text-right font-mono-num text-slate-300">
                        {h.kills} / {h.deaths}
                      </td>
                      <td
                        className={`py-2.5 px-4 text-right font-mono-num ${
                          h.ratingDelta > 0
                            ? 'text-emerald-400'
                            : h.ratingDelta < 0
                            ? 'text-red-400'
                            : 'text-slate-500'
                        }`}
                      >
                        {h.ratingDelta > 0 ? `+${h.ratingDelta}` : h.ratingDelta}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

interface SettingsProps {
  settings: GameSettings;
  onUpdateSettings: (next: GameSettings) => void;
  onBack: () => void;
  onClickSound: () => void;
}

export function SettingsPanel({ settings, onUpdateSettings, onBack, onClickSound }: SettingsProps) {
  const [tab, setTab] = useState<'graphics' | 'audio' | 'controls' | 'gameplay'>('graphics');

  const setField = <K extends keyof GameSettings>(k: K, v: GameSettings[K]) => {
    onUpdateSettings({ ...settings, [k]: v });
  };

  const applyPreset = (p: GraphicsPreset) => {
    onClickSound();
    onUpdateSettings({
      ...settings,
      graphicsPreset: p,
      shadowQuality: p,
      effectsQuality: p,
      textureQuality: p,
      resolutionScale: p === 'low' ? 0.75 : p === 'medium' ? 0.9 : p === 'high' ? 1 : 1.15,
    });
  };

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => undefined);
      setField('fullscreen', true);
    } else {
      document.exitFullscreen?.().catch(() => undefined);
      setField('fullscreen', false);
    }
  };

  return (
    <div className="ew-enter fixed inset-0 z-40 flex flex-col bg-[#090c10]">
      <div className="flex items-center justify-between px-5 py-4 border-b border-white/10 shrink-0">
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={() => {
              onClickSound();
              onBack();
            }}
            className="min-h-[40px] px-3 rounded-lg bg-white/8 hover:bg-white/14 text-sm text-slate-200 flex items-center gap-2"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back</span>
          </button>
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-wider text-white">
            Settings
          </h2>
        </div>
      </div>

      {/* Category tabs */}
      <div className="flex items-center gap-1.5 px-5 py-3 border-b border-white/10 overflow-x-auto ew-scroll shrink-0">
        {(['graphics', 'audio', 'controls', 'gameplay'] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => {
              onClickSound();
              setTab(t);
            }}
            className={`min-h-[38px] px-4 rounded-lg text-xs font-semibold capitalize whitespace-nowrap transition-colors ${
              tab === t ? 'bg-amber-500 text-slate-950' : 'bg-white/6 text-slate-300 hover:bg-white/12'
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto ew-scroll p-5 sm:p-8 max-w-3xl w-full mx-auto space-y-6">
        {tab === 'graphics' && (
          <>
            <div>
              <p className="text-sm font-medium text-white mb-2">Quality Preset</p>
              <div className="grid grid-cols-4 gap-2">
                {(['low', 'medium', 'high', 'ultra'] as GraphicsPreset[]).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => applyPreset(p)}
                    className={`min-h-[42px] rounded-lg border text-xs font-semibold uppercase tracking-wide ${
                      settings.graphicsPreset === p
                        ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                        : 'border-white/10 bg-[#11161d] text-slate-300 hover:border-white/25'
                    }`}
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>

            <SliderRow
              label="Resolution Scale"
              value={settings.resolutionScale}
              min={0.65}
              max={1.25}
              step={0.05}
              display={`${Math.round(settings.resolutionScale * 100)}%`}
              onChange={(v) => setField('resolutionScale', v)}
            />

            <SelectRow
              label="Shadow Quality"
              value={settings.shadowQuality}
              options={['low', 'medium', 'high', 'ultra']}
              onChange={(v) => setField('shadowQuality', v as GraphicsPreset)}
            />

            <SelectRow
              label="Effects Quality"
              value={settings.effectsQuality}
              options={['low', 'medium', 'high', 'ultra']}
              onChange={(v) => setField('effectsQuality', v as GraphicsPreset)}
            />

            <SelectRow
              label="Texture Quality"
              value={settings.textureQuality}
              options={['low', 'medium', 'high', 'ultra']}
              onChange={(v) => setField('textureQuality', v as GraphicsPreset)}
            />

            <ToggleRow label="V-Sync" checked={settings.vsync} onChange={(v) => setField('vsync', v)} />
            <div className="flex items-center justify-between py-2 border-b border-white/8">
              <span className="text-sm text-slate-200">Display Mode</span>
              <button
                type="button"
                onClick={toggleFullscreen}
                className="min-h-[38px] px-4 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-semibold text-white"
              >
                {document.fullscreenElement ? 'Switch to Windowed' : 'Enter Fullscreen'}
              </button>
            </div>
          </>
        )}

        {tab === 'audio' && (
          <>
            <SliderRow
              label="Master Volume"
              value={settings.masterVolume}
              min={0}
              max={1}
              step={0.05}
              display={`${Math.round(settings.masterVolume * 100)}%`}
              onChange={(v) => setField('masterVolume', v)}
            />
            <SliderRow
              label="Music & Ambience"
              value={settings.musicVolume}
              min={0}
              max={1}
              step={0.05}
              display={`${Math.round(settings.musicVolume * 100)}%`}
              onChange={(v) => setField('musicVolume', v)}
            />
            <SliderRow
              label="Sound Effects"
              value={settings.sfxVolume}
              min={0}
              max={1}
              step={0.05}
              display={`${Math.round(settings.sfxVolume * 100)}%`}
              onChange={(v) => setField('sfxVolume', v)}
            />
          </>
        )}

        {tab === 'controls' && (
          <>
            <SliderRow
              label="Mouse Sensitivity"
              value={settings.mouseSensitivity}
              min={0.2}
              max={3}
              step={0.05}
              display={settings.mouseSensitivity.toFixed(2)}
              onChange={(v) => setField('mouseSensitivity', v)}
            />
            <SliderRow
              label="Mobile Touch Sensitivity"
              value={settings.touchSensitivity}
              min={0.3}
              max={3}
              step={0.05}
              display={settings.touchSensitivity.toFixed(2)}
              onChange={(v) => setField('touchSensitivity', v)}
            />
            <SliderRow
              label="Field of View (FOV)"
              value={settings.fov}
              min={60}
              max={105}
              step={1}
              display={`${settings.fov}°`}
              onChange={(v) => setField('fov', v)}
            />
            <SelectRow
              label="Touch Controls"
              value={settings.touchMode}
              options={['auto', 'on', 'off']}
              onChange={(v) => setField('touchMode', v as GameSettings['touchMode'])}
            />
            <ToggleRow label="Invert Vertical Look" checked={settings.invertY} onChange={(v) => setField('invertY', v)} />

            <div className="p-4 rounded-xl bg-[#11161d] border border-white/10">
              <p className="text-xs font-semibold text-white mb-2">Keyboard Bindings</p>
              <div className="grid grid-cols-2 gap-y-2 text-xs text-slate-300">
                <span>Move: W / A / S / D</span>
                <span>Sprint: Shift</span>
                <span>Fire / Aim: LMB / RMB</span>
                <span>Jump / Crouch: Space / C</span>
                <span>Reload / Inspect: R / F</span>
                <span>Switch Weapon: 1 / 2</span>
                <span>Plant / Defuse: Hold E</span>
                <span>Scoreboard / Pause: Tab / Esc</span>
              </div>
            </div>
          </>
        )}

        {tab === 'gameplay' && (
          <>
            <SelectRow
              label="Crosshair Style"
              value={settings.crosshairStyle}
              options={['classic', 'dot', 't-shape', 'dynamic']}
              onChange={(v) => setField('crosshairStyle', v as GameSettings['crosshairStyle'])}
            />
            <div className="flex items-center justify-between py-2 border-b border-white/8">
              <span className="text-sm text-slate-200">Crosshair Color</span>
              <div className="flex items-center gap-2">
                {['#22c55e', '#38bdf8', '#f59e0b', '#ef4444', '#ffffff'].map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-label={c}
                    onClick={() => setField('crosshairColor', c)}
                    className={`h-8 w-8 rounded-full border-2 ${
                      settings.crosshairColor === c ? 'border-white scale-110' : 'border-transparent'
                    }`}
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>
            </div>
            <SliderRow
              label="Crosshair Size"
              value={settings.crosshairSize}
              min={3}
              max={16}
              step={1}
              display={`${settings.crosshairSize}px`}
              onChange={(v) => setField('crosshairSize', v)}
            />
            <SliderRow
              label="Crosshair Gap"
              value={settings.crosshairGap}
              min={0}
              max={12}
              step={1}
              display={`${settings.crosshairGap}px`}
              onChange={(v) => setField('crosshairGap', v)}
            />
            <ToggleRow label="Show Minimap" checked={settings.showMinimap} onChange={(v) => setField('showMinimap', v)} />
            <ToggleRow label="Show Killfeed" checked={settings.showKillfeed} onChange={(v) => setField('showKillfeed', v)} />
            <ToggleRow label="Show FPS Counter" checked={settings.showFps} onChange={(v) => setField('showFps', v)} />
            <ToggleRow label="Reduced Motion" checked={settings.reducedMotion} onChange={(v) => setField('reducedMotion', v)} />
          </>
        )}
      </div>
    </div>
  );
}

function SliderRow({
  label,
  value,
  min,
  max,
  step,
  display,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  display: string;
  onChange: (v: number) => void;
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 py-2 border-b border-white/8">
      <span className="text-sm text-slate-200">{label}</span>
      <div className="flex items-center gap-3 w-full sm:w-64">
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(e) => onChange(Number(e.target.value))}
          className="flex-1 accent-amber-500"
        />
        <span className="font-mono-num text-xs text-slate-300 w-12 text-right">{display}</span>
      </div>
    </div>
  );
}

function SelectRow({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: string[];
  onChange: (v: string) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3 py-2 border-b border-white/8">
      <span className="text-sm text-slate-200">{label}</span>
      <div className="flex items-center gap-1.5">
        {options.map((opt) => (
          <button
            key={opt}
            type="button"
            onClick={() => onChange(opt)}
            className={`min-h-[34px] px-3 rounded-md text-xs font-medium capitalize ${
              value === opt ? 'bg-amber-500 text-slate-950 font-semibold' : 'bg-white/8 text-slate-300 hover:bg-white/14'
            }`}
          >
            {opt}
          </button>
        ))}
      </div>
    </div>
  );
}

function ToggleRow({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between py-2 border-b border-white/8">
      <span className="text-sm text-slate-200">{label}</span>
      <button
        type="button"
        onClick={() => onChange(!checked)}
        className={`h-7 w-12 rounded-full transition-colors p-1 ${
          checked ? 'bg-amber-500' : 'bg-white/15'
        }`}
      >
        <div
          className={`h-5 w-5 rounded-full bg-white transition-transform ${
            checked ? 'translate-x-5' : 'translate-x-0'
          }`}
        />
      </button>
    </div>
  );
}
