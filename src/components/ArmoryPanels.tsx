import { useState } from 'react';
import { Check, ArrowLeft } from 'lucide-react';
import {
  OPERATORS,
  RARITY_COLORS,
  SKINS,
  WEAPON_LOOKUP,
  WEAPONS,
} from '../game/data';
import { PlayerProfile, WeaponCategory } from '../game/types';
import { MenuShowcase3D } from './MenuShowcase3D';

interface ArmoryProps {
  profile: PlayerProfile;
  onUpdateProfile: (next: PlayerProfile) => void;
  onBack: () => void;
  onClickSound: () => void;
  initialTab: 'inventory' | 'collection' | 'operators';
}

const CATEGORIES: Array<{ id: WeaponCategory | 'all'; label: string }> = [
  { id: 'all', label: 'All Weapons' },
  { id: 'ar', label: 'Assault Rifles' },
  { id: 'smg', label: 'SMGs' },
  { id: 'sniper', label: 'Snipers' },
  { id: 'shotgun', label: 'Shotguns' },
  { id: 'pistol', label: 'Pistols' },
];

export function ArmoryPanels({
  profile,
  onUpdateProfile,
  onBack,
  onClickSound,
  initialTab,
}: ArmoryProps) {
  const [selectedWeaponId, setSelectedWeaponId] = useState(profile.equippedPrimary || 'vx47');
  const [category, setCategory] = useState<WeaponCategory | 'all'>('all');
  const [selectedOpId, setSelectedOpId] = useState(profile.equippedOperator || 'warden');

  const selectedWeapon = WEAPON_LOOKUP[selectedWeaponId] || WEAPONS[0];
  const selectedSkinId = profile.equippedSkins[selectedWeapon.id] || 'factory';
  const filteredWeapons = category === 'all' ? WEAPONS : WEAPONS.filter((w) => w.category === category);
  const selectedOp = OPERATORS.find((o) => o.id === selectedOpId) || OPERATORS[0];

  const equipWeapon = (weaponId: string) => {
    const w = WEAPON_LOOKUP[weaponId];
    if (!w) return;
    onClickSound();
    onUpdateProfile({
      ...profile,
      equippedPrimary: w.slot === 'primary' ? w.id : profile.equippedPrimary,
      equippedSecondary: w.slot === 'secondary' ? w.id : profile.equippedSecondary,
    });
  };

  const equipSkin = (skinId: string) => {
    onClickSound();
    onUpdateProfile({
      ...profile,
      equippedSkins: {
        ...profile.equippedSkins,
        [selectedWeapon.id]: skinId,
      },
    });
  };

  const equipOperator = (opId: string) => {
    onClickSound();
    onUpdateProfile({ ...profile, equippedOperator: opId });
  };

  const isEquipped =
    profile.equippedPrimary === selectedWeapon.id ||
    profile.equippedSecondary === selectedWeapon.id;

  return (
    <div className="ew-enter fixed inset-0 z-30 flex flex-col bg-[#090c10]">
      {/* Header */}
      <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-white/10 shrink-0">
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={() => {
              onClickSound();
              onBack();
            }}
            className="min-h-[40px] px-3 rounded-lg bg-white/8 hover:bg-white/14 text-sm text-slate-200 flex items-center gap-2 transition-colors"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back</span>
          </button>
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-wider text-white">
            {initialTab === 'inventory'
              ? 'Inventory & Loadout'
              : initialTab === 'collection'
              ? 'Weapon Collection'
              : 'Operators'}
          </h2>
        </div>
        <div className="hidden sm:flex items-center gap-3 text-xs text-slate-400">
          <span>Primary: <strong className="text-slate-100">{WEAPON_LOOKUP[profile.equippedPrimary]?.name}</strong></span>
          <span aria-hidden="true">·</span>
          <span>Sidearm: <strong className="text-slate-100">{WEAPON_LOOKUP[profile.equippedSecondary]?.name}</strong></span>
        </div>
      </div>

      {initialTab === 'operators' ? (
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
          {/* Operator list */}
          <div className="lg:col-span-5 p-5 overflow-y-auto ew-scroll border-b lg:border-b-0 lg:border-r border-white/10">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-3">
              {OPERATORS.map((op) => {
                const active = op.id === selectedOpId;
                const equipped = profile.equippedOperator === op.id;
                return (
                  <button
                    key={op.id}
                    type="button"
                    onClick={() => {
                      onClickSound();
                      setSelectedOpId(op.id);
                    }}
                    className={`p-4 rounded-xl border text-left transition-colors flex items-center justify-between gap-3 ${
                      active
                        ? 'border-amber-400 bg-amber-500/10'
                        : 'border-white/10 bg-[#11161d] hover:border-white/25'
                    }`}
                  >
                    <div>
                      <div className="flex items-center gap-2 text-xs">
                        <span className={op.faction === 'vanguard' ? 'text-sky-400 font-semibold' : 'text-red-400 font-semibold'}>
                          {op.faction === 'vanguard' ? 'Vanguard' : 'Phantom'}
                        </span>
                        <span aria-hidden="true" className="text-slate-600">·</span>
                        <span style={{ color: RARITY_COLORS[op.rarity] }}>{op.rarity}</span>
                      </div>
                      <p className="font-display text-2xl font-bold tracking-wide text-white mt-0.5">
                        {op.callsign}
                      </p>
                      <p className="text-xs text-slate-400">{op.name} · {op.role}</p>
                    </div>
                    {equipped && (
                      <span className="text-xs font-semibold text-amber-300 flex items-center gap-1 shrink-0">
                        <Check className="h-4 w-4" />
                        Active
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Live 3D operator preview */}
          <div className="lg:col-span-7 flex flex-col min-h-[340px] relative">
            <div className="flex-1 min-h-[260px]">
              <MenuShowcase3D mode="operator" operatorId={selectedOp.id} interactive />
            </div>
            <div className="p-5 sm:p-6 border-t border-white/10 bg-[#11161d]/90 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div className="max-w-lg">
                <p className="text-xs text-slate-400">
                  {selectedOp.role} · Drag model to rotate 360°
                </p>
                <h3 className="font-display text-3xl font-bold text-white tracking-wide mt-0.5">
                  {selectedOp.callsign} — {selectedOp.name}
                </h3>
                <p className="text-sm text-slate-300 mt-1.5 leading-relaxed">{selectedOp.bio}</p>
              </div>
              <button
                type="button"
                onClick={() => equipOperator(selectedOp.id)}
                disabled={profile.equippedOperator === selectedOp.id}
                className={`min-h-[44px] px-7 rounded-lg font-semibold text-sm shrink-0 transition-colors ${
                  profile.equippedOperator === selectedOp.id
                    ? 'bg-white/10 text-slate-400 cursor-default'
                    : 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                }`}
              >
                {profile.equippedOperator === selectedOp.id ? 'Operator Equipped' : 'Equip Operator'}
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
          {/* Left column: category filter + weapon list */}
          <div className="lg:col-span-5 flex flex-col min-h-0 border-b lg:border-b-0 lg:border-r border-white/10">
            <div className="flex items-center gap-1.5 px-4 py-3 border-b border-white/10 overflow-x-auto ew-scroll shrink-0">
              {CATEGORIES.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    onClickSound();
                    setCategory(c.id);
                  }}
                  className={`min-h-[36px] px-3 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                    category === c.id
                      ? 'bg-amber-500 text-slate-950 font-semibold'
                      : 'bg-white/5 text-slate-300 hover:bg-white/10'
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>
            <div className="flex-1 overflow-y-auto ew-scroll p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2.5">
              {filteredWeapons.map((w) => {
                const active = w.id === selectedWeapon.id;
                const equipped =
                  profile.equippedPrimary === w.id || profile.equippedSecondary === w.id;
                return (
                  <button
                    key={w.id}
                    type="button"
                    onClick={() => {
                      onClickSound();
                      setSelectedWeaponId(w.id);
                    }}
                    className={`p-3.5 rounded-xl border text-left flex items-center justify-between gap-3 transition-colors ${
                      active
                        ? 'border-amber-400 bg-amber-500/10'
                        : 'border-white/10 bg-[#11161d] hover:border-white/25'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-xs text-slate-400">
                        <span>{w.categoryLabel}</span>
                        <span aria-hidden="true">·</span>
                        <span style={{ color: RARITY_COLORS[w.rarity] }}>{w.rarity}</span>
                      </div>
                      <p className="font-display text-xl font-bold text-white truncate">{w.name}</p>
                      <p className="text-xs font-mono-num text-slate-400 mt-0.5">
                        {w.damage} DMG · {w.magazine} MAG · {w.slot === 'primary' ? 'Primary' : 'Sidearm'}
                      </p>
                    </div>
                    {equipped && (
                      <span className="text-xs font-semibold text-amber-300 shrink-0 flex items-center gap-1">
                        <Check className="h-3.5 w-3.5" />
                        Equipped
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right column: 3D weapon preview, skins & stats */}
          <div className="lg:col-span-7 flex flex-col min-h-0 overflow-y-auto ew-scroll">
            <div className="h-60 sm:h-72 lg:h-80 shrink-0 relative bg-[radial-gradient(ellipse_at_center,rgba(30,41,59,0.55),transparent_70%)]">
              <MenuShowcase3D
                mode="weapon"
                weaponId={selectedWeapon.id}
                skinId={selectedSkinId}
                interactive
              />
              <span className="pointer-events-none absolute bottom-2 right-4 text-[11px] text-slate-400">
                Drag to inspect 3D model
              </span>
            </div>

            <div className="p-5 sm:p-6 border-t border-white/10 flex flex-col gap-5">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                <div>
                  <p className="text-xs text-slate-400">
                    {selectedWeapon.categoryLabel} · <span style={{ color: RARITY_COLORS[selectedWeapon.rarity] }}>{selectedWeapon.rarity}</span>
                  </p>
                  <h3 className="font-display text-3xl font-bold text-white mt-0.5">{selectedWeapon.name}</h3>
                  <p className="text-sm text-slate-300 mt-1 max-w-xl">{selectedWeapon.description}</p>
                </div>
                <button
                  type="button"
                  onClick={() => equipWeapon(selectedWeapon.id)}
                  disabled={isEquipped}
                  className={`min-h-[44px] px-6 rounded-lg font-semibold text-sm shrink-0 transition-colors ${
                    isEquipped
                      ? 'bg-white/10 text-slate-400 cursor-default'
                      : 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                  }`}
                >
                  {isEquipped ? 'Equipped in Loadout' : `Equip as ${selectedWeapon.slot === 'primary' ? 'Primary' : 'Sidearm'}`}
                </button>
              </div>

              {/* Performance stats */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 py-4 border-y border-white/10">
                {[
                  { label: 'Damage', val: Math.min(100, selectedWeapon.damage), txt: `${selectedWeapon.damage}` },
                  { label: 'Accuracy', val: selectedWeapon.accuracy, txt: `${selectedWeapon.accuracy}` },
                  { label: 'Control', val: selectedWeapon.control, txt: `${selectedWeapon.control}` },
                  { label: 'Mobility', val: selectedWeapon.mobility, txt: `${selectedWeapon.mobility}` },
                ].map((s) => (
                  <div key={s.label}>
                    <div className="flex justify-between text-xs mb-1.5">
                      <span className="text-slate-400">{s.label}</span>
                      <span className="font-mono-num text-white">{s.txt}</span>
                    </div>
                    <div className="h-1.5 w-full rounded bg-white/10 overflow-hidden">
                      <div className="h-full bg-amber-400" style={{ width: `${s.val}%` }} />
                    </div>
                  </div>
                ))}
              </div>

              {/* Cosmetic skins selector */}
              <div>
                <h4 className="text-sm font-semibold text-white mb-3">Weapon Finish & Skins</h4>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {SKINS.map((skin) => {
                    const active = selectedSkinId === skin.id;
                    return (
                      <button
                        key={skin.id}
                        type="button"
                        onClick={() => equipSkin(skin.id)}
                        className={`p-3 rounded-lg border text-left transition-colors ${
                          active
                            ? 'border-amber-400 bg-amber-500/12'
                            : 'border-white/10 bg-[#11161d] hover:border-white/25'
                        }`}
                      >
                        <div className="flex items-center gap-2 mb-2">
                          <span
                            className="h-4 w-4 rounded-sm border border-white/20 shrink-0"
                            style={{ backgroundColor: skin.primaryColor }}
                          />
                          <span
                            className="h-4 w-4 rounded-sm border border-white/20 shrink-0"
                            style={{ backgroundColor: skin.accentColor }}
                          />
                        </div>
                        <p className="text-xs font-semibold text-white truncate">{skin.name}</p>
                        <p className="text-[11px]" style={{ color: RARITY_COLORS[skin.rarity] }}>
                          {skin.rarity}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
