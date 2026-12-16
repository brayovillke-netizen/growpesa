'use client';

import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase/client';

interface Win {
  id: string;
  phone: string;
  amount: number;
  type: string;
  created_at: string;
}

interface WinnersTickerProps {
  formatMoney: (n: number) => string;
  refreshTrigger?: number;
}

export function WinnersTicker({ formatMoney, refreshTrigger }: WinnersTickerProps) {
  const [wins, setWins] = useState<Win[]>([]);
  const [index, setIndex] = useState(0);

  useEffect(() => {
    const load = async () => {
      const { data } = await supabase
        .from('game_transactions')
        .select('id, phone, amount, type, created_at')
        .in('type', ['CRASH_CASHOUT', 'MINES_CASHOUT'])
        .eq('status', 'COMPLETED')
        .order('created_at', { ascending: false })
        .limit(15);
      if (data) setWins(data as Win[]);
    };
    load();
    const interval = setInterval(load, 15000);
    return () => clearInterval(interval);
  }, [refreshTrigger]);

  useEffect(() => {
    if (wins.length <= 1) return;
    const interval = setInterval(() => {
      setIndex((i) => (i + 1) % wins.length);
    }, 3500);
    return () => clearInterval(interval);
  }, [wins.length]);

  if (wins.length === 0) {
    return (
      <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 px-3 py-2 text-center">
        <p className="text-[10px] font-black text-amber-600 dark:text-amber-400">
          🎰 Be the first to win big today!
        </p>
      </div>
    );
  }

  const current = wins[index];
  const maskedPhone = current.phone
    ? `${current.phone.slice(0, 4)}***${current.phone.slice(-3)}`
    : 'Player';
  const gameLabel = current.type === 'CRASH_CASHOUT' ? 'Crash' : 'Mines';
  const emoji = current.type === 'CRASH_CASHOUT' ? '🚀' : '💣';

  return (
    <div className="rounded-xl bg-gradient-to-r from-emerald-500/10 via-amber-500/10 to-rose-500/10 border border-amber-500/30 px-3 py-2 overflow-hidden">
      <div
        key={current.id}
        className="flex items-center gap-2 animate-ticker"
      >
        <span className="text-base shrink-0">🎉</span>
        <p className="text-[11px] font-bold text-slate-700 dark:text-slate-200 truncate flex-1">
          <span className="text-amber-600 dark:text-amber-400">{maskedPhone}</span> just won{' '}
          <span className="text-emerald-600 dark:text-emerald-400 font-black">
            {formatMoney(current.amount)}
          </span>{' '}
          on {gameLabel} {emoji}
        </p>
      </div>
    </div>
  );
}