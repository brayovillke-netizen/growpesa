'use client';

import { useState } from 'react';
import { Camera, Trash2, X } from 'lucide-react';
import { supabase } from '@/lib/supabase/client';

interface GrowPesaAvatarProps {
  phone: string;
  currentAvatar?: string | null;
  onUpdate: (url: string | null) => void;
}

export function GrowPesaAvatar({ phone, currentAvatar, onUpdate }: GrowPesaAvatarProps) {
  const [showModal, setShowModal] = useState(false);
  const [isUploading, setIsUploading] = useState(false);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 10 * 1024 * 1024) {
      return alert('Image is too large. Max size is 10MB.');
    }
    
    setIsUploading(true);
    try {
      const fileExt = file.name.split('.').pop();
      const fileName = phone + '-' + Date.now() + '.' + fileExt;
      
      const { error: uploadError } = await supabase.storage.from('avatars').upload(fileName, file);
      if (uploadError) throw uploadError;

      const { data: { publicUrl } } = supabase.storage.from('avatars').getPublicUrl(fileName);

      await supabase.from('members').update({ avatar_url: publicUrl }).eq('phone', phone);
      
      onUpdate(publicUrl);
      setShowModal(false);
      alert('Profile picture updated!');
    } catch (err: any) {
      alert('Upload failed: ' + err.message);
    } finally {
      setIsUploading(false);
    }
  };

  const handleDelete = async () => {
    try {
      await supabase.from('members').update({ avatar_url: null }).eq('phone', phone);
      onUpdate(null);
      setShowModal(false);
      alert('Profile picture removed.');
    } catch (err: any) {
      alert('Failed to delete picture.');
    }
  };

  return (
    <>
      <button onClick={() => setShowModal(true)} className="relative group">
        <div className="w-10 h-10 rounded-xl bg-emerald-500 overflow-hidden flex items-center justify-center font-black text-slate-950 text-lg shadow-md shadow-emerald-500/20 border border-emerald-400">
          {currentAvatar ? (
            <img src={currentAvatar} alt="Profile" className="w-full h-full object-cover" />
          ) : (
            'GP'
          )}
        </div>
        <div className="absolute -bottom-1 -right-1 bg-slate-900 text-white p-1 rounded-full border border-slate-700 shadow-md">
          <Camera className="w-2.5 h-2.5" />
        </div>
      </button>

      {showModal && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4 backdrop-blur-sm animate-in fade-in">
          <div className="bg-slate-900 border border-slate-700 rounded-3xl w-full max-w-sm p-6 shadow-2xl relative text-center">
            <button onClick={() => setShowModal(false)} className="absolute top-4 right-4 text-slate-400 hover:text-white"><X className="w-5 h-5" /></button>
            <h3 className="text-lg font-black text-white mb-4">Profile Picture</h3>
            
            <div className="w-32 h-32 mx-auto rounded-full overflow-hidden border-4 border-slate-800 mb-6 bg-slate-950 flex items-center justify-center">
               {currentAvatar ? (
                 <img src={currentAvatar} alt="Avatar" className="w-full h-full object-cover" />
               ) : (
                 <span className="text-4xl text-slate-600 font-black">GP</span>
               )}
            </div>

            <div className="space-y-3">
              <label className="w-full py-3 bg-emerald-500 text-slate-950 font-black rounded-xl text-sm hover:bg-emerald-400 transition cursor-pointer flex items-center justify-center gap-2">
                {isUploading ? <span className="animate-spin h-4 w-4 border-2 border-slate-950 border-t-transparent rounded-full" /> : <Camera className="w-4 h-4" />}
                {isUploading ? 'Uploading...' : currentAvatar ? 'Change Photo' : 'Upload Photo'}
                <input type="file" accept="image/*" className="hidden" onChange={handleUpload} disabled={isUploading} />
              </label>

              {currentAvatar && (
                <button onClick={handleDelete} className="w-full py-3 bg-rose-500/20 text-rose-400 font-bold rounded-xl text-sm hover:bg-rose-500/30 transition flex items-center justify-center gap-2">
                  <Trash2 className="w-4 h-4" /> Remove Photo
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}