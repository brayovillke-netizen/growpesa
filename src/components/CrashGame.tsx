'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import {
  Rocket, PlusCircle, TrendingUp, AlertTriangle, Clock, Wallet, Volume2, VolumeX,
} from 'lucide-react';
import {
  isSoundMuted, setSoundMuted, unlockAudio,
  startCrashEngine, updateCrashEngine, stopCrashEngine,
  playCrashBoom, playCashout, playBetPlaced,
} from '@/lib/sound';
import { CashOutCelebration } from '@/components/CashOutCelebration';

interface CrashRound {
  id: string;
  roundNumber: number;
  status: 'WAITING' | 'RUNNING' | 'CRASHED';
  seedHash: string;
  startAt: string;
  timeRemainingMs?: number;
  startedAt?: string;
  elapsedMs?: number;
  durationMs?: number;
  liveMultiplier?: number;
  crashedAt?: string;
  crashPoint?: number;
  serverSeed?: string;
  verifyHash?: string;
  cooldownRemainingMs?: number;
}

interface CrashBet {
  id: string;
  betAmount: number;
  autoCashout: number | null;
  status: 'PLACED' | 'CASHED_OUT' | 'BUSTED';
  cashoutMultiplier?: number | null;
  payout: number;
}

interface HistoryItem {
  roundNumber: number;
  crashPoint: number;
  crashedAt: string;
}

interface CrashGameProps {
  userPhone: string;
  gamblingBalance: number;
  formatMoney: (amount: number) => string;
  onBalanceChange: () => void;
  onOpenTopup?: () => void;
  onMoveToSavings?: () => void;
}

const AUTO_PRESETS = [1.5, 2, 3, 5, 10];

export function CrashGame({
  userPhone,
  gamblingBalance,
  formatMoney,
  onBalanceChange,
  onOpenTopup,
  onMoveToSavings,
}: CrashGameProps) {
  const [round, setRound] = useState<CrashRound | null>(null);
  const [myBet, setMyBet] = useState<CrashBet | null>(null);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [serverOffset, setServerOffset] = useState(0);

  const [betInput, setBetInput] = useState('10');
  const [autoCashoutInput, setAutoCashoutInput] = useState('');
  const [placing, setPlacing] = useState(false);
  const [cashingOut, setCashingOut] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [liveMult, setLiveMult] = useState(1.0);
  const [justCrashed, setJustCrashed] = useState(false);
  const [muted, setMutedState] = useState(false);

  const [celebration, setCelebration] = useState<{
    multiplier: number;
    winAmount: number;
    betAmount: number;
  } | null>(null);

  const tickRef = useRef<number | null>(null);
  const pollRef = useRef<number | null>(null);
  const lastRoundRef = useRef<string | null>(null);
  const lastStatusRef = useRef<string | null>(null);
  const prevRoundStatusRef = useRef<string | null>(null);

  useEffect(() => {
    setMutedState(isSoundMuted());
  }, []);

  const toggleMute = () => {
    const next = !muted;
    setMutedState(next);
    setSoundMuted(next);
    if (!next) unlockAudio();
  };

  const friendlyError = (raw: string): string => {
    const msg = String(raw || '').toLowerCase();
    if (msg.includes('insufficient')) return 'Insufficient Game Wallet balance. Top up to play.';
    if (msg.includes('window closed')) return 'Betting window just closed — wait for the next round.';
    if (msg.includes('already placed')) return 'You already have a bet in this round.';
    if (msg.includes('too late') || msg.includes('crashed')) return 'Too late — the plane already flew away! ✈️';
    if (msg.includes('round not running')) return 'Round is not flying right now.';
    if (msg.includes('no bet')) return 'You have no active bet in this round.';
    if (msg.includes('failed to fetch') || msg.includes('network')) return 'Connection hiccup — check your internet and try again.';
    if (msg.includes('minimum')) return 'Minimum bet is KES 10.';
    if (msg.includes('server error') || msg.includes('500')) return 'Something went wrong on our side. Please try again.';
    return raw || 'Something went wrong. Please try again.';
  };

  const fetchState = useCallback(async () => {
    if (!userPhone) return;
    try {
      const res = await fetch(`/api/game/crash/state?phone=${encodeURIComponent(userPhone)}`, {
        cache: 'no-store',
      });
      if (!res.ok) return;
      const data = await res.json();
      if (!data.success) return;

      setServerOffset(Date.now() - data.serverNow);
      setRound(data.round);
      setMyBet(data.myBet);
      setHistory(data.history || []);

      if (data.round && data.round.id !== lastRoundRef.current) {
        lastRoundRef.current = data.round.id;
        setLiveMult(data.round.status === 'CRASHED' ? Number(data.round.crashPoint || 1) : 1.0);
        setJustCrashed(false);
        setError(null);
      }

      if (data.round && lastStatusRef.current === 'RUNNING' && data.round.status === 'CRASHED') {
        setJustCrashed(true);
        setLiveMult(Number(data.round.crashPoint || 1));
      }
      if (data.round) lastStatusRef.current = data.round.status;
    } catch {}
  }, [userPhone]);

  useEffect(() => {
    fetchState();
    pollRef.current = window.setInterval(fetchState, 1200);
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, [fetchState]);

  useEffect(() => {
    if (tickRef.current) {
      clearInterval(tickRef.current);
      tickRef.current = null;
    }
    if (!round || round.status !== 'RUNNING' || !round.startedAt) return;

    const startedMs = new Date(round.startedAt).getTime();

    tickRef.current = window.setInterval(() => {
      const elapsed = Date.now() - serverOffset - startedMs;
      const growth = Math.exp(0.065 * (elapsed / 1000));
      const mult = Math.floor(growth * 100) / 100;
      setLiveMult((prev) => Math.max(prev, mult));
    }, 80);

    return () => {
      if (tickRef.current) clearInterval(tickRef.current);
    };
  }, [round?.id, round?.status, round?.startedAt, serverOffset]);

  useEffect(() => {
    const prev = prevRoundStatusRef.current;
    const cur = round?.status || null;

    if (cur === 'RUNNING') {
      startCrashEngine();
    } else {
      stopCrashEngine();
    }

    if (prev === 'RUNNING' && cur === 'CRASHED') {
      playCrashBoom();
    }

    prevRoundStatusRef.current = cur;
  }, [round?.status, round?.id]);

  useEffect(() => {
    if (round?.status === 'RUNNING') {
      updateCrashEngine(liveMult);
    }
  }, [liveMult, round?.status]);

  useEffect(() => {
    return () => {
      stopCrashEngine();
    };
  }, []);

  useEffect(() => {
    if (!round || round.status !== 'RUNNING') return;
    if (!myBet || myBet.status !== 'PLACED' || !myBet.autoCashout) return;
    if (liveMult >= myBet.autoCashout && !cashingOut) {
      handleCashout(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveMult, myBet, round?.status]);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 3500);
    return () => clearTimeout(t);
  }, [notice]);

  const placeBet = async () => {
    setError(null);
    setNotice(null);
    unlockAudio();

    if (!round || round.status !== 'WAITING') {
      return setError('Betting window just closed — wait for the next round.');
    }

    const amt = parseFloat(betInput);
    if (isNaN(amt) || amt < 10) return setError('Minimum bet is KES 10.');
    if (amt > gamblingBalance) {
      return setError('Insufficient Game Wallet balance. Top up to play.');
    }

    const auto = parseFloat(autoCashoutInput);
    setPlacing(true);
    try {
      const res = await fetch('/api/game/crash/bet', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: userPhone,
          amount: amt,
          autoCashout: !isNaN(auto) && auto > 1 ? auto : null,
          roundId: round.id,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Bet failed');
      }
      playBetPlaced();
      setNotice(`Bet placed: ${formatMoney(amt)}${auto > 1 ? ` · Auto cashout at ${auto.toFixed(2)}x` : ''}`);
      onBalanceChange();
      fetchState();
    } catch (e: any) {
      setError(friendlyError(e.message));
    } finally {
      setPlacing(false);
    }
  };

  const handleCashout = async (isAuto = false) => {
    if (!round || round.status !== 'RUNNING' || !myBet || myBet.status !== 'PLACED' || cashingOut) return;
    const betAmountAtCashout = myBet.betAmount;
    setCashingOut(true);
    setError(null);
    try {
      const res = await fetch('/api/game/crash/cashout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: userPhone, roundId: round.id }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Cashout failed');
      }
      playCashout();
      setNotice(
        `${isAuto ? 'Auto ' : ''}Cashed out at ${Number(data.multiplier).toFixed(2)}x → +${formatMoney(data.payout)}`
      );
      setCelebration({
        multiplier: Number(data.multiplier),
        winAmount: Number(data.payout),
        betAmount: betAmountAtCashout,
      });
      onBalanceChange();
      fetchState();
    } catch (e: any) {
      setError(friendlyError(e.message));
    } finally {
      setCashingOut(false);
    }
  };

  const flightProgress = (() => {
    if (!round) return 0;
    if (round.status === 'CRASHED') return 1;
    if (round.status !== 'RUNNING') return 0;
    const m = Math.max(1, liveMult);
    const p = Math.log(m) / Math.log(10);
    return Math.min(1, Math.max(0, p));
  })();

  const planeLeftPct = 10 + flightProgress * 70;
  const planeBottomPct = 12 + flightProgress * 68;
  const planeRotate = -flightProgress * 24;

  const statusColors = {
    WAITING: 'from-slate-900 via-indigo-950 to-slate-950 border-indigo-700/40',
    RUNNING: 'from-slate-900 via-emerald-950 to-slate-950 border-emerald-600/50',
    CRASHED: 'from-slate-900 via-rose-950 to-black border-rose-700/60',
  } as const;

  const banner = (() => {
    if (!round) return null;
    if (round.status === 'WAITING') {
      const secs = Math.max(0, Math.ceil((round.timeRemainingMs || 0) / 1000));
      return (
        <div className="text-center space-y-1 z-20 relative">
          <p className="text-[10px] font-black uppercase tracking-widest text-indigo-300">
            Next round starts in
          </p>
          <p className="text-5xl font-black text-amber-400 drop-shadow-[0_0_14px_rgba(251,191,36,0.6)] tabular-nums">
            {secs}s
          </p>
          <p className="text-[10px] text-indigo-200/80">Place your bets now</p>
        </div>
      );
    }
    if (round.status === 'RUNNING') {
      return (
        <div className="text-center space-y-1 z-20 relative">
          <p className="text-[10px] font-black uppercase tracking-widest text-emerald-300">
            Flying
          </p>
          <p className="text-6xl font-black text-white drop-shadow-[0_0_18px_rgba(16,185,129,0.75)] tabular-nums">
            {liveMult.toFixed(2)}x
          </p>
        </div>
      );
    }
    return (
      <div className="text-center space-y-1 z-20 relative">
        <p className="text-[10px] font-black uppercase tracking-widest text-rose-300">
          Flew away at
        </p>
        <p className="text-6xl font-black text-rose-400 drop-shadow-[0_0_18px_rgba(244,63,94,0.7)] tabular-nums">
          {Number(round.crashPoint || liveMult).toFixed(2)}x
        </p>
        <p className="text-[10px] text-rose-200/70">
          Next round in {Math.max(0, Math.ceil((round.cooldownRemainingMs || 0) / 1000))}s
        </p>
      </div>
    );
  })();

  const betStatusBadge = () => {
    if (!myBet) return null;
    if (myBet.status === 'PLACED')
      return <span className="text-[10px] font-black text-amber-400">✈️ IN FLIGHT</span>;
    if (myBet.status === 'CASHED_OUT')
      return (
        <span className="text-[10px] font-black text-emerald-400">
          CASHED OUT {Number(myBet.cashoutMultiplier).toFixed(2)}x
        </span>
      );
    return <span className="text-[10px] font-black text-rose-400">BUSTED</span>;
  };

  const canAffordBet = parseFloat(betInput) <= gamblingBalance;

  return (
    <div className="space-y-3">
      {/* AVIATOR FLIGHT PANEL */}
      <div
        className={`rounded-2xl bg-gradient-to-br ${statusColors[round?.status || 'WAITING']} border p-0 shadow-xl text-white overflow-hidden`}
      >
        <div className="flex items-center justify-between px-4 pt-3 pb-2 z-20 relative">
          <div className="flex items-center gap-2">
            <Rocket className="w-4 h-4 text-rose-300" />
            <span className="text-[11px] font-black uppercase tracking-widest text-rose-200">
              Crash · Aviator
            </span>
          </div>
          <div className="flex items-center gap-2">
            {round && (
              <span className="text-[10px] font-bold text-white/60">
                Round #{round.roundNumber}
              </span>
            )}
            <button
              type="button"
              onClick={toggleMute}
              className="p-1.5 rounded-lg bg-black/30 border border-white/15 text-white/80 hover:text-white"
              title={muted ? 'Unmute sounds' : 'Mute sounds'}
            >
              {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>

        <div className="relative h-56 w-full overflow-hidden">
          <div className="absolute inset-0 opacity-40 pointer-events-none">
            {Array.from({ length: 28 }).map((_, i) => (
              <span
                key={i}
                className="absolute bg-white rounded-full"
                style={{
                  width: `${Math.random() * 2 + 1}px`,
                  height: `${Math.random() * 2 + 1}px`,
                  left: `${(i * 37) % 100}%`,
                  top: `${(i * 53) % 100}%`,
                  opacity: 0.3 + ((i * 17) % 50) / 100,
                }}
              />
            ))}
          </div>

          <div
            className="absolute inset-0 pointer-events-none"
            style={{
              backgroundImage:
                'linear-gradient(rgba(255,255,255,0.06) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.06) 1px, transparent 1px)',
              backgroundSize: '38px 38px',
              maskImage: 'radial-gradient(ellipse at 30% 80%, black 10%, transparent 75%)',
              WebkitMaskImage: 'radial-gradient(ellipse at 30% 80%, black 10%, transparent 75%)',
            }}
          />

          <svg
            className="absolute inset-0 w-full h-full pointer-events-none"
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
          >
            <defs>
              <linearGradient id="trailGrad" x1="0" y1="1" x2="1" y2="0">
                <stop offset="0%" stopColor="#f43f5e" stopOpacity="0.9" />
                <stop offset="100%" stopColor="#fb923c" stopOpacity="0.15" />
              </linearGradient>
            </defs>
            {round && round.status !== 'WAITING' && (
              <>
                <path
                  d={`M 5 88 Q ${5 + flightProgress * 40} ${88 - flightProgress * 25}, ${
                    planeLeftPct
                  } ${100 - planeBottomPct}`}
                  fill="none"
                  stroke="url(#trailGrad)"
                  strokeWidth="0.9"
                  strokeDasharray="2 1.5"
                  vectorEffect="non-scaling-stroke"
                  strokeLinecap="round"
                />
                <path
                  d={`M 5 88 Q ${5 + flightProgress * 40} ${88 - flightProgress * 25}, ${
                    planeLeftPct
                  } ${100 - planeBottomPct} L ${planeLeftPct} 100 L 5 100 Z`}
                  fill="rgba(244,63,94,0.10)"
                />
              </>
            )}
          </svg>

          {round && round.status !== 'WAITING' && (
            <div
              className="absolute z-30 transition-all duration-150 ease-linear"
              style={{
                left: `${planeLeftPct}%`,
                bottom: `${planeBottomPct}%`,
                transform: `translate(-50%, 50%) rotate(${planeRotate}deg)`,
              }}
            >
              <div
                className={`relative ${
                  round.status === 'CRASHED' && justCrashed ? 'animate-pulse' : ''
                }`}
              >
                <div
                  className={`absolute inset-0 rounded-full blur-xl ${
                    round.status === 'CRASHED' ? 'bg-rose-500/60' : 'bg-orange-400/50'
                  }`}
                />
                <svg
                  viewBox="0 0 64 48"
                  className={`w-14 h-11 drop-shadow-[0_4px_10px_rgba(0,0,0,0.6)] ${
                    round.status === 'CRASHED' ? 'opacity-90' : ''
                  }`}
                >
                  <path
                    d="M4 26 L44 14 L58 8 L52 18 L58 24 L44 24 L22 36 L16 34 L22 26 Z"
                    fill={round.status === 'CRASHED' ? '#fca5a5' : '#ffffff'}
                    stroke={round.status === 'CRASHED' ? '#f43f5e' : '#f97316'}
                    strokeWidth="1.5"
                    strokeLinejoin="round"
                  />
                  <path d="M20 26 L30 22 L28 30 L20 30 Z" fill="#f43f5e" opacity="0.9" />
                  <circle cx="46" cy="17" r="2" fill="#38bdf8" opacity="0.9" />
                  <path d="M10 24 L6 16 L14 20 Z" fill="#f43f5e" opacity="0.85" />
                </svg>
              </div>
            </div>
          )}

          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            {banner}
          </div>

          {round?.status === 'CRASHED' && justCrashed && (
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
              <div className="w-24 h-24 rounded-full border-4 border-rose-500/50 animate-ping" />
            </div>
          )}

          <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/70 to-transparent pointer-events-none" />
        </div>

        {round?.status === 'CRASHED' && round.serverSeed && (
          <div className="px-4 py-2 bg-black/50 border-t border-white/10 flex items-center justify-between text-[9px] text-white/50">
            <span className="font-mono truncate max-w-[65%]">
              Seed: {round.serverSeed.slice(0, 20)}…
            </span>
            <span className="font-mono truncate max-w-[32%] text-emerald-400/80">
              ✓ verifiable
            </span>
          </div>
        )}

        {myBet && (
          <div className="px-4 py-3 bg-black/45 border-t border-white/10 flex justify-between items-center">
            <div>
              <p className="text-[9px] font-black uppercase text-white/50">My Bet</p>
              <p className="font-black text-sm">{formatMoney(myBet.betAmount)}</p>
            </div>
            <div className="text-right space-y-0.5">
              {betStatusBadge()}
              {myBet.status === 'CASHED_OUT' && (
                <p className="text-[10px] text-emerald-300 font-bold">
                  +{formatMoney(myBet.payout)}
                </p>
              )}
            </div>
          </div>
        )}
      </div>

      {error && (
        <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-500 text-xs font-bold flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span className="flex-1">{error}</span>
          <button onClick={() => setError(null)} className="text-rose-400 text-xs">
            ✕
          </button>
        </div>
      )}

      {notice && (
        <div className="p-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-500 text-xs font-bold flex items-start gap-2">
          <span className="flex-1">{notice}</span>
        </div>
      )}

      {round?.status === 'WAITING' && !myBet && (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3">
          <div className="flex justify-between items-center">
            <p className="text-xs font-black uppercase text-slate-500">Place Bet</p>
            <span
              className={`text-[10px] font-bold ${
                canAffordBet ? 'text-rose-500' : 'text-amber-500'
              }`}
            >
              Wallet: {formatMoney(gamblingBalance)}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[10px] font-bold uppercase text-slate-500 block mb-1">
                Bet (KES)
              </label>
              <input
                type="number"
                value={betInput}
                onChange={(e) => setBetInput(e.target.value)}
                min={10}
                className="w-full bg-slate-100 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-sm font-black"
              />
            </div>
            <div>
              <label className="text-[10px] font-bold uppercase text-slate-500 block mb-1">
                Auto Cashout (optional)
              </label>
              <input
                type="number"
                step="0.01"
                value={autoCashoutInput}
                onChange={(e) => setAutoCashoutInput(e.target.value)}
                placeholder="e.g. 2.00"
                className="w-full bg-slate-100 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-sm font-black"
              />
            </div>
          </div>

          {/* Auto cashout preset chips */}
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-[9px] font-black uppercase text-slate-400 mr-1">Quick auto:</span>
            {AUTO_PRESETS.map((p) => {
              const active = parseFloat(autoCashoutInput) === p;
              return (
                <button
                  key={p}
                  type="button"
                  onClick={() => setAutoCashoutInput(p.toString())}
                  className={`px-2.5 py-1 rounded-lg text-[10px] font-black border transition ${
                    active
                      ? 'bg-rose-600 text-white border-rose-500 shadow'
                      : 'bg-slate-100 dark:bg-slate-950 border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-rose-400'
                  }`}
                >
                  {p}x
                </button>
              );
            })}
          </div>

          {!canAffordBet ? (
            <button
              onClick={() => onOpenTopup?.()}
              className="w-full py-3 bg-amber-500 text-slate-950 font-black rounded-xl text-sm flex items-center justify-center gap-2"
            >
              <Wallet className="w-4 h-4" /> Top Up Wallet
            </button>
          ) : (
            <button
              onClick={placeBet}
              disabled={placing}
              className="w-full py-3 bg-gradient-to-r from-rose-600 to-orange-600 text-white font-black rounded-xl text-sm disabled:opacity-50 flex items-center justify-center gap-2 shadow-md"
            >
              <PlusCircle className="w-4 h-4" />
              {placing ? 'Placing bet...' : `Place Bet (KES ${parseFloat(betInput) || 0})`}
            </button>
          )}
        </div>
      )}

      {round?.status === 'RUNNING' && myBet?.status === 'PLACED' && (
        <button
          onClick={() => handleCashout(false)}
          disabled={cashingOut}
          className="w-full py-4 bg-gradient-to-r from-emerald-500 to-teal-500 text-white font-black rounded-2xl text-base shadow-lg disabled:opacity-50 flex items-center justify-center gap-2 animate-pulse"
        >
          <TrendingUp className="w-5 h-5" />
          {cashingOut
            ? 'Cashing out...'
            : `CASH OUT ${formatMoney(myBet.betAmount * liveMult)} (${liveMult.toFixed(2)}x)`}
        </button>
      )}

      {round?.status === 'WAITING' && myBet && (
        <div className="p-3 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-500 text-xs font-bold text-center flex items-center justify-center gap-2">
          <Clock className="w-4 h-4" />
          Bet placed — waiting for takeoff… ✈️
        </div>
      )}

      {history.length > 0 && (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-2">
          <p className="text-xs font-black uppercase text-slate-500">Recent Crash Points</p>
          <div className="flex flex-wrap gap-1.5">
            {history.map((h) => (
              <span
                key={h.roundNumber}
                className={`px-2 py-1 rounded-lg text-[10px] font-black ${
                  h.crashPoint >= 2
                    ? 'bg-emerald-500/15 text-emerald-500'
                    : h.crashPoint >= 1.5
                    ? 'bg-amber-500/15 text-amber-500'
                    : 'bg-rose-500/15 text-rose-500'
                }`}
              >
                {h.crashPoint.toFixed(2)}x
              </span>
            ))}
          </div>
        </div>
      )}

      {/* CASH OUT CELEBRATION */}
      <CashOutCelebration
        show={!!celebration}
        game="crash"
        betAmount={celebration?.betAmount || 0}
        multiplier={celebration?.multiplier || 0}
        winAmount={celebration?.winAmount || 0}
        walletBalance={gamblingBalance}
        formatMoney={formatMoney}
        onClose={() => setCelebration(null)}
        onPlayAgain={() => setCelebration(null)}
        onMoveToSavings={
          onMoveToSavings
            ? () => {
                setCelebration(null);
                onMoveToSavings();
              }
            : undefined
        }
      />
    </div>
  );
}