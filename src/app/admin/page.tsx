'use client';

import { useState, useEffect, useCallback } from 'react';
import { PushNotificationManager } from '@/components/PushNotificationManager';
import {
  Download, Eye, EyeOff, LogOut, Wallet, Users, Activity,
  Search, RefreshCw, Clock, CheckCircle2, Copy,
} from 'lucide-react';

interface LedgerItem {
  id: string;
  type: string;
  amount: number;
  date: string;
  created_at?: string;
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
  total_deposited?: number;
  account_status?: string;
  loan_limit?: number;
}

type AdminTab = 'approvals' | 'members' | 'history';
type FilterTab = 'all' | 'deposits' | 'withdrawals' | 'loans' | 'repayments';
type OkoaTab = 'payouts' | 'creators' | 'tips';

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

function plainTypeLabel(type: string): string {
  if (type.includes('Deposit')) return 'Confirm M-Pesa Deposit';
  if (type.includes('Withdrawal')) return 'Send M-Pesa Payout';
  if (type.includes('Loan Request')) return 'Approve Loan Request';
  if (type.includes('Loan Repayment')) return 'Confirm Loan Repayment';
  return type;
}

function approveButtonLabel(type: string): string {
  if (type.includes('Deposit')) return 'Approve';
  if (type.includes('Withdrawal')) return 'Payout';
  if (type.includes('Loan Request')) return 'Disburse';
  if (type.includes('Loan Repayment')) return 'Confirm';
  return 'Approve';
}

export default function AdminPage() {
  const [adminUser, setAdminUser] = useState<MemberUser | null>(null);
  const [adminJwt, setAdminJwt] = useState<string>('');
  const [adminMode, setAdminMode] = useState<'growpesa' | 'okoa'>('growpesa');

  const [mainPool, setMainPool] = useState<number>(0);
  const [queue, setQueue] = useState<LedgerItem[]>([]);
  const [members, setMembers] = useState<Member[]>([]);

  const [activeAdminTab, setActiveAdminTab] = useState<AdminTab>('approvals');
  const [activeFilter, setActiveFilter] = useState<FilterTab>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const [payoutItem, setPayoutItem] = useState<LedgerItem | null>(null);
  const [confirmApproveId, setConfirmApproveId] = useState<string | null>(null);

  const [okoaTab, setOkoaTab] = useState<OkoaTab>('payouts');
  const [okoaWithdrawals, setOkoaWithdrawals] = useState<any[]>([]);
  const [okoaCreators, setOkoaCreators] = useState<any[]>([]);
  const [okoaTips, setOkoaTips] = useState<any[]>([]);

  const [message, setMessage] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [hideBalances, setHideBalances] = useState<boolean>(false);
  const [loading, setLoading] = useState(false);

  const showMsg = (msg: string) => {
    setMessage(msg);
    setTimeout(() => setMessage(null), 4500);
  };

  const authHeaders = useCallback(
    () => ({
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminJwt}`,
    }),
    [adminJwt]
  );

  const fetchOverview = useCallback(async () => {
    if (!adminJwt) return;
    try {
      const res = await fetch('/api/admin/overview', {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${adminJwt}` },
      });

      if (res.status === 401 || res.status === 403) {
        setLoadError('Admin session expired. Redirecting to login…');
        setTimeout(() => {
          localStorage.removeItem('growpesa_jwt');
          window.location.replace('/dashboard');
        }, 1500);
        return;
      }

      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        setLoadError(data?.error || 'Could not load admin data. Check /api/admin/overview deployment.');
        return;
      }

      setLoadError(null);
      setMainPool(Number(data.poolBalance) || 0);

      const mappedQueue: LedgerItem[] = (data.queue || []).map((row: any) => ({
        id: String(row.id),
        phone: row.phone,
        type: String(row.type || ''),
        amount: Number(row.amount) || 0,
        date: String(row.date || ''),
        created_at: String(row.created_at || row.date || ''),
        status: String(row.status || '').replace(/_/g, ' '),
        code: String(row.code || ''),
        smsMessage: row.sms_message,
      }));
      setQueue(mappedQueue);
      setMembers(data.members || []);
      setOkoaWithdrawals(data.okoaWithdrawals || []);
      setOkoaCreators(data.okoaCreators || []);
      setOkoaTips(data.okoaTips || []);
    } catch (e) {
      console.error('overview fetch error', e);
      setLoadError('Network error loading admin data.');
    }
  }, [adminJwt]);

  useEffect(() => {
    const savedUser = localStorage.getItem('growpesa_auth_user');
    const savedJwt = localStorage.getItem('growpesa_jwt');

    if (!savedUser || !savedJwt) {
      window.location.replace('/dashboard');
      return;
    }

    try {
      const parsed = JSON.parse(savedUser) as MemberUser;
      if (parsed.role !== 'admin') {
        window.location.replace('/dashboard');
        return;
      }
      setAdminUser(parsed);
      setAdminJwt(savedJwt);
    } catch {
      window.location.replace('/dashboard');
    }
  }, []);

  useEffect(() => {
    if (!adminJwt) return;
    fetchOverview();
    const interval = setInterval(fetchOverview, 5000);
    return () => clearInterval(interval);
  }, [adminJwt, fetchOverview]);

  const callAction = async (payload: any): Promise<{ ok: boolean; message: string }> => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/action', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      setLoading(false);
      if (!res.ok || !data.success) {
        return { ok: false, message: data.error || 'Action failed' };
      }
      return { ok: true, message: data.message || 'Done' };
    } catch {
      setLoading(false);
      return { ok: false, message: 'Connection error' };
    }
  };

  const handleApproveClick = (item: LedgerItem) => {
    if (item.type.includes('Withdrawal') || item.type.includes('Loan Request')) {
      setPayoutItem(item);
    } else {
      executeApproval(item);
    }
  };

  const executeApproval = async (item: LedgerItem) => {
    const res = await callAction({ action: 'approve_ledger', item });
    showMsg(res.message);
    if (res.ok) {
      fetchOverview();
      if (item.phone) {
        const title = item.type.includes('Deposit')
          ? 'Deposit Approved 🎉'
          : item.type.includes('Withdrawal')
          ? 'Withdrawal Sent 💸'
          : 'Loan Approved 🏦';
        const body = item.type.includes('Deposit')
          ? `KES ${Number(item.amount).toLocaleString()} added to savings.`
          : 'Your request has been processed.';
        fetch('/api/push/send', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ phone: item.phone, title, body }),
        }).catch(() => {});
      }
    }
  };

  const handleReject = async (item: LedgerItem) => {
    const res = await callAction({ action: 'reject_ledger', item });
    showMsg(res.message);
    if (res.ok) {
      fetchOverview();
      if (item.phone) {
        fetch('/api/push/send', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            phone: item.phone,
            title: 'Transaction Rejected ❌',
            body: 'Your request was rejected.',
          }),
        }).catch(() => {});
      }
    }
  };

  const handleApproveOkoaWithdrawal = async (w: any) => {
    const res = await callAction({ action: 'approve_okoa_withdrawal', withdrawal: w });
    showMsg(res.message);
    if (res.ok) fetchOverview();
  };

  const handleRejectOkoaWithdrawal = async (w: any) => {
    const res = await callAction({ action: 'reject_okoa_withdrawal', withdrawal: w });
    showMsg(res.message);
    if (res.ok) fetchOverview();
  };

  const formatMoney = (amount: number) => {
    if (hideBalances) return 'KES ****';
    const num = Number(amount) || 0;
    return `KES ${num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  };

  const downloadLedgerCSV = (memberPhone: string, memberName: string) => {
    const memberLedger = queue.filter((i) => i.phone === memberPhone);
    if (memberLedger.length === 0) return showMsg('No transactions found for this member.');
    const headers = 'ID,Type,Amount (KES),Date,Status,Code\n';
    const rows = memberLedger
      .map((i) => `"${i.id}","${i.type}",${i.amount},"${i.date}","${i.status}","${i.code}"`)
      .join('\n');
    const blob = new Blob([headers + rows], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.setAttribute('download', `GrowPesa_Ledger_${memberName.replace(/\s+/g, '_')}.csv`);
    link.click();
  };

  const downloadSystemCSV = () => {
    if (queue.length === 0) return showMsg('No transactions yet.');
    const headers = 'ID,Phone,Type,Amount (KES),Date,Status,Code\n';
    const body = queue
      .map((i) => `"${i.id}","${i.phone || ''}","${i.type}",${i.amount},"${i.date}","${i.status}","${i.code}"`)
      .join('\n');
    const blob = new Blob([headers + body], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.setAttribute('download', `GrowPesa_System_${new Date().toISOString().split('T')[0]}.csv`);
    link.click();
  };

  const handleLogout = () => {
    localStorage.removeItem('growpesa_auth_user');
    localStorage.removeItem('growpesa_jwt');
    document.cookie = 'growpesa_admin_token=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT';
    document.cookie = 'growpesa_admin_jwt=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT';
    window.location.replace('/dashboard');
  };

  if (!adminUser || !adminJwt) return null;

  const pendingOnly = queue.filter((q) => q.status === 'PENDING ADMIN APPROVAL');

  const filteredQueue = pendingOnly.filter((item) => {
    if (activeFilter === 'deposits') return item.type.includes('Deposit');
    if (activeFilter === 'withdrawals') return item.type.includes('Withdrawal');
    if (activeFilter === 'loans') return item.type.includes('Loan Request');
    if (activeFilter === 'repayments') return item.type.includes('Loan Repayment');
    return true;
  });

  const totalMemberSavings = members.reduce((sum, m) => sum + (Number(m.savings_balance) || 0), 0);

  const filteredMembers = members.filter((m) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      (m.full_name || '').toLowerCase().includes(q) ||
      (m.phone || '').toLowerCase().includes(q)
    );
  });

  const recentCompleted = queue
    .filter((q) => q.status === 'COMPLETED')
    .slice(0, 30);

  return (
    <div className="min-h-screen bg-slate-950 text-white p-4 max-w-md mx-auto space-y-4 font-sans pb-24 relative">
      {/* MANUAL PAYOUT MODAL */}
      {payoutItem && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4 backdrop-blur-sm">
          <div className="bg-slate-900 border border-slate-700 rounded-3xl p-6 w-full max-w-sm space-y-5 shadow-2xl relative overflow-hidden">
            <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-amber-400 to-emerald-500" />
            <div className="text-center">
              <span className="text-3xl mb-2 block">🏦</span>
              <h3 className="text-lg font-black text-white">Manual Payout Required</h3>
              <p className="text-xs text-slate-400 mt-1">
                Send this money via M-Pesa / Co-op Bank, then confirm below.
              </p>
            </div>
            <div className="bg-slate-950 p-4 rounded-2xl border border-slate-800 space-y-3">
              <div>
                <p className="text-[10px] text-slate-500 uppercase font-bold mb-1">Phone Number</p>
                <div className="flex justify-between items-center">
                  <p className="font-mono text-xl font-black text-white">{payoutItem.phone}</p>
                  <button
                    onClick={() => {
                      navigator.clipboard.writeText(payoutItem.phone || '');
                      showMsg('Phone number copied');
                    }}
                    className="px-3 py-1 bg-slate-800 text-amber-400 text-[10px] font-bold rounded-lg border border-slate-700 flex items-center gap-1"
                  >
                    <Copy className="w-3 h-3" /> Copy
                  </button>
                </div>
              </div>
              <div className="border-t border-slate-800/50 pt-3">
                <p className="text-[10px] text-slate-500 uppercase font-bold mb-1">Amount to Send</p>
                <p className="font-mono text-2xl font-black text-emerald-400">
                  {formatMoney(
                    payoutItem.type.includes('Withdrawal')
                      ? payoutItem.amount - calculateGWF(payoutItem.amount)
                      : payoutItem.amount -
                          (Number(payoutItem.amount * 0.05) + calculateGWF(payoutItem.amount))
                  )}
                </p>
              </div>
            </div>
            <div className="flex flex-col gap-2">
              <button
                onClick={() => {
                  const item = payoutItem;
                  setPayoutItem(null);
                  executeApproval(item);
                }}
                disabled={loading}
                className="w-full py-3.5 bg-emerald-500 text-slate-950 font-black rounded-xl text-sm disabled:opacity-50"
              >
                ✅ I have sent the money
              </button>
              <button
                onClick={() => setPayoutItem(null)}
                className="w-full py-3 bg-slate-800 text-slate-300 font-bold rounded-xl text-sm"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* HEADER */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 backdrop-blur-md shadow-xl space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div
              className={`flex h-10 w-10 items-center justify-center rounded-xl font-black text-slate-950 text-lg ${
                adminMode === 'growpesa' ? 'bg-amber-500' : 'bg-indigo-500 text-white'
              }`}
            >
              {adminMode === 'growpesa' ? 'GR' : 'OK'}
            </div>
            <div>
              <h1 className="text-base font-bold text-white">
                {adminMode === 'growpesa' ? 'GrowPesa Treasurer' : 'Okoa Treasurer'}
              </h1>
              <p className="text-[11px] text-slate-400">{adminUser.phone}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setHideBalances(!hideBalances)}
              className="p-1.5 bg-slate-800 rounded-lg text-slate-300 border border-slate-700"
              title="Hide or show balances"
            >
              {hideBalances ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
            <button
              onClick={handleLogout}
              className="p-1.5 bg-slate-800 rounded-lg text-slate-300 border border-slate-700"
              title="Sign out"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex bg-slate-950 p-1 rounded-xl border border-slate-800">
          <button
            onClick={() => setAdminMode('growpesa')}
            className={`flex-1 py-2 text-xs font-bold rounded-lg ${
              adminMode === 'growpesa' ? 'bg-amber-500 text-slate-950' : 'text-slate-400'
            }`}
          >
            GrowPesa
          </button>
          <button
            onClick={() => setAdminMode('okoa')}
            className={`flex-1 py-2 text-xs font-bold rounded-lg ${
              adminMode === 'okoa' ? 'bg-indigo-500 text-white' : 'text-slate-400'
            }`}
          >
            Okoa Comrade
          </button>
        </div>
      </div>

      {message && (
        <div className="p-3 bg-amber-500/20 border border-amber-500/30 rounded-xl text-amber-300 text-xs font-semibold text-center">
          {message}
        </div>
      )}

      {loadError && (
        <div className="p-3 bg-rose-500/20 border border-rose-500/30 rounded-xl text-rose-300 text-xs font-semibold text-center">
          {loadError}
        </div>
      )}

      {/* ================= GROWPESA MODE ================= */}
      {adminMode === 'growpesa' && (
        <>
          {/* 3 KPI CARDS */}
          <div className="grid grid-cols-1 gap-2">
            <div className="grid grid-cols-2 gap-2">
              <div className="bg-violet-600 p-3 rounded-2xl text-white shadow-md">
                <p className="text-[10px] font-bold uppercase opacity-80">Members' Savings</p>
                <p className="text-base font-black mt-1">{formatMoney(totalMemberSavings)}</p>
                <p className="text-[9px] opacity-80 font-bold mt-0.5">
                  👥 {members.length} members · held for customers
                </p>
              </div>

              <div className="bg-amber-600 p-3 rounded-2xl text-slate-950 shadow-md">
                <p className="text-[10px] font-bold uppercase opacity-80">Treasury Pool</p>
                <p className="text-base font-black mt-1">{formatMoney(mainPool)}</p>
                <p className="text-[9px] opacity-80 font-bold mt-0.5">
                  💰 Cash available in the pool
                </p>
              </div>
            </div>

            <div
              className={`p-3 rounded-2xl shadow-md ${
                pendingOnly.length === 0
                  ? 'bg-emerald-600 text-slate-950'
                  : 'bg-blue-600 text-white'
              }`}
            >
              <div className="flex justify-between items-center">
                <div>
                  <p className="text-[10px] font-bold uppercase opacity-80">Pending Approvals</p>
                  <p className="text-base font-black mt-1">
                    {pendingOnly.length} {pendingOnly.length === 1 ? 'request' : 'requests'}
                  </p>
                  <p className="text-[9px] opacity-80 font-bold mt-0.5">
                    {pendingOnly.length === 0 ? '✅ All caught up!' : 'Needs your review'}
                  </p>
                </div>
                <Clock className="w-6 h-6 opacity-70" />
              </div>
            </div>
          </div>

          {/* 3 TABS */}
          <div className="grid grid-cols-3 gap-1 bg-slate-900/80 p-1 rounded-xl border border-slate-800 text-xs font-bold">
            {(
              [
                { key: 'approvals', label: 'Approvals' },
                { key: 'members', label: 'Members' },
                { key: 'history', label: 'History' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                onClick={() => setActiveAdminTab(tab.key)}
                className={`py-2 rounded-lg ${
                  activeAdminTab === tab.key
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-400'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* ===== APPROVALS TAB ===== */}
          {activeAdminTab === 'approvals' && (
            <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-4 space-y-3">
              <div className="flex justify-between items-center">
                <div>
                  <h3 className="font-bold text-sm text-white">Pending Requests</h3>
                  <p className="text-[10px] text-slate-400">
                    Tap Approve twice to confirm — prevents mistakes
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={fetchOverview}
                    className="p-1.5 bg-slate-800 rounded-lg text-slate-300 border border-slate-700"
                    title="Refresh"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={downloadSystemCSV}
                    className="text-[10px] text-emerald-400 font-bold flex items-center gap-1"
                  >
                    <Download className="w-3 h-3" /> Export CSV
                  </button>
                </div>
              </div>

              {/* Plain filter pills */}
              <div className="flex gap-1.5 overflow-x-auto pb-1">
                {(
                  [
                    { key: 'all', label: 'All' },
                    { key: 'deposits', label: 'Deposits' },
                    { key: 'withdrawals', label: 'Withdrawals' },
                    { key: 'loans', label: 'Loans' },
                    { key: 'repayments', label: 'Repayments' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.key}
                    onClick={() => setActiveFilter(f.key)}
                    className={`px-3 py-1 rounded-full text-[10px] font-bold whitespace-nowrap border ${
                      activeFilter === f.key
                        ? 'bg-amber-500 text-slate-950 border-amber-400'
                        : 'bg-slate-950 text-slate-400 border-slate-800'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              {filteredQueue.length === 0 ? (
                <div className="text-center py-8 space-y-2">
                  <CheckCircle2 className="w-9 h-9 text-emerald-500 mx-auto" />
                  <p className="text-xs font-bold text-slate-300">
                    All caught up — no pending requests to review.
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {filteredQueue.map((item) => {
                    const armed = confirmApproveId === item.id;
                    return (
                      <div
                        key={item.id}
                        className="rounded-2xl bg-slate-950 border border-slate-800 p-3 space-y-2"
                      >
                        <div className="flex justify-between items-start gap-2">
                          <div className="min-w-0">
                            <p className="text-xs font-black text-white truncate">
                              {plainTypeLabel(item.type)}
                            </p>
                            <p className="text-[10px] font-mono text-amber-400 mt-0.5">
                              {item.phone}
                            </p>
                            <p className="text-[9px] text-slate-500 mt-0.5 truncate">
                              {item.date} · {item.code}
                            </p>
                          </div>
                          <p className="text-base font-black text-emerald-400 shrink-0">
                            {formatMoney(item.amount)}
                          </p>
                        </div>

                        {item.smsMessage && (
                          <div className="p-2 rounded-lg bg-slate-900 border border-slate-800 text-[10px] text-slate-300 font-mono break-words">
                            {item.smsMessage}
                          </div>
                        )}

                        {/* Compact action row — shrunk + double-confirm */}
                        <div className="flex items-center justify-end gap-2 pt-1">
                          <button
                            onClick={() => {
                              setConfirmApproveId(null);
                              handleReject(item);
                            }}
                            disabled={loading}
                            className="px-3 py-1.5 bg-rose-500/15 text-rose-400 font-bold rounded-lg text-[10px] disabled:opacity-50"
                          >
                            Reject
                          </button>

                          {armed ? (
                            <button
                              onClick={() => {
                                setConfirmApproveId(null);
                                handleApproveClick(item);
                              }}
                              disabled={loading}
                              className="px-3.5 py-1.5 bg-amber-400 text-slate-950 font-black rounded-lg text-[10px] animate-pulse disabled:opacity-50"
                            >
                              Confirm ✓
                            </button>
                          ) : (
                            <button
                              onClick={() => {
                                setConfirmApproveId(item.id);
                                setTimeout(() => {
                                  setConfirmApproveId((cur) => (cur === item.id ? null : cur));
                                }, 3500);
                              }}
                              disabled={loading}
                              className="px-3.5 py-1.5 bg-emerald-500/90 text-slate-950 font-black rounded-lg text-[10px] disabled:opacity-50"
                            >
                              {approveButtonLabel(item.type)}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ===== MEMBERS TAB ===== */}
          {activeAdminTab === 'members' && (
            <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-4 space-y-3">
              <div className="flex justify-between items-center">
                <div>
                  <h3 className="font-bold text-sm text-white">All Members</h3>
                  <p className="text-[10px] text-slate-400">
                    {members.length} registered customers
                  </p>
                </div>
                <button
                  onClick={downloadSystemCSV}
                  className="text-[10px] text-emerald-400 font-bold flex items-center gap-1"
                >
                  <Download className="w-3 h-3" /> Export CSV
                </button>
              </div>

              <div className="relative">
                <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search by name or phone..."
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500"
                />
              </div>

              <div className="space-y-2 max-h-[55vh] overflow-y-auto">
                {filteredMembers.map((m) => (
                  <div
                    key={m.phone}
                    className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex justify-between items-center text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-white truncate">{m.full_name}</p>
                      <p className="text-[10px] text-slate-400 font-mono">{m.phone}</p>
                    </div>
                    <div className="text-right flex items-center gap-2 shrink-0">
                      <div>
                        <p className="font-black text-emerald-400">
                          {formatMoney(m.savings_balance)}
                        </p>
                        <p className="text-[9px] text-slate-500">Savings</p>
                      </div>
                      <button
                        onClick={() => downloadLedgerCSV(m.phone, m.full_name)}
                        className="p-2 bg-slate-800 text-amber-400 rounded-lg"
                        title="Export member history"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
                {filteredMembers.length === 0 && (
                  <p className="text-xs text-slate-500 text-center py-6">
                    No members match “{searchQuery}”.
                  </p>
                )}
              </div>
            </div>
          )}

          {/* ===== HISTORY TAB ===== */}
          {activeAdminTab === 'history' && (
            <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-4 space-y-3">
              <div className="flex justify-between items-center">
                <div>
                  <h3 className="font-bold text-sm text-white">Recent Transactions</h3>
                  <p className="text-[10px] text-slate-400">
                    Completed transactions only
                  </p>
                </div>
                <button
                  onClick={downloadSystemCSV}
                  className="text-[10px] text-emerald-400 font-bold flex items-center gap-1"
                >
                  <Download className="w-3 h-3" /> Export CSV
                </button>
              </div>

              <div className="space-y-2 max-h-[60vh] overflow-y-auto">
                {recentCompleted.length === 0 ? (
                  <p className="text-xs text-slate-500 text-center py-6">
                    No history yet.
                  </p>
                ) : (
                  recentCompleted.map((item) => {
                    const isCredit =
                      item.type.includes('Deposit') ||
                      item.type.includes('Repayment') ||
                      item.type.includes('Sweep') ||
                      item.type.includes('Claim');
                    const isRejected = item.status === 'REJECTED';
                    return (
                      <div
                        key={item.id}
                        className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex justify-between items-center text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-bold text-white truncate">
                            {plainTypeLabel(item.type)}
                          </p>
                          <p className="text-[10px] text-slate-500 truncate">
                            {item.date} · {item.phone || '—'} · {item.code}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <p
                            className={`font-black ${
                              isRejected
                                ? 'text-slate-500 line-through'
                                : isCredit
                                ? 'text-emerald-400'
                                : 'text-amber-400'
                            }`}
                          >
                            {isCredit ? '+' : '-'}
                            {formatMoney(item.amount)}
                          </p>
                          <p
                            className={`text-[9px] font-bold ${
                              isRejected ? 'text-rose-400' : 'text-emerald-500'
                            }`}
                          >
                            {item.status}
                          </p>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </>
      )}

      {/* ================= OKOA MODE ================= */}
      {adminMode === 'okoa' && (
        <>
          <div className="grid grid-cols-2 gap-2">
            <div className="bg-indigo-600 p-3 rounded-2xl text-white shadow-md">
              <p className="text-[10px] font-bold uppercase opacity-80">Pending Payouts</p>
              <p className="text-base font-black mt-1">{okoaWithdrawals.length}</p>
              <p className="text-[9px] opacity-80">Waiting for approval</p>
            </div>
            <div className="bg-slate-800 p-3 rounded-2xl text-white shadow-md">
              <p className="text-[10px] font-bold uppercase opacity-80">Creators</p>
              <p className="text-base font-black mt-1">{okoaCreators.length}</p>
              <p className="text-[9px] opacity-80">Active Okoa links</p>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-1 bg-slate-900/80 p-1 rounded-xl border border-slate-800 text-xs font-bold">
            <button
              onClick={() => setOkoaTab('payouts')}
              className={`py-2 rounded-lg flex items-center justify-center gap-1 ${
                okoaTab === 'payouts' ? 'bg-indigo-500 text-white' : 'text-slate-400'
              }`}
            >
              <Wallet className="w-3 h-3" /> Payouts
            </button>
            <button
              onClick={() => setOkoaTab('creators')}
              className={`py-2 rounded-lg flex items-center justify-center gap-1 ${
                okoaTab === 'creators' ? 'bg-indigo-500 text-white' : 'text-slate-400'
              }`}
            >
              <Users className="w-3 h-3" /> Creators
            </button>
            <button
              onClick={() => setOkoaTab('tips')}
              className={`py-2 rounded-lg flex items-center justify-center gap-1 ${
                okoaTab === 'tips' ? 'bg-indigo-500 text-white' : 'text-slate-400'
              }`}
            >
              <Activity className="w-3 h-3" /> Tips
            </button>
          </div>

          {okoaTab === 'payouts' && (
            <div className="space-y-3">
              {okoaWithdrawals.length === 0 ? (
                <div className="rounded-2xl bg-slate-900 border border-slate-800 p-8 text-center">
                  <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto mb-2" />
                  <p className="text-xs font-bold text-slate-300">
                    All caught up — no pending Okoa payouts.
                  </p>
                </div>
              ) : (
                okoaWithdrawals.map((w) => (
                  <div
                    key={w.id}
                    className="rounded-2xl bg-slate-900 border border-indigo-500/30 p-3 space-y-2"
                  >
                    <div className="flex justify-between items-start">
                      <div className="min-w-0">
                        <p className="font-bold text-white text-xs truncate">
                          {w.okoa_creators?.full_name || 'Creator'}
                        </p>
                        <p className="text-[10px] text-slate-400 font-mono">
                          {w.okoa_creators?.phone}
                        </p>
                        <p className="text-[9px] text-slate-500 mt-0.5">
                          Ref: {w.reference}
                        </p>
                      </div>
                      <span className="text-base font-black text-indigo-400 shrink-0">
                        {formatMoney(w.amount)}
                      </span>
                    </div>
                    <div className="flex items-center justify-end gap-2 pt-1">
                      <button
                        onClick={() => handleRejectOkoaWithdrawal(w)}
                        disabled={loading}
                        className="px-3 py-1.5 bg-rose-500/15 text-rose-400 font-bold rounded-lg text-[10px] disabled:opacity-50"
                      >
                        Reject
                      </button>
                      <button
                        onClick={() => handleApproveOkoaWithdrawal(w)}
                        disabled={loading}
                        className="px-3.5 py-1.5 bg-indigo-500 text-white font-black rounded-lg text-[10px] disabled:opacity-50"
                      >
                        Mark Paid
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {okoaTab === 'creators' && (
            <div className="space-y-2">
              {okoaCreators.length === 0 ? (
                <p className="text-xs text-slate-500 text-center py-8">
                  No Okoa creators yet.
                </p>
              ) : (
                okoaCreators.map((c) => {
                  const wallet = c.okoa_wallets;
                  return (
                    <div
                      key={c.id}
                      className="p-3 rounded-xl bg-slate-900 border border-slate-800 flex justify-between items-center text-xs"
                    >
                      <div>
                        <p className="font-bold text-white">{c.full_name}</p>
                        <p className="text-[10px] text-indigo-400 font-mono">
                          /okoa/{c.username}
                        </p>
                        <p className="text-[9px] text-slate-500">{c.phone}</p>
                      </div>
                      <div className="text-right">
                        <p className="font-black text-emerald-400">
                          {formatMoney(wallet?.pool_balance || 0)}
                        </p>
                        <p className="text-[9px] text-slate-500">
                          Sub: {formatMoney(wallet?.subscription_balance || 0)}
                        </p>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {okoaTab === 'tips' && (
            <div className="space-y-2">
              {okoaTips.length === 0 ? (
                <p className="text-xs text-slate-500 text-center py-8">
                  No tips recorded yet.
                </p>
              ) : (
                okoaTips.map((t) => (
                  <div
                    key={t.id}
                    className="p-3 rounded-xl bg-slate-900 border border-slate-800 flex justify-between items-center text-xs"
                  >
                    <div>
                      <p className="font-bold text-white">
                        {t.okoa_creators?.full_name || 'Creator'}
                      </p>
                      <p className="text-[10px] text-slate-500">
                        {t.donor_phone} · {new Date(t.created_at).toLocaleTimeString()}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="font-black text-emerald-400">
                        +{formatMoney(t.amount)}
                      </p>
                      <p
                        className={`text-[9px] font-bold ${
                          t.status === 'COMPLETED'
                            ? 'text-emerald-500'
                            : t.status === 'PENDING'
                            ? 'text-amber-500'
                            : 'text-rose-500'
                        }`}
                      >
                        {t.status}
                      </p>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </>
      )}

      <PushNotificationManager userPhone={adminUser.phone} />
    </div>
  );
}