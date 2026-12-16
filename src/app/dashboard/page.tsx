'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import InstallPrompt from '@/components/InstallPrompt';
import { PushNotificationManager } from '@/components/PushNotificationManager';
import { useBiometrics } from '@/components/BiometricLock';
import { ThemeToggle } from '@/components/ThemeToggle';
import { MinesGame } from '@/components/MinesGame';
import { CrashGame } from '@/components/CrashGame';
import { MatchLab } from '@/components/MatchLab';
import { OkoaModule } from '@/components/OkoaModule';
import { supabase } from '@/lib/supabase/client';
import {
  Settings, X, Bell, Shield, LogOut, Fingerprint, PlusCircle, Copy,
  Camera, Trash2, CheckCircle2, Eye, EyeOff, ArrowLeft, Lock, Landmark,
  TrendingUp, Gamepad2, Heart, Wallet, Sparkles, Rocket, Bomb, Receipt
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
  joined_at?: string;
  account_status?: string;
  loan_limit?: number;
  total_deposited?: number;
  referrals_rewarded_count?: number;
  referral_code?: string;
  avatar_url?: string;
  gambling_balance?: number;
}

interface GameTx {
  id: string;
  phone: string;
  reference: string;
  type: string;
  amount: number;
  status: string;
  created_at: string;
}

interface PackageTier {
  id: number;
  name: string;
  entry: number;
  dailyLimit: number;
  lockDays: number;
  groupCut: number;
  netSweep: number;
  icon: string;
  totalPayout: number;
  roi: number;
}

interface ActiveSubscription {
  tierId: number;
  accumulatedBalance: number;
  startDate: string;
  endDate: string;
  isLocked: boolean;
  lastAccrualDate?: string;
}

interface ActiveLoan {
  id: string;
  requestedAmount: number;
  fee: number;
  gwfFee?: number;
  amountSent: number;
  termWeeks: number;
  interestRate: number;
  interestAmount: number;
  totalRepay: number;
  baseRepay?: number;
  penaltyAmount?: number;
  amountPaid: number;
  status: 'PENDING ADMIN APPROVAL' | 'DISBURSED' | 'APPROVED' | 'ACTIVE' | 'OVERDUE' | 'CLOSED' | 'REJECTED';
  dueDate: string;
  requestedDate?: string;
  phone?: string;
}

const ADMIN_PHONE = '0700413388';
const GROWPESA_X_URL = 'https://x.com/growpesax';

const PACKAGE_TIERS: PackageTier[] = [
  { id: 1, name: 'Bronze', entry: 200, dailyLimit: 20, lockDays: 12, groupCut: 2, netSweep: 18, totalPayout: 240, roi: 40, icon: '🥉' },
  { id: 2, name: 'Silver', entry: 500, dailyLimit: 45, lockDays: 13, groupCut: 4.5, netSweep: 40.5, totalPayout: 585, roi: 85, icon: '🥈' },
  { id: 3, name: 'Gold', entry: 1000, dailyLimit: 70, lockDays: 16, groupCut: 7, netSweep: 63, totalPayout: 1120, roi: 120, icon: '🥇' },
  { id: 4, name: 'Platinum', entry: 2500, dailyLimit: 150, lockDays: 18, groupCut: 15, netSweep: 135, totalPayout: 2700, roi: 200, icon: '💠' },
  { id: 5, name: 'Diamond', entry: 5000, dailyLimit: 200, lockDays: 28, groupCut: 20, netSweep: 180, totalPayout: 5600, roi: 600, icon: '💎' },
  { id: 6, name: 'Black Diamond', entry: 10000, dailyLimit: 700, lockDays: 15, groupCut: 70, netSweep: 630, totalPayout: 10500, roi: 500, icon: '👑' },
];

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

function generateReferralCode(name: string) {
  const namePart = name.trim().split(' ')[0].slice(-3).toUpperCase().padEnd(3, 'X');
  const numPart = Math.floor(100 + Math.random() * 900);
  return `${numPart}-${namePart}`;
}

function urlBase64ToUint8Array(base64String: string) {
  const padding = '='.repeat((4 - base64String.length % 4) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) outputArray[i] = rawData.charCodeAt(i);
  return outputArray;
}

export default function DashboardPage() {
  const isReviewMode = process.env.NEXT_PUBLIC_TUMA_REVIEW_MODE === 'true';

  const [user, setUser] = useState<MemberUser | null>(null);
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login');

  const [loginPhone, setLoginPhone] = useState('');
  const [loginPin, setLoginPin] = useState('');
  const [regName, setRegName] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regPin, setRegPin] = useState('');
  const [regConfirmPin, setRegConfirmPin] = useState('');
  const [regReferral, setRegReferral] = useState('');
  const [regIsAdult, setRegIsAdult] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [showLoginPin, setShowLoginPin] = useState(false);
  const [showNewPin, setShowNewPin] = useState(false);
  const [newPin, setNewPin] = useState('');

  const [showSettings, setShowSettings] = useState(false);
  const [showAvatarModal, setShowAvatarModal] = useState(false);
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);
  const [showAllActivity, setShowAllActivity] = useState(false);
  const [notifGranted, setNotifGranted] = useState(false);
  const [hideBalances, setHideBalances] = useState(false);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const lastActivityRef = useRef(0);
  const [todayStr, setTodayStr] = useState('');
  const [daysActive, setDaysActive] = useState(0);

  const [activeView, setActiveView] = useState<'home' | 'packages' | 'vault' | 'withdraw' | 'loans' | 'okoa' | 'casino' | 'matchlab'>('home');

  const [mainPool, setMainPool] = useState<number>(0);
  const [activeSubscriptions, setActiveSubscriptions] = useState<ActiveSubscription[]>([]);
  const [activeLoan, setActiveLoan] = useState<ActiveLoan | null>(null);

  const [lockAmountInput, setLockAmountInput] = useState('');
  const [lockDateInput, setLockDateInput] = useState('');

  const [loanAmountInput, setLoanAmountInput] = useState('1000');
  const [loanTermWeeks, setLoanTermWeeks] = useState(4);

  const [repayPhoneInput, setRepayPhoneInput] = useState('');
  const [repayAmountInput, setRepayAmountInput] = useState('');
  const [repayMode, setRepayMode] = useState<'stk' | 'sms'>('stk');
  const [repaySmsText, setRepaySmsText] = useState('');

  const [message, setMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [isPushing, setIsPushing] = useState(false);

  const [depositAmountInput, setDepositAmountInput] = useState('');
  const [phoneInput, setPhoneInput] = useState('');
  const [withdrawAmountInput, setWithdrawAmountInput] = useState('');

  const [isDepositOpen, setIsDepositOpen] = useState(false);

  const [activeSmsInputId, setActiveSmsInputId] = useState<string | null>(null);
  const [pastedSmsText, setPastedSmsText] = useState('');
  const [manualSmsText, setManualSmsText] = useState('');
  const [showManualDeposit, setShowManualDeposit] = useState(false);

  const [ledger, setLedger] = useState<LedgerItem[]>([]);

  // ===== CASINO STATE =====
  const [gameTransactions, setGameTransactions] = useState<GameTx[]>([]);
  const [showTopupModal, setShowTopupModal] = useState(false);
  const [gameTopupAmount, setGameTopupAmount] = useState('');
  const [gameTopupPhone, setGameTopupPhone] = useState('');
  const [isTopuping, setIsTopuping] = useState(false);
  const [showMoveModal, setShowMoveModal] = useState(false);
  const [moveAmount, setMoveAmount] = useState('');
  const [casinoTab, setCasinoTab] = useState<'crash' | 'mines' | 'history'>('crash');

  const { isEnabled: bioEnabled, isSupported: bioSupported, enableBiometrics, disableBiometrics, loginWithBiometrics } = useBiometrics();
  const [hasSavedBio, setHasSavedBio] = useState(false);

  const loanRef = useRef<ActiveLoan | null>(null);
  useEffect(() => { loanRef.current = activeLoan; }, [activeLoan]);

  const showToast = (type: 'success' | 'error', msg: string) => {
    setToast({ type, message: msg });
    setTimeout(() => setToast(null), 4000);
  };

  useEffect(() => {
    const bioId = localStorage.getItem('growpesa_biometric_id');
    const bioPhone = localStorage.getItem('growpesa_bio_phone');
    if (bioId || bioPhone || bioEnabled) setHasSavedBio(true);
    if ('Notification' in window && Notification.permission === 'granted') setNotifGranted(true);
  }, [bioEnabled]);

  useEffect(() => {
    if (showTopupModal && user?.phone) {
      setGameTopupPhone(user.phone);
    }
  }, [showTopupModal, user?.phone]);

  const notifyAdmin = async (title: string, body: string) => {
    try {
      await fetch('/api/push/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: ADMIN_PHONE, title, body }),
      });
    } catch {}
  };

  const triggerNotification = async (title: string, body: string) => {
    setMessage(body);
    if (user?.phone) {
      try {
        await fetch('/api/push/send', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ phone: user.phone, title, body }),
        });
      } catch {}
    }
  };

  const handleEnableNotifications = async () => {
    if (!('Notification' in window)) return showToast('error', 'Browser does not support notifications.');
    if (Notification.permission === 'denied') {
      return showToast('error', 'Notifications blocked. Reset site permissions in browser settings.');
    }
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') return showToast('error', 'Permission denied.');

    try {
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!),
      });

      if (user?.phone) {
        await supabase.from('push_subscriptions').delete().eq('phone', user.phone);
        const { error } = await supabase.from('push_subscriptions').insert({
          phone: user.phone,
          subscription,
        });
        if (error) return showToast('error', `Database Error: ${error.message}`);
      }
      setNotifGranted(true);
      localStorage.setItem('growpesa_notif_dismissed', 'true');
      showToast('success', 'Push Notifications Enabled! 🚀');
      triggerNotification('Alerts Enabled 🚀', 'You will now receive system notifications.');
    } catch (e: any) {
      showToast('error', `Subscription failed: ${e.message}`);
    }
  };

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const ref = params.get('ref');
    if (ref) { setRegReferral(ref); setAuthMode('signup'); }
  }, []);

  useEffect(() => {
    const saved = localStorage.getItem('growpesa_auth_user');
    if (!saved) return;
    try {
      const parsed = JSON.parse(saved) as MemberUser;
      if (parsed.role === 'admin') { window.location.replace('/admin'); return; }
      const jwt = localStorage.getItem('growpesa_jwt');
      if (!jwt) {
        localStorage.removeItem('growpesa_auth_user');
        return;
      }
      setUser(parsed);
      setPhoneInput(parsed.phone);
      lastActivityRef.current = Date.now();
    } catch {}
  }, []);

  useEffect(() => {
    const update = () => setTodayStr(new Date().toISOString().split('T')[0]);
    update();
    const interval = setInterval(update, 60000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    if (!user?.joined_at) return setDaysActive(0);
    const joinedMs = new Date(user.joined_at).getTime();
    setDaysActive(isNaN(joinedMs) ? 0 : Math.max(0, Math.floor((Date.now() - joinedMs) / 86400000)));
  }, [user?.joined_at]);

  useEffect(() => {
    if (!user) return;
    lastActivityRef.current = Date.now();
    const interval = setInterval(() => {
      if (Date.now() - lastActivityRef.current > 300000) {
        setUser(null); setLedger([]); setActiveSubscriptions([]); setActiveLoan(null); setMainPool(0);
        localStorage.removeItem('growpesa_auth_user');
        localStorage.removeItem('growpesa_jwt');
        localStorage.removeItem('okoa_jwt');
        localStorage.removeItem('okoa_creator');
        setMessage('Logged out due to 5 minutes inactivity.');
        setAuthMode('login');
      }
    }, 10000);
    const reset = () => { lastActivityRef.current = Date.now(); };
    window.addEventListener('mousemove', reset);
    window.addEventListener('touchstart', reset);
    window.addEventListener('keydown', reset);
    return () => {
      clearInterval(interval);
      window.removeEventListener('mousemove', reset);
      window.removeEventListener('touchstart', reset);
      window.removeEventListener('keydown', reset);
    };
  }, [user?.phone]);

  useEffect(() => { if (user) setRepayPhoneInput(user.phone); }, [user?.phone]);

  useEffect(() => {
    if (!user || activeView !== 'casino') return;
    fetchGameTransactions(user.phone);
    const interval = setInterval(() => fetchGameTransactions(user.phone), 5000);
    return () => clearInterval(interval);
  }, [user?.phone, activeView]);

  const fetchGameTransactions = async (phone: string) => {
    const { data } = await supabase
      .from('game_transactions')
      .select('*')
      .eq('phone', phone)
      .order('created_at', { ascending: false })
      .limit(20);
    if (data) setGameTransactions(data);
  };

  const loadLocal = (u: MemberUser) => {
    const savedLedger = localStorage.getItem(`growpesa_ledger_${u.phone}`);
    if (savedLedger) { try { setLedger(JSON.parse(savedLedger)); } catch {} }
    const savedSavings = localStorage.getItem(`growpesa_savings_${u.phone}`);
    if (savedSavings) setMainPool(Number(savedSavings) || 0);
    const savedSubs = localStorage.getItem(`growpesa_subs_${u.phone}`);
    if (savedSubs) { try { setActiveSubscriptions(JSON.parse(savedSubs)); } catch {} }
    const savedLoan = localStorage.getItem(`growpesa_loan_${u.phone}`);
    if (savedLoan) {
      try {
        const parsed: ActiveLoan = JSON.parse(savedLoan);
        if (parsed.status !== 'CLOSED' && parsed.status !== 'REJECTED' && parsed.amountPaid < parsed.totalRepay) {
          setActiveLoan(parsed);
        }
      } catch {}
    }
  };

  const submitToServerQueue = async (item: LedgerItem) => {
    try {
      await supabase.from('ledger_items').upsert({
        id: String(item.id),
        phone: item.phone || user?.phone || '0700000000',
        type: item.type,
        amount: Number(item.amount),
        date: item.date,
        status: item.status,
        code: item.code,
        sms_message: item.smsMessage || item.sms_message || null,
      });
    } catch (e: any) { console.error('Sync submit error:', e.message); }
  };

  const saveLedger = async (newLedger: LedgerItem[], syncItem?: LedgerItem) => {
    if (!user) return;
    setLedger(newLedger);
    localStorage.setItem(`growpesa_ledger_${user.phone}`, JSON.stringify(newLedger));
    if (syncItem) await submitToServerQueue(syncItem);
    window.dispatchEvent(new Event('growpesa_sync'));
  };

  const updateMainPool = async (newPoolAmount: number): Promise<boolean> => {
    if (!user) return false;
    const rounded = Number(newPoolAmount);
    const delta = rounded - mainPool;
    if (delta === 0) return true;

    setMainPool(rounded);
    localStorage.setItem(`growpesa_savings_${user.phone}`, String(rounded));

    try {
      const { data, error } = await supabase.rpc('increment_member_savings', { p_phone: user.phone, p_delta: delta });
      if (error) {
        const { error: updErr } = await supabase.from('members').update({ savings_balance: rounded }).eq('phone', user.phone);
        if (updErr) {
          setMainPool(rounded - delta);
          setMessage(`Could not save balance: ${updErr.message}`);
          return false;
        }
      } else if (typeof data === 'number') {
        setMainPool(Number(data));
        localStorage.setItem(`growpesa_savings_${user.phone}`, String(data));
      }
    } catch {
      setMainPool(rounded - delta);
      return false;
    }
    window.dispatchEvent(new Event('growpesa_sync'));
    return true;
  };

  const saveLoanState = (loan: ActiveLoan | null) => {
    if (!user) return;
    setActiveLoan(loan);
    loanRef.current = loan;
    if (loan && loan.status !== 'CLOSED' && loan.status !== 'REJECTED') {
      localStorage.setItem(`growpesa_loan_${user.phone}`, JSON.stringify(loan));
    } else {
      localStorage.removeItem(`growpesa_loan_${user.phone}`);
    }
  };

  const syncFromServer = useCallback(async (currentUser: MemberUser) => {
    try {
      const { data: memberData } = await supabase
        .from('members')
        .select('savings_balance, total_deposited, account_status, loan_limit, referrals_rewarded_count, referral_code, avatar_url, gambling_balance')
        .eq('phone', currentUser.phone)
        .single();

      if (memberData) {
        const savings = Number(memberData.savings_balance) || 0;
        setMainPool((prev) => (prev === savings ? prev : savings));
        setUser((prev) => {
          if (!prev) return null;
          return {
            ...prev,
            account_status: memberData.account_status,
            loan_limit: Number(memberData.loan_limit) || 0,
            total_deposited: Number(memberData.total_deposited) || 0,
            referrals_rewarded_count: Number(memberData.referrals_rewarded_count) || 0,
            referral_code: memberData.referral_code || prev.referral_code,
            avatar_url: memberData.avatar_url || prev.avatar_url,
            gambling_balance: Number(memberData.gambling_balance) || 0,
          };
        });
      }

      const { data: queueData } = await supabase
        .from('ledger_items')
        .select('*')
        .eq('phone', currentUser.phone)
        .order('created_at', { ascending: false });

      const serverQueue = queueData || [];
      const mappedQueue = serverQueue.map((row: any) => ({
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

      setLedger(mappedQueue);

      const rebuiltSubs: ActiveSubscription[] = [];
      const today = new Date().toISOString().split('T')[0];
      PACKAGE_TIERS.forEach((tier) => {
        const entryIdx = mappedQueue.findIndex(
          (i) => i.type.includes(`Package Entry (${tier.name})`) && i.status === 'COMPLETED'
        );
        if (entryIdx === -1) return;

        const latestEntry = mappedQueue[entryIdx];
        const entryDate = latestEntry.date;

        const newerItems = mappedQueue.slice(0, entryIdx);

        const hasClaim = newerItems.some(
          (i) => i.type.includes(`Package Claim (${tier.name})`) && i.status === 'COMPLETED'
        );
        if (hasClaim) return;

        const latestSweep = newerItems.find(
          (i) => i.type.includes(`Tier Sweep (${tier.name})`) && i.status === 'COMPLETED'
        );
        const baseDate = latestSweep ? latestSweep.date : entryDate;

        const end = new Date(entryDate);
        end.setDate(end.getDate() + tier.lockDays + 3);
        const endDate = end.toISOString().split('T')[0];

        const startMs = new Date(baseDate).getTime();
        const effectiveEndMs = Math.min(new Date(today).getTime(), end.getTime());
        const daysElapsed = Math.max(0, Math.floor((effectiveEndMs - startMs) / 86400000));
        const balance = Math.min(daysElapsed * tier.dailyLimit, tier.totalPayout);

        rebuiltSubs.push({
          tierId: tier.id,
          accumulatedBalance: balance,
          startDate: entryDate,
          endDate,
          isLocked: true,
          lastAccrualDate: baseDate,
        });
      });
      setActiveSubscriptions(rebuiltSubs);

      const currentLoan = loanRef.current;
      if (!currentLoan) {
        const totalBorrowed = serverQueue.filter((i) => i.type.includes('Loan Request') && i.status === 'COMPLETED').reduce((s, i) => s + Number(i.amount), 0);
        const totalRepaid = serverQueue.filter((i) => i.type.includes('Loan Repayment') && i.status === 'COMPLETED').reduce((s, i) => s + Number(i.amount), 0);
        if (totalBorrowed > totalRepaid) {
          const latestLoan = serverQueue.find((i) => i.type.includes('Loan Request') && i.status === 'COMPLETED');
          if (latestLoan) {
            const reqAmt = Number(latestLoan.amount);
            const fee = reqAmt * 0.05;
            const gwf = calculateGWF(reqAmt);
            const baseRepay = reqAmt + reqAmt * 0.10;
            const due = new Date(latestLoan.date);
            due.setDate(due.getDate() + 28);
            const rebuilt: ActiveLoan = {
              id: latestLoan.code,
              requestedAmount: reqAmt,
              fee: fee + gwf,
              gwfFee: gwf,
              amountSent: reqAmt - fee - gwf,
              termWeeks: 4,
              interestRate: 0.10,
              interestAmount: reqAmt * 0.10,
              totalRepay: baseRepay,
              baseRepay,
              penaltyAmount: 0,
              amountPaid: totalRepaid,
              status: 'ACTIVE',
              dueDate: due.toISOString().split('T')[0],
              requestedDate: latestLoan.created_at || latestLoan.date,
              phone: currentUser.phone,
            };
            setActiveLoan(rebuilt);
            loanRef.current = rebuilt;
          }
        }
      } else {
        if (currentLoan.status === 'ACTIVE' || currentLoan.status === 'OVERDUE') {
          const todayDate = new Date(new Date().toISOString().split('T')[0]);
          const dueDate = new Date(currentLoan.dueDate);
          let newPenalty = 0;
          if (todayDate > dueDate) {
            const daysLate = Math.floor((todayDate.getTime() - dueDate.getTime()) / 86400000);
            newPenalty = Number(currentLoan.requestedAmount * 0.005 * daysLate);
          }
          const baseAmount = currentLoan.baseRepay || currentLoan.totalRepay - (currentLoan.penaltyAmount || 0);
          const newTotalRepay = baseAmount + newPenalty;
          if (newTotalRepay !== currentLoan.totalRepay) {
            setActiveLoan({ ...currentLoan, baseRepay: baseAmount, penaltyAmount: newPenalty, totalRepay: newTotalRepay, status: newPenalty > 0 ? 'OVERDUE' : 'ACTIVE' });
          }
        }
        if (currentLoan.status === 'PENDING ADMIN APPROVAL') {
          const loanItem = serverQueue.find((i) => String(i.code) === currentLoan.id);
          if (loanItem?.status === 'COMPLETED') setActiveLoan({ ...currentLoan, status: 'ACTIVE' });
          else if (loanItem?.status === 'REJECTED') setActiveLoan(null);
        }
      }
    } catch (err: any) {
      console.error('Sync error:', err.message);
    }
  }, []);

  useEffect(() => {
    if (!user) return;
    loadLocal(user);
    syncFromServer(user);
    const interval = setInterval(() => syncFromServer(user), 5000);
    return () => clearInterval(interval);
  }, [user?.phone, syncFromServer]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    const cleanPhone = loginPhone.trim();
    const cleanPin = loginPin.trim();
    if (cleanPhone.length < 10) return setAuthError('Enter a valid 10-digit phone.');
    if (cleanPin.length < 4) return setAuthError('Enter your 4-digit PIN.');

    setLoading(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: cleanPhone, pin: cleanPin }),
      });
      const data = await res.json();
      setLoading(false);
      if (!res.ok || !data.success) {
        return setAuthError(data.error || 'Login failed.');
      }

      if (data.token) localStorage.setItem('growpesa_jwt', data.token);

      if (data.user.role === 'admin') {
        localStorage.setItem('growpesa_auth_user', JSON.stringify(data.user));
        document.cookie = 'growpesa_admin_token=secure_admin_6200; path=/; max-age=86400; SameSite=Lax';
        if (data.token) {
          document.cookie = `growpesa_admin_jwt=${data.token}; path=/; max-age=86400; SameSite=Lax`;
        }
        window.location.replace('/admin');
        return;
      }

      const loggedInUser: MemberUser = {
        phone: data.user.phone,
        name: data.user.name,
        role: data.user.role,
        joined_at: data.user.joined_at,
        account_status: data.user.account_status,
        loan_limit: data.user.loan_limit,
        total_deposited: data.user.total_deposited,
        referrals_rewarded_count: data.user.referrals_rewarded_count,
        referral_code: data.user.referral_code,
        avatar_url: data.user.avatar_url,
        gambling_balance: data.user.gambling_balance,
      };
      localStorage.setItem('growpesa_auth_user', JSON.stringify(loggedInUser));
      if (data.okoaToken) localStorage.setItem('okoa_jwt', data.okoaToken);
      if (data.okoaCreator) localStorage.setItem('okoa_creator', JSON.stringify(data.okoaCreator));

      const bioPhone = localStorage.getItem('growpesa_bio_phone');
      const bioId = localStorage.getItem('growpesa_biometric_id');
      if (bioEnabled || bioPhone === loggedInUser.phone || bioId) {
        if (data.token) localStorage.setItem('growpesa_bio_token', data.token);
        localStorage.setItem('growpesa_bio_user', JSON.stringify(loggedInUser));
      }

      setUser(loggedInUser);
      setPhoneInput(loggedInUser.phone);
      lastActivityRef.current = Date.now();
    } catch {
      setLoading(false);
      setAuthError('Connection error. Please try again.');
    }
  };

  const handleBiometricLogin = async () => {
    setAuthError(null);
    setLoading(true);
    const savedPhone = await loginWithBiometrics();
    if (!savedPhone) {
      setLoading(false);
      return setAuthError('Biometric login failed.');
    }

    const bioJwt = localStorage.getItem('growpesa_bio_token');
    const bioUserRaw = localStorage.getItem('growpesa_bio_user');
    const storedJwt = localStorage.getItem('growpesa_jwt');
    const storedUserRaw = localStorage.getItem('growpesa_auth_user');

    const jwtToUse = bioJwt || storedJwt;
    const userToUseRaw = bioUserRaw || storedUserRaw;

    if (!jwtToUse || !userToUseRaw) {
      setLoading(false);
      return setAuthError('Please log in with your PIN once to enable biometric login.');
    }

    try {
      const parsed = JSON.parse(userToUseRaw) as MemberUser;
      if (parsed.phone !== savedPhone) {
        setLoading(false);
        return setAuthError('Biometric mismatch. Please log in with PIN.');
      }
      localStorage.setItem('growpesa_jwt', jwtToUse);
      localStorage.setItem('growpesa_auth_user', JSON.stringify(parsed));
      setUser(parsed);
      setPhoneInput(parsed.phone);
      lastActivityRef.current = Date.now();
      setLoading(false);
    } catch {
      setLoading(false);
      setAuthError('Could not restore session. Please log in with PIN.');
    }
  };

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    const cleanPhone = regPhone.trim();
    const cleanReferral = regReferral.trim();
    if (!regName.trim()) return setAuthError('Enter your full name.');
    if (cleanPhone.length < 10) return setAuthError('Enter a valid 10-digit phone.');
    if (regPin.length !== 4) return setAuthError('PIN must be 4 digits.');
    if (regPin !== regConfirmPin) return setAuthError('PINs do not match.');
    if (!regIsAdult) return setAuthError('Confirm you are above 18.');

    setLoading(true);
    try {
      const res = await fetch('/api/auth/signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: regName.trim(),
          phone: cleanPhone,
          pin: regPin,
          referralCode: cleanReferral || undefined,
          isAdult: regIsAdult,
        }),
      });
      const data = await res.json();
      setLoading(false);
      if (!res.ok || !data.success) {
        return setAuthError(data.error || 'Signup failed.');
      }
      setAuthMode('login');
      setLoginPhone(cleanPhone);
      showToast('success', 'Registration successful! Please log in.');
    } catch {
      setLoading(false);
      setAuthError('Connection error. Please try again.');
    }
  };

  const handleChangePin = async () => {
    if (!user) return;
    if (newPin.length !== 4) return showToast('error', 'PIN must be 4 digits.');
    const { error } = await supabase.from('members').update({ pin: newPin }).eq('phone', user.phone);
    if (error) return showToast('error', 'Failed to update PIN.');
    showToast('success', 'PIN updated!');
    setNewPin(''); setShowSettings(false);
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !user) return;
    if (file.size > 10 * 1024 * 1024) return showToast('error', 'Max size 10MB.');
    setIsUploadingAvatar(true);
    try {
      const fileExt = file.name.split('.').pop();
      const fileName = user.phone + '-' + Date.now() + '.' + fileExt;
      const { error: upErr } = await supabase.storage.from('avatars').upload(fileName, file);
      if (upErr) throw upErr;
      const { data: { publicUrl } } = supabase.storage.from('avatars').getPublicUrl(fileName);
      await supabase.from('members').update({ avatar_url: publicUrl }).eq('phone', user.phone);
      const updated = { ...user, avatar_url: publicUrl };
      setUser(updated);
      localStorage.setItem('growpesa_auth_user', JSON.stringify(updated));
      if (localStorage.getItem('growpesa_bio_user')) {
        localStorage.setItem('growpesa_bio_user', JSON.stringify(updated));
      }
      showToast('success', 'Profile picture updated!');
      setShowAvatarModal(false);
    } catch (err: any) {
      showToast('error', 'Upload failed: ' + err.message);
    } finally {
      setIsUploadingAvatar(false);
    }
  };

  const handleDeleteAvatar = async () => {
    if (!user) return;
    await supabase.from('members').update({ avatar_url: null }).eq('phone', user.phone);
    const updated = { ...user, avatar_url: null };
    setUser(updated);
    localStorage.setItem('growpesa_auth_user', JSON.stringify(updated));
    if (localStorage.getItem('growpesa_bio_user')) {
      localStorage.setItem('growpesa_bio_user', JSON.stringify(updated));
    }
    showToast('success', 'Profile picture removed.');
    setShowAvatarModal(false);
  };

  const handleLogout = () => {
    setUser(null); setLedger([]); setActiveSubscriptions([]); setActiveLoan(null); setMainPool(0);
    localStorage.removeItem('growpesa_auth_user');
    localStorage.removeItem('growpesa_jwt');
    localStorage.removeItem('okoa_jwt');
    localStorage.removeItem('okoa_creator');
  };

  const handleDeposit = async () => {
    const amt = parseFloat(depositAmountInput);
    if (isNaN(amt) || amt <= 0) return setMessage('Enter a valid deposit amount.');
    const targetPhone = phoneInput.trim() || user?.phone || '';
    if (targetPhone.length < 10) return setMessage('Enter a valid M-Pesa phone number.');

    setIsPushing(true);
    setMessage(`Sending STK push to ${targetPhone}...`);
    const txnId = Date.now().toString();
    const tempReference = `STK-${Math.floor(1000 + Math.random() * 9000)}`;
    const newItem: LedgerItem = {
      id: txnId, type: 'Deposit (STK)', amount: amt,
      date: new Date().toISOString().split('T')[0], status: 'PENDING PIN', code: tempReference, phone: user?.phone,
    };
    await saveLedger([newItem, ...ledger], newItem);

    try {
      const res = await fetch('/api/paybridge/stkpush', {
        method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amount: amt, phone: targetPhone, reference: tempReference }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(JSON.stringify(data));
      const activeReference = data.finalReference || tempReference;
      setLedger((prev) => prev.map((i) => (i.id === txnId ? { ...i, code: activeReference } : i)));
      setMessage(`STK push sent to ${targetPhone}. Enter your M-Pesa PIN.`);

      let attempts = 0;
      const pollInterval = setInterval(async () => {
        attempts++;
        const { data: checkItem } = await supabase.from('ledger_items').select('status').eq('code', activeReference).single();
        if (checkItem?.status === 'COMPLETED') {
          clearInterval(pollInterval); setIsPushing(false);
          triggerNotification('Deposit Successful 🎉', 'Your balance has been updated.');
          syncFromServer(user!);
        } else if (checkItem?.status === 'FAILED') {
          clearInterval(pollInterval); setIsPushing(false);
          triggerNotification('Deposit Failed ❌', 'Transaction was cancelled.');
        } else if (attempts > 20) {
          clearInterval(pollInterval); setIsPushing(false);
          await submitToServerQueue({ ...newItem, code: activeReference, status: 'TIMEOUT / PASTE SMS' });
          triggerNotification('STK Timeout ⏳', 'If money was deducted, paste SMS below.');
          setShowManualDeposit(true);
        }
      }, 3000);
    } catch (err: any) {
      triggerNotification('STK Push Error ❌', `${err?.message || 'unknown'}.`);
      setIsPushing(false); setShowManualDeposit(true);
    }
  };

  const handleDirectSmsSubmit = async () => {
    if (!manualSmsText || manualSmsText.length < 10) return setMessage('Paste a valid M-Pesa SMS.');
    const codeMatch = manualSmsText.match(/\b([A-Z0-9]{10})\b/);
    if (!codeMatch) return setMessage('Could not detect the 10-character M-Pesa code.');
    const extractedCode = codeMatch[1];
    let amt = parseFloat(depositAmountInput);
    const amountMatch = manualSmsText.match(/(?:Ksh|KES|Kshs)\s*([\d,]+(?:\.\d{2})?)/i);
    if (amountMatch && amountMatch[1]) amt = parseFloat(amountMatch[1].replace(/,/g, ''));
    if (isNaN(amt) || amt <= 0) return setMessage('Enter amount above.');

    const item: LedgerItem = {
      id: Date.now().toString(), type: 'Deposit (Manual)', amount: amt,
      date: new Date().toISOString().split('T')[0], status: 'PENDING ADMIN APPROVAL',
      code: extractedCode, smsMessage: manualSmsText, phone: user?.phone,
    };
    await saveLedger([item, ...ledger], item);
    setManualSmsText(''); setShowManualDeposit(false);
    setMessage('Confirmation submitted to Treasurer queue.');
    await notifyAdmin('New Deposit 📥', `Manual deposit from ${user?.phone} for KES ${amt}`);
  };

  const handleSubmitSmsForApproval = async (txnId: string) => {
    if (!pastedSmsText || pastedSmsText.length < 10) return setMessage('Paste a valid SMS.');
    const codeMatch = pastedSmsText.match(/\b([A-Z0-9]{10})\b/);
    if (!codeMatch) return setMessage('Invalid M-Pesa code.');
    const extractedCode = codeMatch[1];
    const updated = ledger.map((item) =>
      item.id === txnId ? { ...item, status: 'PENDING ADMIN APPROVAL', code: extractedCode, smsMessage: pastedSmsText } : item
    );
    await saveLedger(updated);
    setPastedSmsText(''); setActiveSmsInputId(null);
    setMessage('Submitted to Treasurer queue.');
  };

  const handleWithdraw = async () => {
    if (hasUnpaidLoan) return setMessage('Cannot withdraw while you have an active loan.');
    const grossAmt = parseFloat(withdrawAmountInput);
    if (isNaN(grossAmt) || grossAmt < 50) return setMessage('Minimum withdrawal is KES 50.');
    if (grossAmt > mainPool) return setMessage('Insufficient savings balance.');

    const deducted = await updateMainPool(mainPool - grossAmt);
    if (!deducted) return setMessage('Failed to lock funds for withdrawal.');

    const item: LedgerItem = {
      id: Date.now().toString(), type: 'Withdrawal', amount: grossAmt,
      date: new Date().toISOString().split('T')[0], status: 'PENDING ADMIN APPROVAL',
      code: 'WDR-' + Math.floor(1000 + Math.random() * 9000), phone: user?.phone,
    };
    await saveLedger([item, ...ledger], item);
    setWithdrawAmountInput('');
    triggerNotification('Withdrawal Submitted ⏳', `Your request for KES ${grossAmt} is pending approval.`);
    await notifyAdmin('New Withdrawal 💸', `Withdrawal request from ${user?.phone} for KES ${grossAmt}`);
  };

  const handleSweepSub = async (tierId: number) => {
    const sub = activeSubscriptions.find((s) => s.tierId === tierId);
    const tier = PACKAGE_TIERS.find((t) => t.id === tierId);
    if (!sub || !tier || sub.accumulatedBalance <= 0) return setMessage('No balance to sweep.');
    const totalNetSweep = Number(sub.accumulatedBalance * 0.9);
    const saved = await updateMainPool(mainPool + totalNetSweep);
    if (!saved) return;

    const todayStrLocal = new Date().toISOString().split('T')[0];
    const isExpired = todayStrLocal >= sub.endDate;

    const nextSubs = isExpired
      ? activeSubscriptions.filter((s) => s.tierId !== tierId)
      : activeSubscriptions.map((s) =>
          s.tierId === tierId
            ? { ...s, accumulatedBalance: 0, lastAccrualDate: todayStrLocal }
            : s
        );
    setActiveSubscriptions(nextSubs);

    const sweepType = isExpired
      ? `Package Claim (${tier.name})`
      : `Tier Sweep (${tier.name})`;

    const item: LedgerItem = {
      id: Date.now().toString(),
      type: sweepType,
      amount: totalNetSweep,
      date: todayStrLocal,
      status: 'COMPLETED',
      code: (isExpired ? 'CLM-' : 'SWP-') + Math.floor(10000 + Math.random() * 90000),
      phone: user?.phone,
    };
    await saveLedger([item, ...ledger], item);

    setMessage(
      isExpired
        ? `Claimed KES ${totalNetSweep} — package closed 🎉`
        : `Swept KES ${totalNetSweep}. Accrual restarted from today 🚀`
    );
  };

  const handleSubscribeTier = async (tierId: number) => {
    const tier = PACKAGE_TIERS.find((t) => t.id === tierId);
    if (!tier) return;
    if (mainPool < tier.entry) return setMessage(`Insufficient funds. Need KES ${tier.entry}.`);
    const deducted = await updateMainPool(mainPool - tier.entry);
    if (!deducted) return;
    const startDate = new Date().toISOString().split('T')[0];
    const end = new Date();
    end.setDate(end.getDate() + tier.lockDays + 3);
    const endDate = end.toISOString().split('T')[0];
    setActiveSubscriptions([
      ...activeSubscriptions,
      {
        tierId: tier.id,
        accumulatedBalance: 0,
        startDate,
        endDate,
        isLocked: true,
        lastAccrualDate: startDate,
      },
    ]);
    const item: LedgerItem = {
      id: Date.now().toString(),
      type: `Package Entry (${tier.name})`,
      amount: tier.entry,
      date: startDate,
      status: 'COMPLETED',
      code: 'ENT-' + Math.floor(10000 + Math.random() * 90000),
      phone: user?.phone,
    };
    await saveLedger([item, ...ledger], item);
    setMessage(`Subscribed to ${tier.name} for ${tier.lockDays + 3} days.`);
  };

  const handleCreateLock = async () => {
    const amt = parseFloat(lockAmountInput);
    if (isNaN(amt) || amt <= 0) return setMessage('Enter valid amount.');
    if (amt > mainPool) return setMessage('Insufficient funds.');
    if (!lockDateInput) return setMessage('Select unlock date.');
    const diffDays = Math.ceil(Math.abs(new Date(lockDateInput).getTime() - Date.now()) / 86400000);
    if (diffDays < 30) return setMessage('Minimum lock period is 30 days.');
    const deducted = await updateMainPool(mainPool - amt);
    if (!deducted) return;
    const item: LedgerItem = {
      id: Date.now().toString(), type: 'Lock Savings', amount: amt,
      date: new Date().toISOString().split('T')[0], status: 'COMPLETED',
      code: 'LCK-' + Math.floor(10000 + Math.random() * 90000),
      smsMessage: JSON.stringify({ unlockDate: lockDateInput }), phone: user?.phone,
    };
    await saveLedger([item, ...ledger], item);
    setLockAmountInput(''); setLockDateInput('');
    setMessage(`Locked KES ${amt} until ${lockDateInput}.`);
  };

  const handleEmergencyUnlock = async (lockItem: LedgerItem) => {
    const penalty = Number(lockItem.amount * 0.02);
    const amountReturned = lockItem.amount - penalty;
    if (!window.confirm(`Break lock? 2% penalty (KES ${penalty}). You get KES ${amountReturned}.`)) return;
    await updateMainPool(mainPool + amountReturned);
    const recordItem: LedgerItem = {
      id: Date.now().toString(), type: 'Lock Emergency Withdraw', amount: amountReturned,
      date: new Date().toISOString().split('T')[0], status: 'COMPLETED',
      code: 'EMG-' + Math.floor(10000 + Math.random() * 90000), phone: user?.phone,
    };
    await saveLedger([recordItem, ...ledger], recordItem);
    setMessage(`Emergency unlock done. KES ${amountReturned} returned.`);
  };

  const handleClaimMaturedLock = async (lockItem: LedgerItem) => {
    const start = new Date(lockItem.date);
    let meta: any = {};
    try { meta = JSON.parse(lockItem.smsMessage || lockItem.sms_message || '{}'); } catch {}
    const unlockDate = new Date(meta.unlockDate || lockItem.date);
    const daysLocked = Math.max(30, Math.floor((unlockDate.getTime() - start.getTime()) / 86400000));
    const interest = Number(lockItem.amount * 0.05 * (daysLocked / 365));
    const total = lockItem.amount + interest;
    await updateMainPool(mainPool + total);
    const recordItem: LedgerItem = {
      id: Date.now().toString(), type: 'Lock Matured Claim', amount: total,
      date: new Date().toISOString().split('T')[0], status: 'COMPLETED',
      code: 'MAT-' + Math.floor(10000 + Math.random() * 90000), phone: user?.phone,
    };
    await saveLedger([recordItem, ...ledger], recordItem);
    setMessage(`Claimed KES ${total} (incl. KES ${interest} interest).`);
  };

  const totalBorrowed = ledger.filter((i) => i.type.includes('Loan Request') && i.status === 'COMPLETED').reduce((s, i) => s + i.amount, 0);
  const totalRepaid = ledger.filter((i) => i.type.includes('Loan Repayment') && i.status === 'COMPLETED').reduce((s, i) => s + i.amount, 0);
  const hasUnpaidLoan = totalBorrowed > totalRepaid;
  const hasMinDeposit = (user?.total_deposited || 0) >= 400;
  const isAccountActive = user?.account_status === 'active';
  const meetsBaseEligibility = daysActive >= 28 && hasMinDeposit && isAccountActive && !hasUnpaidLoan;
  const completedLoans = ledger.filter((i) => i.type.includes('Loan Repayment') && i.status === 'COMPLETED').length;

  let currentStage = 1, stageName = 'Starter';
  if (completedLoans >= 3 && daysActive >= 120) { currentStage = 4; stageName = 'Established'; }
  else if (completedLoans >= 2 && daysActive >= 60) { currentStage = 3; stageName = 'Trusted'; }
  else if (completedLoans >= 1 && daysActive >= 28) { currentStage = 2; stageName = 'Advanced'; }

  const STAGE_MULTIPLIERS: Record<number, number> = { 1: 0.15, 2: 0.25, 3: 0.35, 4: 0.50 };
  const STAGE_CAPS: Record<number, number> = { 1: 1000, 2: 3000, 3: 8000, 4: 20000 };
  const autoLoanLimit = Math.floor((user?.total_deposited || 0) * (STAGE_MULTIPLIERS[currentStage] || 0.15));
  const cappedAutoLoanLimit = Math.min(autoLoanLimit, STAGE_CAPS[currentStage] || 1000);

  const calculatedMaxLimit =
    user?.loan_limit && user.loan_limit > 0
      ? user.loan_limit
      : meetsBaseEligibility
      ? Math.max(500, cappedAutoLoanLimit)
      : 0;

  const parsedLoanAmt = parseFloat(loanAmountInput) || 0;
  const loanInterestRate = loanTermWeeks === 1 ? 0.05 : loanTermWeeks === 2 ? 0.10 : 0.20;
  const totalLoanRepay = parsedLoanAmt + parsedLoanAmt * loanInterestRate;

  const handleApplyLoan = async () => {
    if (hasUnpaidLoan) return setMessage('Repay current loan first.');
    if (!meetsBaseEligibility) return setMessage('Requires 4 weeks active + KES 400 total deposited.');
    if (parsedLoanAmt <= 0 || parsedLoanAmt > calculatedMaxLimit) return setMessage('Amount exceeds limit.');
    const due = new Date(); due.setDate(due.getDate() + loanTermWeeks * 7);
    const loanTxnId = 'LOAN-' + Math.floor(1000 + Math.random() * 9000);
    const baseLoanFee = parsedLoanAmt * 0.05;
    const loanGwfFee = calculateGWF(parsedLoanAmt);
    const newLoan: ActiveLoan = {
      id: loanTxnId, requestedAmount: parsedLoanAmt, fee: baseLoanFee + loanGwfFee, gwfFee: loanGwfFee,
      amountSent: parsedLoanAmt - baseLoanFee - loanGwfFee, termWeeks: loanTermWeeks, interestRate: loanInterestRate,
      interestAmount: parsedLoanAmt * loanInterestRate, totalRepay: totalLoanRepay, baseRepay: totalLoanRepay,
      penaltyAmount: 0, amountPaid: 0, status: 'PENDING ADMIN APPROVAL',
      dueDate: due.toISOString().split('T')[0], requestedDate: new Date().toISOString(), phone: user?.phone,
    };
    saveLoanState(newLoan);
    const item: LedgerItem = {
      id: Date.now().toString(), type: `Loan Request (${loanTxnId})`, amount: parsedLoanAmt,
      date: new Date().toISOString().split('T')[0], status: 'PENDING ADMIN APPROVAL',
      code: loanTxnId, phone: user?.phone,
    };
    await saveLedger([item, ...ledger], item);
    setMessage('Loan requested. Pending admin approval.');
    await notifyAdmin('New Loan Request 🏦', `Loan request from ${user?.phone} for KES ${parsedLoanAmt}`);
  };

  const handleRepaySTK = async () => {
    if (!activeLoan) return;
    const amt = parseFloat(repayAmountInput);
    const remaining = activeLoan.totalRepay - activeLoan.amountPaid;
    if (isNaN(amt) || amt <= 0 || amt > remaining) return setMessage('Enter valid repayment amount.');
    const reqCode = 'REP-' + Math.floor(1000 + Math.random() * 9000);
    const newItem: LedgerItem = {
      id: Date.now().toString(), type: `Loan Repayment (${activeLoan.id})`, amount: amt,
      date: new Date().toISOString().split('T')[0], status: 'PENDING ADMIN APPROVAL',
      code: reqCode, phone: user?.phone,
    };
    await saveLedger([newItem, ...ledger], newItem);
    await fetch('/api/paybridge/stkpush', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ amount: amt, phone: repayPhoneInput, reference: reqCode }),
    });
    setMessage('STK push sent for repayment.');
    setRepayAmountInput('');
  };

  const handleRepaySMS = async () => {
    if (!activeLoan) return;
    const codeMatch = repaySmsText.match(/\b([A-Z0-9]{10})\b/);
    if (!codeMatch) return setMessage('Invalid M-Pesa SMS.');
    const amt = parseFloat(repayAmountInput);
    if (isNaN(amt) || amt <= 0) return setMessage('Enter repayment amount.');
    const newItem: LedgerItem = {
      id: Date.now().toString(), type: `Loan Repayment (${activeLoan.id})`, amount: amt,
      date: new Date().toISOString().split('T')[0], status: 'PENDING ADMIN APPROVAL',
      code: codeMatch[1], smsMessage: repaySmsText, phone: user?.phone,
    };
    await saveLedger([newItem, ...ledger], newItem);
    setRepaySmsText(''); setRepayAmountInput('');
    setMessage('Repayment submitted to Treasurer queue.');
  };

  // ===== CASINO HANDLERS =====
  const handleGameTopup = async () => {
    const amt = parseFloat(gameTopupAmount);
    if (isNaN(amt) || amt < 10) return showToast('error', 'Minimum top-up is KES 10');
    if (!user) return;

    const payerPhone = gameTopupPhone.trim() || user.phone;
    if (payerPhone.length < 10) return showToast('error', 'Enter a valid M-Pesa number');

    setIsTopuping(true);
    try {
      const res = await fetch('/api/game/topup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amount: amt,
          phone: user.phone,
          payerPhone,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Failed');

      showToast('success', `STK push sent to ${payerPhone}. Enter your M-Pesa PIN.`);
      setShowTopupModal(false);
      setGameTopupAmount('');

      const ref = data.reference;
      const pbRef = data.finalReference;
      let attempts = 0;
      const pollInterval = setInterval(async () => {
        attempts++;
        const { data: tx } = await supabase
          .from('game_transactions')
          .select('status')
          .or(`reference.eq.${ref},paybridge_ref.eq.${pbRef}`)
          .maybeSingle();

        if (tx?.status === 'COMPLETED') {
          clearInterval(pollInterval);
          setIsTopuping(false);
          showToast('success', 'Game wallet topped up! 🎮');
          syncFromServer(user);
          fetchGameTransactions(user.phone);
        } else if (tx?.status === 'FAILED') {
          clearInterval(pollInterval);
          setIsTopuping(false);
          showToast('error', 'Top-up failed or cancelled.');
        } else if (attempts > 20) {
          clearInterval(pollInterval);
          setIsTopuping(false);
          showToast('error', 'Top-up timed out. Check M-Pesa SMS.');
        }
      }, 3000);
    } catch (err: any) {
      setIsTopuping(false);
      showToast('error', err.message);
    }
  };

  const handleMoveToSavings = async () => {
    const amt = parseFloat(moveAmount);
    if (isNaN(amt) || amt <= 0) return showToast('error', 'Enter valid amount.');
    if (!user) return;
    if (amt > (user.gambling_balance || 0)) return showToast('error', 'Insufficient game balance.');

    try {
      await supabase
        .from('members')
        .update({ gambling_balance: (user.gambling_balance || 0) - amt })
        .eq('phone', user.phone);

      const saved = await updateMainPool(mainPool + amt);
      if (!saved) throw new Error('Could not credit savings.');

      await supabase.from('game_transactions').insert({
        id: Date.now().toString(),
        phone: user.phone,
        reference: `GAME-MOVE-${Date.now()}`,
        type: 'MOVE_TO_SAVINGS',
        amount: amt,
        status: 'COMPLETED',
      });

      showToast('success', `Moved KES ${amt} to savings!`);
      setShowMoveModal(false);
      setMoveAmount('');
      syncFromServer(user);
      fetchGameTransactions(user.phone);
    } catch (err: any) {
      showToast('error', err.message);
    }
  };

  const formatMoney = (amount: number) => {
    if (hideBalances) return 'KES ••••';
    return `KES ${(Number(amount) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  };

  const displayLedger = ledger.filter((i) => !['FAILED', 'REJECTED'].includes(i.status));
  const recentActivity = displayLedger.slice(0, 5);
  const activeLocks = ledger.filter((i) => i.type === 'Lock Savings' && i.status === 'COMPLETED');
  const firstName = user?.name ? user.name.split(' ')[0] : 'Member';

  const referralLink = `https://growpesa.co.ke?ref=${user?.referral_code || ''}`;
  const handleShareReferral = async () => {
    if (navigator.share) {
      try { await navigator.share({ title: 'GrowPesa Vault', text: `Use my code ${user?.referral_code} to join GrowPesa!`, url: referralLink }); return; } catch {}
    }
    navigator.clipboard.writeText(referralLink);
    showToast('success', 'Referral link copied!');
  };

  if (!user) {
    return (
      <div className="min-h-[100dvh] bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white flex flex-col justify-center p-6 max-w-md mx-auto">
        <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/80 p-6 shadow-2xl space-y-6">
          <div className="flex justify-end"><ThemeToggle /></div>
          <div className="text-center space-y-2">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500 font-black text-slate-950 text-2xl">GP</div>
            <h1 className="text-2xl font-black">Grow<span className="text-emerald-500">Pesa</span> Vault</h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">{authMode === 'login' ? 'Welcome back. Log in.' : 'Create your account.'}</p>
          </div>
          {authError && <div className="p-3 bg-rose-500/20 border border-rose-500/30 rounded-xl text-rose-500 text-xs font-semibold">{authError}</div>}
          {authMode === 'login' ? (
            <form onSubmit={handleLogin} className="space-y-4">
              <input type="text" value={loginPhone} onChange={(e) => setLoginPhone(e.target.value)} placeholder="0712XXXXXX" className="w-full bg-slate-100 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-4 py-3 text-sm font-bold" required />
              <div className="relative">
                <input type={showLoginPin ? 'text' : 'password'} maxLength={4} value={loginPin} onChange={(e) => setLoginPin(e.target.value)} placeholder="****" className="w-full bg-slate-100 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-4 py-3 text-center text-lg font-bold tracking-widest" required />
                <button type="button" onClick={() => setShowLoginPin(!showLoginPin)} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400">{showLoginPin ? '👁️' : '🙈'}</button>
              </div>

              <div className="flex gap-2">
                <button type="submit" disabled={loading} className="flex-1 py-3.5 bg-emerald-500 text-slate-950 font-black rounded-xl text-sm">
                  {loading ? 'Authenticating...' : 'Log In'}
                </button>
                {bioSupported && hasSavedBio && (
                  <button
                    type="button"
                    onClick={handleBiometricLogin}
                    title="Login with Fingerprint"
                    aria-label="Login with Fingerprint"
                    className="px-4 py-3.5 bg-slate-200 dark:bg-slate-800 text-sky-500 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-300 dark:hover:bg-slate-700 flex items-center justify-center transition"
                  >
                    <Fingerprint className="w-6 h-6" />
                  </button>
                )}
              </div>

              <div className="text-center"><button type="button" onClick={() => setAuthMode('signup')} className="text-xs text-emerald-500 font-bold">Don't have an account? Sign Up</button></div>
            </form>
          ) : (
            <form onSubmit={handleSignUp} className="space-y-3">
              <input type="text" value={regName} onChange={(e) => setRegName(e.target.value)} placeholder="Full Name" className="w-full bg-slate-100 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-4 py-3 text-sm font-bold" required />
              <input type="text" value={regPhone} onChange={(e) => setRegPhone(e.target.value)} placeholder="0712XXXXXX" className="w-full bg-slate-100 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-4 py-3 text-sm font-bold" required />
              <div className="grid grid-cols-2 gap-2">
                <input type="password" maxLength={4} value={regPin} onChange={(e) => setRegPin(e.target.value)} placeholder="PIN" className="w-full bg-slate-100 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-3 text-center text-sm font-bold" required />
                <input type="password" maxLength={4} value={regConfirmPin} onChange={(e) => setRegConfirmPin(e.target.value)} placeholder="Confirm" className="w-full bg-slate-100 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-3 text-center text-sm font-bold" required />
              </div>
              <input type="text" value={regReferral} onChange={(e) => setRegReferral(e.target.value)} placeholder="Referral Code (Optional)" className="w-full bg-slate-100 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-4 py-3 text-sm font-bold" />
              <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={regIsAdult} onChange={(e) => setRegIsAdult(e.target.checked)} /> I am 18+</label>
              <button type="submit" disabled={loading} className="w-full py-3.5 bg-emerald-500 text-slate-950 font-black rounded-xl text-sm">{loading ? 'Creating...' : 'Sign Up'}</button>
              <div className="text-center"><button type="button" onClick={() => setAuthMode('login')} className="text-xs text-emerald-500 font-bold">Already have an account? Log In</button></div>
            </form>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[100dvh] bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white p-4 max-w-md mx-auto space-y-4 pb-24 relative transition-colors">
      {toast && (
        <div className={`fixed top-4 left-1/2 -translate-x-1/2 z-[100] w-[90%] max-w-sm p-3 rounded-xl shadow-2xl flex items-center gap-3 ${toast.type === 'success' ? 'bg-emerald-500 text-white' : 'bg-rose-500 text-white'}`}>
          {toast.type === 'success' ? <CheckCircle2 className="w-5 h-5 shrink-0" /> : <X className="w-5 h-5 shrink-0" />}
          <p className="text-sm font-bold flex-1">{toast.message}</p>
          <button onClick={() => setToast(null)}><X className="w-4 h-4" /></button>
        </div>
      )}

      {!isReviewMode && <InstallPrompt />}

      {/* TOP HEADER */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm flex items-center justify-between">
        <div className="flex items-center gap-3">
          <button onClick={() => setShowAvatarModal(true)} className="relative">
            <div className="w-11 h-11 rounded-full bg-emerald-500 overflow-hidden flex items-center justify-center font-black text-slate-950 border-2 border-emerald-400">
              {user.avatar_url ? <img src={user.avatar_url} alt="Avatar" className="w-full h-full object-cover" /> : firstName[0]}
            </div>
            <div className="absolute -bottom-0.5 -right-0.5 bg-slate-900 dark:bg-slate-800 text-white p-1 rounded-full border border-slate-300 dark:border-slate-700">
              <Camera className="w-2.5 h-2.5" />
            </div>
          </button>
          <div>
            <h1 className="text-sm font-bold">Good day, <span className="text-emerald-500">{firstName}</span> 👋</h1>
            <p className="text-[10px] text-slate-500 dark:text-slate-400">{user.phone}</p>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <ThemeToggle />
          <button onClick={() => setHideBalances(!hideBalances)} className="p-2 bg-slate-200 dark:bg-slate-800 rounded-lg border border-slate-300 dark:border-slate-700">
            {hideBalances ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </button>
          <button onClick={() => setShowSettings(true)} className="p-2 bg-slate-200 dark:bg-slate-800 rounded-lg border border-slate-300 dark:border-slate-700">
            <Settings className="w-4 h-4" />
          </button>
        </div>
      </div>

      {message && (
        <div className="p-3 bg-amber-500/20 border border-amber-500/30 rounded-xl text-amber-600 dark:text-amber-300 text-xs font-semibold flex justify-between">
          <span>{message}</span>
          <button onClick={() => setMessage(null)}>✕</button>
        </div>
      )}

      {activeView !== 'home' && (
        <div className="flex items-center gap-2">
          <button onClick={() => setActiveView('home')} className="px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-bold flex items-center gap-1.5">
            <ArrowLeft className="w-4 h-4" /> Back
          </button>
          <span className="text-xs font-black uppercase tracking-wider text-emerald-500">
            {activeView === 'vault' ? 'Vault & Locks' : activeView === 'withdraw' ? 'Withdraw' : activeView === 'loans' ? 'Loans' : activeView === 'packages' ? 'Packages' : activeView === 'okoa' ? 'BUY ME SODA 🥤' : activeView.toUpperCase()}
          </span>
        </div>
      )}

      {/* ===== HOME ===== */}
      {activeView === 'home' && (
        <div className="space-y-4">
          <div className="rounded-3xl bg-gradient-to-br from-emerald-600 to-teal-700 p-5 text-white shadow-lg relative overflow-hidden">
            <div className="flex justify-between items-start">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-100">GrowPesa Savings Balance</p>
                <h2 className="text-3xl font-black mt-1">{formatMoney(mainPool)}</h2>
              </div>
              <span className="text-[10px] font-black bg-white/20 px-2.5 py-1 rounded-lg uppercase">Stage {currentStage} · {stageName}</span>
            </div>
            <div className="grid grid-cols-2 gap-2 mt-4">
              <button onClick={() => setIsDepositOpen(!isDepositOpen)} className="py-2.5 bg-white text-emerald-900 font-black rounded-xl text-xs flex items-center justify-center gap-1">
                <PlusCircle className="w-4 h-4" /> {isDepositOpen ? 'Close Deposit' : 'Deposit Funds'}
              </button>
              <button onClick={() => setActiveView('withdraw')} className="py-2.5 bg-emerald-900/40 border border-white/20 text-white font-bold rounded-xl text-xs">
                Withdraw
              </button>
            </div>
          </div>

          {isDepositOpen && (
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3 shadow-sm">
              {!showManualDeposit ? (
                <>
                  <input type="text" value={phoneInput} onChange={(e) => setPhoneInput(e.target.value)} placeholder="M-Pesa Number (0712...)" className="w-full bg-slate-100 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-4 py-2.5 text-sm font-bold" disabled={isPushing} />
                  <input type="number" value={depositAmountInput} onChange={(e) => setDepositAmountInput(e.target.value)} placeholder="Amount (KES)" className="w-full bg-slate-100 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-4 py-2.5 text-sm font-bold" disabled={isPushing} />
                  <button onClick={handleDeposit} disabled={isPushing || !depositAmountInput} className="w-full py-3 bg-emerald-500 text-slate-950 font-black rounded-xl text-xs">
                    {isPushing ? 'Waiting for M-Pesa PIN...' : '⚡ Push to Phone'}
                  </button>
                  <button onClick={() => setShowManualDeposit(true)} className="w-full text-[10px] text-slate-500 underline font-bold">STK failed? Paste M-Pesa SMS manually</button>
                </>
              ) : (
                <>
                  <textarea value={manualSmsText} onChange={(e) => setManualSmsText(e.target.value)} placeholder="Paste full M-Pesa SMS here..." className="w-full bg-slate-100 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl p-3 text-xs h-20" />
                  <button onClick={handleDirectSmsSubmit} className="w-full py-2.5 bg-emerald-500 text-slate-950 font-black rounded-xl text-xs">Submit Confirmation</button>
                  <button onClick={() => setShowManualDeposit(false)} className="w-full text-[10px] text-emerald-500 font-bold">← Back to Auto STK</button>
                </>
              )}
            </div>
          )}

          {/* QUICK ACTIONS */}
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 shadow-sm">
            <p className="text-xs font-black uppercase tracking-wider text-slate-500 mb-3">Quick Actions</p>
            <div className="grid grid-cols-5 gap-2 text-center">
              <button onClick={() => setIsDepositOpen(true)} className="flex flex-col items-center gap-1.5">
                <div className="w-10 h-10 rounded-2xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center"><PlusCircle className="w-5 h-5" /></div>
                <span className="text-[9px] font-bold">Deposit</span>
              </button>
              <button onClick={() => setActiveView('withdraw')} className="flex flex-col items-center gap-1.5">
                <div className="w-10 h-10 rounded-2xl bg-blue-500/15 text-blue-500 flex items-center justify-center"><Landmark className="w-5 h-5" /></div>
                <span className="text-[9px] font-bold">Withdraw</span>
              </button>
              <button onClick={() => setActiveView('vault')} className="flex flex-col items-center gap-1.5">
                <div className="w-10 h-10 rounded-2xl bg-amber-500/15 text-amber-500 flex items-center justify-center"><Lock className="w-5 h-5" /></div>
                <span className="text-[9px] font-bold">Vault</span>
              </button>
              <button onClick={() => setActiveView('loans')} className="flex flex-col items-center gap-1.5">
                <div className="w-10 h-10 rounded-2xl bg-purple-500/15 text-purple-500 flex items-center justify-center"><TrendingUp className="w-5 h-5" /></div>
                <span className="text-[9px] font-bold">Loans</span>
              </button>
              <button onClick={() => setActiveView('packages')} className="flex flex-col items-center gap-1.5 relative">
                <span className="absolute -top-2 -right-1.5 text-[7px] font-black bg-pink-600 text-white px-1.5 py-0.5 rounded-full shadow z-10">
                  New
                </span>
                <div className="w-10 h-10 rounded-2xl bg-pink-500/15 text-pink-500 flex items-center justify-center">
                  <Sparkles className="w-5 h-5" />
                </div>
                <span className="text-[9px] font-bold">Packages</span>
                {activeSubscriptions.length > 0 && (
                  <span className="absolute -bottom-1 -right-0.5 bg-pink-500 text-white text-[8px] font-black w-4 h-4 rounded-full flex items-center justify-center">
                    {activeSubscriptions.length}
                  </span>
                )}
              </button>
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-black uppercase tracking-wider text-slate-500 px-1">GrowPesa Ecosystem</p>
            <div className="grid grid-cols-3 gap-2">
              <button onClick={() => setActiveView('okoa')} className="p-3 rounded-2xl bg-gradient-to-br from-indigo-600 to-purple-700 text-white text-left shadow-md">
                <span className="text-lg block mb-1">🥤</span>
                <p className="text-xs font-black">Buy Me Soda</p>
                <p className="text-[9px] text-indigo-200 mt-0.5">Creator Tips</p>
              </button>
              <button onClick={() => setActiveView('casino')} className="relative p-3 rounded-2xl bg-gradient-to-br from-rose-600 to-orange-600 text-white text-left shadow-md">
                <span className="absolute top-1.5 right-1.5 text-[8px] font-black bg-white text-rose-600 px-1.5 py-0.5 rounded-full shadow">
                  New
                </span>
                <Gamepad2 className="w-5 h-5 mb-2" />
                <p className="text-xs font-black">Casino</p>
                <p className="text-[9px] text-rose-200 mt-0.5">Crash & Mines</p>
              </button>
              <button onClick={() => setActiveView('matchlab')} className="relative p-3 rounded-2xl bg-gradient-to-br from-pink-600 to-rose-500 text-white text-left shadow-md">
                <span className="absolute top-1.5 right-1.5 text-[8px] font-black bg-white text-pink-600 px-1.5 py-0.5 rounded-full shadow">
                  New
                </span>
                <Heart className="w-5 h-5 mb-2" />
                <p className="text-xs font-black">MatchLab</p>
                <p className="text-[9px] text-pink-200 mt-0.5">Dating</p>
              </button>
            </div>
          </div>

          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 shadow-sm space-y-2">
            <div className="flex justify-between items-center">
              <p className="text-xs font-black uppercase text-slate-500">Recent Activity</p>
              {displayLedger.length > 5 && (
                <button onClick={() => setShowAllActivity(true)} className="text-[10px] font-bold text-amber-500">View All</button>
              )}
            </div>
            {recentActivity.length === 0 ? (
              <p className="text-xs text-slate-400 py-3 text-center">No transactions yet.</p>
            ) : (
              recentActivity.map((item) => (
                <div key={item.id} className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1">
                  <div className="flex justify-between items-center">
                    <div className="max-w-[65%]">
                      <p className="font-bold text-xs truncate">{item.type}</p>
                      <p className="text-[9px] text-slate-400">{item.date} · {item.code.slice(0, 10)}</p>
                    </div>
                    <div className="text-right">
                      <p className={`font-black text-xs ${item.type.includes('Deposit') || item.type.includes('Sweep') || item.type.includes('Claim') || item.type.includes('Referral') || item.type.includes('Welcome') || item.type.includes('Bonus') ? 'text-emerald-500' : 'text-rose-500'}`}>
                        {item.type.includes('Deposit') || item.type.includes('Sweep') || item.type.includes('Claim') || item.type.includes('Referral') || item.type.includes('Welcome') || item.type.includes('Bonus') ? '+' : '-'}{formatMoney(item.amount)}
                      </p>
                      <p className="text-[9px] font-bold text-slate-400">{item.status}</p>
                    </div>
                  </div>
                  {(item.status.includes('TIMEOUT') || item.status === 'PENDING PIN') && activeSmsInputId !== item.id && (
                    <button onClick={() => setActiveSmsInputId(item.id)} className="w-full py-1 bg-amber-500/15 text-amber-500 rounded text-[9px] font-bold">Paste M-Pesa SMS</button>
                  )}
                  {activeSmsInputId === item.id && (
                    <div className="space-y-1.5 pt-1">
                      <textarea value={pastedSmsText} onChange={(e) => setPastedSmsText(e.target.value)} placeholder="Paste M-Pesa SMS..." className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded p-2 text-[10px] h-12" />
                      <div className="flex gap-1.5">
                        <button onClick={() => handleSubmitSmsForApproval(item.id)} className="flex-1 py-1 bg-emerald-500 text-slate-950 font-bold rounded text-[9px]">Submit</button>
                        <button onClick={() => setActiveSmsInputId(null)} className="px-2 py-1 bg-slate-200 dark:bg-slate-800 rounded text-[9px]">Cancel</button>
                      </div>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* ===== PACKAGES ===== */}
      {activeView === 'packages' && (
        <div className="space-y-4">
          {activeSubscriptions.map((sub) => {
            const tier = PACKAGE_TIERS.find((t) => t.id === sub.tierId);
            if (!tier) return null;
            const isExpired = todayStr && todayStr >= sub.endDate;
            return (
              <div
                key={sub.tierId}
                className="rounded-2xl bg-gradient-to-br from-slate-900 to-slate-950 border border-purple-500/30 p-4 space-y-3 shadow-lg relative overflow-hidden"
              >
                <div className="absolute -right-6 -top-6 w-24 h-24 rounded-full bg-purple-500/20 blur-2xl" />
                <div className="flex justify-between items-center relative">
                  <div className="flex items-center gap-2.5">
                    <div className="w-12 h-12 rounded-2xl bg-white/10 border border-white/10 flex items-center justify-center text-3xl">
                      {tier.icon}
                    </div>
                    <div>
                      <p className="font-black text-base text-white">{tier.name}</p>
                      <p className="text-[10px] text-slate-400">Ends: {sub.endDate}</p>
                    </div>
                  </div>
                  <span className={`text-[10px] font-black px-2.5 py-1 rounded-lg ${isExpired ? 'bg-rose-500/20 text-rose-400' : 'bg-emerald-500/20 text-emerald-400'}`}>
                    {isExpired ? 'Matured' : 'Active'}
                  </span>
                </div>

                <div className="flex justify-between items-center text-xs font-bold bg-white/5 border border-white/10 p-3 rounded-xl relative">
                  <div>
                    <p className="text-[9px] uppercase text-slate-400 font-black">Earned</p>
                    <p className="text-emerald-400 font-black text-sm">{formatMoney(sub.accumulatedBalance)}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-[9px] uppercase text-slate-400 font-black">Daily</p>
                    <p className="text-slate-200 font-black text-sm">+{formatMoney(tier.dailyLimit)} / day</p>
                  </div>
                </div>

                <button
                  onClick={() => handleSweepSub(sub.tierId)}
                  disabled={sub.accumulatedBalance <= 0}
                  className="w-full py-3 bg-gradient-to-r from-emerald-500 to-teal-500 text-slate-950 font-black rounded-xl text-xs disabled:opacity-50 shadow-md active:scale-[0.99] transition"
                >
                  {isExpired ? 'Claim & Close Package 🎉' : 'Sweep to Vault 🚀'}
                </button>
              </div>
            );
          })}

          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-2.5 shadow-sm">
            <div className="flex items-center justify-between mb-1">
              <p className="font-black text-xs uppercase tracking-wider text-slate-500">Available Tiers</p>
              <span className="text-[9px] font-bold text-purple-500 bg-purple-500/10 px-2 py-0.5 rounded">Earn daily</span>
            </div>

            {PACKAGE_TIERS.map((tier) => {
              const isSub = activeSubscriptions.some((s) => s.tierId === tier.id);
              return (
                <div
                  key={tier.id}
                  className="p-3 rounded-2xl bg-gradient-to-r from-slate-50 to-white dark:from-slate-950 dark:to-slate-900 border border-slate-200 dark:border-slate-800 flex justify-between items-center shadow-sm"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-11 h-11 rounded-xl bg-purple-500/10 border border-purple-500/20 flex items-center justify-center text-2xl shrink-0">
                      {tier.icon}
                    </div>
                    <div>
                      <div className="flex items-center gap-1.5">
                        <p className="font-black text-sm">{tier.name}</p>
                        <span className="text-[9px] font-black text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 px-1.5 py-0.5 rounded">
                          +{formatMoney(tier.dailyLimit)} / day
                        </span>
                      </div>
                      <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                        Entry: {formatMoney(tier.entry)} · {tier.lockDays + 3} days
                      </p>
                    </div>
                  </div>

                  {isSub ? (
                    <span className="text-[10px] font-black px-2.5 py-1.5 rounded-lg bg-slate-200 dark:bg-slate-800 text-slate-500">
                      Joined
                    </span>
                  ) : (
                    <button
                      onClick={() => handleSubscribeTier(tier.id)}
                      className="px-4 py-2 bg-gradient-to-r from-purple-600 to-pink-600 text-white font-black rounded-xl text-xs shadow-md active:scale-95 transition"
                    >
                      Join
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ===== VAULT ===== */}
      {activeView === 'vault' && (
        <div className="space-y-4">
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3">
            <p className="font-black text-sm">🔒 Lock Savings (Min 30 days · up to 20% APY)</p>
            <input type="number" value={lockAmountInput} onChange={(e) => setLockAmountInput(e.target.value)} placeholder="Amount to lock (KES)" className="w-full bg-slate-100 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-4 py-2.5 text-sm font-bold" />
            <input type="date" value={lockDateInput} min={new Date(Date.now() + 30 * 86400000).toISOString().split('T')[0]} onChange={(e) => setLockDateInput(e.target.value)} className="w-full bg-slate-100 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-4 py-2.5 text-sm font-bold" />
            <button onClick={handleCreateLock} disabled={!lockAmountInput || !lockDateInput} className="w-full py-3 bg-blue-600 text-white font-black rounded-xl text-xs disabled:opacity-50">Lock Funds</button>
            <p className="text-[10px] text-slate-400 text-center">Available: {formatMoney(mainPool)}</p>
          </div>
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-2">
            <p className="font-black text-xs uppercase text-slate-500">Active Locks</p>
            {activeLocks.length === 0 ? <p className="text-xs text-slate-400 py-3 text-center">No active locks.</p> : activeLocks.map((lock) => {
              let meta: any = {};
              try { meta = JSON.parse(lock.smsMessage || lock.sms_message || '{}'); } catch {}
              const unlockStr = meta.unlockDate || lock.date;
              const isMatured = new Date() >= new Date(unlockStr);
              return (
                <div key={lock.id} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex justify-between items-center">
                  <div>
                    <p className="font-black text-sm">{formatMoney(lock.amount)}</p>
                    <p className="text-[10px] text-slate-400">Unlocks: {unlockStr}</p>
                  </div>
                  {isMatured ? (
                    <button onClick={() => handleClaimMaturedLock(lock)} className="px-3 py-1.5 bg-emerald-500 text-slate-950 font-bold rounded-lg text-xs">Claim</button>
                  ) : (
                    <button onClick={() => handleEmergencyUnlock(lock)} className="px-3 py-1.5 bg-rose-500/20 text-rose-500 font-bold rounded-lg text-[10px]">Emergency Unlock</button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ===== WITHDRAW ===== */}
      {activeView === 'withdraw' && (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
          <div className="flex justify-between items-center">
            <h3 className="font-black text-lg">Withdraw to M-Pesa</h3>
            <span className="text-xs font-black px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-500">Bal: {formatMoney(mainPool)}</span>
          </div>
          <input type="number" value={withdrawAmountInput} onChange={(e) => setWithdrawAmountInput(e.target.value)} placeholder="Amount (Min KES 50)" className="w-full bg-slate-100 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-4 py-3 text-lg font-black" />
          <button onClick={handleWithdraw} disabled={hasUnpaidLoan || !withdrawAmountInput} className="w-full py-3.5 bg-emerald-500 text-slate-950 font-black rounded-xl text-sm disabled:opacity-50">
            {hasUnpaidLoan ? 'Clear Active Loan First' : 'Request Payout'}
          </button>
        </div>
      )}

      {/* ===== LOANS ===== */}
      {activeView === 'loans' && (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
          <div className="flex justify-between items-center">
            <h3 className="font-black text-lg">Loan Engine</h3>
            <span className="text-xs font-black px-2.5 py-1 rounded-lg bg-purple-500/15 text-purple-500">
              Stage {currentStage} · {stageName}
            </span>
          </div>

          <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 flex items-center justify-between">
            <div>
              <p className="text-[9px] font-black uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                Available Loan Limit
              </p>
              <p className="text-2xl font-black text-emerald-600 dark:text-emerald-400">
                {formatMoney(calculatedMaxLimit)}
              </p>
            </div>
            <span className="text-[9px] font-black px-2 py-1 rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-300">
              {meetsBaseEligibility ? 'Eligible' : hasUnpaidLoan ? 'Loan Active' : 'Building'}
            </span>
          </div>

          {activeLoan ? (
            <div className="space-y-3 bg-slate-50 dark:bg-slate-950 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
              <div className="flex justify-between text-xs font-bold">
                <span>Ref: {activeLoan.id}</span>
                <span className="text-emerald-500">{activeLoan.status}</span>
              </div>
              <div className="grid grid-cols-2 gap-2 text-center text-xs">
                <div className="p-2 bg-white dark:bg-slate-900 rounded-lg"><p className="text-slate-400">Total Repay</p><p className="font-black">{formatMoney(activeLoan.totalRepay)}</p></div>
                <div className="p-2 bg-white dark:bg-slate-900 rounded-lg"><p className="text-slate-400">Remaining</p><p className="font-black text-rose-500">{formatMoney(activeLoan.totalRepay - activeLoan.amountPaid)}</p></div>
              </div>
              {activeLoan.status !== 'PENDING ADMIN APPROVAL' && (
                <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                  <input type="number" value={repayAmountInput} onChange={(e) => setRepayAmountInput(e.target.value)} placeholder="Repayment Amount (KES)" className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-sm font-bold" />
                  <div className="grid grid-cols-2 gap-2">
                    <button onClick={handleRepaySTK} className="py-2.5 bg-emerald-500 text-slate-950 font-black rounded-xl text-xs">Pay via STK</button>
                    <button onClick={() => setRepayMode(repayMode === 'stk' ? 'sms' : 'stk')} className="py-2.5 bg-slate-200 dark:bg-slate-800 font-bold rounded-xl text-xs">{repayMode === 'stk' ? 'Switch to SMS' : 'Switch to STK'}</button>
                  </div>
                  {repayMode === 'sms' && (
                    <div className="space-y-2">
                      <textarea value={repaySmsText} onChange={(e) => setRepaySmsText(e.target.value)} placeholder="Paste M-Pesa SMS..." className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg p-2 text-xs h-16" />
                      <button onClick={handleRepaySMS} className="w-full py-2 bg-emerald-500 text-slate-950 font-black rounded-lg text-xs">Submit SMS</button>
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <div>
                <input
                  type="number"
                  value={loanAmountInput}
                  onChange={(e) => setLoanAmountInput(e.target.value)}
                  placeholder="Loan Amount (Min 500)"
                  className="w-full bg-slate-100 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-4 py-3 text-lg font-black"
                />
                <p className="text-[10px] font-bold text-slate-400 mt-1 px-1">
                  Max eligible: {formatMoney(calculatedMaxLimit)}
                  {hasUnpaidLoan ? ' · Clear active loan first' : ''}
                </p>
              </div>

              <div className="grid grid-cols-3 gap-2">
                {[1, 2, 4].map((w) => (
                  <button key={w} onClick={() => setLoanTermWeeks(w)} className={`py-2 rounded-xl text-xs font-bold border ${loanTermWeeks === w ? 'bg-emerald-500 text-slate-950 border-emerald-400' : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800'}`}>
                    {w}W ({w === 1 ? '5%' : w === 2 ? '10%' : '20%'})
                  </button>
                ))}
              </div>

              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex justify-between text-xs font-bold">
                <span>Total Repayment</span>
                <span className="text-emerald-500">{formatMoney(totalLoanRepay)}</span>
              </div>

              <button
                onClick={handleApplyLoan}
                disabled={!meetsBaseEligibility || parsedLoanAmt < 500 || parsedLoanAmt > calculatedMaxLimit}
                className="w-full py-3.5 bg-emerald-500 text-slate-950 font-black rounded-xl text-sm disabled:opacity-50"
              >
                {meetsBaseEligibility
                  ? `Apply for ${formatMoney(parsedLoanAmt)}`
                  : 'Locked'}
              </button>
            </div>
          )}

          <div className="rounded-xl bg-gradient-to-br from-purple-500/15 to-pink-500/10 border border-purple-500/25 p-3.5 flex items-start gap-2.5">
            <Sparkles className="w-4 h-4 text-purple-500 shrink-0 mt-0.5" />
            <p className="text-[11px] font-bold text-purple-700 dark:text-purple-300 leading-relaxed">
              {currentStage === 1
                ? meetsBaseEligibility
                  ? '🎉 Your first loan is unlocked! Apply now and repay on time to boost your limit up to KES 3,000.'
                  : '💡 Save consistently for 4 weeks to unlock instant M-Pesa loans up to KES 1,000 — repaid in easy weekly installments.'
                : currentStage === 2
                ? '🔥 Great progress! Complete your next loan on time to unlock up to KES 8,000 at Trusted stage.'
                : currentStage === 3
                ? "🚀 You're almost at the top! Keep repaying early to reach Established stage with limits up to KES 20,000."
                : '👑 Top tier unlocked! Keep repaying early to grow your score and enjoy priority loan approvals.'}
            </p>
          </div>
        </div>
      )}

      {/* ===== OKOA ===== */}
      {activeView === 'okoa' && (
        <OkoaModule
          memberPhone={user.phone}
          memberName={user.name}
        />
      )}

      {/* ===== CASINO ===== */}
      {activeView === 'casino' && (
        <div className="space-y-4">
          {/* Casino Balance Card */}
          <div className="rounded-2xl bg-gradient-to-br from-rose-600 to-orange-600 p-6 text-white space-y-4 shadow-lg">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="p-3 bg-white/20 rounded-2xl"><Gamepad2 className="w-7 h-7" /></div>
                <div>
                  <h3 className="font-black text-xl">GrowPesa Casino</h3>
                  <p className="text-xs text-rose-100">Isolated Wallet · Play Safe</p>
                </div>
              </div>
            </div>
            <div className="bg-black/30 p-4 rounded-xl">
              <p className="text-[10px] font-bold uppercase text-rose-200">Game Balance</p>
              <p className="text-3xl font-black mt-1">{formatMoney(user.gambling_balance || 0)}</p>
              <p className="text-[9px] text-rose-200 mt-1">Separate from savings — top up to play</p>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => setShowTopupModal(true)}
                className="py-3 bg-white text-rose-900 font-black rounded-xl text-sm flex items-center justify-center gap-1.5"
              >
                <PlusCircle className="w-4 h-4" /> Top Up
              </button>
              <button
                onClick={() => setShowMoveModal(true)}
                disabled={(user.gambling_balance || 0) <= 0}
                className="py-3 bg-black/30 text-white font-bold rounded-xl text-sm disabled:opacity-40"
              >
                Move to Savings
              </button>
            </div>
          </div>

          {/* Game switcher tabs */}
          <div className="grid grid-cols-3 gap-1 bg-white dark:bg-slate-900 p-1 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm">
            <button
              onClick={() => setCasinoTab('crash')}
              className={`py-2.5 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 transition ${
                casinoTab === 'crash'
                  ? 'bg-gradient-to-r from-rose-600 to-orange-600 text-white shadow-md'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Rocket className="w-4 h-4" /> Crash
            </button>
            <button
              onClick={() => setCasinoTab('mines')}
              className={`py-2.5 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 transition ${
                casinoTab === 'mines'
                  ? 'bg-gradient-to-r from-purple-600 to-indigo-600 text-white shadow-md'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Bomb className="w-4 h-4" /> Mines
            </button>
            <button
              onClick={() => setCasinoTab('history')}
              className={`py-2.5 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 transition ${
                casinoTab === 'history'
                  ? 'bg-gradient-to-r from-slate-700 to-slate-900 text-white shadow-md'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Receipt className="w-4 h-4" /> History
            </button>
          </div>

          {casinoTab === 'crash' && (
            <CrashGame
              userPhone={user.phone}
              gamblingBalance={Number(user.gambling_balance) || 0}
              formatMoney={formatMoney}
              onBalanceChange={() => syncFromServer(user)}
              onOpenTopup={() => setShowTopupModal(true)}
            />
          )}

          {casinoTab === 'mines' && (
            <MinesGame
              userPhone={user.phone}
              gamblingBalance={Number(user.gambling_balance) || 0}
              formatMoney={formatMoney}
              onBalanceChange={() => syncFromServer(user)}
            />
          )}

          {casinoTab === 'history' && (
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-2">
              <div className="flex justify-between items-center mb-1">
                <p className="text-xs font-black uppercase text-slate-500">Game Transactions</p>
                <span className="text-[10px] font-bold text-slate-400">
                  {gameTransactions.filter((tx) => tx.status !== 'FAILED' && tx.status !== 'REJECTED').length} records
                </span>
              </div>
              {gameTransactions.filter((tx) => tx.status !== 'FAILED' && tx.status !== 'REJECTED').length === 0 ? (
                <p className="text-xs text-slate-400 py-6 text-center">No game transactions yet.</p>
              ) : (
                gameTransactions
                  .filter((tx) => tx.status !== 'FAILED' && tx.status !== 'REJECTED')
                  .map((tx) => {
                    const successTopup =
                      tx.status === 'COMPLETED' &&
                      (tx.type === 'TOPUP' || tx.type === 'MINES_CASHOUT' || tx.type === 'CRASH_CASHOUT');
                    const amtColor =
                      tx.status === 'COMPLETED'
                        ? successTopup
                          ? 'text-emerald-500'
                          : 'text-slate-500'
                        : 'text-amber-500';
                    const label =
                      tx.type === 'TOPUP' ? 'Top Up' :
                      tx.type === 'MOVE_TO_SAVINGS' ? 'Move to Savings' :
                      tx.type === 'MINES_BET' ? 'Mines Bet' :
                      tx.type === 'MINES_CASHOUT' ? 'Mines Cashout' :
                      tx.type === 'MINES_BUST' ? 'Mines Bust' :
                      tx.type === 'CRASH_BET' ? 'Crash Bet' :
                      tx.type === 'CRASH_CASHOUT' ? 'Crash Cashout' :
                      tx.type === 'MATCHLAB_SUB' ? 'MatchLab Premium' :
                      tx.type;
                    return (
                      <div
                        key={tx.id}
                        className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex justify-between items-center text-xs"
                      >
                        <div>
                          <p className="font-bold">{label}</p>
                          <p className="text-[9px] text-slate-400">
                            {new Date(tx.created_at).toLocaleString()}
                          </p>
                        </div>
                        <div className="text-right">
                          <p className={`font-black ${amtColor}`}>
                            {tx.type === 'TOPUP' || tx.type === 'MINES_CASHOUT' || tx.type === 'CRASH_CASHOUT'
                              ? '+'
                              : ''}
                            {formatMoney(tx.amount)}
                          </p>
                          <p
                            className={`text-[9px] font-bold ${
                              tx.status === 'COMPLETED'
                                ? 'text-emerald-500'
                                : tx.status === 'PENDING'
                                ? 'text-amber-500'
                                : 'text-rose-500'
                            }`}
                          >
                            {tx.status}
                          </p>
                        </div>
                      </div>
                    );
                  })
              )}
            </div>
          )}

          {/* TOP-UP MODAL */}
          {showTopupModal && (
            <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4 backdrop-blur-sm">
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-3xl w-full max-w-sm p-6 space-y-4">
                <div className="flex justify-between items-center">
                  <h3 className="font-black text-lg">Top Up Game Wallet</h3>
                  <button onClick={() => { setShowTopupModal(false); setGameTopupAmount(''); }}><X className="w-5 h-5" /></button>
                </div>
                <p className="text-xs text-slate-500">Funds go to your Casino wallet only. Your savings & loans are not affected.</p>

                <div>
                  <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-1">M-Pesa Number</label>
                  <input
                    type="tel"
                    value={gameTopupPhone}
                    onChange={(e) => setGameTopupPhone(e.target.value)}
                    placeholder="0712 345 678"
                    className="w-full bg-slate-100 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-4 py-3 text-sm font-bold"
                    disabled={isTopuping}
                  />
                  <p className="text-[9px] text-slate-400 mt-1">STK prompt will be sent to this number</p>
                </div>

                <div>
                  <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-1">Amount (KES)</label>
                  <input
                    type="number"
                    value={gameTopupAmount}
                    onChange={(e) => setGameTopupAmount(e.target.value)}
                    placeholder="Min KES 10"
                    className="w-full bg-slate-100 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-4 py-3 text-lg font-black"
                    disabled={isTopuping}
                  />
                </div>

                <button
                  onClick={handleGameTopup}
                  disabled={isTopuping || !gameTopupAmount || gameTopupPhone.length < 10}
                  className="w-full py-3.5 bg-rose-600 text-white font-black rounded-xl text-sm disabled:opacity-50"
                >
                  {isTopuping ? 'Waiting for M-Pesa PIN...' : '⚡ Push to Phone'}
                </button>
              </div>
            </div>
          )}

          {/* MOVE TO SAVINGS MODAL */}
          {showMoveModal && (
            <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4 backdrop-blur-sm">
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-3xl w-full max-w-sm p-6 space-y-4">
                <div className="flex justify-between items-center">
                  <h3 className="font-black text-lg">Move Winnings to Savings</h3>
                  <button onClick={() => { setShowMoveModal(false); setMoveAmount(''); }}><X className="w-5 h-5" /></button>
                </div>
                <p className="text-xs text-slate-500">Available: {formatMoney(user.gambling_balance || 0)}</p>
                <input
                  type="number"
                  value={moveAmount}
                  onChange={(e) => setMoveAmount(e.target.value)}
                  placeholder="Amount (KES)"
                  className="w-full bg-slate-100 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-4 py-3 text-lg font-black"
                />
                <button
                  onClick={handleMoveToSavings}
                  disabled={!moveAmount}
                  className="w-full py-3.5 bg-emerald-500 text-slate-950 font-black rounded-xl text-sm disabled:opacity-50"
                >
                  Move to Savings
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ===== MATCHLAB ===== */}
      {activeView === 'matchlab' && (
        <MatchLab
          userPhone={user.phone}
          memberName={user.name}
          memberAvatar={user.avatar_url}
          savingsBalance={mainPool}
          gamblingBalance={Number(user.gambling_balance) || 0}
          onMemberUpdate={() => syncFromServer(user)}
        />
      )}

      {/* ALL ACTIVITY MODAL */}
      {showAllActivity && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4 backdrop-blur-sm">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-3xl w-full max-w-sm p-5 space-y-3 max-h-[80vh] flex flex-col">
            <div className="flex justify-between items-center">
              <h3 className="font-black text-base">All Activity</h3>
              <button onClick={() => setShowAllActivity(false)}><X className="w-5 h-5" /></button>
            </div>
            <div className="space-y-2 overflow-y-auto pr-1">
              {displayLedger.map((item) => (
                <div key={item.id} className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex justify-between items-center text-xs">
                  <div className="max-w-[65%]">
                    <p className="font-bold truncate">{item.type}</p>
                    <p className="text-[9px] text-slate-400">{item.date} · {item.code.slice(0, 10)}</p>
                  </div>
                  <div className="text-right">
                    <p className={`font-black ${item.type.includes('Deposit') || item.type.includes('Sweep') || item.type.includes('Claim') || item.type.includes('Referral') || item.type.includes('Welcome') || item.type.includes('Bonus') ? 'text-emerald-500' : 'text-rose-500'}`}>
                      {item.type.includes('Deposit') || item.type.includes('Sweep') || item.type.includes('Claim') || item.type.includes('Referral') || item.type.includes('Welcome') || item.type.includes('Bonus') ? '+' : '-'}{formatMoney(item.amount)}
                    </p>
                    <p className="text-[9px] font-bold text-slate-400">{item.status}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* AVATAR MODAL */}
      {showAvatarModal && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4 backdrop-blur-sm">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-3xl w-full max-w-sm p-6 text-center relative">
            <button onClick={() => setShowAvatarModal(false)} className="absolute top-4 right-4"><X className="w-5 h-5" /></button>
            <h3 className="font-black text-lg mb-4">Profile Picture</h3>
            <div className="w-28 h-28 mx-auto rounded-full overflow-hidden border-4 border-slate-300 dark:border-slate-800 mb-5 bg-slate-100 dark:bg-slate-950 flex items-center justify-center">
              {user.avatar_url ? <img src={user.avatar_url} alt="Avatar" className="w-full h-full object-cover" /> : <span className="text-3xl font-black text-slate-400">{firstName[0]}</span>}
            </div>
            <label className="w-full py-3 bg-emerald-500 text-slate-950 font-black rounded-xl text-sm cursor-pointer flex items-center justify-center gap-2">
              {isUploadingAvatar ? 'Uploading...' : user.avatar_url ? 'Change Photo' : 'Upload Photo'}
              <input type="file" accept="image/*" className="hidden" onChange={handleAvatarUpload} disabled={isUploadingAvatar} />
            </label>
            {user.avatar_url && (
              <button onClick={handleDeleteAvatar} className="w-full mt-2 py-2.5 bg-rose-500/20 text-rose-500 font-bold rounded-xl text-xs flex items-center justify-center gap-1.5">
                <Trash2 className="w-4 h-4" /> Remove Photo
              </button>
            )}
          </div>
        </div>
      )}

      {/* SETTINGS MODAL */}
      {showSettings && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4 backdrop-blur-sm">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-3xl w-full max-w-sm overflow-hidden flex flex-col">
            <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex justify-between items-center">
              <h3 className="font-bold flex items-center gap-2"><Settings className="w-4 h-4" /> Account Settings</h3>
              <button onClick={() => setShowSettings(false)}><X className="w-5 h-5" /></button>
            </div>
            <div className="p-4 space-y-4 max-h-[75vh] overflow-y-auto">
              <div className="flex items-center gap-3 bg-slate-100 dark:bg-slate-950 p-3 rounded-xl">
                <div className="h-10 w-10 bg-emerald-500/20 rounded-full flex items-center justify-center text-emerald-500 font-bold">{firstName[0]}</div>
                <div>
                  <p className="font-bold text-sm">{user.name}</p>
                  <p className="text-[10px] text-slate-400">{user.phone}</p>
                </div>
              </div>

              <div className="flex items-center justify-between bg-slate-100 dark:bg-slate-950 p-3 rounded-xl">
                <span className="text-sm font-bold flex items-center gap-2"><Bell className="w-4 h-4 text-emerald-500" /> Push Alerts</span>
                {notifGranted ? <span className="text-[10px] font-bold text-emerald-500">Active</span> : (
                  <button onClick={handleEnableNotifications} className="text-[10px] font-bold text-amber-500 bg-amber-500/10 px-2 py-1 rounded">Enable</button>
                )}
              </div>

              <div className="bg-slate-100 dark:bg-slate-950 p-3 rounded-xl space-y-2">
                <p className="text-[10px] text-emerald-500 font-bold">Earn up to KES 50 per referral!</p>
                <div className="flex justify-between items-center">
                  <span className="text-xs text-slate-400">Your Code</span>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-sm font-black text-indigo-500">{user.referral_code || '---'}</span>
                    <button onClick={() => { navigator.clipboard.writeText(user.referral_code || ''); showToast('success', 'Code copied!'); }}><Copy className="w-3.5 h-3.5" /></button>
                  </div>
                </div>
                <button onClick={handleShareReferral} className="w-full py-1.5 bg-indigo-500/20 text-indigo-500 font-bold rounded-lg text-xs">Share Invite Link</button>
              </div>

              <a
                href={GROWPESA_X_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-between bg-slate-100 dark:bg-slate-950 p-3 rounded-xl hover:bg-slate-200 dark:hover:bg-slate-800 transition"
              >
                <span className="text-sm font-bold flex items-center gap-2">
                  <span className="w-5 h-5 rounded-md bg-black text-white text-xs font-black flex items-center justify-center">𝕏</span>
                  Follow <span className="text-slate-500 dark:text-slate-400">@growpesax</span>
                </span>
                <span className="text-[10px] font-black text-sky-500">Open ↗</span>
              </a>

              {bioSupported && (
                <div className="flex items-center justify-between bg-slate-100 dark:bg-slate-950 p-3 rounded-xl">
                  <span className="text-sm font-bold flex items-center gap-2"><Fingerprint className="w-4 h-4 text-sky-500" /> Biometric Login</span>
                  <button
                    onClick={async () => {
                      if (bioEnabled) {
                        disableBiometrics();
                        setHasSavedBio(false);
                        localStorage.removeItem('growpesa_bio_phone');
                        localStorage.removeItem('growpesa_bio_token');
                        localStorage.removeItem('growpesa_bio_user');
                      } else {
                        const ok = await enableBiometrics(user.phone);
                        if (ok) {
                          localStorage.setItem('growpesa_bio_phone', user.phone);
                          const curJwt = localStorage.getItem('growpesa_jwt');
                          const curUser = localStorage.getItem('growpesa_auth_user');
                          if (curJwt) localStorage.setItem('growpesa_bio_token', curJwt);
                          if (curUser) localStorage.setItem('growpesa_bio_user', curUser);
                          setHasSavedBio(true);
                          showToast('success', 'Biometrics enabled!');
                        }
                      }
                    }}
                    className={`text-[10px] font-bold px-2 py-1 rounded ${bioEnabled ? 'bg-rose-500/15 text-rose-500' : 'bg-emerald-500/15 text-emerald-500'}`}
                  >
                    {bioEnabled ? 'Disable' : 'Enable'}
                  </button>
                </div>
              )}

              <div className="bg-slate-100 dark:bg-slate-950 p-3 rounded-xl space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold flex items-center gap-2"><Lock className="w-4 h-4 text-amber-500" /> Change PIN</span>
                  <button onClick={() => setShowNewPin(!showNewPin)} className="text-[10px] font-bold text-slate-500">
                    {showNewPin ? 'Cancel' : 'Change'}
                  </button>
                </div>
                {showNewPin && (
                  <div className="space-y-2 pt-1">
                    <input
                      type="password"
                      maxLength={4}
                      value={newPin}
                      onChange={(e) => setNewPin(e.target.value)}
                      placeholder="New 4-digit PIN"
                      className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-sm font-bold text-center tracking-widest"
                    />
                    <button onClick={handleChangePin} className="w-full py-2 bg-emerald-500 text-slate-950 font-black rounded-lg text-xs">
                      Save New PIN
                    </button>
                  </div>
                )}
              </div>

              <button
                onClick={handleLogout}
                className="w-full py-3 bg-rose-500/20 text-rose-500 font-black rounded-xl text-xs flex items-center justify-center gap-1.5"
              >
                <LogOut className="w-4 h-4" /> Log Out
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}