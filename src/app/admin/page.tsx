'use client';

import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/lib/supabase/client';
import { PushNotificationManager } from '@/components/PushNotificationManager';
import { Download, Eye, EyeOff, LogOut, Wallet, Users, Activity } from 'lucide-react';

interface LedgerItem {
  id: string;
  type: string;
  amount: number;
  date: string;
  status: string;
  code: string;
  smsMessage?: string;
  sms_message?: string;
  phone?: string;
}

interface MemberUser {
  phone: string;
  name: string;
  role: 'member' | 'admin';
}

interface Member {
  phone: string;
  full_name: string;
  savings_balance: number;
  account_status?: string;
}

type FilterTab = 'all' | 'deposits' | 'withdrawals' | 'loan_requests' | 'loan_repayments';
type AdminTab = 'queue' | 'members' | 'activity';
type OkoaTab = 'withdrawals' | 'creators' | 'tips';

function calculateGWF(amount: number): number {
  if (amount < 50) return 0;
  if (amount <= 100) return 3;
  if (amount <= 500) return 25;
  if (amount <= 1000) return 30;
  if (amount <= 1500) return 30;
  if (amount <= 3000) return 40;
  if (amount <= 5000) return 45;
  if (amount <= 10000) return 65;
  if (amount <= 20000) return 80;
  if (amount <= 50000) return 100;
  if (amount <= 100000) return 125;
  return Math.max(Math.ceil(amount * 0.0025), 125);
}

const extractMpesaCode = (text: string) => {
  if (!text) return null;
  const match = text.match(/\b([A-Z0-9]{10})\b/);
  return match ? match[1] : null;
};

export default function AdminPage() {
  const [adminUser, setAdminUser] = useState<MemberUser | null>(null);
  const [adminMode, setAdminMode] = useState<'growpesa' | 'okoa'>('growpesa');
  
  // GrowPesa State
  const [mainPool, setMainPool] = useState<number>(0);
  const [queue, setQueue] = useState<LedgerItem[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [activeAdminTab, setActiveAdminTab] = useState<AdminTab>('queue');
  const [activeFilter, setActiveFilter] = useState<FilterTab>('all');
  const [isQueueExpanded, setIsQueueExpanded] = useState<boolean>(false);
  const [payoutItem, setPayoutItem] = useState<LedgerItem | null>(null);

  // Okoa State
  const [okoaTab, setOkoaTab] = useState<OkoaTab>('withdrawals');
  const [okoaWithdrawals, setOkoaWithdrawals] = useState<any[]>([]);
  const [okoaCreators, setOkoaCreators] = useState<any[]>([]);
  const [okoaTips, setOkoaTips] = useState<any[]>([]);

  const [message, setMessage] = useState<string | null>(null);
  const [hideBalances, setHideBalances] = useState<boolean>(false);

  // --- FETCHERS ---
  const fetchQueue = useCallback(async () => {
    try {
      const { data: poolData } = await supabase.from('treasury_pool').select('pool_balance').eq('id', 1).single();
      if (poolData) setMainPool(Number(poolData.pool_balance));

      const { data: queueData } = await supabase.from('ledger_items').select('*').order('created_at', { ascending: false });
      const mappedQueue = (queueData || []).map((row: any) => ({
        id: String(row.id),
        phone: row.phone,
        type: String(row.type || ''),
        amount: Number(row.amount) || 0,
        date: String(row.date || ''),
        status: String(row.status || '').replace(/_/g, ' '),
        code: String(row.code || ''),
        smsMessage: row.sms_message,
      }));
      setQueue(mappedQueue);
    } catch (err) { console.error(err); }
  }, []);

  const fetchMembers = useCallback(async () => {
    const { data } = await supabase.from('members').select('*').order('full_name');
    if (data) setMembers(data);
  }, []);

  const fetchOkoaData = useCallback(async () => {
    const { data: w } = await supabase.from('okoa_withdrawals').select('*, okoa_creators(full_name, phone)').eq('status', 'PENDING').order('created_at', { ascending: false });
    if (w) setOkoaWithdrawals(w);

    const { data: c } = await supabase.from('okoa_creators').select('*, okoa_wallets(*)').order('created_at', { ascending: false });
    if (c) setOkoaCreators(c);

    const { data: t } = await supabase.from('okoa_contributions').select('*, okoa_creators(full_name)').order('created_at', { ascending: false }).limit(50);
    if (t) setOkoaTips(t);
  }, []);

  useEffect(() => {
    const savedUser = localStorage.getItem('growpesa_auth_user');
    if (savedUser) {
      const parsed = JSON.parse(savedUser);
      if (parsed.role !== 'admin') { window.location.replace('/dashboard'); return; }
      setAdminUser(parsed);
    } else { window.location.replace('/dashboard'); return; }

    fetchQueue();
    fetchMembers();
    fetchOkoaData();
    
    const interval = setInterval(() => {
      fetchQueue();
      fetchOkoaData();
    }, 5000);
    return () => clearInterval(interval);
  }, [fetchQueue, fetchMembers, fetchOkoaData]);

  useEffect(() => {
    if (!adminUser || activeAdminTab !== 'members') return;
    fetchMembers();
    const interval = setInterval(fetchMembers, 10000);
    return () => clearInterval(interval);
  }, [adminUser, activeAdminTab, fetchMembers]);

  // --- GROWPESA LOGIC ---
  const handleApproveClick = (item: LedgerItem) => {
    if (item.type.includes('Withdrawal') || item.type.includes('Loan Request')) {
      setPayoutItem(item);
    } else {
      executeApproval(item);
    }
  };

  const executeApproval = async (item: LedgerItem) => {
    try {
      let poolUpdate: number | undefined = undefined;
      const amt = Number(item.amount);
      let currentSavings = 0, referredBy = null, referralPaid = false, totalDeposited = 0;

      if (item.phone) {
        const { data: memberData } = await supabase.from('members').select('savings_balance, referred_by, referral_paid, total_deposited').eq('phone', item.phone).single();
        if (memberData) {
          currentSavings = Number(memberData.savings_balance) || 0;
          referredBy = memberData.referred_by;
          referralPaid = memberData.referral_paid;
          totalDeposited = Number(memberData.total_deposited) || 0;
        }
      }

      if (item.type.includes('Loan Request') && item.phone) {
        const { data: memberHistory } = await supabase.from('ledger_items').select('type, amount, status').eq('phone', item.phone).eq('status', 'COMPLETED');
        const borrowed = (memberHistory || []).filter(h => h.type.includes('Loan Request')).reduce((s, h) => s + Number(h.amount), 0);
        const repaid = (memberHistory || []).filter(h => h.type.includes('Loan Repayment')).reduce((s, h) => s + Number(h.amount), 0);
        if (borrowed > repaid) throw new Error(`Member has an active loan of KES ${borrowed - repaid}.`);
      }

      let newMemberSavings = currentSavings;
      if (item.type.includes('Deposit')) {
        poolUpdate = mainPool + amt;
        newMemberSavings = currentSavings + amt;
        totalDeposited += amt;
      } else if (item.type.includes('Withdrawal')) {
        const gwfFee = calculateGWF(amt);
        const netPayout = Math.max(0, amt - gwfFee);
        poolUpdate = Math.max(0, mainPool - netPayout);
      } else if (item.type.includes('Loan Request')) {
        const loanFee = Number(amt * 0.05);
        const gwfFee = calculateGWF(amt);
        const netDisbursed = Math.max(0, amt - loanFee - gwfFee);
        if (mainPool - netDisbursed < mainPool * 0.15) throw new Error(`Approval denied. Below 15% liquidity floor.`);
        poolUpdate = Math.max(0, mainPool - netDisbursed);
      } else if (item.type.includes('Loan Repayment')) {
        poolUpdate = mainPool + amt;
      }

      await supabase.from('ledger_items').update({ status: 'COMPLETED' }).eq('id', String(item.id));
      if (poolUpdate !== undefined) await supabase.from('treasury_pool').update({ pool_balance: poolUpdate }).eq('id', 1);

      if (item.phone && item.type.includes('Deposit')) {
        await supabase.from('members').update({ savings_balance: newMemberSavings, total_deposited: totalDeposited }).eq('phone', item.phone);
      }

      if (item.type.includes('Deposit') && referredBy && !referralPaid && totalDeposited >= 100) {
        await supabase.from('members').update({ referral_paid: true }).eq('phone', item.phone);
        const { data: refData } = await supabase.from('members').select('savings_balance, referrals_rewarded_count').eq('phone', referredBy).single();
        if (refData && Number(refData.referrals_rewarded_count) < 5) {
          await supabase.from('members').update({ savings_balance: Number(refData.savings_balance) + 5, referrals_rewarded_count: Number(refData.referrals_rewarded_count) + 1 }).eq('phone', referredBy);
          await supabase.from('ledger_items').insert({ id: Date.now().toString(), phone: referredBy, type: 'Referral Bonus', amount: 5, date: new Date().toISOString().split('T')[0], status: 'COMPLETED', code: 'REF-' + Math.floor(1000 + Math.random() * 9000) });
        }
      }

      if (item.phone) {
        let pushTitle = item.type.includes('Deposit') ? 'Deposit Approved 🎉' : item.type.includes('Withdrawal') ? 'Withdrawal Sent 💸' : 'Loan Approved 🏦';
        let pushBody = item.type.includes('Deposit') ? `KES ${amt.toLocaleString()} added to savings.` : `Your request has been processed.`;
        await fetch('/api/push/send', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ phone: item.phone, title: pushTitle, body: pushBody }) }).catch(console.error);
      }

      await fetchQueue();
      if (activeAdminTab === 'members') await fetchMembers();
      setMessage(`Approved ${item.code}`);
    } catch (e: any) {
      setMessage(`Approval error: ${e.message}`);
    }
  };

  const handleReject = async (item: LedgerItem) => {
    try {
      await supabase.from('ledger_items').update({ status: 'REJECTED' }).eq('id', String(item.id));
      if (item.type.includes('Withdrawal') && item.phone) {
        const amt = Number(item.amount);
        const { data: memberData } = await supabase.from('members').select('savings_balance').eq('phone', item.phone).single();
        if (memberData) await supabase.from('members').update({ savings_balance: Number(memberData.savings_balance) + amt }).eq('phone', item.phone);
      }
      if (item.phone) {
        fetch('/api/push/send', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ phone: item.phone, title: 'Transaction Rejected ❌', body: `Your request was rejected.` }) }).catch(console.error);
      }
      await fetchQueue();
      setMessage(`Rejected ${item.code}`);
    } catch (e: any) {
      setMessage(`Reject error: ${e.message}`);
    }
  };

  // --- OKOA LOGIC ---
  const handleApproveOkoaWithdrawal = async (w: any) => {
    const { error: wErr } = await supabase.from('okoa_withdrawals').update({ status: 'COMPLETED' }).eq('id', w.id);
    if (wErr) return setMessage(wErr.message);
    const { data: wallet } = await supabase.from('okoa_wallets').select('pool_balance').eq('creator_id', w.creator_id).single();
    if (wallet) await supabase.from('okoa_wallets').update({ pool_balance: Number(wallet.pool_balance) - Number(w.amount) }).eq('creator_id', w.creator_id);
    setMessage(`Okoa Withdrawal Approved`);
    fetchOkoaData();
  };

  const handleRejectOkoaWithdrawal = async (w: any) => {
    await supabase.from('okoa_withdrawals').update({ status: 'REJECTED' }).eq('id', w.id);
    setMessage(`Okoa Withdrawal Rejected`);
    fetchOkoaData();
  };

  // --- HELPERS ---
  const formatMoney = (amount: number) => {
    if (hideBalances) return 'KES ****';
    const num = Number(amount) || 0;
    return `KES ${num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  };

  const getMemberDebt = (phone: string) => {
    let disbursed = 0, repaid = 0;
    queue.forEach(item => {
      if (item.phone === phone && item.status === 'COMPLETED') {
        if (item.type.includes('Loan Request')) disbursed += (Number(item.amount) - (Number(item.amount * 0.05) + calculateGWF(Number(item.amount))));
        if (item.type.includes('Loan Repayment')) repaid += Number(item.amount);
      }
    });
    return Math.max(0, disbursed - repaid);
  };

  const downloadLedgerCSV = (memberPhone: string, memberName: string) => {
    const memberLedger = queue.filter(i => i.phone === memberPhone);
    if (memberLedger.length === 0) return alert('No transactions found.');
    const headers = "ID,Type,Amount (KES),Date,Status,Code\n";
    const rows = memberLedger.map(i => `"${i.id}","${i.type}",${i.amount},"${i.date}","${i.status}","${i.code}"`).join("\n");
    const blob = new Blob([headers + rows], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.setAttribute('download', `GrowPesa_Ledger_${memberName.replace(/\s+/g, '_')}.csv`);
    link.click();
  };

  const downloadSystemCSV = () => {
    if (queue.length === 0) return alert('No transactions.');
    const headers = "ID,Phone,Type,Amount (KES),Date,Status,Code\n";
    const body = queue.map(i => `"${i.id}","${i.phone || ''}","${i.type}",${i.amount},"${i.date}","${i.status}","${i.code}"`).join("\n");
    const blob = new Blob([headers + body], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.setAttribute('download', `GrowPesa_System_${new Date().toISOString().split('T')[0]}.csv`);
    link.click();
  };

  if (!adminUser) return null;

  const pendingOnly = queue.filter((q) => q.status === 'PENDING ADMIN APPROVAL');
  const filteredQueue = pendingOnly.filter((item) => {
    if (activeFilter === 'deposits') return item.type.includes('Deposit');
    if (activeFilter === 'withdrawals') return item.type.includes('Withdrawal');
    if (activeFilter === 'loan_requests') return item.type.includes('Loan Request');
    if (activeFilter === 'loan_repayments') return item.type.includes('Loan Repayment');
    return true;
  });

  const totalMemberSavings = members.reduce((sum, m) => sum + (Number(m.savings_balance) || 0), 0);
  let totalDisbursed = 0, totalRepaid = 0;
  queue.forEach(item => {
    if (item.status === 'COMPLETED') {
      if (item.type.includes('Loan Request')) totalDisbursed += (Number(item.amount) - (Number(item.amount * 0.05) + calculateGWF(Number(item.amount))));
      if (item.type.includes('Loan Repayment')) totalRepaid += Number(item.amount);
    }
  });
  const loanBookOutstanding = Math.max(0, totalDisbursed - totalRepaid);
  const availableCash = Math.max(0, mainPool - loanBookOutstanding);
  const totalSystem = mainPool + totalMemberSavings;

  const recentCompleted = queue.filter(q => q.status === 'COMPLETED').slice(0, 25).map(item => {
    const cleanType = item.type.replace(/\(Net:.*?\)/gi, '').trim();
    let cleanCode = item.code.length > 12 ? item.code.substring(0, 8) + '...' : item.code;
    return { ...item, type: cleanType, code: cleanCode };
  });

  return (
    <div className="min-h-screen bg-slate-950 text-white p-4 max-w-md mx-auto space-y-4 font-sans pb-24 relative">
      
      {/* MANUAL PAYOUT MODAL (GrowPesa) */}
      {payoutItem && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4 backdrop-blur-sm">
          <div className="bg-slate-900 border border-slate-700 rounded-3xl p-6 w-full max-w-sm space-y-5 shadow-2xl relative overflow-hidden">
            <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-amber-400 to-emerald-500"></div>
            <div className="text-center">
              <span className="text-3xl mb-2 block">🏦</span>
              <h3 className="text-lg font-black text-white">Manual Payout Required</h3>
              <p className="text-xs text-slate-400 mt-1">Open Co-op Bank to send this money.</p>
            </div>
            <div className="bg-slate-950 p-4 rounded-2xl border border-slate-800 space-y-3">
              <div>
                <p className="text-[10px] text-slate-500 uppercase font-bold mb-1">Phone Number</p>
                <div className="flex justify-between items-center">
                  <p className="font-mono text-xl font-black text-white">{payoutItem.phone}</p>
                  <button onClick={() => { navigator.clipboard.writeText(payoutItem.phone || ''); alert('Copied!'); }} className="px-3 py-1 bg-slate-800 text-amber-400 text-[10px] font-bold rounded-lg border border-slate-700">Copy</button>
                </div>
              </div>
              <div className="border-t border-slate-800/50 pt-3">
                <p className="text-[10px] text-slate-500 uppercase font-bold mb-1">Amount to Send</p>
                <p className="font-mono text-2xl font-black text-emerald-400">
                  {formatMoney(payoutItem.type.includes('Withdrawal') ? (payoutItem.amount - calculateGWF(payoutItem.amount)) : (payoutItem.amount - (Number(payoutItem.amount * 0.05) + calculateGWF(payoutItem.amount))))}
                </p>
              </div>
            </div>
            <div className="flex flex-col gap-2">
              <button onClick={() => { executeApproval(payoutItem); setPayoutItem(null); }} className="w-full py-3.5 bg-emerald-500 text-slate-950 font-black rounded-xl text-sm">✅ I have sent the money</button>
              <button onClick={() => setPayoutItem(null)} className="w-full py-3 bg-slate-800 text-slate-300 font-bold rounded-xl text-sm">Cancel</button>
            </div>
          </div>
        </div>
      )}

      {/* HEADER & SWITCHER */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 backdrop-blur-md shadow-xl space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className={`flex h-10 w-10 items-center justify-center rounded-xl font-black text-slate-950 text-lg ${adminMode === 'growpesa' ? 'bg-amber-500' : 'bg-indigo-500'}`}>
              {adminMode === 'growpesa' ? 'GR' : 'OK'}
            </div>
            <div>
              <h1 className="text-base font-bold text-white">{adminMode === 'growpesa' ? 'GrowPesa' : 'Okoa'} Treasurer</h1>
              <p className="text-[11px] text-slate-400">{adminUser.phone}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={() => setHideBalances(!hideBalances)} className="p-1.5 bg-slate-800 rounded-lg text-slate-300 border border-slate-700">
              {hideBalances ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
            <button onClick={() => { localStorage.removeItem('growpesa_auth_user'); document.cookie = "growpesa_admin_token=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT"; window.location.replace('/dashboard'); }} className="p-1.5 bg-slate-800 rounded-lg text-slate-300 border border-slate-700">
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
        
        <div className="flex bg-slate-950 p-1 rounded-xl border border-slate-800">
          <button onClick={() => setAdminMode('growpesa')} className={`flex-1 py-2 text-xs font-bold rounded-lg ${adminMode === 'growpesa' ? 'bg-amber-500 text-slate-950' : 'text-slate-400'}`}>GrowPesa</button>
          <button onClick={() => setAdminMode('okoa')} className={`flex-1 py-2 text-xs font-bold rounded-lg ${adminMode === 'okoa' ? 'bg-indigo-500 text-white' : 'text-slate-400'}`}>Okoa Comrade</button>
        </div>
      </div>

      {message && <div className="p-3 bg-amber-500/20 border border-amber-500/30 rounded-xl text-amber-300 text-xs font-semibold text-center">{message}</div>}

      {/* ========================================= */}
      {/* GROWPESA VIEW */}
      {/* ========================================= */}
      {adminMode === 'growpesa' && (
        <>
          <div className="grid grid-cols-2 gap-2">
            <div className="bg-emerald-600 p-3 rounded-2xl text-slate-950 shadow-md">
              <p className="text-[10px] font-bold uppercase opacity-80">Available Cash</p>
              <p className="text-sm font-black mt-1">{formatMoney(availableCash)}</p>
            </div>
            <div className="bg-blue-600 p-3 rounded-2xl text-white shadow-md">
              <p className="text-[10px] font-bold uppercase opacity-80">Loan Book</p>
              <p className="text-sm font-black mt-1">{formatMoney(loanBookOutstanding)}</p>
            </div>
            <div className="bg-violet-600 p-3 rounded-2xl text-white shadow-md">
              <p className="text-[10px] font-bold uppercase opacity-80">Member Savings</p>
              <p className="text-sm font-black mt-1">{formatMoney(totalMemberSavings)}</p>
            </div>
            <div className="bg-slate-700 p-3 rounded-2xl text-white shadow-md">
              <p className="text-[10px] font-bold uppercase opacity-80">Total System</p>
              <p className="text-sm font-black mt-1">{formatMoney(totalSystem)}</p>
            </div>
            <div className="bg-amber-600 p-3 rounded-2xl text-slate-950 shadow-md col-span-2">
              <p className="text-[10px] font-bold uppercase opacity-80">Total Treasury Pool</p>
              <p className="text-sm font-black mt-1">{formatMoney(mainPool)}</p>
              <p className="text-[9px] opacity-70 mt-0.5">{pendingOnly.length === 0 ? "✅ All caught up!" : `${pendingOnly.length} pending requests waiting`}</p>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-1 bg-slate-900/80 p-1 rounded-xl border border-slate-800 text-xs font-bold">
            {(['queue', 'members', 'activity'] as const).map((tab) => (
              <button key={tab} onClick={() => setActiveAdminTab(tab)} className={`py-2 rounded-lg capitalize ${activeAdminTab === tab ? 'bg-amber-500 text-slate-950' : 'text-slate-400'}`}>{tab}</button>
            ))}
          </div>

          {activeAdminTab === 'queue' && (
            <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-4 space-y-3">
              <div className="flex justify-between items-center cursor-pointer" onClick={() => setIsQueueExpanded(!isQueueExpanded)}>
                <h3 className="font-bold text-sm text-white">Review Queue {!isQueueExpanded && `(${pendingOnly.length})`}</h3>
                <div className="flex gap-3">
                  <button onClick={downloadSystemCSV} className="text-[10px] text-emerald-400 font-bold">📥 System CSV</button>
                  <span className="text-amber-400">{isQueueExpanded ? '▲' : '▼'}</span>
                </div>
              </div>
              
              {isQueueExpanded && (
                <div className="space-y-4 pt-2">
                  {filteredQueue.map(item => (
                    <div key={item.id} className="rounded-2xl bg-slate-950 border border-slate-800 p-4 space-y-3">
                      <div className="flex justify-between">
                        <span className="text-xs font-bold text-white">{item.type}</span>
                        <span className="text-xs font-mono text-amber-400">{item.phone}</span>
                      </div>
                      <p className="text-lg font-black text-emerald-400">{formatMoney(item.amount)}</p>
                      <div className="grid grid-cols-2 gap-2">
                        <button onClick={() => handleApproveClick(item)} className="py-2 bg-emerald-500 text-slate-950 font-bold rounded-lg text-xs">Approve</button>
                        <button onClick={() => handleReject(item)} className="py-2 bg-rose-500/20 text-rose-400 font-bold rounded-lg text-xs">Reject</button>
                      </div>
                    </div>
                  ))}
                  {filteredQueue.length === 0 && <p className="text-xs text-slate-500 text-center py-4">No pending requests.</p>}
                </div>
              )}
            </div>
          )}

          {activeAdminTab === 'members' && (
            <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-4 space-y-2">
              {members.map(m => (
                <div key={m.phone} className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex justify-between items-center text-xs">
                  <div>
                    <p className="font-bold text-white">{m.full_name}</p>
                    <p className="text-[10px] text-slate-400">{m.phone}</p>
                  </div>
                  <div className="text-right flex items-center gap-2">
                    <p className="font-black text-emerald-400">{formatMoney(m.savings_balance)}</p>
                    <button onClick={() => downloadLedgerCSV(m.phone, m.full_name)} className="p-1.5 bg-slate-800 text-amber-400 rounded-lg"><Download className="w-3.5 h-3.5" /></button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {activeAdminTab === 'activity' && (
            <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-4 space-y-2">
              {recentCompleted.map(item => (
                <div key={item.id} className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex justify-between items-center text-xs">
                  <div>
                    <p className="font-bold text-white">{item.type}</p>
                    <p className="text-[10px] text-slate-500">{item.date} · {item.phone}</p>
                  </div>
                  <p className={`font-black ${item.type.includes('Deposit') ? 'text-emerald-400' : 'text-amber-400'}`}>{formatMoney(item.amount)}</p>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {/* ========================================= */}
      {/* OKOA COMRADE VIEW */}
      {/* ========================================= */}
      {adminMode === 'okoa' && (
        <>
          <div className="grid grid-cols-3 gap-1 bg-slate-900/80 p-1 rounded-xl border border-slate-800 text-xs font-bold mt-2">
            <button onClick={() => setOkoaTab('withdrawals')} className={`py-2 rounded-lg flex items-center justify-center gap-1 ${okoaTab === 'withdrawals' ? 'bg-indigo-500 text-white' : 'text-slate-400'}`}><Wallet className="w-3 h-3"/> Payouts</button>
            <button onClick={() => setOkoaTab('creators')} className={`py-2 rounded-lg flex items-center justify-center gap-1 ${okoaTab === 'creators' ? 'bg-indigo-500 text-white' : 'text-slate-400'}`}><Users className="w-3 h-3"/> Creators</button>
            <button onClick={() => setOkoaTab('tips')} className={`py-2 rounded-lg flex items-center justify-center gap-1 ${okoaTab === 'tips' ? 'bg-indigo-500 text-white' : 'text-slate-400'}`}><Activity className="w-3 h-3"/> Tips</button>
          </div>

          {okoaTab === 'withdrawals' && (
            <div className="space-y-3">
              {okoaWithdrawals.length === 0 ? <p className="text-center text-xs text-slate-500 py-10">No pending Okoa withdrawals.</p> : 
                okoaWithdrawals.map(w => (
                  <div key={w.id} className="rounded-2xl bg-slate-900 border border-indigo-500/30 p-4 space-y-3">
                    <div className="flex justify-between items-start">
                      <div>
                        <p className="font-bold text-white text-sm">{w.okoa_creators?.full_name}</p>
                        <p className="text-[10px] text-slate-400 font-mono">{w.okoa_creators?.phone}</p>
                      </div>
                      <span className="text-xl font-black text-indigo-400">{formatMoney(w.amount)}</span>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <button onClick={() => handleApproveOkoaWithdrawal(w)} className="py-2 bg-indigo-500 text-white font-bold rounded-lg text-xs">Approve (Sent)</button>
                      <button onClick={() => handleRejectOkoaWithdrawal(w)} className="py-2 bg-rose-500/20 text-rose-400 font-bold rounded-lg text-xs">Reject</button>
                    </div>
                  </div>
                ))
              }
            </div>
          )}

          {okoaTab === 'creators' && (
            <div className="space-y-2">
              {okoaCreators.map(c => (
                <div key={c.id} className="p-3 rounded-xl bg-slate-900 border border-slate-800 flex justify-between items-center text-xs">
                  <div>
                    <p className="font-bold text-white">{c.full_name}</p>
                    <p className="text-[10px] text-indigo-400 font-mono">/okoa/{c.username}</p>
                  </div>
                  <div className="text-right">
                    <p className="font-black text-emerald-400">{formatMoney(c.okoa_wallets?.[0]?.pool_balance || 0)}</p>
                    <p className="text-[9px] text-slate-500">Sub: {formatMoney(c.okoa_wallets?.[0]?.subscription_balance || 0)}</p>
                  </div>
                </div>
              ))}
            </div>
          )}

          {okoaTab === 'tips' && (
            <div className="space-y-2">
              {okoaTips.map(t => (
                <div key={t.id} className="p-3 rounded-xl bg-slate-900 border border-slate-800 flex justify-between items-center text-xs">
                  <div>
                    <p className="font-bold text-white">{t.okoa_creators?.full_name}</p>
                    <p className="text-[10px] text-slate-500">{t.donor_phone} · {new Date(t.created_at).toLocaleTimeString()}</p>
                  </div>
                  <div className="text-right">
                    <p className="font-black text-emerald-400">+{formatMoney(t.amount)}</p>
                    <p className={`text-[9px] font-bold ${t.status === 'COMPLETED' ? 'text-emerald-500' : 'text-amber-500'}`}>{t.status}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      <PushNotificationManager userPhone={adminUser.phone} />
    </div>
  );
}