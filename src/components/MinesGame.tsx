'use client';

import { useState, useEffect, useCallback } from 'react';
import {
  MINES_GRID_SIZE,
  MINES_ALLOWED_COUNTS,
  MINES_MIN_BET,
  calculateMinesMultiplier,
} from '@/lib/game/minesMath';
import { Bomb, Gem, RotateCcw, HandCoins, Trophy, AlertTriangle, Grid3x3, Sparkles } from 'lucide-react';
import { unlockAudio, playBetPlaced, playMinesGem, playMinesBomb, playCashout } from '@/lib/sound';
import { CashOutCelebration } from '@/components/CashOutCelebration';

interface ActiveMinesGame {
  id: string;
  betAmount: number;
  minesCount: number;
  revealedPositions: number[];
  multiplier: number;
  status: 'ACTIVE' | 'CASHED_OUT' | 'BUSTED';
}

interface MinesGameProps {
  userPhone: string;
  gamblingBalance: number;
  formatMoney: (amount: number) => string;
  onBalanceChange: () => void;
  onMoveToSavings?: () => void;
}

const MINE_OPTIONS = [
  { count: 1, label: '1 Mine', tag: 'Easy' },
  { count: 3, label: '3 Mines', tag: 'Medium' },
  { count: 5, label: '5 Mines', tag: 'Hard' },
  { count: 10, label: '10 Mines', tag: 'Extreme' },
];

export function MinesGame({
  userPhone,
  gamblingBalance,
  formatMoney,
  onBalanceChange,
  onMoveToSavings,
}: MinesGameProps) {
  const [betInput, setBetInput] = useState('50');
  const [minesCount, setMinesCount] = useState<number>(3);
  const [game, setGame] = useState<ActiveMinesGame | null>(null);
  const [minePositions, setMinePositions] = useState<number[]>([]);
  const [endingResult, setEndingResult] = useState<{
    status: 'CASHED_OUT' | 'BUSTED';
    payout: number;
    multiplier: number;
    hitPosition?: number;
  } | null>(null);
  const [loading, setLoading] = useState(false);
  const [starting, setStarting] = useState(false);
  const [cashingOut, setCashingOut] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [celebration, setCelebration] = useState<{
    multiplier: number;
    winAmount: number;
    betAmount: number;
  } | null>(null);

  const fetchActiveGame = useCallback(async () => {
    if (!userPhone) return;
    try {
      const res = await fetch(`/api/game/mines/active?phone=${encodeURIComponent(userPhone)}`);
      const data = await res.json();
      if (data.success && data.game) {
        setGame(data.game);
        setEndingResult(null);
        setMinePositions([]);
      }
    } catch {}
  }, [userPhone]);

  useEffect(() => {
    fetchActiveGame();
  }, [fetchActiveGame]);

  const betNum = parseFloat(betInput) || 0;
  const maxSafeReveals = MINES_GRID_SIZE - minesCount;

  const startGame = async () => {
    setError(null);
    if (betNum < MINES_MIN_BET) {
      return setError(`Minimum bet is KES ${MINES_MIN_BET}`);
    }
    if (betNum > gamblingBalance) {
      return setError('Insufficient game wallet balance. Top up first.');
    }

    setStarting(true);
    try {
      const res = await fetch('/api/game/mines/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: userPhone,
          betAmount: betNum,
          minesCount,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to start game');
      }
      unlockAudio();
      playBetPlaced();
      setGame(data.game);
      setMinePositions([]);
      setEndingResult(null);
      onBalanceChange();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setStarting(false);
    }
  };

  const revealTile = async (pos: number) => {
    if (!game || game.status !== 'ACTIVE' || loading) return;
    if (game.revealedPositions.includes(pos)) return;

    setError(null);
    setLoading(true);
    try {
      const res = await fetch('/api/game/mines/reveal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          gameId: game.id,
          phone: userPhone,
          position: pos,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Reveal failed');
      }

      if (data.busted) {
        playMinesBomb();
        setGame({
          ...game,
          revealedPositions: data.revealedPositions,
          status: 'BUSTED',
          multiplier: 0,
        });
        setMinePositions(data.minePositions || []);
        setEndingResult({
          status: 'BUSTED',
          payout: 0,
          multiplier: 0,
          hitPosition: data.hitPosition,
        });
        onBalanceChange();
        return;
      }

      if (data.autoCashedOut) {
        playCashout();
        setGame({
          ...game,
          revealedPositions: data.revealedPositions,
          status: 'CASHED_OUT',
          multiplier: data.multiplier,
        });
        setMinePositions(data.minePositions || []);
        setEndingResult({
          status: 'CASHED_OUT',
          payout: data.payout,
          multiplier: data.multiplier,
        });
        setCelebration({
          multiplier: Number(data.multiplier),
          winAmount: Number(data.payout),
          betAmount: game.betAmount,
        });
        onBalanceChange();
        return;
      }

      playMinesGem();
      setGame({
        ...game,
        revealedPositions: data.revealedPositions,
        multiplier: data.multiplier,
      });
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  const cashOut = async () => {
    if (!game || game.status !== 'ACTIVE') return;
    if (game.revealedPositions.length < 1) {
      return setError('Reveal at least 1 safe tile first');
    }

    setError(null);
    setCashingOut(true);
    try {
      const res = await fetch('/api/game/mines/cashout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          gameId: game.id,
          phone: userPhone,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Cashout failed');
      }

      playCashout();
      setGame({
        ...game,
        revealedPositions: data.revealedPositions,
        status: 'CASHED_OUT',
        multiplier: data.multiplier,
      });
      setMinePositions(data.minePositions || []);
      setEndingResult({
        status: 'CASHED_OUT',
        payout: data.payout,
        multiplier: data.multiplier,
      });
      setCelebration({
        multiplier: Number(data.multiplier),
        winAmount: Number(data.payout),
        betAmount: game.betAmount,
      });
      onBalanceChange();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setCashingOut(false);
    }
  };

  const resetView = () => {
    setGame(null);
    setMinePositions([]);
    setEndingResult(null);
    setError(null);
  };

  const isEnded = game?.status === 'BUSTED' || game?.status === 'CASHED_OUT';

  const currentRevealed = game?.revealedPositions.length || 0;
  const potentialPayout =
    game && game.status === 'ACTIVE'
      ? Math.round(game.betAmount * calculateMinesMultiplier(currentRevealed, game.minesCount) * 100) / 100
      : 0;

  return (
    <div className="space-y-3">
      {/* BET SETUP (when no active game) */}
      {!game && (
        <>
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3">
            <div className="flex justify-between items-center">
              <p className="text-xs font-black uppercase text-slate-500">Play Mines</p>
              <span className="text-[10px] font-bold text-rose-500">
                Wallet: {formatMoney(gamblingBalance)}
              </span>
            </div>

            <div>
              <label className="text-[10px] font-bold uppercase text-slate-500 block mb-1">
                Mines ({minesCount})
              </label>
              <div className="grid grid-cols-4 gap-1.5">
                {MINE_OPTIONS.map((opt) => (
                  <button
                    key={opt.count}
                    onClick={() => setMinesCount(opt.count)}
                    className={`py-2 rounded-xl text-[10px] font-black border transition ${
                      minesCount === opt.count
                        ? 'bg-rose-600 text-white border-rose-500'
                        : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <div>{opt.label}</div>
                    <div className="text-[8px] opacity-75">{opt.tag}</div>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="text-[10px] font-bold uppercase text-slate-500 block mb-1">
                Bet Amount (KES)
              </label>
              <input
                type="number"
                value={betInput}
                onChange={(e) => setBetInput(e.target.value)}
                min={MINES_MIN_BET}
                placeholder={`Min ${MINES_MIN_BET}`}
                className="w-full bg-slate-100 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-4 py-2.5 text-sm font-black"
              />
            </div>

            <button
              onClick={startGame}
              disabled={starting}
              className="w-full py-3 bg-gradient-to-r from-rose-600 to-orange-600 text-white font-black rounded-xl text-sm disabled:opacity-50"
            >
              {starting ? 'Starting...' : `Start Mines (KES ${betNum || 0})`}
            </button>
          </div>

          {/* BOARD PREVIEW — visible BEFORE starting */}
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3">
            <div className="flex justify-between items-center">
              <p className="text-xs font-black uppercase text-slate-500 flex items-center gap-1.5">
                <Grid3x3 className="w-3.5 h-3.5" /> Board Preview
              </p>
              <span className="text-[10px] font-bold text-slate-400">
                5 × 5 · {minesCount} mines
              </span>
            </div>

            <div className="grid grid-cols-5 gap-1.5 opacity-70">
              {Array.from({ length: MINES_GRID_SIZE }, (_, i) => (
                <div
                  key={i}
                  className="aspect-square rounded-xl flex items-center justify-center bg-slate-100 dark:bg-slate-950 border border-dashed border-slate-300 dark:border-slate-700 text-slate-400 dark:text-slate-600 text-xs font-black"
                >
                  ?
                </div>
              ))}
            </div>

            <p className="text-[10px] text-center text-slate-400 font-bold">
              Tap <span className="text-rose-500">Start Mines</span> to unlock the board and reveal tiles
            </p>
          </div>

          {/* MULTIPLIER LADDER */}
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-2.5">
            <div className="flex justify-between items-center">
              <p className="text-xs font-black uppercase text-slate-500 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" /> Multiplier Ladder
              </p>
              <span className="text-[10px] font-bold text-emerald-500">
                {minesCount} mine{minesCount > 1 ? 's' : ''} mode
              </span>
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              {[1, 2, 3, 5, 8, 10, 12, 15]
                .filter((n) => n <= maxSafeReveals)
                .slice(0, 6)
                .map((n) => (
                  <div
                    key={n}
                    className="p-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-center"
                  >
                    <p className="text-[9px] font-bold text-slate-500">
                      {n} gem{n > 1 ? 's' : ''}
                    </p>
                    <p className="text-xs font-black text-emerald-500">
                      {calculateMinesMultiplier(n, minesCount).toFixed(2)}x
                    </p>
                  </div>
                ))}
            </div>

            <p className="text-[9px] text-center text-slate-400 font-bold">
              More gems = bigger multiplier · hit a mine and lose everything
            </p>
          </div>
        </>
      )}

      {error && (
        <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-500 text-xs font-bold flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* ACTIVE / ENDED GAME BOARD */}
      {game && (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3">
          <div className="flex justify-between items-center">
            <div>
              <p className="text-[10px] font-bold uppercase text-slate-500">
                Bet: {formatMoney(game.betAmount)} · {game.minesCount} Mines
              </p>
              <p className="text-lg font-black">
                {game.status === 'ACTIVE' ? (
                  <>
                    <span className="text-emerald-500">
                      {calculateMinesMultiplier(currentRevealed, game.minesCount).toFixed(2)}x
                    </span>{' '}
                    <span className="text-[10px] font-bold text-slate-400">
                      ({currentRevealed}/{maxSafeReveals} safe)
                    </span>
                  </>
                ) : game.status === 'BUSTED' ? (
                  <span className="text-rose-500">BUSTED 💥</span>
                ) : (
                  <span className="text-emerald-500">
                    CASHED OUT {game.multiplier.toFixed(2)}x
                  </span>
                )}
              </p>
            </div>
            {isEnded && (
              <button
                onClick={resetView}
                className="px-3 py-2 bg-slate-100 dark:bg-slate-800 rounded-xl text-xs font-bold flex items-center gap-1"
              >
                <RotateCcw className="w-3.5 h-3.5" /> New Game
              </button>
            )}
          </div>

          <div className="grid grid-cols-5 gap-1.5">
            {Array.from({ length: MINES_GRID_SIZE }, (_, i) => {
              const isRevealed = game.revealedPositions.includes(i);
              const isMine = minePositions.includes(i);
              const hitPosition =
                endingResult?.status === 'BUSTED' ? endingResult.hitPosition : -1;
              const isHitTile = isRevealed && i === hitPosition;

              let cls =
                'aspect-square rounded-xl flex items-center justify-center font-black text-lg transition border ';
              if (isHitTile) {
                cls += 'bg-rose-600 text-white border-rose-400 scale-105';
              } else if (isRevealed && isMine) {
                cls += 'bg-rose-500/40 text-rose-200 border-rose-500/40';
              } else if (isRevealed) {
                cls +=
                  'bg-emerald-500 text-slate-950 border-emerald-400 shadow-[0_0_12px_rgba(16,185,129,0.45)]';
              } else if (isEnded && isMine) {
                cls += 'bg-rose-900/30 text-rose-500/70 border-rose-800/40';
              } else {
                cls +=
                  'bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 border-slate-300 dark:border-slate-700 cursor-pointer';
              }

              return (
                <button
                  key={i}
                  onClick={() => revealTile(i)}
                  disabled={game.status !== 'ACTIVE' || isRevealed || loading}
                  className={cls}
                >
                  {isHitTile ? (
                    <Bomb className="w-5 h-5" />
                  ) : isRevealed && isMine ? (
                    <Bomb className="w-4 h-4" />
                  ) : isRevealed ? (
                    <Gem className="w-5 h-5" />
                  ) : isEnded && isMine ? (
                    <Bomb className="w-4 h-4" />
                  ) : (
                    <span className="text-[10px] opacity-40">✦</span>
                  )}
                </button>
              );
            })}
          </div>

          {game.status === 'ACTIVE' && (
            <button
              onClick={cashOut}
              disabled={currentRevealed < 1 || cashingOut || loading}
              className="w-full py-3 bg-emerald-500 text-slate-950 font-black rounded-xl text-sm flex items-center justify-center gap-2 disabled:opacity-40"
            >
              <HandCoins className="w-4 h-4" />
              {cashingOut
                ? 'Cashing out...'
                : currentRevealed < 1
                ? 'Reveal 1 safe tile to cash out'
                : `Cash Out ${formatMoney(potentialPayout)}`}
            </button>
          )}

          {endingResult && (
            <div
              className={`p-3 rounded-xl text-center text-xs font-black ${
                endingResult.status === 'CASHED_OUT'
                  ? 'bg-emerald-500/15 text-emerald-500 border border-emerald-500/30'
                  : 'bg-rose-500/15 text-rose-500 border border-rose-500/30'
              }`}
            >
              {endingResult.status === 'CASHED_OUT' ? (
                <span className="flex items-center justify-center gap-1.5">
                  <Trophy className="w-4 h-4" /> Won {formatMoney(endingResult.payout)} (x
                  {endingResult.multiplier.toFixed(2)})
                </span>
              ) : (
                <span>Hit a mine. Better luck next round!</span>
              )}
            </div>
          )}
        </div>
      )}

      {/* CASH OUT CELEBRATION */}
      <CashOutCelebration
        show={!!celebration}
        game="mines"
        betAmount={celebration?.betAmount || 0}
        multiplier={celebration?.multiplier || 0}
        winAmount={celebration?.winAmount || 0}
        walletBalance={gamblingBalance}
        formatMoney={formatMoney}
        onClose={() => setCelebration(null)}
        onPlayAgain={() => {
          setCelebration(null);
          resetView();
        }}
        onMoveToSavings={
          onMoveToSavings
            ? () => {
                setCelebration(null);
                resetView();
                onMoveToSavings();
              }
            : undefined
        }
      />
    </div>
  );
}