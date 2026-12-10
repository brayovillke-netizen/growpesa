'use client';

import { useState, useEffect } from 'react';
import { useParams } from 'next/navigation';
import { supabase } from '@/lib/supabase/client';
import { ArrowRight, ShieldCheck, CheckCircle2, X, AlertCircle } from 'lucide-react';

export default function PublicDonorPage() {
  const params = useParams();
  const username = params.username as string;

  const [creator, setCreator] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Payment state
  const [selectedAmount, setSelectedAmount] = useState<number | null>(100);
  const [customAmount, setCustomAmount] = useState('');
  const [phone, setPhone] = useState('');
  const [isPaying, setIsPaying] = useState(false);
  const [paymentSuccess, setPaymentSuccess] = useState(false);
  
  // View Photo State
  const [showFullImage, setShowFullImage] = useState(false);
  
  // Custom Toast State
  const [toast, setToast] = useState<{ type: 'success' | 'error', message: string } | null>(null);

  const presetAmounts = [20, 50, 100, 200, 500];

  const showToast = (type: 'success' | 'error', message: string) => {
    setToast({ type, message });
    setTimeout(() => setToast(null), 4000);
  };

  useEffect(() => {
    const fetchCreator = async () => {
      if (!username) return;
      
      const { data, error } = await supabase
        .from('okoa_creators')
        .select('full_name, username, avatar_url')
        .eq('username', username)
        .single();

      if (error || !data) {
        setError('Creator not found. Please check the link and try again.');
      } else {
        setCreator(data);
      }
      setLoading(false);
    };

    fetchCreator();
  }, [username]);

  const handleSendTip = async (e: React.FormEvent) => {
    e.preventDefault();
    
    const amount = customAmount ? Number(customAmount) : selectedAmount;
    
    if (!amount || amount < 1) {
      return showToast('error', 'Minimum tip is KES 1');
    }
    if (!phone || phone.length < 10) {
      return showToast('error', 'Please enter a valid M-Pesa number');
    }

    setIsPaying(true);
    
    try {
      const res = await fetch('/api/okoa/tip', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amount, phone, username }),
      });
      
      const data = await res.json();
      
      if (!res.ok) {
        throw new Error(data.error || 'Failed to send tip');
      }

      let attempts = 0;
      const pollInterval = setInterval(async () => {
        attempts++;

        const { data: tip } = await supabase
          .from('okoa_contributions')
          .select('status')
          .eq('reference', data.reference)
          .single();

        if (tip?.status === 'COMPLETED') {
          clearInterval(pollInterval);
          setIsPaying(false);
          setPaymentSuccess(true);
        } else if (tip?.status === 'FAILED') {
          clearInterval(pollInterval);
          setIsPaying(false);
          showToast('error', '❌ Transaction failed or cancelled on your phone.');
        } else if (attempts > 20) {
          clearInterval(pollInterval);
          setIsPaying(false);
          showToast('error', '⏳ Timeout. If you entered your PIN, please wait a moment.');
        }
      }, 3000);

    } catch (err: any) {
      showToast('error', err.message);
      setIsPaying(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <span className="animate-spin rounded-full h-8 w-8 border-4 border-indigo-500 border-t-transparent"></span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center p-6 text-center">
        <div className="text-4xl mb-4">🔍</div>
        <h1 className="text-xl font-black mb-2">Oops!</h1>
        <p className="text-slate-400 text-sm">{error}</p>
        <a href="/okoa" className="mt-6 text-indigo-400 text-sm font-bold hover:underline">Create your own Okoa link</a>
      </div>
    );
  }

  // --- SUCCESS SCREEN ---
  if (paymentSuccess) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center p-6 text-center bg-slate-950">
        <CheckCircle2 className="w-24 h-24 text-emerald-400 mb-6 animate-in zoom-in duration-500 drop-shadow-[0_0_15px_rgba(16,185,129,0.4)]" />
        <h1 className="text-3xl font-black text-white tracking-tight">Tip Sent!</h1>
        <p className="text-slate-400 text-sm mt-2">
          You just supported <span className="text-white font-bold">{creator.full_name.split(' ')[0]}</span>. They appreciate you!
        </p>
        
        <div className="mt-10 p-6 bg-gradient-to-br from-indigo-900/40 to-slate-900 border border-indigo-500/30 rounded-3xl w-full max-w-sm relative overflow-hidden shadow-2xl">
          <div className="absolute top-0 right-0 p-4 opacity-10">
            <span className="text-6xl">💸</span>
          </div>
          <p className="text-[10px] font-black text-indigo-400 uppercase tracking-widest mb-1">Ready to get paid for your vibe?</p>
          <p className="text-sm text-slate-300 mb-5 font-medium leading-tight">
            Turn your audience into income. Create your free Okoa Comrade link in seconds and start receiving tips instantly.
          </p>
          <a href="/okoa" className="block w-full py-3.5 bg-indigo-500 text-white font-black rounded-xl text-sm hover:bg-indigo-400 transition shadow-lg shadow-indigo-500/30 active:scale-95">
            Start Earning Now
          </a>
        </div>
      </div>
    );
  }

  const firstName = creator.full_name.split(' ')[0];

  return (
    <div className="min-h-screen flex flex-col p-6 max-w-md mx-auto relative bg-slate-950">
      
      {/* CUSTOM TOAST NOTIFICATION */}
      {toast && (
        <div className={`fixed top-4 left-1/2 -translate-x-1/2 z-[100] w-[90%] max-w-sm p-3.5 rounded-xl shadow-2xl flex items-center gap-3 animate-in slide-in-from-top-4 ${toast.type === 'success' ? 'bg-emerald-500 text-white' : 'bg-rose-500 text-white'}`}>
          {toast.type === 'success' ? <CheckCircle2 className="w-5 h-5 shrink-0" /> : <AlertCircle className="w-5 h-5 shrink-0" />}
          <p className="text-sm font-bold flex-1">{toast.message}</p>
          <button onClick={() => setToast(null)} className="opacity-70 hover:opacity-100"><X className="w-4 h-4" /></button>
        </div>
      )}

      {/* FULL SCREEN IMAGE VIEWER */}
      {showFullImage && creator.avatar_url && (
        <div className="fixed inset-0 z-[100] bg-black/95 flex items-center justify-center p-4 backdrop-blur-md animate-in fade-in" onClick={() => setShowFullImage(false)}>
          <button className="absolute top-6 right-6 p-2 bg-slate-800 text-white rounded-full hover:bg-slate-700">
            <X className="w-6 h-6" />
          </button>
          <img src={creator.avatar_url} alt="Profile" className="max-w-full max-h-[80vh] rounded-2xl object-contain shadow-2xl" />
        </div>
      )}

      {/* Header */}
      <div className="text-center mt-10 mb-8">
        <div 
          className="w-24 h-24 bg-gradient-to-br from-indigo-500 to-purple-600 rounded-full mx-auto flex items-center justify-center text-4xl font-black text-white shadow-xl shadow-indigo-500/20 mb-4 overflow-hidden border-4 border-slate-900 cursor-pointer hover:opacity-90 transition"
          onClick={() => creator.avatar_url && setShowFullImage(true)}
        >
          {creator.avatar_url ? (
            <img src={creator.avatar_url} alt={creator.full_name} className="w-full h-full object-cover" />
          ) : (
            creator.full_name.charAt(0)
          )}
        </div>
        <h1 className="text-3xl font-black text-white">Tip {firstName}</h1>
        <p className="text-sm text-slate-400 mt-2">Drop a tip to keep {firstName} creating. Instant M-Pesa transfer.</p>
      </div>

      {/* Form */}
      <form onSubmit={handleSendTip} className="space-y-6 flex-1">
        
        {/* Amount Selection */}
        <div className="space-y-3">
          <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Select Amount (KES)</label>
          <div className="grid grid-cols-3 gap-2">
            {presetAmounts.map(amt => (
              <button
                key={amt}
                type="button"
                onClick={() => { setSelectedAmount(amt); setCustomAmount(''); }}
                className={`py-3 rounded-2xl font-black text-sm transition-all border ${
                  selectedAmount === amt && !customAmount
                    ? 'bg-indigo-500 text-white border-indigo-400 shadow-lg shadow-indigo-500/30'
                    : 'bg-slate-900 text-slate-300 border-slate-800 hover:border-slate-600'
                }`}
              >
                {amt}
              </button>
            ))}
          </div>
          
          <div className="relative">
            <span className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500 font-bold">KES</span>
            <input
              type="number"
              min="1"
              value={customAmount}
              onChange={(e) => { setCustomAmount(e.target.value); setSelectedAmount(null); }}
              placeholder="Enter custom amount"
              className="w-full bg-slate-900 border border-slate-800 rounded-2xl pl-14 pr-4 py-4 text-white font-black text-lg focus:outline-none focus:border-indigo-500 transition"
            />
          </div>
        </div>

        {/* Phone Number */}
        <div className="space-y-2">
          <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Your M-Pesa Number</label>
          <input
            type="tel"
            required
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="0712 345 678"
            className="w-full bg-slate-900 border border-slate-800 rounded-2xl px-4 py-4 text-white font-bold text-lg focus:outline-none focus:border-indigo-500 transition"
          />
        </div>

        {/* Submit Button */}
        <button
          type="submit"
          disabled={isPaying || (!selectedAmount && !customAmount)}
          className="w-full py-4 bg-gradient-to-r from-indigo-500 to-purple-500 text-white font-black rounded-2xl text-sm shadow-xl shadow-indigo-500/30 transition-all active:scale-95 disabled:opacity-50 disabled:active:scale-100 flex items-center justify-center gap-2"
        >
          {isPaying ? (
            <>
              <span className="animate-spin rounded-full h-4 w-4 border-2 border-white border-t-transparent"></span>
              Processing... ⏳
            </>
          ) : (
            <>Send Tip 🚀 <ArrowRight className="w-4 h-4" /></>
          )}
        </button>
      </form>

      {/* Creator Funnel */}
      <div className="mt-8 pt-6 border-t border-slate-800 text-center space-y-3 pb-8">
        <p className="text-xs text-slate-400 font-medium">
          Want to receive tips like {firstName}?
        </p>
        <a 
          href="/okoa" 
          className="inline-block px-6 py-3 bg-slate-800 hover:bg-slate-700 text-indigo-400 font-bold rounded-xl text-sm transition border border-slate-700"
        >
          Create your own free Okoa link →
        </a>
      </div>

      {/* Footer */}
      <div className="text-center mt-2 opacity-50">
        <p className="text-[10px] flex items-center justify-center gap-1 font-bold">
          <ShieldCheck className="w-3 h-3" /> Secured by GrowPesa
        </p>
      </div>
    </div>
  );
}