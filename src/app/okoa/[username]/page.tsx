'use client';

import { useState, useEffect } from 'react';
import { useParams } from 'next/navigation';
import { supabase } from '@/lib/supabase/client';
import { ArrowRight, ShieldCheck, CheckCircle2 } from 'lucide-react';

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

  const presetAmounts = [20, 50, 100, 200, 500];

  useEffect(() => {
    const fetchCreator = async () => {
      if (!username) return;
      
      const { data, error } = await supabase
        .from('okoa_creators')
        .select('full_name, username')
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
    
    if (!amount || amount < 10) {
      return alert('Minimum tip is KES 10');
    }
    if (!phone || phone.length < 10) {
      return alert('Please enter a valid M-Pesa number');
    }

    setIsPaying(true);
    
    try {
      console.log("Attempting to send tip to API...");
      
      const res = await fetch('/api/okoa/tip', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amount, phone, username }),
      });
      
      const data = await res.json();
      console.log("API Response:", data);
      
      if (!res.ok) {
        throw new Error(data.error || 'Failed to send tip');
      }

      // 🔥 POLLING LOGIC: Wait for the webhook to confirm payment
      let attempts = 0;
      const pollInterval = setInterval(async () => {
        attempts++;
        console.log("Polling attempt", attempts);

        const { data: tip } = await supabase
          .from('okoa_contributions')
          .select('status')
          .eq('reference', data.reference)
          .single();

        console.log("Tip Status in DB:", tip?.status);

        if (tip?.status === 'COMPLETED') {
          clearInterval(pollInterval);
          setIsPaying(false);
          setPaymentSuccess(true);
        } else if (tip?.status === 'FAILED') {
          clearInterval(pollInterval);
          setIsPaying(false);
          alert('❌ Transaction failed or cancelled on your phone.');
        } else if (attempts > 20) { // 60 seconds timeout
          clearInterval(pollInterval);
          setIsPaying(false);
          alert('⏳ Timeout. If you entered your PIN, please wait a moment.');
        }
      }, 3000);

    } catch (err: any) {
      alert(err.message);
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

  if (paymentSuccess) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center p-6 text-center">
        <CheckCircle2 className="w-20 h-20 text-emerald-400 mb-4 animate-in zoom-in duration-500" />
        <h1 className="text-2xl font-black text-white">Tip Sent Successfully!</h1>
        <p className="text-slate-400 text-sm mt-2">
          You just supported <span className="text-white font-bold">{creator.full_name}</span>.
        </p>
        
        <div className="mt-8 p-6 bg-slate-900 border border-slate-800 rounded-3xl w-full max-w-sm">
          <p className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-2">Want your own tips?</p>
          <p className="text-sm text-slate-300 mb-4">Create your Okoa Comrade page in seconds and let your fans support you.</p>
          <a href="/okoa" className="block w-full py-3 bg-indigo-500 text-white font-black rounded-xl text-sm hover:bg-indigo-400 transition">
            Create My Link
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col p-6 max-w-md mx-auto">
      
      {/* Header */}
      <div className="text-center mt-12 mb-8">
        <div className="w-20 h-20 bg-gradient-to-br from-indigo-500 to-purple-600 rounded-full mx-auto flex items-center justify-center text-3xl font-black text-white shadow-xl shadow-indigo-500/20 mb-4">
          {creator.full_name.charAt(0)}
        </div>
        <h1 className="text-2xl font-black text-white">Support {creator.full_name}</h1>
        <p className="text-sm text-slate-400 mt-1">Send a tip via M-Pesa. 100% goes to them.</p>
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
              value={customAmount}
              onChange={(e) => { setCustomAmount(e.target.value); setSelectedAmount(null); }}
              placeholder="Custom Amount"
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
          className="w-full py-4 bg-gradient-to-r from-indigo-500 to-purple-500 text-white font-black rounded-2xl text-sm hover:opacity-90 transition shadow-xl shadow-indigo-500/30 flex items-center justify-center gap-2 disabled:opacity-50"
        >
          {isPaying ? (
            <>
              <span className="animate-spin rounded-full h-4 w-4 border-2 border-white border-t-transparent"></span>
              Waiting for PIN...
            </>
          ) : (
            <>Send Tip <ArrowRight className="w-4 h-4" /></>
          )}
        </button>
      </form>

      {/* Footer */}
      <div className="text-center mt-8 pb-6 opacity-50">
        <p className="text-[10px] flex items-center justify-center gap-1 font-bold">
          <ShieldCheck className="w-3 h-3" /> Secured by GrowPesa
        </p>
      </div>
    </div>
  );
}