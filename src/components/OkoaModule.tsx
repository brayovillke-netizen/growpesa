'use client';

import { useState, useEffect, useRef } from 'react';
import { supabase } from '@/lib/supabase/client';
import {
  Copy, Wallet, ArrowRight, ShieldCheck, LogOut, X, Camera, Trash2,
  CheckCircle2, Activity, Share2, Download,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { PushNotificationManager } from '@/components/PushNotificationManager';

function calculateServiceFee(amount: number): number {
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

interface OkoaModuleProps {
  memberPhone?: string;
  memberName?: string;
  standalone?: boolean;
}

export function OkoaModule({
  memberPhone = '',
  memberName = '',
  standalone = false,
}: OkoaModuleProps) {
  const [isLogin, setIsLogin] = useState(false);
  const [loading, setLoading] = useState(false);
  const [creator, setCreator] = useState<any>(null);
  const [wallet, setWallet] = useState<any>(null);

  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const [fullName, setFullName] = useState(memberName || '');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState(memberPhone || '');
  const [password, setPassword] = useState('');

  const [showRechargeModal, setShowRechargeModal] = useState(false);
  const [showWithdrawModal, setShowWithdrawModal] = useState(false);
  const [showAvatarModal, setShowAvatarModal] = useState(false);
  const [showActivityModal, setShowActivityModal] = useState(false);

  const [tips, setTips] = useState<any[]>([]);
  const [loadingTips, setLoadingTips] = useState(false);

  const [rechargeAmount, setRechargeAmount] = useState('');
  const [withdrawAmount, setWithdrawAmount] = useState('');

  const [isUploading, setIsUploading] = useState(false);

  // 12A — setup login details modal state
  const [showSetupModal, setShowSetupModal] = useState(false);
  const [setupEmail, setSetupEmail] = useState('');
  const [setupPassword, setSetupPassword] = useState('');
  const [setupUsername, setSetupUsername] = useState('');
  const [setupSaving, setSetupSaving] = useState(false);

  const qrRef = useRef<HTMLDivElement>(null);

  const showToast = (type: 'success' | 'error', message: string) => {
    setToast({ type, message });
    setTimeout(() => setToast(null), 4000);
  };

  useEffect(() => {
    if (memberName && !fullName) setFullName(memberName);
    if (memberPhone && !phone) setPhone(memberPhone);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [memberName, memberPhone]);

  // 12B — auto-session (GrowPesa JWT → Buy Me Soda account)
  useEffect(() => {
    const saved = localStorage.getItem('okoa_creator');
    const jwt = localStorage.getItem('okoa_jwt');
    const last9 = (p: any) => String(p || '').replace(/\D/g, '').slice(-9);

    let parsedSaved: any = null;
    try { parsedSaved = saved ? JSON.parse(saved) : null; } catch {}

    const sameMember = !memberPhone || !parsedSaved || last9(parsedSaved.phone) === last9(memberPhone);

    if (parsedSaved && jwt && sameMember) {
      setCreator(parsedSaved);
      fetchWallet(parsedSaved.id);
      return;
    }

    const memberJwt = typeof window !== 'undefined' ? localStorage.getItem('growpesa_jwt') : null;
    if (memberJwt) {
      (async () => {
        try {
          const res = await fetch('/api/okoa/session', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${memberJwt}`,
            },
          });
          const data = await res.json();
          if (data.success && data.creator && data.token) {
            localStorage.setItem('okoa_jwt', data.token);
            localStorage.setItem('okoa_creator', JSON.stringify(data.creator));
            setCreator(data.creator);
            fetchWallet(data.creator.id);
          }
        } catch {}
      })();
    } else if (saved && !jwt) {
      localStorage.removeItem('okoa_creator');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [memberPhone]);

  const fetchWallet = async (creatorId: string) => {
    const { data } = await supabase
      .from('okoa_wallets')
      .select('*')
      .eq('creator_id', creatorId)
      .single();
    if (data) setWallet(data);
  };

  const fetchTips = async () => {
    if (!creator) return;
    setLoadingTips(true);
    const { data } = await supabase
      .from('okoa_contributions')
      .select('*')
      .eq('creator_id', creator.id)
      .order('created_at', { ascending: false })
      .limit(50);
    if (data) setTips(data);
    setLoadingTips(false);
  };

  const openActivity = () => {
    setShowActivityModal(true);
    fetchTips();
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    try {
      const res = await fetch('/api/okoa/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          full_name: fullName,
          username,
          email,
          phone,
          password,
        }),
      });
      const data = await res.json();
      setLoading(false);

      if (!res.ok || !data.success) {
        return showToast('error', data.error || 'Registration failed.');
      }

      localStorage.setItem('okoa_jwt', data.token);
      localStorage.setItem('okoa_creator', JSON.stringify(data.creator));
      setCreator(data.creator);
      fetchWallet(data.creator.id);
      showToast('success', 'Account created! Your KES 10 bonus is ready.');
    } catch {
      setLoading(false);
      showToast('error', 'Connection error. Please try again.');
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    try {
      const res = await fetch('/api/okoa/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone, password }),
      });
      const data = await res.json();
      setLoading(false);

      if (!res.ok || !data.success) {
        return showToast('error', data.error || 'Invalid phone number or password.');
      }

      localStorage.setItem('okoa_jwt', data.token);
      localStorage.setItem('okoa_creator', JSON.stringify(data.creator));
      setCreator(data.creator);
      fetchWallet(data.creator.id);
    } catch {
      setLoading(false);
      showToast('error', 'Connection error. Please try again.');
    }
  };

  // 12C — save login details (email, password, optional username)
  const saveLoginSetup = async () => {
    if (!creator) return;
    if (!setupEmail.trim() || !setupEmail.includes('@')) {
      return showToast('error', 'Enter a valid email.');
    }
    if (!setupPassword || setupPassword.length < 4) {
      return showToast('error', 'Password must be at least 4 characters.');
    }
    setSetupSaving(true);
    try {
      const jwt = localStorage.getItem('okoa_jwt') || localStorage.getItem('growpesa_jwt');
      const res = await fetch('/api/okoa/setup', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${jwt}`,
        },
        body: JSON.stringify({
          username: setupUsername.trim() || creator.username,
          email: setupEmail.trim(),
          password: setupPassword,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Could not save');
      setCreator(data.creator);
      localStorage.setItem('okoa_creator', JSON.stringify(data.creator));
      setShowSetupModal(false);
      setSetupPassword('');
      showToast('success', 'Login details saved!');
    } catch (e: any) {
      showToast('error', e.message || 'Could not save');
    } finally {
      setSetupSaving(false);
    }
  };

  const handleLogout = () => {
    localStorage.removeItem('okoa_creator');
    localStorage.removeItem('okoa_jwt');
    setCreator(null);
    setWallet(null);
    setPhone(memberPhone || '');
    setPassword('');
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 10 * 1024 * 1024) {
      return showToast('error', 'Image is too large. Max size is 10MB.');
    }

    setIsUploading(true);
    try {
      const fileExt = file.name.split('.').pop();
      const fileName = `${creator.id}-${Date.now()}.${fileExt}`;

      const { error: uploadError } = await supabase.storage
        .from('avatars')
        .upload(fileName, file);
      if (uploadError) throw uploadError;

      const {
        data: { publicUrl },
      } = supabase.storage.from('avatars').getPublicUrl(fileName);

      await supabase
        .from('okoa_creators')
        .update({ avatar_url: publicUrl })
        .eq('id', creator.id);

      const updatedCreator = { ...creator, avatar_url: publicUrl };
      setCreator(updatedCreator);
      localStorage.setItem('okoa_creator', JSON.stringify(updatedCreator));

      showToast('success', 'Profile picture updated!');
      setShowAvatarModal(false);
    } catch (err: any) {
      showToast('error', 'Upload failed: ' + err.message);
    } finally {
      setIsUploading(false);
    }
  };

  const handleDeleteAvatar = async () => {
    try {
      await supabase
        .from('okoa_creators')
        .update({ avatar_url: null })
        .eq('id', creator.id);
      const updatedCreator = { ...creator, avatar_url: null };
      setCreator(updatedCreator);
      localStorage.setItem('okoa_creator', JSON.stringify(updatedCreator));
      showToast('success', 'Profile picture removed.');
      setShowAvatarModal(false);
    } catch {
      showToast('error', 'Failed to delete picture.');
    }
  };

  const copyLink = () => {
    navigator.clipboard.writeText(`https://growpesa.co.ke/okoa/${creator.username}`);
    showToast('success', 'Link copied to clipboard!');
  };

  const handleShare = async () => {
    const shareData = {
      title: 'Buy me a soda 🥤!',
      text: `Drop a tip via M-Pesa to keep me creating. 100% goes directly to me!`,
      url: `https://growpesa.co.ke/okoa/${creator.username}`,
    };

    if (navigator.share) {
      try {
        await navigator.share(shareData);
      } catch {}
    } else {
      navigator.clipboard.writeText(shareData.url);
      showToast('success', 'Link copied to clipboard!');
    }
  };

  const handleDownloadQR = () => {
    if (!qrRef.current) return;
    const svg = qrRef.current.querySelector('svg');
    if (!svg) return;

    const svgData = new XMLSerializer().serializeToString(svg);
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    const img = new Image();

    img.onload = () => {
      canvas.width = img.width + 40;
      canvas.height = img.height + 40;
      if (ctx) {
        ctx.fillStyle = 'white';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 20, 20);
      }
      const pngFile = canvas.toDataURL('image/png');
      const downloadLink = document.createElement('a');
      downloadLink.download = `soda-qr-${creator.username}.png`;
      downloadLink.href = pngFile;
      downloadLink.click();
    };

    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgData);
  };

  const executeRecharge = async () => {
    const amt = Number(rechargeAmount);
    if (!amt || amt < 10) return showToast('error', 'Minimum recharge is KES 10');

    setShowRechargeModal(false);
    setLoading(true);
    try {
      const res = await fetch('/api/okoa/recharge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amount: amt, phone: creator.phone, creatorId: creator.id }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);

      showToast('success', 'STK Push sent. Please enter your PIN.');

      let attempts = 0;
      const initialSub = Number(wallet.subscription_balance);
      const initialPending = Number(wallet.pending_charges);

      const interval = setInterval(async () => {
        attempts++;
        const { data: w } = await supabase
          .from('okoa_wallets')
          .select('*')
          .eq('creator_id', creator.id)
          .single();

        if (w) {
          setWallet(w);
          if (
            Number(w.subscription_balance) !== initialSub ||
            Number(w.pending_charges) !== initialPending
          ) {
            clearInterval(interval);
            showToast('success', 'Recharge successful!');
            setLoading(false);
            setRechargeAmount('');
          }
        }

        if (attempts > 20) {
          clearInterval(interval);
          setLoading(false);
          showToast('error', 'Recharge timed out.');
        }
      }, 3000);
    } catch (err: any) {
      showToast('error', err.message);
      setLoading(false);
    }
  };

  const executeWithdraw = async () => {
    const amt = Number(withdrawAmount);
    if (!amt || amt < 1) return showToast('error', 'Enter a valid amount.');
    if (amt > Number(wallet.pool_balance)) return showToast('error', 'Insufficient pool balance.');

    if (Number(wallet.pending_charges) > 0) {
      return showToast('error', `You have pending fees of KES ${wallet.pending_charges}.`);
    }

    const serviceFee = calculateServiceFee(amt);
    const netPayout = amt - serviceFee;

    setShowWithdrawModal(false);
    setLoading(true);
    try {
      const res = await fetch('/api/okoa/withdraw', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amount: netPayout,
          creatorId: creator.id,
          phone: creator.phone,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      showToast('success', 'Withdrawal requested! Admin will process it shortly.');
      setWithdrawAmount('');
      fetchWallet(creator.id);
    } catch (err: any) {
      showToast('error', err.message);
    } finally {
      setLoading(false);
    }
  };

  const containerClass = standalone
    ? 'min-h-screen bg-slate-950 text-white flex flex-col items-center justify-center p-6'
    : 'rounded-2xl bg-slate-950 text-white p-4 border border-slate-800 space-y-4';

  // ===== DASHBOARD VIEW =====
  if (creator && wallet) {
    return (
      <div className={containerClass}>
        {toast && (
          <div
            className={`fixed top-4 left-1/2 -translate-x-1/2 z-[100] w-[90%] max-w-sm p-3 rounded-xl shadow-2xl flex items-center gap-3 ${
              toast.type === 'success' ? 'bg-emerald-500 text-white' : 'bg-rose-500 text-white'
            }`}
          >
            {toast.type === 'success' ? (
              <CheckCircle2 className="w-5 h-5 shrink-0" />
            ) : (
              <X className="w-5 h-5 shrink-0" />
            )}
            <p className="text-sm font-bold flex-1">{toast.message}</p>
            <button onClick={() => setToast(null)} className="opacity-70 hover:opacity-100">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        <div className={`${standalone ? 'w-full max-w-md space-y-6' : 'space-y-4'}`}>
          {/* HEADER */}
          <div className="flex justify-between items-center">
            <div className="flex items-center gap-3">
              <button onClick={() => setShowAvatarModal(true)} className="relative group">
                <div className="w-14 h-14 rounded-full bg-indigo-500/20 border-2 border-indigo-500 overflow-hidden flex items-center justify-center text-xl font-black text-indigo-400 relative">
                  {creator.avatar_url ? (
                    <img
                      src={creator.avatar_url}
                      alt="Profile"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    (creator.full_name || 'C').charAt(0)
                  )}
                </div>
                <div className="absolute -bottom-1 -right-1 bg-indigo-500 text-white p-1.5 rounded-full border-2 border-slate-950 shadow-md">
                  <Camera className="w-3 h-3" />
                </div>
              </button>
              <div>
                <h1 className="text-2xl font-black">
                  Hello, {(creator.full_name || 'Creator').split(' ')[0]} 👋
                </h1>
                <p className="text-sm text-slate-400">Your Buy Me Soda Jar 🥤</p>
              </div>
            </div>
            <button
              onClick={handleLogout}
              className="p-2 bg-slate-800 rounded-lg hover:bg-slate-700 transition"
            >
              <LogOut className="w-5 h-5 text-slate-400" />
            </button>
          </div>

          {/* 12D — prompt to set login details */}
          {(!creator.has_password || !creator.email) && (
            <div className="rounded-xl bg-amber-500/15 border border-amber-500/30 p-3 flex items-center justify-between gap-2">
              <p className="text-[11px] font-bold text-amber-300">
                Set an email & password so you can log in to Buy Me Soda from anywhere.
              </p>
              <button
                onClick={() => {
                  setSetupEmail(creator.email || '');
                  setSetupUsername(creator.username || '');
                  setShowSetupModal(true);
                }}
                className="px-3 py-1.5 bg-amber-500 text-slate-950 rounded-lg text-[10px] font-black shrink-0"
              >
                Set up
              </button>
            </div>
          )}

          {/* Balances */}
          <div className="space-y-3">
            <div className="bg-gradient-to-br from-indigo-500 to-purple-600 p-6 rounded-3xl shadow-xl">
              <p className="text-xs font-bold text-indigo-200 uppercase tracking-wider mb-1">
                Pool Balance (Withdrawable)
              </p>
              <h2 className="text-4xl font-black text-white">
                KES {Number(wallet.pool_balance).toFixed(2)}
              </h2>
              <button
                onClick={() => setShowWithdrawModal(true)}
                className="mt-4 w-full py-3 bg-white text-indigo-900 font-black rounded-xl text-sm hover:bg-indigo-50 transition shadow-lg active:scale-95"
              >
                Withdraw to M-Pesa
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="bg-slate-900 p-4 rounded-2xl border border-slate-800">
                <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                  Subscription
                </p>
                <p className="text-xl font-black text-emerald-400">
                  KES {Number(wallet.subscription_balance).toFixed(2)}
                </p>
                <button
                  onClick={() => setShowRechargeModal(true)}
                  className="mt-2 w-full py-1.5 bg-emerald-500/20 text-emerald-400 font-bold rounded-lg text-xs hover:bg-emerald-500/30 transition"
                >
                  Recharge
                </button>
              </div>
              <div className="bg-slate-900 p-4 rounded-2xl border border-slate-800">
                <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                  Pending Fees
                </p>
                <p
                  className={`text-xl font-black ${
                    wallet.pending_charges > 0 ? 'text-rose-400' : 'text-white'
                  }`}
                >
                  KES {Number(wallet.pending_charges).toFixed(2)}
                </p>
                <p className="text-[9px] text-slate-500 mt-1">Settled on recharge</p>
              </div>
            </div>
          </div>

          {/* Link & QR Code */}
          <div className="bg-slate-900 p-6 rounded-3xl border border-slate-800 text-center space-y-4">
            <h3 className="font-black text-lg text-white">Your Soda Link 🥤</h3>
            <div className="flex items-center gap-2 bg-slate-950 p-2 rounded-xl border border-slate-700">
              <input
                type="text"
                readOnly
                value={`growpesa.co.ke/okoa/${creator.username}`}
                className="w-full bg-transparent text-sm text-indigo-400 font-mono focus:outline-none pl-2"
              />
              <button
                onClick={copyLink}
                className="p-2 bg-slate-800 rounded-lg hover:bg-slate-700 transition"
              >
                <Copy className="w-4 h-4 text-white" />
              </button>
            </div>

            <div
              ref={qrRef}
              className="mt-4 flex flex-col items-center justify-center p-4 bg-white rounded-2xl w-fit mx-auto"
            >
              <QRCodeSVG
                value={`https://growpesa.co.ke/okoa/${creator.username}`}
                size={150}
              />
              <p className="text-[10px] text-slate-600 font-bold mt-2 uppercase tracking-wider">
                Scan to Buy Soda
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2 mt-4">
              <button
                onClick={handleDownloadQR}
                className="py-2.5 bg-slate-800 text-white font-bold rounded-xl text-xs hover:bg-slate-700 transition flex items-center justify-center gap-2"
              >
                <Download className="w-3.5 h-3.5" /> Save QR
              </button>
              <button
                onClick={handleShare}
                className="py-2.5 bg-indigo-500 text-white font-bold rounded-xl text-xs hover:bg-indigo-400 transition flex items-center justify-center gap-2"
              >
                <Share2 className="w-3.5 h-3.5" /> Share Link
              </button>
            </div>
          </div>

          <button
            onClick={openActivity}
            className="w-full py-3 bg-slate-900 hover:bg-slate-800 border border-slate-700 text-white font-bold rounded-2xl flex items-center justify-center gap-2 transition"
          >
            <Activity className="w-5 h-5 text-indigo-400" />
            View Soda Activity
          </button>

          <PushNotificationManager userPhone={creator.phone} />

          {/* ACTIVITY MODAL */}
          {showActivityModal && (
            <div className="fixed inset-0 z-50 bg-black/90 flex flex-col p-4 backdrop-blur-sm">
              <div className="max-w-md mx-auto w-full h-full flex flex-col bg-slate-900 border border-slate-800 rounded-3xl overflow-hidden shadow-2xl">
                <div className="p-4 border-b border-slate-800 flex justify-between items-center bg-slate-900/80">
                  <h3 className="font-black text-lg text-white flex items-center gap-2">
                    <Activity className="w-5 h-5 text-indigo-400" /> Soda Activity
                  </h3>
                  <button
                    onClick={() => setShowActivityModal(false)}
                    className="p-2 bg-slate-800 rounded-lg text-slate-400 hover:text-white"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto p-4 space-y-3">
                  {loadingTips ? (
                    <div className="flex justify-center py-10">
                      <span className="animate-spin rounded-full h-8 w-8 border-4 border-indigo-500 border-t-transparent"></span>
                    </div>
                  ) : tips.length === 0 ? (
                    <div className="text-center py-10 opacity-60">
                      <span className="text-4xl mb-3 block">🥤</span>
                      <p className="text-sm font-bold text-white">No tips received yet.</p>
                      <p className="text-xs text-slate-400 mt-1">
                        Share your link to start earning!
                      </p>
                    </div>
                  ) : (
                    tips.map((tip) => (
                      <div
                        key={tip.id}
                        className="bg-slate-950 border border-slate-800 p-3 rounded-xl flex justify-between items-center"
                      >
                        <div>
                          <p className="font-bold text-white text-sm">
                            {tip.donor_phone?.slice(0, 4)}***{tip.donor_phone?.slice(-3)}
                          </p>
                          <p className="text-[10px] text-slate-500">
                            {new Date(tip.created_at).toLocaleString()}
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="font-black text-emerald-400">
                            + KES {Number(tip.amount).toFixed(2)}
                          </p>
                          <p
                            className={`text-[9px] font-bold ${
                              tip.status === 'COMPLETED'
                                ? 'text-emerald-500'
                                : tip.status === 'PENDING'
                                ? 'text-amber-500'
                                : 'text-rose-500'
                            }`}
                          >
                            {tip.status}
                          </p>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}

          {/* AVATAR MODAL */}
          {showAvatarModal && (
            <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4 backdrop-blur-sm">
              <div className="bg-slate-900 border border-slate-700 rounded-3xl w-full max-w-sm p-6 shadow-2xl relative text-center">
                <button
                  onClick={() => setShowAvatarModal(false)}
                  className="absolute top-4 right-4 text-slate-400 hover:text-white"
                >
                  <X className="w-5 h-5" />
                </button>
                <h3 className="text-lg font-black text-white mb-4">Profile Picture</h3>

                <div className="w-32 h-32 mx-auto rounded-full overflow-hidden border-4 border-slate-800 mb-6 bg-slate-950 flex items-center justify-center">
                  {creator.avatar_url ? (
                    <img
                      src={creator.avatar_url}
                      alt="Avatar"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span className="text-4xl text-slate-600 font-black">
                      {(creator.full_name || 'C').charAt(0)}
                    </span>
                  )}
                </div>

                <div className="space-y-3">
                  <label className="w-full py-3 bg-indigo-500 text-white font-black rounded-xl text-sm hover:bg-indigo-400 transition cursor-pointer flex items-center justify-center gap-2">
                    {isUploading ? (
                      <span className="animate-spin h-4 w-4 border-2 border-white border-t-transparent rounded-full" />
                    ) : (
                      <Camera className="w-4 h-4" />
                    )}
                    {isUploading
                      ? 'Uploading...'
                      : creator.avatar_url
                      ? 'Change Photo'
                      : 'Upload Photo'}
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={handleAvatarUpload}
                      disabled={isUploading}
                    />
                  </label>

                  {creator.avatar_url && (
                    <button
                      onClick={handleDeleteAvatar}
                      className="w-full py-3 bg-rose-500/20 text-rose-400 font-bold rounded-xl text-sm hover:bg-rose-500/30 transition flex items-center justify-center gap-2"
                    >
                      <Trash2 className="w-4 h-4" /> Remove Photo
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* RECHARGE MODAL */}
          {showRechargeModal && (
            <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4 backdrop-blur-sm">
              <div className="bg-slate-900 border border-slate-700 rounded-3xl w-full max-w-sm p-6 shadow-2xl relative">
                <button
                  onClick={() => setShowRechargeModal(false)}
                  className="absolute top-4 right-4 text-slate-400 hover:text-white"
                >
                  <X className="w-5 h-5" />
                </button>
                <h3 className="text-lg font-black text-white mb-4">Recharge Subscription</h3>
                <p className="text-xs text-slate-400 mb-4">
                  Enter amount to top up your subscription balance.
                </p>
                <div className="relative mb-6">
                  <span className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500 font-bold">
                    KES
                  </span>
                  <input
                    type="number"
                    value={rechargeAmount}
                    onChange={(e) => setRechargeAmount(e.target.value)}
                    placeholder="e.g. 100"
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl pl-14 pr-4 py-3 text-white font-black text-lg focus:outline-none focus:border-emerald-500 transition"
                  />
                </div>
                <button
                  onClick={executeRecharge}
                  disabled={loading || !rechargeAmount}
                  className="w-full py-3 bg-emerald-500 text-slate-950 font-black rounded-xl text-sm hover:bg-emerald-400 transition disabled:opacity-50"
                >
                  {loading ? 'Processing...' : 'Confirm Recharge'}
                </button>
              </div>
            </div>
          )}

          {/* WITHDRAW MODAL */}
          {showWithdrawModal && (
            <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4 backdrop-blur-sm">
              <div className="bg-slate-900 border border-slate-700 rounded-3xl w-full max-w-sm p-6 shadow-2xl relative">
                <button
                  onClick={() => setShowWithdrawModal(false)}
                  className="absolute top-4 right-4 text-slate-400 hover:text-white"
                >
                  <X className="w-5 h-5" />
                </button>
                <h3 className="text-lg font-black text-white mb-4">Withdraw Funds</h3>
                <p className="text-xs text-slate-400 mb-4">
                  Available: KES {Number(wallet.pool_balance).toFixed(2)}
                </p>
                <div className="relative mb-4">
                  <span className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500 font-bold">
                    KES
                  </span>
                  <input
                    type="number"
                    value={withdrawAmount}
                    onChange={(e) => setWithdrawAmount(e.target.value)}
                    placeholder="Enter amount"
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl pl-14 pr-4 py-3 text-white font-black text-lg focus:outline-none focus:border-indigo-500 transition"
                  />
                </div>
                <button
                  onClick={executeWithdraw}
                  disabled={loading || !withdrawAmount}
                  className="w-full py-3 bg-indigo-500 text-white font-black rounded-xl text-sm hover:bg-indigo-400 transition disabled:opacity-50"
                >
                  {loading ? 'Processing...' : 'Confirm Withdrawal'}
                </button>
              </div>
            </div>
          )}

          {/* 12E — SETUP LOGIN DETAILS MODAL */}
          {showSetupModal && (
            <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4 backdrop-blur-sm">
              <div className="bg-slate-900 border border-slate-700 rounded-3xl w-full max-w-sm p-6 shadow-2xl space-y-4">
                <div className="flex justify-between items-center">
                  <h3 className="text-lg font-black text-white">Set Login Details</h3>
                  <button onClick={() => setShowSetupModal(false)}>
                    <X className="w-5 h-5 text-slate-400" />
                  </button>
                </div>
                <p className="text-xs text-slate-400">
                  Use these to log in at <span className="font-mono">/okoa</span> on any device.
                </p>
                <div>
                  <label className="text-[10px] font-bold text-slate-400 uppercase">Username</label>
                  <input
                    type="text"
                    value={setupUsername}
                    onChange={(e) => setSetupUsername(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-2.5 text-sm text-white mt-1"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-slate-400 uppercase">Email</label>
                  <input
                    type="email"
                    value={setupEmail}
                    onChange={(e) => setSetupEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-2.5 text-sm text-white mt-1"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-slate-400 uppercase">Password</label>
                  <input
                    type="password"
                    value={setupPassword}
                    onChange={(e) => setSetupPassword(e.target.value)}
                    placeholder="Min 4 characters"
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-2.5 text-sm text-white mt-1"
                  />
                </div>
                <button
                  onClick={saveLoginSetup}
                  disabled={setupSaving}
                  className="w-full py-3 bg-indigo-500 text-white font-black rounded-xl text-sm disabled:opacity-50"
                >
                  {setupSaving ? 'Saving...' : 'Save Login Details'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  // ===== REGISTRATION / LOGIN VIEW =====
  return (
    <div className={containerClass}>
      {toast && (
        <div
          className={`fixed top-4 left-1/2 -translate-x-1/2 z-[100] w-[90%] max-w-sm p-3 rounded-xl shadow-2xl flex items-center gap-3 ${
            toast.type === 'success' ? 'bg-emerald-500 text-white' : 'bg-rose-500 text-white'
          }`}
        >
          {toast.type === 'success' ? (
            <CheckCircle2 className="w-5 h-5 shrink-0" />
          ) : (
            <X className="w-5 h-5 shrink-0" />
          )}
          <p className="text-sm font-bold flex-1">{toast.message}</p>
          <button onClick={() => setToast(null)} className="opacity-70 hover:opacity-100">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className="w-full max-w-sm space-y-6">
        <div className="text-center">
          <div className="mx-auto w-16 h-16 bg-indigo-500/20 rounded-2xl flex items-center justify-center mb-4 border border-indigo-500/30 shadow-2xl text-3xl">
            🥤
          </div>
          <h1 className="text-3xl font-black tracking-tight">Buy Me Soda 🥤</h1>
          <p className="text-sm text-slate-400 mt-2 font-medium">
            Turn your audience into your income.
          </p>
        </div>

        <form
          onSubmit={isLogin ? handleLogin : handleRegister}
          className="bg-slate-900 p-6 rounded-3xl border border-slate-800 space-y-4 shadow-2xl"
        >
          {!isLogin && (
            <>
              <div>
                <label className="text-[10px] font-bold text-slate-400 uppercase">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-3 text-sm text-white focus:border-indigo-500 focus:outline-none mt-1"
                  placeholder="John Doe"
                />
              </div>
              <div>
                <label className="text-[10px] font-bold text-slate-400 uppercase">
                  Username (Link)
                </label>
                <div className="flex items-center bg-slate-950 border border-slate-700 rounded-xl px-4 py-3 mt-1">
                  <span className="text-sm text-slate-500 font-mono">okoa/</span>
                  <input
                    type="text"
                    required
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    className="w-full bg-transparent text-sm text-indigo-400 font-mono focus:outline-none ml-1"
                    placeholder="johndoe"
                  />
                </div>
              </div>
              <div>
                <label className="text-[10px] font-bold text-slate-400 uppercase">Email</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-3 text-sm text-white focus:border-indigo-500 focus:outline-none mt-1"
                  placeholder="john@example.com"
                />
              </div>
            </>
          )}
          <div>
            <label className="text-[10px] font-bold text-slate-400 uppercase">
              M-Pesa Phone
            </label>
            <input
              type="text"
              required
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-3 text-sm text-white focus:border-indigo-500 focus:outline-none mt-1"
              placeholder="0712345678"
            />
          </div>
          <div>
            <label className="text-[10px] font-bold text-slate-400 uppercase">Password</label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-3 text-sm text-white focus:border-indigo-500 focus:outline-none mt-1"
              placeholder="••••••••"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="w-full py-4 mt-2 bg-gradient-to-r from-indigo-500 to-purple-500 text-white font-black rounded-xl text-sm hover:opacity-90 transition shadow-lg shadow-indigo-500/30 flex items-center justify-center gap-2"
          >
            {loading ? 'Processing...' : isLogin ? 'Log In' : 'Create My Link'}
            {!loading && <ArrowRight className="w-4 h-4" />}
          </button>
        </form>

        <div className="text-center">
          <button
            onClick={() => {
              setIsLogin(!isLogin);
              setToast(null);
            }}
            className="text-xs text-slate-400 font-bold hover:text-white transition"
          >
            {isLogin
              ? "Don't have an account? Sign Up"
              : 'Already have a link? Log In'}
          </button>
        </div>
        <div className="text-center pt-4 opacity-50">
          <p className="text-[10px] flex items-center justify-center gap-1 font-bold">
            <ShieldCheck className="w-3 h-3" /> Secured by GrowPesa
          </p>
        </div>
      </div>
    </div>
  );
}