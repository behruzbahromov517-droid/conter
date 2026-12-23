import { useRef, useState } from 'react';
import {
  Crosshair,
  Eye,
  ArrowUp,
  RotateCw,
  Shield,
  Target,
  ChevronDown,
} from 'lucide-react';
import { EliteWarfareEngine } from '../game/engine';

interface Props {
  engineRef: React.RefObject<EliteWarfareEngine | null>;
  activeSlot: 'primary' | 'secondary';
  ads: boolean;
  crouching: boolean;
  canPlant: boolean;
  canDefuse: boolean;
}

export function MobileControls({
  engineRef,
  activeSlot,
  ads,
  crouching,
  canPlant,
  canDefuse,
}: Props) {
  const [joyKnob, setJoyKnob] = useState({ x: 0, y: 0, active: false });
  const joyPointerId = useRef<number | null>(null);
  const joyOrigin = useRef({ x: 0, y: 0 });
  const lookPointerId = useRef<number | null>(null);
  const lookLast = useRef({ x: 0, y: 0 });
  const firePointerId = useRef<number | null>(null);
  const fireLast = useRef({ x: 0, y: 0 });
  const leftFirePointerId = useRef<number | null>(null);

  const MAX_JOY = 42;

  const stop = (e: React.PointerEvent) => {
    e.stopPropagation();
    e.preventDefault();
  };

  const onJoyDown = (e: React.PointerEvent<HTMLDivElement>) => {
    stop(e);
    if (joyPointerId.current !== null) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    joyPointerId.current = e.pointerId;
    const rect = e.currentTarget.getBoundingClientRect();
    joyOrigin.current = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    updateJoy(e.clientX, e.clientY);
  };

  const updateJoy = (cx: number, cy: number) => {
    let dx = cx - joyOrigin.current.x;
    let dy = cy - joyOrigin.current.y;
    const dist = Math.hypot(dx, dy);
    if (dist > MAX_JOY) {
      dx = (dx / dist) * MAX_JOY;
      dy = (dy / dist) * MAX_JOY;
    }
    setJoyKnob({ x: dx, y: dy, active: true });
    engineRef.current?.setTouchMove(dx / MAX_JOY, -dy / MAX_JOY);
  };

  const onJoyMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerId !== joyPointerId.current) return;
    stop(e);
    updateJoy(e.clientX, e.clientY);
  };

  const onJoyUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerId !== joyPointerId.current) return;
    stop(e);
    joyPointerId.current = null;
    setJoyKnob({ x: 0, y: 0, active: false });
    engineRef.current?.setTouchMove(0, 0);
  };

  const onLookDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (lookPointerId.current !== null) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    lookPointerId.current = e.pointerId;
    lookLast.current = { x: e.clientX, y: e.clientY };
  };

  const onLookMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerId !== lookPointerId.current) return;
    const dx = e.clientX - lookLast.current.x;
    const dy = e.clientY - lookLast.current.y;
    lookLast.current = { x: e.clientX, y: e.clientY };
    engineRef.current?.addLookDelta(dx, dy, true);
  };

  const onLookUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerId !== lookPointerId.current) return;
    lookPointerId.current = null;
  };

  const onRightFireDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    stop(e);
    e.currentTarget.setPointerCapture(e.pointerId);
    firePointerId.current = e.pointerId;
    fireLast.current = { x: e.clientX, y: e.clientY };
    engineRef.current?.setTouchFire(true);
  };

  const onRightFireMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.pointerId !== firePointerId.current) return;
    stop(e);
    const dx = e.clientX - fireLast.current.x;
    const dy = e.clientY - fireLast.current.y;
    fireLast.current = { x: e.clientX, y: e.clientY };
    engineRef.current?.addLookDelta(dx, dy, true);
  };

  const onRightFireUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.pointerId !== firePointerId.current) return;
    stop(e);
    firePointerId.current = null;
    if (leftFirePointerId.current === null) {
      engineRef.current?.setTouchFire(false);
    }
  };

  const onLeftFireDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    stop(e);
    e.currentTarget.setPointerCapture(e.pointerId);
    leftFirePointerId.current = e.pointerId;
    engineRef.current?.setTouchFire(true);
  };

  const onLeftFireUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.pointerId !== leftFirePointerId.current) return;
    stop(e);
    leftFirePointerId.current = null;
    if (firePointerId.current === null) {
      engineRef.current?.setTouchFire(false);
    }
  };

  const btnCls =
    'touch-none-strict flex flex-col items-center justify-center rounded-full border border-white/25 bg-[#0c1118]/78 text-white active:scale-95 transition-transform';

  return (
    <div className="pointer-events-none fixed inset-0 z-30 select-none overflow-hidden">
      {/* Swipe-to-aim look pad (covers center/right behind all buttons) */}
      <div
        className="pointer-events-auto touch-none-strict fixed right-0 top-12 bottom-0 left-[38%] z-0"
        onPointerDown={onLookDown}
        onPointerMove={onLookMove}
        onPointerUp={onLookUp}
        onPointerCancel={onLookUp}
      />

      {/* Left Fire button (ideal for 2-thumb mobile aiming with right swipe) */}
      <button
        type="button"
        aria-label="Fire Left"
        onPointerDown={onLeftFireDown}
        onPointerUp={onLeftFireUp}
        onPointerCancel={onLeftFireUp}
        className="pointer-events-auto touch-none-strict fixed z-10 left-[max(1rem,env(safe-area-inset-left))] bottom-[max(10.5rem,calc(env(safe-area-inset-bottom)+9.5rem))] h-14 w-14 rounded-full border-2 border-amber-400/80 bg-amber-500/35 text-amber-100 flex items-center justify-center active:bg-amber-500/70 active:scale-95"
      >
        <Crosshair className="h-6 w-6" />
      </button>

      {/* Left virtual movement joystick */}
      <div
        className="pointer-events-auto touch-none-strict fixed z-10 bottom-[max(1.25rem,calc(env(safe-area-inset-bottom)+0.75rem))] left-[max(1rem,env(safe-area-inset-left))] h-28 w-28 sm:h-32 sm:w-32 rounded-full border border-white/25 bg-[#0c1118]/48 flex items-center justify-center"
        onPointerDown={onJoyDown}
        onPointerMove={onJoyMove}
        onPointerUp={onJoyUp}
        onPointerCancel={onJoyUp}
      >
        <div
          className={`h-12 w-12 sm:h-14 sm:w-14 rounded-full border border-amber-400/75 ${
            joyKnob.active ? 'bg-amber-500/55' : 'bg-white/22'
          }`}
          style={{
            transform: `translate(${joyKnob.x}px, ${joyKnob.y}px)`,
          }}
        />
      </div>

      {/* Weapon switch compact strip (bottom center, safe area) */}
      <div className="pointer-events-auto fixed z-10 bottom-[max(0.6rem,env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 flex items-center gap-1.5">
        <button
          type="button"
          onPointerDown={(e) => {
            stop(e);
            engineRef.current?.switchSlot('primary');
          }}
          className={`touch-none-strict min-h-[36px] px-3 sm:px-4 rounded-lg border text-[11px] font-semibold tracking-wide transition-colors ${
            activeSlot === 'primary'
              ? 'border-amber-400/80 bg-amber-500/30 text-amber-200'
              : 'border-white/15 bg-[#0c1118]/75 text-slate-300'
          }`}
        >
          1 · Primary
        </button>
        <button
          type="button"
          onPointerDown={(e) => {
            stop(e);
            engineRef.current?.switchSlot('secondary');
          }}
          className={`touch-none-strict min-h-[36px] px-3 sm:px-4 rounded-lg border text-[11px] font-semibold tracking-wide transition-colors ${
            activeSlot === 'secondary'
              ? 'border-amber-400/80 bg-amber-500/30 text-amber-200'
              : 'border-white/15 bg-[#0c1118]/75 text-slate-300'
          }`}
        >
          2 · Sidearm
        </button>
      </div>

      {/* Contextual Plant / Defuse hold button */}
      {(canPlant || canDefuse) && (
        <button
          type="button"
          onPointerDown={(e) => {
            stop(e);
            e.currentTarget.setPointerCapture(e.pointerId);
            engineRef.current?.setInteractHold(true);
          }}
          onPointerUp={(e) => {
            stop(e);
            engineRef.current?.setInteractHold(false);
          }}
          onPointerCancel={(e) => {
            stop(e);
            engineRef.current?.setInteractHold(false);
          }}
          className="pointer-events-auto touch-none-strict fixed z-20 bottom-28 left-1/2 -translate-x-1/2 min-h-[46px] px-5 rounded-xl border border-amber-400 bg-amber-500/90 text-slate-950 font-display text-lg font-bold tracking-wider flex items-center gap-2 active:scale-95"
        >
          <Shield className="h-5 w-5" />
          {canPlant ? 'HOLD TO PLANT' : 'HOLD TO DEFUSE'}
        </button>
      )}

      {/* Right thumb combat cluster (anchored cleanly so nothing clips on small/landscape phones) */}
      <div className="pointer-events-auto fixed z-10 bottom-[max(1rem,calc(env(safe-area-inset-bottom)+0.5rem))] right-[max(0.75rem,env(safe-area-inset-right))] grid grid-cols-3 gap-2 items-end justify-items-center">
        {/* Row 1: Inspect, Crouch, Aim/ADS */}
        <button
          type="button"
          aria-label="Inspect Weapon"
          onPointerDown={(e) => {
            stop(e);
            engineRef.current?.triggerInspect();
          }}
          className={`${btnCls} h-10 w-10`}
        >
          <Eye className="h-4 w-4" />
        </button>

        <button
          type="button"
          aria-label="Crouch"
          onPointerDown={(e) => {
            stop(e);
            engineRef.current?.toggleCrouch();
          }}
          className={`${btnCls} h-11 w-11 ${
            crouching ? 'border-amber-400 bg-amber-500/40 text-amber-100' : ''
          }`}
        >
          <ChevronDown className="h-5 w-5" />
        </button>

        <button
          type="button"
          aria-label="Aim Scope"
          onPointerDown={(e) => {
            stop(e);
            engineRef.current?.toggleAds();
          }}
          className={`${btnCls} h-13 w-13 ${
            ads
              ? 'border-sky-300 bg-sky-500/55 text-white shadow-[0_0_12px_rgba(56,189,248,0.6)]'
              : ''
          }`}
        >
          <Target className="h-5 w-5" />
          <span className="text-[8px] font-bold leading-none mt-0.5">ADS</span>
        </button>

        {/* Row 2: Reload, Jump, Fire */}
        <button
          type="button"
          aria-label="Reload"
          onPointerDown={(e) => {
            stop(e);
            engineRef.current?.triggerReload();
          }}
          className={`${btnCls} h-11 w-11`}
        >
          <RotateCw className="h-4 w-4" />
        </button>

        <button
          type="button"
          aria-label="Jump"
          onPointerDown={(e) => {
            stop(e);
            engineRef.current?.triggerJump();
          }}
          className={`${btnCls} h-12 w-12`}
        >
          <ArrowUp className="h-5 w-5" />
        </button>

        <button
          type="button"
          aria-label="Fire"
          onPointerDown={onRightFireDown}
          onPointerMove={onRightFireMove}
          onPointerUp={onRightFireUp}
          onPointerCancel={onRightFireUp}
          className="touch-none-strict h-18 w-18 sm:h-20 sm:w-20 rounded-full border-2 border-amber-400/85 bg-amber-500/40 text-amber-100 flex items-center justify-center active:bg-amber-500/70 active:scale-95"
        >
          <Crosshair className="h-8 w-8 sm:h-9 sm:w-9" />
        </button>
      </div>
    </div>
  );
}
