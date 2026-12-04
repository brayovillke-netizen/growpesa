'use client';

import { useState, useEffect } from 'react';
import { supabase } from '@/lib/supabase/client';
import { Copy, Wallet, ArrowRight, ShieldCheck, LogOut, QrCode } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { PushNotificationManager } from '@/components/PushNotificationManager';

export default function OkoaPage() {
  const [isLogin, setIsLogin] = useState(false);
  const [loading, setLoading] = useState(false);
  const [creator, setCreator] = useState<any>(null);
  const [wallet, setWallet] = useState<any>(null);
  const [message, setMessage] = useState<string | null>(null);

  // Form State
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');

  useEffect(() => {
    const saved = localStorage.getItem('okoa_creator');
    if (saved) {
      try { 
        const parsed = JSON.parse(saved);
        setCreator(parsed);
        fetchWallet(parsed.id);
      } catch {}
    }
  }, []);

  const fetchWallet = async (creatorId: string) => {
    const { data } = await supabase.from('okoa_wallets').select('*').eq('creator_id', creatorId).single();
    if (data) setWallet(data);
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setMessage(null);

    const cleanUsername = username.toLowerCase().replace(/\s+/g, '');

    const { data: existing } = await supabase.from('okoa_creators').select('username').eq('username', cleanUsername).single();
    if (existing) {
      setLoading(false);
      return setMessage('Username is already taken. Please choose another.');
    }

    const { data, error } = await supabase.from('okoa_creators').insert({
      full_name: fullName,
      username: cleanUsername,
      email,
      phone,
      password,
    }).select().single();

    if (error) {
      setLoading(false);
      return setMessage(error.message);
    }

    // Create wallet with KES 10 welcome bonus
    await supabase.from('okoa_wallets').insert({
      creator_id: data.id,
    });

    setLoading(false);
    localStorage.setItem('okoa_creator', JSON.stringify(data));
    setCreator(data);
    fetchWallet(data.id);
    setMessage('Account created! Your KES 10 welcome bonus is ready.');
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setMessage(null);

    const { data, error } = await supabase
      .from('okoa_creators')
      .select('*')
      .eq('phone', phone)
      .eq('password', password)
      .single();

    setLoading(false);

    if (error || !data) {
      setMessage('Invalid phone number or password.');
    } else {
      localStorage.setItem('okoa_creator', JSON.stringify(data));
      setCreator(data);
      fetchWallet(data.id);
    }
  };

  const handleLogout = () => {
    localStorage.removeItem('okoa_creator');
    setCreator(null);
    setWallet(null);
    setPhone('');
    setPassword('');
  };

  const copyLink = () => {
    navigator.clipboard.writeText(`https://growpesa.co.ke/okoa/${creator.username}`);
    setMessage('Link copied to clipboard!');
  };

  const handleRecharge = async () => {
    const amt = window.prompt("Enter amount to recharge (e.g., 100, 500):");
    if (!amt || isNaN(Number(amt))) return;
    
    setLoading(true);
    try {
      const res = await fetch('/api/okoa/recharge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amount: Number(amt), phone: creator.phone, creatorId: creator.id }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      alert('STK Push sent. Please enter your PIN.');
      
      let attempts = 0;
      const interval = setInterval(async () => {
        attempts++;
        const { data: w } = await supabase.from('okoa_wallets').select('*').eq('creator_id', creator.id).single();
        if (w) {
          setWallet(w);
          if (Number(w.subscription_balance) !== Number(wallet.subscription_balance) || Number(w.pending_charges) !== Number(wallet.pending_charges)) {
            clearInterval(interval);
            alert('Recharge successful!');
            setLoading(false);
          }
        }
        if (attempts > 20) { clearInterval(interval); setLoading(false); }
      }, 3000);

    } catch (err: any) {
      alert(err.message);
      setLoading(false);
    }
  };

  const handleWithdraw = async () => {
    if (Number(wallet.pending_charges) > 0) {
      return alert(`You have pending fees of KES ${wallet.pending_charges}. Please recharge to clear them before withdrawing.`);
    }
    
    const amt = window.prompt(`Enter amount to withdraw (Max: ${wallet.pool_balance}):`);
    if (!amt || isNaN(Number(amt))) return;

    setLoading(true);
    try {
      const res = await fetch('/api/okoa/withdraw', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amount: Number(amt), creatorId: creator.id, phone: creator.phone }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      alert('Withdrawal requested! Admin will process it shortly.');
    } catch (err: any) {
      alert(err.message);
    } finally {
      setLoading(false);
    }
  };

  // --- DASHBOARD VIEW ---
  if (creator && wallet) {
    return (
      <div className="p-6 max-w-md mx-auto space-y-6 pt-12 pb-24">
        <div className="flex justify-between items-center">
          <div>
            <h1 className="text-2xl font-black">Hello, {creator.full_name.split(' ')[0]} 👋</h1>
            <p className="text-sm text-slate-400">Your Okoa Dashboard</p>
          </div>
          <button onClick={handleLogout} className="p-2 bg-slate-800 rounded-lg hover:bg-slate-700 transition">
            <LogOut className="w-5 h-5 text-slate-400" />
          </button>
        </div>

        {message && (
          <div className="p-3 bg-indigo-500/20 border border-indigo-500/50 rounded-xl text-indigo-200 text-sm font-bold text-center">
            {message}
          </div>
        )}

        {/* Balances */}
        <div className="space-y-3">
          <div className="bg-gradient-to-br from-indigo-500 to-purple-600 p-6 rounded-3xl shadow-xl">
            <p className="text-xs font-bold text-indigo-200 uppercase tracking-wider mb-1">Pool Balance (Withdrawable)</p>
            <h2 className="text-4xl font-black">KES {Number(wallet.pool_balance).toFixed(2)}</h2>
            <button onClick={handleWithdraw} className="mt-4 w-full py-3 bg-white text-indigo-900 font-black rounded-xl text-sm hover:bg-indigo-50 transition">
              Withdraw to M-Pesa
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="bg-slate-900 p-4 rounded-2xl border border-slate-800">
              <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">Subscription</p>
              <p className="text-xl font-black text-emerald-400">KES {Number(wallet.subscription_balance).toFixed(2)}</p>
              <button onClick={handleRecharge} className="mt-2 w-full py-1.5 bg-emerald-500/20 text-emerald-400 font-bold rounded-lg text-xs hover:bg-emerald-500/30 transition">
                Recharge
              </button>
            </div>
            <div className="bg-slate-900 p-4 rounded-2xl border border-slate-800">
              <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">Pending Fees</p>
              <p className={`text-xl font-black ${wallet.pending_charges > 0 ? 'text-rose-400' : 'text-white'}`}>
                KES {Number(wallet.pending_charges).toFixed(2)}
              </p>
              <p className="text-[9px] text-slate-500 mt-1">Settled on recharge</p>
            </div>
          </div>
        </div>

        {/* Link & QR Code */}
        <div className="bg-slate-900 p-6 rounded-3xl border border-slate-800 text-center space-y-4">
          <h3 className="font-black text-lg">Your Tipping Link</h3>
          
          <div className="flex items-center gap-2 bg-slate-950 p-2 rounded-xl border border-slate-700">
            <input 
              type="text" 
              readOnly 
              value={`growpesa.co.ke/okoa/${creator.username}`}
              className="w-full bg-transparent text-sm text-indigo-400 font-mono focus:outline-none pl-2"
            />
            <button onClick={copyLink} className="p-2 bg-slate-800 rounded-lg hover:bg-slate-700 transition">
              <Copy className="w-4 h-4 text-white" />
            </button>
          </div>
          
          <div className="mt-4 flex flex-col items-center justify-center p-4 bg-white rounded-2xl w-fit mx-auto">
             <QRCodeSVG value={`https://growpesa.co.ke/okoa/${creator.username}`} size={150} />
             <p className="text-[10px] text-slate-600 font-bold mt-2 uppercase tracking-wider">Scan to Tip</p>
          </div>
        </div>

        <PushNotificationManager userPhone={creator.phone} />
      </div>
    );
  }

  // --- REGISTRATION / LOGIN VIEW ---
  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-6">
      <div className="w-full max-w-sm space-y-8">
        
        <div className="text-center">
          <div className="mx-auto w-16 h-16 bg-indigo-500/20 rounded-2xl flex items-center justify-center mb-4 border border-indigo-500/30 shadow-2xl">
            <Wallet className="w-8 h-8 text-indigo-400" />
          </div>
          <h1 className="text-3xl font-black tracking-tight">Okoa Comrade</h1>
          <p className="text-sm text-slate-400 mt-2 font-medium">
            Turn your audience into your income. <br/> Accept tips in seconds.
          </p>
        </div>

        {message && (
          <div className="p-3 bg-rose-500/20 border border-rose-500/50 rounded-xl text-rose-200 text-sm font-bold text-center">
            {message}
          </div>
        )}

        <form onSubmit={isLogin ? handleLogin : handleRegister} className="bg-slate-900 p-6 rounded-3xl border border-slate-800 space-y-4 shadow-2xl">
          
          {!isLogin && (
            <>
              <div>
                <label className="text-[10px] font-bold text-slate-400 uppercase">Full Name</label>
                <input type="text" required value={fullName} onChange={e => setFullName(e.target.value)} className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-3 text-sm text-white focus:border-indigo-500 focus:outline-none mt-1" placeholder="John Doe" />
              </div>
              <div>
                <label className="text-[10px] font-bold text-slate-400 uppercase">Username (Link)</label>
                <div className="flex items-center bg-slate-950 border border-slate-700 rounded-xl px-4 py-3 mt-1">
                  <span className="text-sm text-slate-500 font-mono">okoa/</span>
                  <input type="text" required value={username} onChange={e => setUsername(e.target.value)} className="w-full bg-transparent text-sm text-indigo-400 font-mono focus:outline-none ml-1" placeholder="johndoe" />
                </div>
              </div>
              <div>
                <label className="text-[10px] font-bold text-slate-400 uppercase">Email</label>
                <input type="email" required value={email} onChange={e => setEmail(e.target.value)} className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-3 text-sm text-white focus:border-indigo-500 focus:outline-none mt-1" placeholder="john@example.com" />
              </div>
            </>
          )}

          <div>
            <label className="text-[10px] font-bold text-slate-400 uppercase">M-Pesa Phone</label>
            <input type="text" required value={phone} onChange={e => setPhone(e.target.value)} className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-3 text-sm text-white focus:border-indigo-500 focus:outline-none mt-1" placeholder="0712345678" />
          </div>

          <div>
            <label className="text-[10px] font-bold text-slate-400 uppercase">Password</label>
            <input type="password" required value={password} onChange={e => setPassword(e.target.value)} className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-3 text-sm text-white focus:border-indigo-500 focus:outline-none mt-1" placeholder="••••••••" />
          </div>

          <button type="submit" disabled={loading} className="w-full py-4 mt-2 bg-gradient-to-r from-indigo-500 to-purple-500 text-white font-black rounded-xl text-sm hover:opacity-90 transition shadow-lg shadow-indigo-500/30 flex items-center justify-center gap-2">
            {loading ? 'Processing...' : isLogin ? 'Log In' : 'Create My Link'}
            {!loading && <ArrowRight className="w-4 h-4" />}
          </button>
        </form>

        <div className="text-center">
          <button onClick={() => { setIsLogin(!isLogin); setMessage(null); }} className="text-xs text-slate-400 font-bold hover:text-white transition">
            {isLogin ? "Don't have an account? Sign Up" : "Already have a link? Log In"}
          </button>
        </div>

        <div className="text-center pt-8 opacity-50">
          <p className="text-[10px] flex items-center justify-center gap-1 font-bold">
            <ShieldCheck className="w-3 h-3" /> Secured by GrowPesa
          </p>
        </div>

      </div>
    </div>
  );
}