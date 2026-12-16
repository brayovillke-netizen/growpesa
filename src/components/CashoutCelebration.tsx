'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Trophy, X, Sparkles } from 'lucide-react';

interface CashoutCelebrationProps {
  show: boolean;
  amount: number;
  multiplier?: number;
  isMe?: boolean;
  playerName?: string;
  autoCloseMs?: number;
  onClose: () => void;
}

const CONFETTI_COLORS = [
  '#34d399',
  '#fbbf24',
  '#f472b6',
  '#60a5fa',
  '#a78bfa',
  '#fb7185',
];

const CONFETTI_CSS = `
@keyframes gpConfettiBurst {
  0% { opacity: 0; transform: translate3d(0,0,0) rotate(0deg) scale(0.6); }
  15% { opacity: 1; }
  100% { opacity: 0; transform: translate3d(var(--tx), var(--ty), 0) rotate(var(--rot)) scale(1); }
}
@keyframes gpPopIn {
  0% { opacity: 0; transform: scale(0.88); }
  100% { opacity: 1; transform: scale(1); }
}
`;

export function CashoutCelebration({
  show,
  amount,
  multiplier,
  isMe = true,
  playerName = 'You',
  autoCloseMs,
  onClose,
}: CashoutCelebrationProps) {
  const [displayAmount, setDisplayAmount] = useState(0);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  // Auto-dismiss for other players' celebrations
  useEffect(() => {
    if (!show) return;
    const ms = autoCloseMs ?? (isMe ? 0 : 2600);
    if (!ms) return;
    const t = setTimeout(() => onCloseRef.current(), ms);
    return () => clearTimeout(t);
  }, [show, isMe, autoCloseMs]);

  // Count-up for own cashout
  useEffect(() => {
    if (!show || !isMe) {
      setDisplayAmount(amount);
      return;
    }
    let raf = 0;
    const start = performance.now();
    const dur = 650;
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / dur);
      const eased = 1 - Math.pow(1 - p, 3);
      setDisplayAmount(amount * eased);
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [show, amount, isMe]);

  const pieces = useMemo(() => {
    const count = isMe ? 24 : 14;
    return Array.from({ length: count }).map((_, i) => {
      const angle = (i / count) * Math.PI * 2;
      const dist = 60 + (i % 5) * 22;
      return {
        tx: Math.cos(angle) * dist,
        ty: Math.sin(angle) * dist - 25,
        rot: ((i * 47) % 360) + 'deg',
        delay: (i % 6) * 35,
        size: 5 + (i % 3) * 2,
        color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
      };
    });
  }, [isMe, show]);

  if (!show) return null;

  const tier =
    (multiplier || 1) >= 10 || amount >= 10000
      ? 'legendary'
      : (multiplier || 1) >= 3 || amount >= 1000
      ? 'big'
      : 'normal';

  // ===== OTHER PLAYER: non-blocking top banner + burst =====
  if (!isMe) {
    return (
      <div className="fixed top-14 left-1/2 -translate-x-1/2 z-[115] pointer-events-none w-[92%] max-w-xs">
        <style>{CONFETTI_CSS}</style>
        <div className="relative">
          <div className="absolute left-1/2 top-1/2 w-0 h-0 overflow-visible">
            {pieces.map((p, i) => (
              <span
                key={i}
                className="absolute block rounded-sm"
                style={
                  {
                    width: `${p.size}px`,
                    height: `${p.size}px`,
                    backgroundColor: p.color,
                    animation: `gpConfettiBurst 1.4s ease-out ${p.delay}ms both`,
                    '--tx': `${p.tx}px`,
                    '--ty': `${p.ty}px`,
                    '--rot': p.rot,
                  } as React.CSSProperties
                }
              />
            ))}
          </div>

          <div className="relative rounded-2xl bg-emerald-600 text-white px-3.5 py-2.5 shadow-lg border border-emerald-400 flex items-center gap-2">
            <Trophy className="w-4 h-4 shrink-0" />
            <p className="text-xs font-black truncate">
              {playerName} cashed out KES {Number(amount).toLocaleString()}
              {multiplier ? ` @ ${Number(multiplier).toFixed(2)}x` : ''} 🎉
            </p>
          </div>
        </div>
      </div>
    );
  }

  // ===== OWN CASHOUT: center modal, no backdrop-blur =====
  return (
    <div className="fixed inset-0 z-[120] bg-black/80 flex items-center justify-center p-4">
      <style>{CONFETTI_CSS}</style>
      <div
        className="relative w-full max-w-xs rounded-3xl bg-slate-900 border border-emerald-500/40 p-5 text-center text-white shadow-2xl"
        style={{ animation: 'gpPopIn 0.18s ease-out both' }}
      >
        <button
          onClick={onClose}
          className="absolute top-3 right-3 p-1.5 rounded-lg bg-slate-800 text-slate-300"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="absolute inset-0 pointer-events-none overflow-hidden rounded-3xl">
          {pieces.map((p, i) => (
            <span
              key={i}
              className="absolute left-1/2 top-1/3 block rounded-sm"
              style={
                {
                  width: `${p.size}px`,
                  height: `${p.size}px`,
                  backgroundColor: p.color,
                  animation: `gpConfettiBurst 1.5s ease-out ${p.delay}ms both`,
                  '--tx': `${p.tx}px`,
                  '--ty': `${p.ty}px`,
                  '--rot': p.rot,
                } as React.CSSProperties
              }
            />
          ))}
        </div>

        <div className="relative">
          <div
            className={`mx-auto mb-3 w-12 h-12 rounded-2xl flex items-center justify-center ${
              tier === 'legendary'
                ? 'bg-amber-400 text-slate-950'
                : tier === 'big'
                ? 'bg-emerald-500 text-slate-950'
                : 'bg-emerald-500/20 text-emerald-400'
            }`}
          >
            {tier === 'legendary' ? (
              <Sparkles className="w-6 h-6" />
            ) : (
              <Trophy className="w-6 h-6" />
            )}
          </div>

          <p className="text-[10px] font-black uppercase tracking-widest text-emerald-400">
            {tier === 'legendary'
              ? 'Legendary Cashout'
              : tier === 'big'
              ? 'Big Win!'
              : 'Cashed Out'}
          </p>

          <p className="text-3xl font-black mt-1 tabular-nums">
            KES {displayAmount.toLocaleString('en-US', { maximumFractionDigits: 0 })}
          </p>

          {multiplier ? (
            <p className="text-xs font-bold text-emerald-400 mt-1">
              @ {Number(multiplier).toFixed(2)}x
            </p>
          ) : null}

          <p className="text-[10px] text-slate-400 mt-3">
            Winnings added to your Game Wallet.
          </p>

          <button
            onClick={onClose}
            className="mt-4 w-full py-2.5 bg-emerald-500 text-slate-950 font-black rounded-xl text-xs"
          >
            Continue
          </button>
        </div>
      </div>
    </div>
  );
}