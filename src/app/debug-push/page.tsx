'use client';
import { useState, useEffect } from 'react';
import { supabase } from '@/lib/supabase/client';

function urlBase64ToUint8Array(base64String: string) {
  const padding = '='.repeat((4 - base64String.length % 4) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export default function DebugPushPage() {
  const [logs, setLogs] = useState<string[]>([]);

  const addLog = (msg: string) => {
    setLogs((prev) => [...prev, msg]);
  };

  const runTest = async () => {
    setLogs([]);
    addLog(`1. Current Permission: ${Notification.permission}`);

    if (Notification.permission === 'denied') {
      addLog('❌ BLOCKED: You must clear site permissions in Chrome settings.');
      return;
    }

    try {
      const permission = await Notification.requestPermission();
      addLog(`2. Request Result: ${permission}`);

      if (permission !== 'granted') {
        addLog('❌ Permission was not granted.');
        return;
      }

      addLog(`3. VAPID Key Exists: ${!!process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY}`);

      addLog('4. Waiting for Service Worker...');
      const registration = await navigator.serviceWorker.ready;
      addLog('✅ Service Worker is Ready!');

      addLog('5. Subscribing...');
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!)
      });
      addLog('✅ Subscribed!');

      addLog('6. Saving to Supabase...');
      // Use a test phone number so we don't overwrite your real one
      const testPhone = 'TEST-PHONE-123';
      
      await supabase.from('push_subscriptions').delete().eq('phone', testPhone);
      const { error } = await supabase.from('push_subscriptions').insert({
        phone: testPhone,
        subscription: subscription
      });

      if (error) {
        addLog(`❌ Supabase Error: ${error.message}`);
      } else {
        addLog('✅ SAVED SUCCESSFULLY TO DATABASE!');
      }

    } catch (err: any) {
      addLog(`❌ CRASH: ${err.message}`);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-white p-6">
      <h1 className="text-2xl font-black mb-4">Push Notification Debugger</h1>
      <button 
        onClick={runTest}
        className="w-full py-3 bg-emerald-500 text-slate-950 font-black rounded-xl mb-6"
      >
        Run Test Now
      </button>

      <div className="bg-slate-900 p-4 rounded-xl border border-slate-800 font-mono text-sm space-y-2">
        {logs.length === 0 && <p className="text-slate-500">Waiting to start...</p>}
        {logs.map((log, i) => (
          <p key={i} className={log.includes('❌') ? 'text-rose-400' : log.includes('✅') ? 'text-emerald-400' : 'text-sky-300'}>
            {log}
          </p>
        ))}
      </div>
    </div>
  );
}