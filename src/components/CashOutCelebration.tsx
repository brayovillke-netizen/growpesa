'use client';

import { useEffect, useState } from 'react';
import { X, ArrowRight, Sparkles } from 'lucide-react';

interface CashOutCelebrationProps {
  show: boolean;
  game: 'crash' | 'mines';
  betAmount: number;
  multiplier: number;
  winAmount: number;
  walletBalance: number;
  formatMoney: (n: number) => string;
  onClose: () => void;
  onPlayAgain: () => void;
  onMoveToSavings?: () => void;
}

export function CashOutCelebration({
  show,
  game,
  betAmount,
  multiplier,
  winAmount,
  walletBalance,
  formatMoney,
  onClose,
  onPlayAgain,
  onMoveToSavings,
}: CashOutCelebrationProps) {
  const [displayAmount, setDisplayAmount] = useState(0);
  const [confetti, setConfetti] = useState<
    { id: number; left: number; delay: number; duration: number; emoji: string; size: number }[]
  >([]);

  const tier: 'normal' | 'big' | 'legendary' =
    multiplier >= 10 ? 'legendary' : multiplier >= 3 ? 'big' : 'normal';

  const tierEmoji = tier === 'legendary' ? '🏆' : tier === 'big' ? '🔥' : '🎉';
  const tierText =
    tier === 'legendary' ? 'LEGENDARY WIN!' : tier === 'big' ? 'HOT STREAK!' : 'YOU WON!';

  useEffect(() => {
    if (!show) return;

    // Count-up animation for win amount
    setDisplayAmount(0);
    const start = Date.now();
    const duration = 900;
    const timer = setInterval(() => {
      const elapsed = Date.now() - start;
      const progress = Math.min(1, elapsed / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplayAmount(Math.round(winAmount * eased));
      if (progress >= 1) clearInterval(timer);
    }, 16);

    // Confetti particles — capped at 28 (GPU-safe on mobile)
    const count = tier === 'legendary' ? 28 : tier === 'big' ? 22 : 14;
    const emojis = ['🎉', '💰', '✨', '💎', '🏆', '🔥', '🪙'];
    const particles = Array.from({ length: count }, (_, i) => ({
      id: i,
      left: Math.random() * 100,
      delay: Math.random() * 0.6,
      duration: 2.2 + Math.random() * 2.2,
      emoji: emojis[Math.floor(Math.random() * emojis.length)],
      size: 16 + Math.random() * 22,
    }));
    setConfetti(particles);

    // Haptic vibration (mobile only)
    if (typeof navigator !== 'undefined' && navigator.vibrate) {
      try {
        navigator.vibrate(
          tier === 'legendary'
            ? [100, 50, 100, 50, 200]
            : tier === 'big'
            ? [80, 40, 120]
            : [60, 30, 80]
        );
      } catch {}
    }

    return () => clearInterval(timer);
  }, [show, winAmount, tier]);

  if (!show) return null;

  const gradientBg =
    tier === 'legendary'
      ? 'from-amber-500 via-yellow-500 to-orange-500'
      : tier === 'big'
      ? 'from-rose-600 via-orange-500 to-amber-500'
      : 'from-emerald-600 via-teal-600 to-emerald-700';

  const gameLabel = game === 'crash' ? 'CRASH CASHOUT' : 'MINES CASHOUT';

  return (
    <div
      className="fixed inset-0 z-[200] bg-black/90 flex items-center justify-center p-4"
      onClick={onClose}
    >
      {/* Confetti layer — transform-only animation, no blur/filter */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        {confetti.map((c) => (
          <span
            key={c.id}
            className="absolute animate-casino-fall select-none"
            style={{
              left: `${c.left}%`,
              fontSize: `${c.size}px`,
              animationDelay: `${c.delay}s`,
              animationDuration: `${c.duration}s`,
              top: 0,
              lineHeight: 1,
            }}
          >
            {c.emoji}
          </span>
        ))}
      </div>

      {/* Card */}
      <div
        className={`relative w-full max-w-sm rounded-3xl bg-gradient-to-br ${gradientBg} p-6 text-center shadow-2xl border border-white/20 animate-celebration`}
        onClick={(e) => e.stopPropagation()}
      >
        <button
          onClick={onClose}
          className="absolute top-3 right-3 p-1.5 bg-black/25 rounded-full text-white"
          aria-label="Close"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Tier badge — static, no bounce on large emoji */}
        <div className="text-6xl mb-2 leading-none">{tierEmoji}</div>
        <p className="text-[11px] font-black uppercase tracking-widest text-white/85 mb-1">
          {tierText}
        </p>

        {/* Multiplier — no drop-shadow filter */}
        <h2 className="text-5xl font-black text-white tracking-tight leading-none">
          {multiplier.toFixed(2)}x
        </h2>

        {/* Win amount — no drop-shadow filter */}
        <div className="mt-5 bg-black/25 rounded-2xl p-4 border border-white/10">
          <p className="text-[10px] font-bold uppercase tracking-wider text-white/70">
            {gameLabel}
          </p>
          <p className="text-4xl font-black text-white mt-1 tabular-nums">
            +{formatMoney(displayAmount)}
          </p>
          <p className="text-[11px] font-bold text-white/75 mt-1">
            From KES {betAmount} bet
          </p>
        </div>

        {tier !== 'normal' && (
          <div className="mt-3 inline-block px-3 py-1 bg-white/25 rounded-full">
            <p className="text-[10px] font-black text-white uppercase tracking-wider">
              {tier === 'legendary' ? '🌟 Insane play!' : '⚡ Keep the streak going!'}
            </p>
          </div>
        )}

        {/* Wallet */}
        <div className="mt-4 flex justify-between items-center text-xs font-bold text-white/95 px-1">
          <span>Game Wallet</span>
          <span>{formatMoney(walletBalance)}</span>
        </div>

        {/* Cross-sell CTA to Vault */}
        {onMoveToSavings && (
          <div className="mt-4 bg-white/15 border border-white/25 rounded-2xl p-3">
            <p className="text-[10px] font-bold text-white/90 leading-tight mb-2 flex items-center justify-center gap-1">
              <Sparkles className="w-3 h-3" />
              Move winnings to your Vault — earn up to 20% APY
            </p>
            <button
              onClick={onMoveToSavings}
              className="w-full py-2 bg-white text-emerald-700 font-black rounded-xl text-xs flex items-center justify-center gap-1 shadow"
            >
              Move to Vault <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Play Again */}
        <button
          onClick={onPlayAgain}
          className="mt-3 w-full py-3 bg-black/35 text-white font-black rounded-xl text-sm"
        >
          Play Again 🔥
        </button>
      </div>
    </div>
  );
}