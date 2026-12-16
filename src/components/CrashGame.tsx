'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import {
  Rocket, PlusCircle, TrendingUp, AlertTriangle, Clock, Wallet,
  Volume2, VolumeX, Pencil, X,
} from 'lucide-react';
import {
  isSoundMuted,
  setSoundMuted,
  unlockAudio,
  startCrashEngine,
  updateCrashEngine,
  stopCrashEngine,
  playCrashBoom,
  playCashout,
  playBetPlaced,
} from '@/lib/sound';
import { CashoutCelebration } from '@/components/CashoutCelebration';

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

interface RoundCashout {
  id: string;
  playerName: string;
  payout: number;
  multiplier: number;
  isMe: boolean;
  endedAt?: string;
}

interface CrashGameProps {
  userPhone: string;
  gamblingBalance: number;
  formatMoney: (amount: number) => string;
  onBalanceChange: () => void;
  onOpenTopup?: () => void;
}

// Deterministic starfield — no Math.random() in render
const CRASH_STARS = [
  { l: 8, t: 18, s: 1.5, o: 0.35 },
  { l: 22, t: 42, s: 1.0, o: 0.3 },
  { l: 37, t: 12, s: 1.2, o: 0.4 },
  { l: 54, t: 28, s: 1.0, o: 0.25 },
  { l: 71, t: 15, s: 1.6, o: 0.35 },
  { l: 86, t: 44, s: 1.0, o: 0.3 },
  { l: 15, t: 72, s: 1.0, o: 0.25 },
  { l: 48, t: 66, s: 1.2, o: 0.3 },
  { l: 79, t: 70, s: 1.0, o: 0.25 },
];

const AUTO_PRESETS = [1.5, 2, 3, 5, 10];

export function CrashGame({
  userPhone,
  gamblingBalance,
  formatMoney,
  onBalanceChange,
  onOpenTopup,
}: CrashGameProps) {
  const [round, setRound] = useState<CrashRound | null>(null);
  const [myBet, setMyBet] = useState<CrashBet | null>(null);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [roundCashouts, setRoundCashouts] = useState<RoundCashout[]>([]);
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

  const [showBetModal, setShowBetModal] = useState(false);
  const [keyboardOpen, setKeyboardOpen] = useState(false);

  const [celebration, setCelebration] = useState<{
    id: string;
    playerName: string;
    payout: number;
    multiplier: number;
    isMe: boolean;
  } | null>(null);

  const tickRef = useRef<number | null>(null);
  const pollRef = useRef<number | null>(null);
  const lastRoundRef = useRef<string | null>(null);
  const lastStatusRef = useRef<string | null>(null);
  const prevStatusRef = useRef<string | null>(null);
  const seenCashoutsRef = useRef<Set<string>>(new Set());
  const roundInitRef = useRef<string | null>(null);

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

      const cashouts: RoundCashout[] = Array.isArray(data.roundCashouts)
        ? data.roundCashouts
        : [];
      setRoundCashouts(cashouts);

      const currentRoundId: string | null = data.round?.id || null;
      if (currentRoundId !== roundInitRef.current) {
        roundInitRef.current = currentRoundId;
        seenCashoutsRef.current = new Set(cashouts.map((c) => String(c.id)));
      } else {
        for (const c of cashouts) {
          const cid = String(c.id);
          if (!seenCashoutsRef.current.has(cid)) {
            seenCashoutsRef.current.add(cid);
            setCelebration({
              id: cid,
              playerName: c.isMe ? 'You' : c.playerName || 'Player',
              payout: Number(c.payout) || 0,
              multiplier: Number(c.multiplier) || 1,
              isMe: !!c.isMe,
            });
            playCashout();
          }
        }
      }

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

  // Local multiplier ticker while RUNNING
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
    }, 100);

    return () => {
      if (tickRef.current) clearInterval(tickRef.current);
    };
  }, [round?.id, round?.status, round?.startedAt, serverOffset]);

  // Engine sound + crash boom
  useEffect(() => {
    const cur = round?.status || null;
    if (cur === 'RUNNING') startCrashEngine();
    else stopCrashEngine();

    if (prevStatusRef.current === 'RUNNING' && cur === 'CRASHED') {
      playCrashBoom();
    }
    prevStatusRef.current = cur;
  }, [round?.status, round?.id]);

  useEffect(() => {
    if (round?.status === 'RUNNING') updateCrashEngine(liveMult);
  }, [liveMult, round?.status]);

  useEffect(() => {
    return () => {
      stopCrashEngine();
    };
  }, []);

  // Body scroll lock for Bet modal
  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (showBetModal) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [showBetModal]);

  // Auto-cashout check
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

  const openBetModal = () => {
    unlockAudio();
    setKeyboardOpen(false);
    setShowBetModal(true);
  };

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
      setShowBetModal(false);
      setKeyboardOpen(false);
      setNotice(
        `Bet placed: ${formatMoney(amt)}${
          auto > 1 ? ` · Auto cashout at ${auto.toFixed(2)}x` : ''
        }`
      );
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

      // Mark own cashout as seen so poll doesn't double-trigger
      const ownId = String(myBet.id);
      seenCashoutsRef.current.add(ownId);
      setCelebration({
        id: ownId,
        playerName: 'You',
        payout: Number(data.payout) || 0,
        multiplier: Number(data.multiplier) || 1,
        isMe: true,
      });
      playCashout();

      setNotice(
        `${isAuto ? 'Auto ' : ''}Cashed out at ${Number(data.multiplier).toFixed(2)}x → +${formatMoney(
          data.payout
        )}`
      );
      onBalanceChange();
      fetchState();
    } catch (e: any) {
      setError(friendlyError(e.message));
    } finally {
      setCashingOut(false);
    }
  };

  // Animation geometry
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
  const planeRotate = -flightProgress * 22;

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
          <p className="text-5xl font-black text-amber-400 tabular-nums">{secs}s</p>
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
          <p className="text-5xl font-black text-white tabular-nums">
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
        <p className="text-5xl font-black text-rose-400 tabular-nums">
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
          CASHED OUT {Number(myBet.cashoutMultiplier || 1).toFixed(2)}x
        </span>
      );
    return <span className="text-[10px] font-black text-rose-400">BUSTED</span>;
  };

  const canAffordBet = parseFloat(betInput || '0') <= gamblingBalance;
  const hideHeavySky = showBetModal || keyboardOpen;

  return (
    <div className="space-y-3">
      {/* AVIATOR PANEL */}
      <div
        className={`rounded-2xl bg-gradient-to-br ${statusColors[round?.status || 'WAITING']} border shadow-lg text-white overflow-hidden`}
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

        {/* SKY — replaced by flat block while keyboard/modal open to prevent Android GPU banding */}
        {hideHeavySky ? (
          <div className="h-48 w-full bg-slate-950" />
        ) : (
          <div className="relative h-48 w-full overflow-hidden">
            {/* deterministic stars */}
            <div className="absolute inset-0 pointer-events-none">
              {CRASH_STARS.map((st, i) => (
                <span
                  key={i}
                  className="absolute bg-white rounded-full"
                  style={{
                    width: `${st.s}px`,
                    height: `${st.s}px`,
                    left: `${st.l}%`,
                    top: `${st.t}%`,
                    opacity: st.o,
                  }}
                />
              ))}
            </div>

            {/* trail (no non-scaling-stroke / no heavy filters) */}
            <svg
              className="absolute inset-0 w-full h-full pointer-events-none"
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
            >
              {round && round.status !== 'WAITING' && (
                <path
                  d={`M 5 88 Q ${5 + flightProgress * 40} ${88 - flightProgress * 25}, ${
                    planeLeftPct
                  } ${100 - planeBottomPct}`}
                  fill="none"
                  stroke="rgba(244,63,94,0.75)"
                  strokeWidth="1"
                  strokeDasharray="3 3"
                  strokeLinecap="round"
                />
              )}
            </svg>

            {/* Plane */}
            {round && round.status !== 'WAITING' && (
              <div
                className="absolute z-30 will-change-transform"
                style={{
                  left: `${planeLeftPct}%`,
                  bottom: `${planeBottomPct}%`,
                  transform: `translate(-50%, 50%) rotate(${planeRotate}deg)`,
                }}
              >
                <svg viewBox="0 0 64 48" className="w-12 h-9">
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
            )}

            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
              {banner}
            </div>

            {round?.status === 'CRASHED' && justCrashed && (
              <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                <div className="w-20 h-20 rounded-full border-4 border-rose-500/50" />
              </div>
            )}

            <div className="absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-black/60 to-transparent pointer-events-none" />
          </div>
        )}

        {/* Live cashouts strip (all players) */}
        {roundCashouts.length > 0 && (
          <div className="px-3 py-2 bg-black/35 border-t border-white/10 flex items-center gap-1.5 overflow-x-auto">
            <span className="text-[9px] font-black uppercase text-emerald-300 shrink-0">
              Live
            </span>
            {roundCashouts.slice(-6).map((c) => (
              <span
                key={c.id}
                className="text-[9px] font-bold bg-emerald-500/20 text-emerald-200 px-2 py-0.5 rounded-full whitespace-nowrap"
              >
                {c.isMe ? 'You' : c.playerName} +KES {Number(c.payout).toFixed(0)} @{' '}
                {Number(c.multiplier).toFixed(2)}x
              </span>
            ))}
          </div>
        )}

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

      {/* WAITING & no bet: compact summary -> opens modal */}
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

          <div className="flex items-center justify-between bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2.5">
            <div>
              <p className="text-[10px] font-bold text-slate-400 uppercase">Bet</p>
              <p className="text-sm font-black">KES {betInput || '0'}</p>
            </div>
            <div className="text-right">
              <p className="text-[10px] font-bold text-slate-400 uppercase">Auto Cashout</p>
              <p className="text-sm font-black">
                {autoCashoutInput ? `${autoCashoutInput}x` : 'Manual'}
              </p>
            </div>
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
              onClick={openBetModal}
              className="w-full py-3 bg-gradient-to-r from-rose-600 to-orange-600 text-white font-black rounded-xl text-sm flex items-center justify-center gap-2"
            >
              <Pencil className="w-4 h-4" /> Set Bet & Auto Cashout
            </button>
          )}
        </div>
      )}

      {round?.status === 'RUNNING' && myBet?.status === 'PLACED' && (
        <button
          onClick={() => handleCashout(false)}
          disabled={cashingOut}
          className="w-full py-4 bg-gradient-to-r from-emerald-500 to-teal-500 text-white font-black rounded-2xl text-base shadow-md disabled:opacity-50 flex items-center justify-center gap-2"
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

      {/* BET MODAL — solid background, no blur, body scroll locked */}
      {showBetModal && round?.status === 'WAITING' && (
        <div className="fixed inset-0 z-[130] bg-slate-950/95 flex items-end sm:items-center justify-center p-4">
          <div className="w-full max-w-sm bg-slate-900 border border-slate-700 rounded-3xl p-5 space-y-4">
            <div className="flex justify-between items-center">
              <h3 className="font-black text-white text-base">Place Bet</h3>
              <button
                onClick={() => {
                  setShowBetModal(false);
                  setKeyboardOpen(false);
                }}
                className="p-1.5 rounded-lg bg-slate-800 text-slate-300"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="text-[10px] font-bold uppercase text-slate-400 block mb-1">
                Bet (KES)
              </label>
              <input
                type="number"
                inputMode="decimal"
                autoComplete="off"
                enterKeyHint="done"
                value={betInput}
                onChange={(e) => setBetInput(e.target.value)}
                onFocus={() => setKeyboardOpen(true)}
                onBlur={() => setKeyboardOpen(false)}
                min={10}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-base font-black text-white"
              />
            </div>

            <div>
              <label className="text-[10px] font-bold uppercase text-slate-400 block mb-1">
                Auto Cashout (optional)
              </label>
              <input
                type="number"
                inputMode="decimal"
                autoComplete="off"
                enterKeyHint="done"
                step="0.01"
                value={autoCashoutInput}
                onChange={(e) => setAutoCashoutInput(e.target.value)}
                onFocus={() => setKeyboardOpen(true)}
                onBlur={() => setKeyboardOpen(false)}
                placeholder="e.g. 2.00"
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-base font-black text-white"
              />
              <div className="flex gap-1.5 mt-2 flex-wrap">
                {AUTO_PRESETS.map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setAutoCashoutInput(String(v))}
                    className={`px-2.5 py-1 rounded-lg text-[10px] font-black border ${
                      autoCashoutInput === String(v)
                        ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                        : 'bg-slate-950 text-slate-300 border-slate-700'
                    }`}
                  >
                    {v}x
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setAutoCashoutInput('')}
                  className="px-2.5 py-1 rounded-lg text-[10px] font-black border bg-slate-950 text-slate-400 border-slate-700"
                >
                  Manual
                </button>
              </div>
            </div>

            {error && (
              <p className="text-[11px] font-bold text-rose-400">{error}</p>
            )}

            <button
              onClick={placeBet}
              disabled={placing}
              className="w-full py-3.5 bg-gradient-to-r from-rose-600 to-orange-600 text-white font-black rounded-xl text-sm disabled:opacity-50 flex items-center justify-center gap-2"
            >
              <PlusCircle className="w-4 h-4" />
              {placing ? 'Placing bet...' : `Place Bet (KES ${parseFloat(betInput) || 0})`}
            </button>
          </div>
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

      {/* GLOBAL + OWN CASHOUT CELEBRATION */}
      <CashoutCelebration
        show={!!celebration}
        amount={celebration?.payout || 0}
        multiplier={celebration?.multiplier || 1}
        isMe={celebration?.isMe ?? true}
        playerName={celebration?.playerName || 'You'}
        onClose={() => setCelebration(null)}
      />
    </div>
  );
}