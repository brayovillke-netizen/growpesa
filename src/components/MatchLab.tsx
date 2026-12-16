'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { supabase } from '@/lib/supabase/client';
import { altPhone, normalizePhone } from '@/lib/matchlab/phone';
import {
  Heart, X, MapPin, MessageCircle, ArrowLeft, Send, RefreshCw,
  Settings, Users, Sparkles, Shield, CheckCircle2, AlertTriangle,
  Camera, Trash2, ImagePlus, Crown, Lock, Smartphone, Wallet,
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
  premium_until?: string | null;
  premium_plan?: string | null;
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
  liked_at?: string;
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

interface UsageState {
  likesUsed: number;
  photosUsed: number;
  likesLimit: number | null;
  photosLimit: number | null;
}

interface MatchLabProps {
  userPhone: string;
  memberName: string;
  memberAvatar?: string | null;
  savingsBalance?: number;
  gamblingBalance?: number;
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
  savingsBalance = 0,
  gamblingBalance = 0,
  onMemberUpdate,
}: MatchLabProps) {
  const [profile, setProfile] = useState<MatchLabProfile | null>(null);
  const [loadingProfile, setLoadingProfile] = useState(true);
  const [editingProfile, setEditingProfile] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);

  const [isPremium, setIsPremium] = useState(false);
  const [premiumUntil, setPremiumUntil] = useState<string | null>(null);
  const [usage, setUsage] = useState<UsageState>({
    likesUsed: 0,
    photosUsed: 0,
    likesLimit: 5,
    photosLimit: 2,
  });

  const [avatarUrl, setAvatarUrl] = useState<string | null>(memberAvatar || null);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  const [tab, setTab] = useState<'discover' | 'likes' | 'matches'>('discover');
  const [discover, setDiscover] = useState<DiscoverProfile[]>([]);
  const [loadingDiscover, setLoadingDiscover] = useState(false);

  const [likesYou, setLikesYou] = useState<DiscoverProfile[]>([]);
  const [likesYouLocked, setLikesYouLocked] = useState(false);
  const [likesYouCount, setLikesYouCount] = useState(0);
  const [loadingLikesYou, setLoadingLikesYou] = useState(false);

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

  // Premium modal state
  const [showPremiumModal, setShowPremiumModal] = useState(false);
  const [premiumPlan, setPremiumPlan] = useState<'weekly' | 'monthly'>('monthly');
  const [premiumMethod, setPremiumMethod] = useState<'stk' | 'savings' | 'gambling'>('stk');
  const [premiumPhone, setPremiumPhone] = useState(userPhone || '');
  const [premiumPaying, setPremiumPaying] = useState(false);
  const [premiumPolling, setPremiumPolling] = useState(false);
  const [premiumNotice, setPremiumNotice] = useState<string | null>(null);
  const premiumPollRef = useRef<number | null>(null);

  // Profile form state
  const [formName, setFormName] = useState(memberName || '');
  const [formAge, setFormAge] = useState('');
  const [formGender, setFormGender] = useState<'male' | 'female' | 'other' | ''>('');
  const [formLooking, setFormLooking] = useState<'male' | 'female' | 'any' | ''>('');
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

  useEffect(() => {
    if (userPhone) setPremiumPhone(userPhone);
  }, [userPhone]);

  useEffect(() => {
    return () => {
      if (premiumPollRef.current) clearInterval(premiumPollRef.current);
    };
  }, []);

  const applyPremiumInfo = (data: any) => {
    if (typeof data?.isPremium === 'boolean') setIsPremium(data.isPremium);
    if (data?.premiumUntil !== undefined) setPremiumUntil(data.premiumUntil || null);
    if (data?.usage) {
      setUsage({
        likesUsed: Number(data.usage.likesUsed) || 0,
        photosUsed: Number(data.usage.photosUsed) || 0,
        likesLimit: data.usage.likesLimit ?? null,
        photosLimit: data.usage.photosLimit ?? null,
      });
    }
  };

  // ===== Load profile =====
  const loadProfile = useCallback(async () => {
    if (!userPhone) return;
    setLoadingProfile(true);
    try {
      const res = await fetch(`/api/matchlab/profile?phone=${encodeURIComponent(userPhone)}`, {
        cache: 'no-store',
      });
      const data = await res.json();
      if (data.success) {
        applyPremiumInfo(data);
        if (data.profile) {
          setProfile(data.profile);
          setFormName(data.profile.display_name || memberName || '');
          setFormAge(data.profile.age ? String(data.profile.age) : '');
          setFormGender((data.profile.gender || '') as any);
          setFormLooking((data.profile.looking_for || '') as any);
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
          if (!data.profile.age || !data.profile.gender || !data.profile.looking_for) {
            setEditingProfile(true);
          }
        }
        if (data.member) {
          if (data.member.name && !data.profile) setFormName(data.member.name);
          if (data.member.avatar_url) setAvatarUrl(data.member.avatar_url);
        }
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

  // ===== Likes You =====
  const loadLikesYou = useCallback(async () => {
    if (!userPhone || !profile) return;
    setLoadingLikesYou(true);
    try {
      const res = await fetch(`/api/matchlab/likes-you?phone=${encodeURIComponent(userPhone)}`, {
        cache: 'no-store',
      });
      const data = await res.json();
      if (data.success) {
        setLikesYouLocked(Boolean(data.locked));
        setLikesYouCount(Number(data.count) || 0);
        setLikesYou(data.profiles || []);
      }
    } catch {
      // silent
    } finally {
      setLoadingLikesYou(false);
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
      loadLikesYou();
    }
  }, [profile, loadDiscover, loadMatches, loadLikesYou]);

  const refreshAfterPremium = async () => {
    await loadProfile();
    loadDiscover();
    loadMatches();
    loadLikesYou();
    onMemberUpdate?.();
  };

  // ===== Save profile =====
  const saveProfile = async () => {
    setError(null);
    setNotice(null);
    if (!formName.trim() || formName.trim().length < 2) {
      return setError('Enter a display name (min 2 characters).');
    }
    const ageNum = formAge.trim() ? parseInt(formAge, 10) : null;
    if (ageNum !== null && (isNaN(ageNum) || ageNum < 18 || ageNum > 100)) {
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
          gender: formGender || null,
          looking_for: formLooking || null,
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
      loadLikesYou();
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
        if (data?.limitReached) {
          setError(
            data.error ||
              'Daily like limit reached (5/day). Upgrade to Premium for unlimited likes.'
          );
          setShowPremiumModal(true);
          return;
        }
        throw new Error(data.error || 'Could not record swipe');
      }

      setDiscover((prev) => prev.filter((p) => p.phone !== target.phone));
      setLikesYou((prev) => prev.filter((p) => p.phone !== target.phone));

      if (action === 'like') {
        setUsage((prev) => ({
          ...prev,
          likesUsed:
            prev.likesLimit === null
              ? prev.likesUsed
              : Math.min(prev.likesUsed + 1, prev.likesLimit),
        }));
      }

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
        if (upData?.limitReached || upData?.code === 'DAILY_PHOTO_LIMIT') {
          setError(
            upData.error ||
              'Free members can send 2 photos per day. Upgrade to Premium for unlimited photos.'
          );
          setShowPremiumModal(true);
          return;
        }
        throw new Error(upData.error || 'Photo upload failed');
      }

      setUsage((prev) => ({
        ...prev,
        photosUsed:
          prev.photosLimit === null
            ? prev.photosUsed
            : Math.min(prev.photosUsed + 1, prev.photosLimit),
      }));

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

  // ===== Premium payment =====
  const startStkPolling = (reference: string) => {
    if (premiumPollRef.current) clearInterval(premiumPollRef.current);
    setPremiumPolling(true);
    let attempts = 0;
    premiumPollRef.current = window.setInterval(async () => {
      attempts++;
      try {
        const res = await fetch(
          `/api/matchlab/subscribe/status?reference=${encodeURIComponent(reference)}`,
          { cache: 'no-store' }
        );
        const data = await res.json();
        if (data.status === 'COMPLETED') {
          if (premiumPollRef.current) clearInterval(premiumPollRef.current);
          setPremiumPolling(false);
          setPremiumPaying(false);
          setShowPremiumModal(false);
          setNotice(
            `MatchLab Premium activated until ${new Date(
              data.premiumUntil || Date.now()
            ).toLocaleDateString()}! 👑`
          );
          refreshAfterPremium();
        } else if (data.status === 'FAILED') {
          if (premiumPollRef.current) clearInterval(premiumPollRef.current);
          setPremiumPolling(false);
          setPremiumPaying(false);
          setPremiumNotice('Payment failed or cancelled. You can try again.');
        } else if (attempts > 25) {
          if (premiumPollRef.current) clearInterval(premiumPollRef.current);
          setPremiumPolling(false);
          setPremiumPaying(false);
          setPremiumNotice('Payment timed out. Check M-Pesa SMS or try again.');
        }
      } catch {
        // keep polling
      }
    }, 3000);
  };

  const payWithStk = async () => {
    setPremiumNotice(null);
    setError(null);
    if (!premiumPhone || premiumPhone.trim().length < 10) {
      return setPremiumNotice('Enter a valid M-Pesa phone number.');
    }
    setPremiumPaying(true);
    try {
      const res = await fetch('/api/matchlab/subscribe/stk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: userPhone,
          plan: premiumPlan,
          payerPhone: premiumPhone.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Could not send STK push');
      }
      setPremiumNotice(`STK push sent to ${premiumPhone.trim()}. Enter your M-Pesa PIN.`);
      startStkPolling(data.finalReference || data.reference);
    } catch (e: any) {
      setPremiumPaying(false);
      setPremiumNotice(e.message || 'Could not start STK push.');
    }
  };

  const payFromWallet = async (source: 'savings' | 'gambling') => {
    setPremiumNotice(null);
    setError(null);
    setPremiumPaying(true);
    try {
      const res = await fetch('/api/matchlab/subscribe/wallet', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: userPhone,
          plan: premiumPlan,
          source,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Payment failed');
      }
      setPremiumPaying(false);
      setShowPremiumModal(false);
      setNotice(
        `MatchLab Premium activated until ${new Date(
          data.premiumUntil || Date.now()
        ).toLocaleDateString()}! 👑`
      );
      await refreshAfterPremium();
    } catch (e: any) {
      setPremiumPaying(false);
      setPremiumNotice(e.message || 'Payment failed.');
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
                <option value="">Select...</option>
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
                <option value="">Select...</option>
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
            title={
              isPremium
                ? 'Send Photo (Unlimited)'
                : `Send Photo (${usage.photosUsed}/${usage.photosLimit ?? 2} today)`
            }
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
              <h3 className="font-black text-base flex items-center gap-1.5">
                MatchLab
                {isPremium && <Crown className="w-4 h-4 text-amber-300" />}
              </h3>
              <p className="text-[10px] text-pink-100">
                {profile.display_name}, {profile.age} · {profile.city || 'Location hidden'}
              </p>
              {isPremium && premiumUntil && (
                <p className="text-[9px] font-bold text-amber-200">
                  Premium until {new Date(premiumUntil).toLocaleDateString()}
                </p>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2">
            {!isPremium && (
              <button
                onClick={() => setShowPremiumModal(true)}
                className="px-2.5 py-1.5 bg-amber-400 text-rose-950 rounded-xl text-[10px] font-black flex items-center gap-1"
              >
                <Crown className="w-3.5 h-3.5" /> Go Premium
              </button>
            )}
            <button
              onClick={() => setEditingProfile(true)}
              className="p-2 bg-black/20 rounded-xl"
              title="Edit profile"
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="mt-3 flex gap-1 bg-black/20 p-1 rounded-xl">
          <button
            onClick={() => {
              setTab('discover');
              loadDiscover();
            }}
            className={`flex-1 py-1.5 rounded-lg text-[11px] font-black flex items-center justify-center gap-1 ${
              tab === 'discover' ? 'bg-white text-rose-600' : 'text-white/80'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" /> Discover
          </button>
          <button
            onClick={() => {
              setTab('likes');
              loadLikesYou();
            }}
            className={`flex-1 py-1.5 rounded-lg text-[11px] font-black flex items-center justify-center gap-1 ${
              tab === 'likes' ? 'bg-white text-rose-600' : 'text-white/80'
            }`}
          >
            <Heart className="w-3.5 h-3.5" /> Likes {likesYouCount > 0 ? `(${likesYouCount})` : ''}
          </button>
          <button
            onClick={() => {
              setTab('matches');
              loadMatches();
            }}
            className={`flex-1 py-1.5 rounded-lg text-[11px] font-black flex items-center justify-center gap-1 ${
              tab === 'matches' ? 'bg-white text-rose-600' : 'text-white/80'
            }`}
          >
            <MessageCircle className="w-3.5 h-3.5" /> Chats ({matches.length})
          </button>
        </div>

        {/* Daily usage strip */}
        <div className="mt-2 flex items-center justify-between text-[9px] font-bold text-pink-100/90 px-1">
          <span>
            {isPremium
              ? 'Likes: Unlimited ∞ · Photos: Unlimited ∞'
              : `Likes today: ${usage.likesUsed}/${usage.likesLimit ?? 5} · Photos: ${usage.photosUsed}/${usage.photosLimit ?? 2}`}
          </span>
          {!isPremium && (
            <button
              onClick={() => setShowPremiumModal(true)}
              className="underline text-amber-200"
            >
              Upgrade
            </button>
          )}
        </div>
      </div>

      {(!profile.age || !profile.gender || !profile.looking_for) && (
        <div className="rounded-xl bg-amber-500/15 border border-amber-500/30 p-3 flex items-center justify-between gap-2">
          <p className="text-[11px] font-bold text-amber-600 dark:text-amber-300">
            Complete your profile (age, gender, looking for) to appear in Discover and start matching.
          </p>
          <button
            onClick={() => setEditingProfile(true)}
            className="px-3 py-1.5 bg-amber-500 text-slate-950 rounded-lg text-[10px] font-black shrink-0"
          >
            Complete
          </button>
        </div>
      )}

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
                          👑 PREMIUM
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

      {/* LIKES YOU TAB */}
      {tab === 'likes' && (
        <div className="space-y-3">
          {loadingLikesYou ? (
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-8 text-center">
              <div className="animate-spin w-6 h-6 border-2 border-pink-500 border-t-transparent rounded-full mx-auto mb-2" />
              <p className="text-xs text-slate-400">Loading likes…</p>
            </div>
          ) : likesYouLocked ? (
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-8 text-center space-y-3">
              <div className="w-14 h-14 rounded-full bg-amber-500/15 text-amber-500 mx-auto flex items-center justify-center">
                <Lock className="w-7 h-7" />
              </div>
              <p className="font-black text-sm">
                {likesYouCount > 0
                  ? `${likesYouCount} ${likesYouCount === 1 ? 'person' : 'people'} liked you`
                  : 'Nobody has liked you yet'}
              </p>
              <p className="text-[10px] text-slate-400">
                Upgrade to MatchLab Premium to see everyone who already liked you and match instantly.
              </p>
              <button
                onClick={() => setShowPremiumModal(true)}
                className="px-4 py-2.5 bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 font-black rounded-xl text-xs inline-flex items-center gap-1.5"
              >
                <Crown className="w-4 h-4" /> Unlock Likes You
              </button>
            </div>
          ) : likesYou.length === 0 ? (
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-8 text-center space-y-2">
              <Heart className="w-8 h-8 text-slate-300 mx-auto" />
              <p className="text-xs font-bold text-slate-500">No new likes right now</p>
              <p className="text-[10px] text-slate-400">
                When someone likes you, they appear here so you can match instantly.
              </p>
            </div>
          ) : (
            likesYou.map((p) => (
              <div
                key={p.phone}
                className="rounded-2xl bg-white dark:bg-slate-900 border border-pink-200 dark:border-pink-900/50 overflow-hidden shadow-sm"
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
                          👑
                        </span>
                      )}
                    </div>
                    <p className="text-[10px] font-bold text-pink-500 mt-0.5">
                      ❤️ Liked you
                    </p>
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
                    <Heart className="w-4 h-4" /> Like Back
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

      {/* PREMIUM MODAL */}
      {showPremiumModal && (
        <div className="fixed inset-0 z-[60] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-sm w-full p-5 space-y-4 border border-slate-200 dark:border-slate-700 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Crown className="w-5 h-5 text-amber-500" />
                <h3 className="font-black text-base">MatchLab Premium</h3>
              </div>
              <button
                onClick={() => {
                  setShowPremiumModal(false);
                  setPremiumNotice(null);
                  if (premiumPollRef.current) clearInterval(premiumPollRef.current);
                  setPremiumPolling(false);
                  setPremiumPaying(false);
                }}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-[11px] text-slate-500">
              Unlimited likes, unlimited chat photos, see who liked you, and priority placement.
            </p>

            {isPremium && premiumUntil && (
              <div className="p-2.5 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-600 dark:text-amber-300 text-[11px] font-bold">
                You&apos;re already Premium until{' '}
                {new Date(premiumUntil).toLocaleDateString()}. Renewing will extend your time.
              </div>
            )}

            {/* Plans */}
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => setPremiumPlan('weekly')}
                className={`p-3 rounded-xl border-2 text-left transition ${
                  premiumPlan === 'weekly'
                    ? 'border-pink-500 bg-pink-500/10'
                    : 'border-slate-200 dark:border-slate-700'
                }`}
              >
                <p className="text-[10px] font-black uppercase text-slate-400">Weekly</p>
                <p className="font-black text-lg">KES 49</p>
                <p className="text-[9px] text-slate-400">7 days</p>
              </button>
              <button
                onClick={() => setPremiumPlan('monthly')}
                className={`p-3 rounded-xl border-2 text-left transition relative ${
                  premiumPlan === 'monthly'
                    ? 'border-pink-500 bg-pink-500/10'
                    : 'border-slate-200 dark:border-slate-700'
                }`}
              >
                <span className="absolute -top-2 right-2 text-[8px] font-black bg-amber-500 text-slate-950 px-1.5 py-0.5 rounded">
                  BEST VALUE
                </span>
                <p className="text-[10px] font-black uppercase text-slate-400">Monthly</p>
                <p className="font-black text-lg">KES 199</p>
                <p className="text-[9px] text-slate-400">30 days</p>
              </button>
            </div>

            {/* Payment method */}
            <div>
              <p className="text-[10px] font-black uppercase text-slate-400 mb-1.5">
                Payment Method
              </p>
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  onClick={() => setPremiumMethod('stk')}
                  className={`py-2 rounded-xl text-[10px] font-black border flex flex-col items-center gap-1 ${
                    premiumMethod === 'stk'
                      ? 'bg-pink-500 text-white border-pink-500'
                      : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  <Smartphone className="w-4 h-4" /> M-Pesa STK
                </button>
                <button
                  onClick={() => setPremiumMethod('savings')}
                  className={`py-2 rounded-xl text-[10px] font-black border flex flex-col items-center gap-1 ${
                    premiumMethod === 'savings'
                      ? 'bg-pink-500 text-white border-pink-500'
                      : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  <Wallet className="w-4 h-4" /> Savings Pool
                </button>
                <button
                  onClick={() => setPremiumMethod('gambling')}
                  className={`py-2 rounded-xl text-[10px] font-black border flex flex-col items-center gap-1 ${
                    premiumMethod === 'gambling'
                      ? 'bg-pink-500 text-white border-pink-500'
                      : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  <Wallet className="w-4 h-4" /> Game Pool
                </button>
              </div>
            </div>

            {premiumNotice && (
              <div className="p-2.5 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-600 dark:text-amber-300 text-[11px] font-bold">
                {premiumNotice}
              </div>
            )}

            {/* STK form */}
            {premiumMethod === 'stk' && (
              <div className="space-y-2">
                <label className="text-[10px] font-bold uppercase text-slate-500 block">
                  M-Pesa Number
                </label>
                <input
                  type="tel"
                  value={premiumPhone}
                  onChange={(e) => setPremiumPhone(e.target.value)}
                  placeholder="07XXXXXXXX"
                  className="w-full bg-slate-100 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2.5 text-sm font-bold"
                  disabled={premiumPaying}
                />
                <button
                  onClick={payWithStk}
                  disabled={premiumPaying || premiumPolling}
                  className="w-full py-3 bg-gradient-to-r from-pink-500 to-rose-500 text-white font-black rounded-xl text-sm disabled:opacity-50"
                >
                  {premiumPolling
                    ? 'Waiting for M-Pesa PIN…'
                    : premiumPaying
                    ? 'Sending STK…'
                    : `Pay KES ${premiumPlan === 'weekly' ? 49 : 199} via M-Pesa`}
                </button>
              </div>
            )}

            {premiumMethod === 'savings' && (
              <div className="space-y-2">
                <div className="p-2.5 rounded-xl bg-slate-100 dark:bg-slate-950 flex justify-between text-xs font-bold">
                  <span>Savings Pool</span>
                  <span className="text-emerald-500">
                    KES {Number(savingsBalance || 0).toFixed(2)}
                  </span>
                </div>
                <button
                  onClick={() => payFromWallet('savings')}
                  disabled={premiumPaying}
                  className="w-full py-3 bg-emerald-500 text-slate-950 font-black rounded-xl text-sm disabled:opacity-50"
                >
                  {premiumPaying
                    ? 'Processing…'
                    : `Pay KES ${premiumPlan === 'weekly' ? 49 : 199} from Savings Pool`}
                </button>
              </div>
            )}

            {premiumMethod === 'gambling' && (
              <div className="space-y-2">
                <div className="p-2.5 rounded-xl bg-slate-100 dark:bg-slate-950 flex justify-between text-xs font-bold">
                  <span>Game Pool</span>
                  <span className="text-rose-500">
                    KES {Number(gamblingBalance || 0).toFixed(2)}
                  </span>
                </div>
                <button
                  onClick={() => payFromWallet('gambling')}
                  disabled={premiumPaying}
                  className="w-full py-3 bg-rose-500 text-white font-black rounded-xl text-sm disabled:opacity-50"
                >
                  {premiumPaying
                    ? 'Processing…'
                    : `Pay KES ${premiumPlan === 'weekly' ? 49 : 199} from Game Pool`}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}