'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { supabase } from '@/lib/supabase/client';
import { altPhone, normalizePhone } from '@/lib/matchlab/phone';
import {
  Heart, X, MapPin, MessageCircle, ArrowLeft, Send, RefreshCw,
  Settings, Users, Sparkles, Shield, CheckCircle2, AlertTriangle,
  Camera, Trash2, ImagePlus,
} from 'lucide-react';

interface MatchLabProfile {
  id: string;
  phone: string;
  display_name: string;
  age: number;
  gender: 'male' | 'female' | 'other';
  looking_for: 'male' | 'female' | 'any';
  bio: string;
  city: string;
  lat_rounded: number | null;
  lng_rounded: number | null;
  pref_min_age: number;
  pref_max_age: number;
  max_distance_km: number;
  is_active: boolean;
  is_premium: boolean;
}

interface DiscoverProfile {
  phone: string;
  display_name: string;
  age: number;
  gender: string;
  looking_for: string;
  bio: string;
  city: string;
  avatar_url: string | null;
  distance_km: number | null;
  is_premium: boolean;
}

interface MatchItem {
  match_id: string;
  partner_phone: string;
  partner_name: string;
  partner_age: number;
  partner_gender: string;
  partner_city: string;
  partner_avatar_url: string | null;
  last_message: string | null;
  last_message_at: string;
  last_sender_phone: string | null;
  created_at: string;
}

interface ChatMessage {
  id: string;
  match_id: string;
  sender_phone: string;
  content: string;
  media_url?: string | null;
  message_type?: string;
  read_at: string | null;
  created_at: string;
}

interface MatchLabProps {
  userPhone: string;
  memberName: string;
  memberAvatar?: string | null;
  onMemberUpdate?: () => void;
}

const GENDER_OPTIONS = [
  { value: 'male', label: 'Male' },
  { value: 'female', label: 'Female' },
  { value: 'other', label: 'Other' },
];

const LOOKING_OPTIONS = [
  { value: 'female', label: 'Women' },
  { value: 'male', label: 'Men' },
  { value: 'any', label: 'Anyone' },
];

const DISTANCE_OPTIONS = [5, 10, 25, 50, 100, 250];

export function MatchLab({
  userPhone,
  memberName,
  memberAvatar,
  onMemberUpdate,
}: MatchLabProps) {
  const [profile, setProfile] = useState<MatchLabProfile | null>(null);
  const [loadingProfile, setLoadingProfile] = useState(true);
  const [editingProfile, setEditingProfile] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);

  const [avatarUrl, setAvatarUrl] = useState<string | null>(memberAvatar || null);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  const [tab, setTab] = useState<'discover' | 'matches'>('discover');
  const [discover, setDiscover] = useState<DiscoverProfile[]>([]);
  const [loadingDiscover, setLoadingDiscover] = useState(false);

  const [matches, setMatches] = useState<MatchItem[]>([]);
  const [loadingMatches, setLoadingMatches] = useState(false);

  const [activeMatch, setActiveMatch] = useState<MatchItem | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [messageInput, setMessageInput] = useState('');
  const [sending, setSending] = useState(false);
  const [realtimeStatus, setRealtimeStatus] = useState<'connecting' | 'live' | 'polling'>('polling');
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const chatFileInputRef = useRef<HTMLInputElement | null>(null);

  const [matchPopup, setMatchPopup] = useState<DiscoverProfile | null>(null);
  const [swipingPhone, setSwipingPhone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Profile form state
  const [formName, setFormName] = useState(memberName || '');
  const [formAge, setFormAge] = useState('24');
  const [formGender, setFormGender] = useState<'male' | 'female' | 'other'>('male');
  const [formLooking, setFormLooking] = useState<'male' | 'female' | 'any'>('female');
  const [formBio, setFormBio] = useState('');
  const [formCity, setFormCity] = useState('');
  const [formLat, setFormLat] = useState('');
  const [formLng, setFormLng] = useState('');
  const [formMinAge, setFormMinAge] = useState('18');
  const [formMaxAge, setFormMaxAge] = useState('45');
  const [formMaxDist, setFormMaxDist] = useState('50');
  const [locationNote, setLocationNote] = useState<string | null>(null);

  useEffect(() => {
    if (memberAvatar !== undefined) setAvatarUrl(memberAvatar);
  }, [memberAvatar]);

  // ===== Load profile =====
  const loadProfile = useCallback(async () => {
    if (!userPhone) return;
    setLoadingProfile(true);
    try {
      const res = await fetch(`/api/matchlab/profile?phone=${encodeURIComponent(userPhone)}`, {
        cache: 'no-store',
      });
      const data = await res.json();
      if (data.success && data.profile) {
        setProfile(data.profile);
        setFormName(data.profile.display_name || memberName || '');
        setFormAge(String(data.profile.age || 24));
        setFormGender(data.profile.gender || 'male');
        setFormLooking(data.profile.looking_for || 'female');
        setFormBio(data.profile.bio || '');
        setFormCity(data.profile.city || '');
        setFormLat(
          data.profile.lat_rounded !== null && data.profile.lat_rounded !== undefined
            ? String(data.profile.lat_rounded)
            : ''
        );
        setFormLng(
          data.profile.lng_rounded !== null && data.profile.lng_rounded !== undefined
            ? String(data.profile.lng_rounded)
            : ''
        );
        setFormMinAge(String(data.profile.pref_min_age || 18));
        setFormMaxAge(String(data.profile.pref_max_age || 45));
        setFormMaxDist(String(data.profile.max_distance_km || 50));
      }
      if (data.member) {
        if (data.member.name && !data.profile) setFormName(data.member.name);
        if (data.member.avatar_url) setAvatarUrl(data.member.avatar_url);
      }
    } catch {
      setError('Could not load MatchLab profile.');
    } finally {
      setLoadingProfile(false);
    }
  }, [userPhone, memberName]);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  // ===== Avatar upload / remove =====
  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !userPhone) return;
    if (file.size > 10 * 1024 * 1024) {
      setError('Max image size is 10MB.');
      return;
    }
    setError(null);
    setNotice(null);
    setUploadingAvatar(true);
    try {
      const fileExt = file.name.split('.').pop() || 'jpg';
      const safePhone = normalizePhone(userPhone).replace(/\D/g, '');
      const fileName = `${safePhone}-${Date.now()}.${fileExt}`;
      const { error: upErr } = await supabase.storage
        .from('avatars')
        .upload(fileName, file, { upsert: true });
      if (upErr) throw upErr;

      const {
        data: { publicUrl },
      } = supabase.storage.from('avatars').getPublicUrl(fileName);

      const raw = normalizePhone(userPhone);
      const alt = altPhone(userPhone);

      const { error: updErr } = await supabase
        .from('members')
        .update({ avatar_url: publicUrl })
        .or(`phone.eq.${raw},phone.eq.${alt},phone.eq.${userPhone}`);

      if (updErr) throw updErr;

      setAvatarUrl(publicUrl);
      setNotice('Profile picture updated!');
      onMemberUpdate?.();
    } catch (err: any) {
      setError(err.message || 'Could not upload photo.');
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleRemoveAvatar = async () => {
    if (!userPhone) return;
    setError(null);
    setNotice(null);
    setUploadingAvatar(true);
    try {
      const raw = normalizePhone(userPhone);
      const alt = altPhone(userPhone);
      const { error: updErr } = await supabase
        .from('members')
        .update({ avatar_url: null })
        .or(`phone.eq.${raw},phone.eq.${alt},phone.eq.${userPhone}`);
      if (updErr) throw updErr;
      setAvatarUrl(null);
      setNotice('Profile picture removed.');
      onMemberUpdate?.();
    } catch (err: any) {
      setError(err.message || 'Could not remove photo.');
    } finally {
      setUploadingAvatar(false);
    }
  };

  // ===== Discover =====
  const loadDiscover = useCallback(async () => {
    if (!userPhone || !profile) return;
    setLoadingDiscover(true);
    setError(null);
    try {
      const res = await fetch(`/api/matchlab/discover?phone=${encodeURIComponent(userPhone)}`, {
        cache: 'no-store',
      });
      const data = await res.json();
      if (data.success) {
        setDiscover(data.profiles || []);
      } else {
        setError(data.error || 'Could not load profiles.');
      }
    } catch {
      setError('Connection error while loading profiles.');
    } finally {
      setLoadingDiscover(false);
    }
  }, [userPhone, profile]);

  // ===== Matches =====
  const loadMatches = useCallback(async () => {
    if (!userPhone || !profile) return;
    setLoadingMatches(true);
    try {
      const res = await fetch(`/api/matchlab/matches?phone=${encodeURIComponent(userPhone)}`, {
        cache: 'no-store',
      });
      const data = await res.json();
      if (data.success) {
        setMatches(data.matches || []);
      }
    } catch {
      // silent
    } finally {
      setLoadingMatches(false);
    }
  }, [userPhone, profile]);

  useEffect(() => {
    if (profile) {
      loadDiscover();
      loadMatches();
    }
  }, [profile, loadDiscover, loadMatches]);

  // ===== Save profile =====
  const saveProfile = async () => {
    setError(null);
    setNotice(null);
    const ageNum = parseInt(formAge, 10);
    if (!formName.trim() || formName.trim().length < 2) {
      return setError('Enter a display name (min 2 characters).');
    }
    if (isNaN(ageNum) || ageNum < 18 || ageNum > 100) {
      return setError('Age must be between 18 and 100.');
    }
    const minA = parseInt(formMinAge, 10) || 18;
    const maxA = parseInt(formMaxAge, 10) || 45;
    if (minA < 18 || maxA > 100 || minA > maxA) {
      return setError('Preferred age range is invalid.');
    }

    setSavingProfile(true);
    try {
      const res = await fetch('/api/matchlab/profile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: userPhone,
          display_name: formName.trim(),
          age: ageNum,
          gender: formGender,
          looking_for: formLooking,
          bio: formBio.trim(),
          city: formCity.trim(),
          lat: formLat ? Number(formLat) : null,
          lng: formLng ? Number(formLng) : null,
          pref_min_age: minA,
          pref_max_age: maxA,
          max_distance_km: parseInt(formMaxDist, 10) || 50,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Could not save profile');
      }
      setProfile(data.profile);
      setEditingProfile(false);
      setNotice('MatchLab profile saved!');
      loadDiscover();
      loadMatches();
    } catch (e: any) {
      setError(e.message || 'Failed to save profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  // ===== Geolocation =====
  const detectLocation = () => {
    setError(null);
    setLocationNote(null);
    if (!('geolocation' in navigator)) {
      return setError('Location is not supported on this device.');
    }
    setLocationNote('Detecting your area...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const rLat = Math.round(pos.coords.latitude * 100) / 100;
        const rLng = Math.round(pos.coords.longitude * 100) / 100;
        setFormLat(String(rLat));
        setFormLng(String(rLng));
        setLocationNote('Location detected');
      },
      () => {
        setLocationNote(null);
        setError('Could not get location. You can still type your city manually.');
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 60000 }
    );
  };

  // ===== Swipe =====
  const swipe = async (target: DiscoverProfile, action: 'like' | 'pass') => {
    if (swipingPhone) return;
    setError(null);
    setSwipingPhone(target.phone);
    try {
      const res = await fetch('/api/matchlab/swipe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: userPhone,
          toPhone: target.phone,
          action,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Could not record swipe');
      }
      setDiscover((prev) => prev.filter((p) => p.phone !== target.phone));
      if (data.matched) {
        setMatchPopup(target);
        loadMatches();
      }
    } catch (e: any) {
      setError(e.message || 'Swipe failed.');
    } finally {
      setSwipingPhone(null);
    }
  };

  // ===== Chat load + realtime + polling =====
  const loadMessages = useCallback(async (matchId: string) => {
    if (!userPhone) return;
    try {
      const res = await fetch(
        `/api/matchlab/messages?matchId=${encodeURIComponent(matchId)}&phone=${encodeURIComponent(userPhone)}`,
        { cache: 'no-store' }
      );
      const data = await res.json();
      if (data.success) {
        setMessages(data.messages || []);
      }
    } catch {}
  }, [userPhone]);

  useEffect(() => {
    if (!activeMatch) return;
    setLoadingMessages(true);
    setMessages([]);
    setRealtimeStatus('connecting');

    loadMessages(activeMatch.match_id).finally(() => setLoadingMessages(false));

    const channel = supabase
      .channel(`matchlab-chat-${activeMatch.match_id}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'matchlab_messages',
          filter: `match_id=eq.${activeMatch.match_id}`,
        },
        (payload) => {
          const msg = payload.new as ChatMessage;
          setMessages((prev) =>
            prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]
          );
        }
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') setRealtimeStatus('live');
        else setRealtimeStatus('polling');
      });

    const poll = setInterval(() => {
      loadMessages(activeMatch.match_id);
    }, 3000);

    return () => {
      clearInterval(poll);
      supabase.removeChannel(channel);
    };
  }, [activeMatch, loadMessages]);

  useEffect(() => {
    if (activeMatch && messages.length > 0) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, activeMatch]);

  const sendMessage = async () => {
    if (!activeMatch || sending) return;
    const text = messageInput.trim();
    if (!text) return;
    setSending(true);
    setError(null);
    try {
      const res = await fetch('/api/matchlab/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          matchId: activeMatch.match_id,
          phone: userPhone,
          content: text,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Message not sent');
      }
      setMessageInput('');
      setMessages((prev) =>
        prev.some((m) => m.id === data.message.id) ? prev : [...prev, data.message]
      );
      loadMessages(activeMatch.match_id);
    } catch (e: any) {
      setError(e.message || 'Could not send message.');
    } finally {
      setSending(false);
    }
  };

  const sendChatPhoto = async (file: File) => {
    if (!activeMatch || !userPhone || sending) return;
    if (file.size > 10 * 1024 * 1024) {
      setError('Max image size is 10MB.');
      return;
    }
    setSending(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('matchId', activeMatch.match_id);
      fd.append('phone', userPhone);

      const upRes = await fetch('/api/matchlab/upload', {
        method: 'POST',
        body: fd,
      });
      const upData = await upRes.json();
      if (!upRes.ok || !upData.success) {
        throw new Error(upData.error || 'Photo upload failed');
      }

      const res = await fetch('/api/matchlab/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          matchId: activeMatch.match_id,
          phone: userPhone,
          content: '',
          mediaUrl: upData.mediaUrl,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Message send failed');
      }

      setMessages((prev) =>
        prev.some((m) => m.id === data.message.id) ? prev : [...prev, data.message]
      );
      loadMessages(activeMatch.match_id);
    } catch (e: any) {
      setError(e.message || 'Could not send photo.');
    } finally {
      setSending(false);
    }
  };

  // ===== RENDER =====
  if (loadingProfile) {
    return (
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-8 text-center">
        <div className="animate-spin w-6 h-6 border-2 border-pink-500 border-t-transparent rounded-full mx-auto mb-3" />
        <p className="text-xs font-bold text-slate-500">Loading MatchLab…</p>
      </div>
    );
  }

  // ===== ONBOARDING / EDIT PROFILE FORM =====
  if (!profile || editingProfile) {
    return (
      <div className="rounded-2xl bg-gradient-to-br from-pink-600 to-rose-500 p-5 text-white space-y-4 shadow-lg">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-white/20 rounded-2xl">
              <Heart className="w-6 h-6" />
            </div>
            <div>
              <h3 className="font-black text-lg">MatchLab</h3>
              <p className="text-[10px] text-pink-100">
                {profile ? 'Edit your dating profile' : 'Create your dating profile'}
              </p>
            </div>
          </div>
          {profile && (
            <button
              onClick={() => setEditingProfile(false)}
              className="p-2 bg-black/20 rounded-xl"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {error && (
          <div className="p-2.5 rounded-xl bg-black/30 text-rose-200 text-xs font-bold flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            {error}
          </div>
        )}

        {notice && (
          <div className="p-2.5 rounded-xl bg-emerald-500/30 border border-emerald-300/40 text-white text-xs font-bold flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            {notice}
          </div>
        )}

        {/* Profile Picture Upload */}
        <div className="flex flex-col items-center gap-2 pb-1">
          <div className="relative">
            <div className="w-24 h-24 rounded-full overflow-hidden bg-white/20 border-2 border-white/70 flex items-center justify-center text-white font-black text-3xl">
              {avatarUrl ? (
                <img src={avatarUrl} alt="Profile" className="w-full h-full object-cover" />
              ) : (
                (formName?.[0] || memberName?.[0] || '?').toUpperCase()
              )}
            </div>
            <label className="absolute bottom-0 right-0 p-2 bg-white text-rose-600 rounded-full shadow-md cursor-pointer">
              <Camera className="w-4 h-4" />
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleAvatarUpload}
                disabled={uploadingAvatar}
              />
            </label>
          </div>
          <div className="flex items-center gap-2">
            <label className="text-[11px] font-bold text-white bg-white/20 hover:bg-white/30 px-3 py-1.5 rounded-lg cursor-pointer transition">
              {uploadingAvatar
                ? 'Uploading…'
                : avatarUrl
                ? 'Change Photo'
                : 'Add Profile Picture'}
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleAvatarUpload}
                disabled={uploadingAvatar}
              />
            </label>
            {avatarUrl && (
              <button
                type="button"
                onClick={handleRemoveAvatar}
                disabled={uploadingAvatar}
                className="text-[11px] font-bold text-rose-100 bg-black/25 hover:bg-black/35 px-2.5 py-1.5 rounded-lg flex items-center gap-1 transition"
              >
                <Trash2 className="w-3.5 h-3.5" /> Remove
              </button>
            )}
          </div>
        </div>

        <div className="space-y-3 bg-white/10 backdrop-blur rounded-2xl p-4">
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[10px] font-bold uppercase text-pink-100 block mb-1">
                Display Name
              </label>
              <input
                type="text"
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                className="w-full bg-white/90 text-slate-900 rounded-xl px-3 py-2 text-sm font-bold"
                placeholder="Your name"
              />
            </div>
            <div>
              <label className="text-[10px] font-bold uppercase text-pink-100 block mb-1">
                Age (18+)
              </label>
              <input
                type="number"
                min={18}
                max={100}
                value={formAge}
                onChange={(e) => setFormAge(e.target.value)}
                className="w-full bg-white/90 text-slate-900 rounded-xl px-3 py-2 text-sm font-bold"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[10px] font-bold uppercase text-pink-100 block mb-1">
                I am
              </label>
              <select
                value={formGender}
                onChange={(e) => setFormGender(e.target.value as any)}
                className="w-full bg-white/90 text-slate-900 rounded-xl px-3 py-2 text-sm font-bold"
              >
                {GENDER_OPTIONS.map((g) => (
                  <option key={g.value} value={g.value}>
                    {g.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-[10px] font-bold uppercase text-pink-100 block mb-1">
                Looking for
              </label>
              <select
                value={formLooking}
                onChange={(e) => setFormLooking(e.target.value as any)}
                className="w-full bg-white/90 text-slate-900 rounded-xl px-3 py-2 text-sm font-bold"
              >
                {LOOKING_OPTIONS.map((l) => (
                  <option key={l.value} value={l.value}>
                    {l.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="text-[10px] font-bold uppercase text-pink-100 block mb-1">
              City / Area
            </label>
            <input
              type="text"
              value={formCity}
              onChange={(e) => setFormCity(e.target.value)}
              placeholder="e.g. Nairobi, Kilimani"
              className="w-full bg-white/90 text-slate-900 rounded-xl px-3 py-2 text-sm font-bold"
            />
          </div>

          <div>
            <button
              type="button"
              onClick={detectLocation}
              className="w-full py-2 bg-white/20 border border-white/30 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5"
            >
              <MapPin className="w-3.5 h-3.5" />
              Use My Area
            </button>
            {(formLat || formLng) && (
              <p className="text-[10px] text-pink-100 mt-1">
                Area set: {formLat}, {formLng}
                {locationNote ? ` · ${locationNote}` : ''}
              </p>
            )}
            {locationNote && !(formLat || formLng) && (
              <p className="text-[10px] text-pink-100 mt-1">{locationNote}</p>
            )}
          </div>

          <div>
            <label className="text-[10px] font-bold uppercase text-pink-100 block mb-1">
              Bio
            </label>
            <textarea
              value={formBio}
              onChange={(e) => setFormBio(e.target.value)}
              rows={2}
              placeholder="A little about you..."
              className="w-full bg-white/90 text-slate-900 rounded-xl px-3 py-2 text-sm font-bold resize-none"
            />
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="text-[10px] font-bold uppercase text-pink-100 block mb-1">
                Min Age
              </label>
              <input
                type="number"
                min={18}
                max={100}
                value={formMinAge}
                onChange={(e) => setFormMinAge(e.target.value)}
                className="w-full bg-white/90 text-slate-900 rounded-xl px-2 py-2 text-sm font-bold text-center"
              />
            </div>
            <div>
              <label className="text-[10px] font-bold uppercase text-pink-100 block mb-1">
                Max Age
              </label>
              <input
                type="number"
                min={18}
                max={100}
                value={formMaxAge}
                onChange={(e) => setFormMaxAge(e.target.value)}
                className="w-full bg-white/90 text-slate-900 rounded-xl px-2 py-2 text-sm font-bold text-center"
              />
            </div>
            <div>
              <label className="text-[10px] font-bold uppercase text-pink-100 block mb-1">
                Max km
              </label>
              <select
                value={formMaxDist}
                onChange={(e) => setFormMaxDist(e.target.value)}
                className="w-full bg-white/90 text-slate-900 rounded-xl px-2 py-2 text-sm font-bold"
              >
                {DISTANCE_OPTIONS.map((d) => (
                  <option key={d} value={String(d)}>
                    {d} km
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        <button
          onClick={saveProfile}
          disabled={savingProfile}
          className="w-full py-3 bg-white text-rose-700 font-black rounded-xl text-sm disabled:opacity-50"
        >
          {savingProfile ? 'Saving…' : profile ? 'Save Changes' : 'Create Profile & Start Matching'}
        </button>

        <p className="text-[10px] text-pink-100/80 text-center flex items-center justify-center gap-1">
          <Shield className="w-3 h-3" /> Two-way consent only — you only appear to people you also match with.
        </p>
      </div>
    );
  }

  // ===== CHAT VIEW =====
  if (activeMatch) {
    return (
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col h-[65vh]">
        <div className="p-3 border-b border-slate-200 dark:border-slate-800 flex items-center gap-3 bg-pink-50 dark:bg-slate-950">
          <button
            onClick={() => {
              setActiveMatch(null);
              setMessages([]);
            }}
            className="p-1.5 rounded-lg bg-slate-200 dark:bg-slate-800"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="w-9 h-9 rounded-full bg-pink-500 overflow-hidden flex items-center justify-center text-white font-black">
            {activeMatch.partner_avatar_url ? (
              <img
                src={activeMatch.partner_avatar_url}
                alt={activeMatch.partner_name}
                className="w-full h-full object-cover"
              />
            ) : (
              activeMatch.partner_name?.[0] || '?'
            )}
          </div>
          <div className="flex-1">
            <p className="font-black text-sm leading-tight">
              {activeMatch.partner_name}{' '}
              <span className="text-xs font-bold text-slate-400">
                {activeMatch.partner_age}
              </span>
            </p>
            <p className="text-[9px] font-bold text-emerald-500 flex items-center gap-1">
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  realtimeStatus === 'live' ? 'bg-emerald-500' : 'bg-amber-500'
                }`}
              />
              {realtimeStatus === 'live' ? 'Realtime live' : 'Polling (3s)'}
            </p>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-2 bg-slate-50 dark:bg-slate-950">
          {loadingMessages ? (
            <p className="text-center text-xs text-slate-400 py-6">Loading messages…</p>
          ) : messages.length === 0 ? (
            <p className="text-center text-xs text-slate-400 py-6">
              It&apos;s a match! Say hi 👋
            </p>
          ) : (
            messages.map((m) => {
              const isMine =
                m.sender_phone === userPhone ||
                m.sender_phone.endsWith(userPhone.slice(1));
              return (
                <div
                  key={m.id}
                  className={`flex ${isMine ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[78%] px-3 py-2 rounded-2xl text-xs font-semibold ${
                      isMine
                        ? 'bg-emerald-500 text-slate-950 rounded-br-sm'
                        : 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-200 dark:border-slate-700 rounded-bl-sm'
                    }`}
                  >
                    {m.media_url && (
                      <img
                        src={m.media_url}
                        alt="Chat photo"
                        className="rounded-xl max-h-56 max-w-full object-cover mb-1 cursor-pointer"
                        onClick={() => window.open(m.media_url!, '_blank')}
                      />
                    )}
                    {m.content && (
                      <p className="break-words whitespace-pre-wrap">{m.content}</p>
                    )}
                    <p
                      className={`text-[8px] mt-0.5 ${
                        isMine ? 'text-emerald-900/70' : 'text-slate-400'
                      }`}
                    >
                      {new Date(m.created_at).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </p>
                  </div>
                </div>
              );
            })
          )}
          <div ref={messagesEndRef} />
        </div>

        {error && (
          <div className="px-3 py-1.5 bg-rose-500/15 text-rose-500 text-[10px] font-bold">
            {error}
          </div>
        )}

        <div className="p-2 border-t border-slate-200 dark:border-slate-800 flex gap-2 bg-white dark:bg-slate-900">
          <input
            ref={chatFileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) sendChatPhoto(f);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => chatFileInputRef.current?.click()}
            disabled={sending}
            className="px-3 bg-slate-200 dark:bg-slate-800 text-pink-500 rounded-xl flex items-center justify-center disabled:opacity-40"
            title="Send Photo"
          >
            <ImagePlus className="w-4 h-4" />
          </button>
          <input
            type="text"
            value={messageInput}
            onChange={(e) => setMessageInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                sendMessage();
              }
            }}
            placeholder="Type a message…"
            className="flex-1 bg-slate-100 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-bold"
          />
          <button
            onClick={sendMessage}
            disabled={sending || !messageInput.trim()}
            className="px-4 bg-pink-500 text-white rounded-xl font-black disabled:opacity-40 flex items-center justify-center"
          >
            <Send className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  }

  // ===== MAIN MATCHLAB DASHBOARD =====
  return (
    <div className="space-y-3">
      <div className="rounded-2xl bg-gradient-to-br from-pink-600 to-rose-500 p-4 text-white shadow-lg">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-full bg-white/20 overflow-hidden flex items-center justify-center border border-white/30 shrink-0">
              {avatarUrl ? (
                <img
                  src={avatarUrl}
                  alt={profile.display_name}
                  className="w-full h-full object-cover"
                />
              ) : (
                <Heart className="w-5 h-5" />
              )}
            </div>
            <div>
              <h3 className="font-black text-base">MatchLab</h3>
              <p className="text-[10px] text-pink-100">
                {profile.display_name}, {profile.age} · {profile.city || 'Location hidden'}
              </p>
            </div>
          </div>
          <button
            onClick={() => setEditingProfile(true)}
            className="p-2 bg-black/20 rounded-xl"
            title="Edit profile"
          >
            <Settings className="w-4 h-4" />
          </button>
        </div>
        <div className="mt-3 flex gap-1 bg-black/20 p-1 rounded-xl">
          <button
            onClick={() => {
              setTab('discover');
              loadDiscover();
            }}
            className={`flex-1 py-1.5 rounded-lg text-xs font-black flex items-center justify-center gap-1 ${
              tab === 'discover' ? 'bg-white text-rose-600' : 'text-white/80'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" /> Discover
          </button>
          <button
            onClick={() => {
              setTab('matches');
              loadMatches();
            }}
            className={`flex-1 py-1.5 rounded-lg text-xs font-black flex items-center justify-center gap-1 ${
              tab === 'matches' ? 'bg-white text-rose-600' : 'text-white/80'
            }`}
          >
            <MessageCircle className="w-3.5 h-3.5" /> Matches ({matches.length})
          </button>
        </div>
      </div>

      {error && (
        <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-500 text-xs font-bold flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span className="flex-1">{error}</span>
          <button onClick={() => setError(null)}>✕</button>
        </div>
      )}

      {notice && (
        <div className="p-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-500 text-xs font-bold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span className="flex-1">{notice}</span>
        </div>
      )}

      {/* DISCOVER TAB */}
      {tab === 'discover' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between px-1">
            <p className="text-[10px] font-black uppercase tracking-wider text-slate-500">
              Mutual Matches · {discover.length} profiles
            </p>
            <button
              onClick={loadDiscover}
              disabled={loadingDiscover}
              className="text-[10px] font-bold text-pink-500 flex items-center gap-1"
            >
              <RefreshCw className={`w-3 h-3 ${loadingDiscover ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>

          {loadingDiscover ? (
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-8 text-center">
              <div className="animate-spin w-6 h-6 border-2 border-pink-500 border-t-transparent rounded-full mx-auto mb-2" />
              <p className="text-xs text-slate-400">Finding mutual matches…</p>
            </div>
          ) : discover.length === 0 ? (
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-8 text-center space-y-2">
              <Users className="w-8 h-8 text-slate-300 mx-auto" />
              <p className="text-xs font-bold text-slate-500">
                No reciprocal matches right now
              </p>
              <p className="text-[10px] text-slate-400">
                Only profiles where you meet each other&apos;s preferences appear here. Try
                widening your age range or distance in Settings.
              </p>
            </div>
          ) : (
            discover.map((p) => (
              <div
                key={p.phone}
                className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden shadow-sm"
              >
                <div className="p-4 flex items-start gap-3">
                  <div className="w-16 h-16 rounded-2xl bg-pink-500 overflow-hidden flex items-center justify-center text-white font-black text-xl shrink-0">
                    {p.avatar_url ? (
                      <img
                        src={p.avatar_url}
                        alt={p.display_name}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      p.display_name?.[0] || '?'
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5">
                      <p className="font-black text-sm truncate">
                        {p.display_name}, {p.age}
                      </p>
                      {p.is_premium && (
                        <span className="text-[8px] font-black bg-amber-500/20 text-amber-500 px-1.5 py-0.5 rounded">
                          PREMIUM
                        </span>
                      )}
                    </div>
                    <p className="text-[10px] font-bold text-slate-400 flex items-center gap-1 mt-0.5">
                      <MapPin className="w-3 h-3" />
                      {p.city || 'Nearby'}
                      {p.distance_km !== null && p.distance_km !== undefined
                        ? ` · ~${p.distance_km} km`
                        : ''}
                    </p>
                    {p.bio && (
                      <p className="text-xs text-slate-600 dark:text-slate-300 mt-1.5 line-clamp-2">
                        {p.bio}
                      </p>
                    )}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2 p-3 pt-0">
                  <button
                    onClick={() => swipe(p, 'pass')}
                    disabled={swipingPhone === p.phone}
                    className="py-2.5 bg-slate-100 dark:bg-slate-800 text-slate-500 font-black rounded-xl text-xs flex items-center justify-center gap-1.5 disabled:opacity-40"
                  >
                    <X className="w-4 h-4" /> Pass
                  </button>
                  <button
                    onClick={() => swipe(p, 'like')}
                    disabled={swipingPhone === p.phone}
                    className="py-2.5 bg-gradient-to-r from-pink-500 to-rose-500 text-white font-black rounded-xl text-xs flex items-center justify-center gap-1.5 disabled:opacity-40"
                  >
                    <Heart className="w-4 h-4" /> Like
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* MATCHES TAB */}
      {tab === 'matches' && (
        <div className="space-y-2">
          {loadingMatches && matches.length === 0 ? (
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-8 text-center">
              <div className="animate-spin w-6 h-6 border-2 border-pink-500 border-t-transparent rounded-full mx-auto mb-2" />
              <p className="text-xs text-slate-400">Loading matches…</p>
            </div>
          ) : matches.length === 0 ? (
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-8 text-center space-y-2">
              <MessageCircle className="w-8 h-8 text-slate-300 mx-auto" />
              <p className="text-xs font-bold text-slate-500">No matches yet</p>
              <p className="text-[10px] text-slate-400">
                When someone you liked also likes you back, they appear here and chat unlocks.
              </p>
            </div>
          ) : (
            matches.map((m) => (
              <button
                key={m.match_id}
                onClick={() => setActiveMatch(m)}
                className="w-full text-left p-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center gap-3 hover:border-pink-300 transition"
              >
                <div className="w-12 h-12 rounded-full bg-pink-500 overflow-hidden flex items-center justify-center text-white font-black shrink-0">
                  {m.partner_avatar_url ? (
                    <img
                      src={m.partner_avatar_url}
                      alt={m.partner_name}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    m.partner_name?.[0] || '?'
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-black text-sm truncate">
                    {m.partner_name}{' '}
                    <span className="text-[10px] font-bold text-slate-400">
                      {m.partner_age}
                    </span>
                  </p>
                  <p className="text-[10px] text-slate-500 truncate mt-0.5">
                    {m.last_message
                      ? `${m.last_sender_phone === userPhone ? 'You: ' : ''}${m.last_message}`
                      : 'New match — say hi! 👋'}
                  </p>
                </div>
                <span className="text-[9px] font-bold text-slate-400 shrink-0">
                  {m.last_message_at
                    ? new Date(m.last_message_at).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })
                    : ''}
                </span>
              </button>
            ))
          )}
        </div>
      )}

      {/* MATCH POPUP */}
      {matchPopup && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-sm w-full p-6 text-center space-y-4 border border-slate-200 dark:border-slate-700">
            <div className="text-4xl">🎉</div>
            <h3 className="font-black text-xl text-pink-500">It&apos;s a Match!</h3>
            <p className="text-xs text-slate-500">
              You and <span className="font-bold">{matchPopup.display_name}</span> liked each other.
              Chat is now unlocked.
            </p>
            <div className="w-20 h-20 rounded-full bg-pink-500 overflow-hidden mx-auto flex items-center justify-center text-white font-black text-2xl">
              {matchPopup.avatar_url ? (
                <img
                  src={matchPopup.avatar_url}
                  alt={matchPopup.display_name}
                  className="w-full h-full object-cover"
                />
              ) : (
                matchPopup.display_name?.[0] || '?'
              )}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => {
                  setMatchPopup(null);
                  setTab('matches');
                  loadMatches();
                }}
                className="py-2.5 bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold rounded-xl text-xs"
              >
                Keep Swiping
              </button>
              <button
                onClick={() => {
                  const target = matchPopup;
                  setMatchPopup(null);
                  setTab('matches');
                  loadMatches();
                  setTimeout(async () => {
                    const res = await fetch(
                      `/api/matchlab/matches?phone=${encodeURIComponent(userPhone)}`
                    );
                    const data = await res.json();
                    if (data.success) {
                      const found = (data.matches || []).find(
                        (m: MatchItem) => m.partner_phone === target.phone
                      );
                      if (found) setActiveMatch(found);
                    }
                  }, 300);
                }}
                className="py-2.5 bg-gradient-to-r from-pink-500 to-rose-500 text-white font-black rounded-xl text-xs"
              >
                Say Hi 💬
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}