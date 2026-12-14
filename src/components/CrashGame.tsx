'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { Rocket, PlusCircle, TrendingUp, X, AlertTriangle, Trophy, Clock } from 'lucide-react';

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
}

export function CrashGame({ userPhone, gamblingBalance, formatMoney, onBalanceChange }: CrashGameProps) {
  const [round, setRound] = useState<CrashRound | null>(null);
  const [myBet, setMyBet] = useState<CrashBet | null>(null);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [serverOffset, setServerOffset] = useState(0);

  const [betInput, setBetInput] = useState('50');
  const [autoCashoutInput, setAutoCashoutInput] = useState('');
  const [placing, setPlacing] = useState(false);
  const [cashingOut, setCashingOut] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [liveMult, setLiveMult] = useState(1.0);
  const tickRef = useRef<number | null>(null);
  const pollRef = useRef<number | null>(null);
  const lastRoundRef = useRef<string | null>(null);

  const fetchState = useCallback(async () => {
    if (!userPhone) return;
    try {
      const res = await fetch(`/api/game/crash/state?phone=${encodeURIComponent(userPhone)}`);
      const data = await res.json();
      if (!data.success) return;

      setServerOffset(Date.now() - data.serverNow);
      setRound(data.round);
      setMyBet(data.myBet);
      setHistory(data.history || []);

      // On fresh round transition: reset local state
      if (data.round && data.round.id !== lastRoundRef.current) {
        lastRoundRef.current = data.round.id;
        setLiveMult(1.0);
        if (data.round.status === 'CRASHED') setLiveMult(data.round.crashPoint || 1);
      }
    } catch {}
  }, [userPhone]);

  useEffect(() => {
    fetchState();
    pollRef.current = window.setInterval(fetchState, 1500);
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, [fetchState]);

  // Local animation ticker while RUNNING
  useEffect(() => {
    if (tickRef.current) {
      clearInterval(tickRef.current);
      tickRef.current = null;
    }
    if (!round || round.status !== 'RUNNING' || !round.startedAt) return;

    const startedMs = new Date(round.startedAt).getTime();
    const crashPoint = Number(round.liveMultiplier || 1.0);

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

  // Auto-cashout check
  useEffect(() => {
    if (!round || round.status !== 'RUNNING') return;
    if (!myBet || myBet.status !== 'PLACED' || !myBet.autoCashout) return;
    if (liveMult >= myBet.autoCashout && !cashingOut) {
      handleCashout();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveMult, myBet, round?.status]);

  // On CRASHED transition, bump liveMult to crashPoint
  useEffect(() => {
    if (round?.status === 'CRASHED' && round.crashPoint) {
      setLiveMult(Number(round.crashPoint));
    }
  }, [round?.status, round?.crashPoint]);

  const placeBet = async () => {
    if (!round || round.status !== 'WAITING') return;
    const amt = parseFloat(betInput);
    if (isNaN(amt) || amt < 10) return setError('Minimum bet is KES 10');
    if (amt > gamblingBalance) return setError('Insufficient game wallet balance');

    const auto = parseFloat(autoCashoutInput);
    setError(null);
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
      if (!res.ok || !data.success) throw new Error(data.error || 'Bet failed');
      onBalanceChange();
      fetchState();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setPlacing(false);
    }
  };

  const handleCashout = async () => {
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
      if (!res.ok || !data.success) throw new Error(data.error || 'Cashout failed');
      onBalanceChange();
      fetchState();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setCashingOut(false);
    }
  };

  const statusBanner = () => {
    if (!round) return null;
    if (round.status === 'WAITING') {
      const secs = Math.max(0, Math.ceil((round.timeRemainingMs || 0) / 1000));
      return (
        <div className="text-center space-y-1">
          <p className="text-xs font-bold uppercase text-slate-400">Next round starts in</p>
          <p className="text-4xl font-black text-amber-500">{secs}s</p>
          <p className="text-[10px] text-slate-400">Place your bets now</p>
        </div>
      );
    }
    if (round.status === 'RUNNING') {
      return (
        <div className="text-center space-y-1">
          <p className="text-xs font-bold uppercase text-slate-400">Flying</p>
          <p className="text-5xl font-black text-emerald-400 tabular-nums">{liveMult.toFixed(2)}x</p>
        </div>
      );
    }
    return (
      <div className="text-center space-y-1">
        <p className="text-xs font-bold uppercase text-rose-400">Crashed at</p>
        <p className="text-5xl font-black text-rose-500 tabular-nums">
          {(round.crashPoint || liveMult).toFixed(2)}x
        </p>
        <p className="text-[10px] text-slate-400">
          Server seed: <span className="font-mono">{round.serverSeed?.slice(0, 16)}…</span>
        </p>
        <p className="text-[10px] text-slate-400">
          Next round in {Math.max(0, Math.ceil((round.cooldownRemainingMs || 0) / 1000))}s
        </p>
      </div>
    );
  };

  const betStatusBadge = () => {
    if (!myBet) return null;
    if (myBet.status === 'PLACED') return <span className="text-[10px] font-bold text-amber-400">IN FLIGHT</span>;
    if (myBet.status === 'CASHED_OUT') return <span className="text-[10px] font-bold text-emerald-400">CASHED OUT {Number(myBet.cashoutMultiplier).toFixed(2)}x</span>;
    return <span className="text-[10px] font-bold text-rose-400">BUSTED</span>;
  };

  return (
    <div className="space-y-3">
      {/* Live game panel */}
      <div className="rounded-2xl bg-gradient-to-br from-rose-900 via-orange-900 to-black border border-rose-800 p-5 shadow-lg text-white">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <Rocket className="w-5 h-5 text-rose-300" />
            <span className="text-xs font-black uppercase tracking-wider text-rose-200">Crash</span>
          </div>
          {round && (
            <span className="text-[10px] font-bold text-rose-300">
              Round #{round.roundNumber}
            </span>
          )}
        </div>

        <div className="min-h-[120px] flex items-center justify-center">
          {statusBanner()}
        </div>

        {/* My bet status */}
        {myBet && (
          <div className="mt-3 p-3 rounded-xl bg-black/40 border border-white/10 flex justify-between items-center">
            <div>
              <p className="text-[10px] font-bold uppercase text-rose-200">My Bet</p>
              <p className="font-black text-sm">{formatMoney(myBet.betAmount)}</p>
            </div>
            <div className="text-right space-y-1">
              {betStatusBadge()}
              {myBet.status === 'CASHED_OUT' && (
                <p className="text-[10px] text-emerald-300">+{formatMoney(myBet.payout)}</p>
              )}
            </div>
          </div>
        )}
      </div>

      {error && (
        <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-500 text-xs font-bold flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Waiting window: place bet */}
      {round?.status === 'WAITING' && !myBet && (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3">
          <div className="flex justify-between items-center">
            <p className="text-xs font-black uppercase text-slate-500">Place Bet</p>
            <span className="text-[10px] font-bold text-rose-500">
              Wallet: {formatMoney(gamblingBalance)}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[10px] font-bold uppercase text-slate-500 block mb-1">Bet (KES)</label>
              <input
                type="number"
                value={betInput}
                onChange={(e) => setBetInput(e.target.value)}
                min={10}
                className="w-full bg-slate-100 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-sm font-black"
              />
            </div>
            <div>
              <label className="text-[10px] font-bold uppercase text-slate-500 block mb-1">Auto Cashout (optional)</label>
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
          <button
            onClick={placeBet}
            disabled={placing}
            className="w-full py-3 bg-gradient-to-r from-rose-600 to-orange-600 text-white font-black rounded-xl text-sm disabled:opacity-50 flex items-center justify-center gap-2"
          >
            <PlusCircle className="w-4 h-4" />
            {placing ? 'Placing bet...' : `Place Bet (KES ${parseFloat(betInput) || 0})`}
          </button>
        </div>
      )}

      {/* Running + placed bet: cashout button */}
      {round?.status === 'RUNNING' && myBet?.status === 'PLACED' && (
        <button
          onClick={handleCashout}
          disabled={cashingOut}
          className="w-full py-4 bg-gradient-to-r from-emerald-500 to-teal-500 text-white font-black rounded-2xl text-base shadow-lg disabled:opacity-50 flex items-center justify-center gap-2 animate-pulse"
        >
          <TrendingUp className="w-5 h-5" />
          {cashingOut
            ? 'Cashing out...'
            : `CASH OUT ${formatMoney(myBet.betAmount * liveMult)} (${liveMult.toFixed(2)}x)`}
        </button>
      )}

      {/* Waiting + bet placed */}
      {round?.status === 'WAITING' && myBet && (
        <div className="p-3 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-500 text-xs font-bold text-center flex items-center justify-center gap-2">
          <Clock className="w-4 h-4" />
          Bet placed. Waiting for round to start…
        </div>
      )}

      {/* History */}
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
    </div>
  );
}