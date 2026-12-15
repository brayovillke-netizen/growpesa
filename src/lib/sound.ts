// Web Audio synth — no external audio files needed.
// Works offline / PWA. Autoplay is unlocked on first user tap.

let audioCtx: AudioContext | null = null;
let engineOsc: OscillatorNode | null = null;
let engineFilter: BiquadFilterNode | null = null;
let engineGain: GainNode | null = null;

function isBrowser(): boolean {
  return typeof window !== 'undefined';
}

export function isSoundMuted(): boolean {
  if (!isBrowser()) return false;
  try {
    return localStorage.getItem('growpesa_sound_muted') === 'true';
  } catch {
    return false;
  }
}

export function setSoundMuted(muted: boolean): void {
  if (!isBrowser()) return;
  try {
    localStorage.setItem('growpesa_sound_muted', muted ? 'true' : 'false');
    if (muted) stopCrashEngine();
  } catch {}
}

function ensureCtx(): AudioContext | null {
  if (!isBrowser()) return null;
  try {
    if (!audioCtx) {
      const Ctx =
        (window as any).AudioContext || (window as any).webkitAudioContext;
      if (!Ctx) return null;
      audioCtx = new Ctx();
    }
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  } catch {
    return null;
  }
}

export function unlockAudio(): void {
  ensureCtx();
}

// ===== CRASH: rising plane engine =====
export function startCrashEngine(): void {
  if (isSoundMuted()) return;
  const ctx = ensureCtx();
  if (!ctx) return;

  if (engineOsc) return; // already running

  try {
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(95, ctx.currentTime);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(520, ctx.currentTime);
    filter.Q.setValueAtTime(1.2, ctx.currentTime);

    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.055, ctx.currentTime + 0.25);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    osc.start();

    engineOsc = osc;
    engineFilter = filter;
    engineGain = gain;
  } catch {}
}

export function updateCrashEngine(multiplier: number): void {
  if (isSoundMuted()) return;
  if (!engineOsc || !audioCtx) return;
  try {
    const m = Math.max(1, Number(multiplier) || 1);
    // 1x ≈ 95Hz → 2x ≈ 220Hz → 5x ≈ 470Hz → 10x ≈ 700Hz
    const freq = Math.min(760, 95 + (m - 1) * 55 + Math.log(m + 1) * 95);
    const cutoff = Math.min(1800, 480 + m * 110);
    engineOsc.frequency.setTargetAtTime(freq, audioCtx.currentTime, 0.07);
    if (engineFilter) {
      engineFilter.frequency.setTargetAtTime(cutoff, audioCtx.currentTime, 0.09);
    }
  } catch {}
}

export function stopCrashEngine(): void {
  try {
    if (engineGain && audioCtx) {
      engineGain.gain.setTargetAtTime(0.0001, audioCtx.currentTime, 0.05);
    }
    if (engineOsc) {
      const osc = engineOsc;
      engineOsc = null;
      setTimeout(() => {
        try {
          osc.stop();
          osc.disconnect();
        } catch {}
      }, 120);
    }
    if (engineFilter) {
      try {
        engineFilter.disconnect();
      } catch {}
      engineFilter = null;
    }
    engineGain = null;
  } catch {}
}

// ===== CRASH: explosion boom =====
export function playCrashBoom(): void {
  if (isSoundMuted()) return;
  const ctx = ensureCtx();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;

    // Low sine drop
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.exponentialRampToValueAtTime(36, now + 0.55);

    gain.gain.setValueAtTime(0.32, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.65);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.7);

    // Short noise burst
    const sampleRate = ctx.sampleRate;
    const bufferSize = Math.floor(sampleRate * 0.35);
    const buffer = ctx.createBuffer(1, bufferSize, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize);
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const nFilter = ctx.createBiquadFilter();
    nFilter.type = 'lowpass';
    nFilter.frequency.setValueAtTime(900, now);
    nFilter.frequency.exponentialRampToValueAtTime(180, now + 0.35);

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.22, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);

    noise.connect(nFilter);
    nFilter.connect(nGain);
    nGain.connect(ctx.destination);
    noise.start(now);
  } catch {}
}

// ===== Shared: cashout / win chime =====
export function playCashout(): void {
  if (isSoundMuted()) return;
  const ctx = ensureCtx();
  if (!ctx) return;
  try {
    const notes = [523.25, 659.25, 783.99, 1046.5]; // C5 E5 G5 C6
    notes.forEach((freq, idx) => {
      const now = ctx.currentTime + idx * 0.075;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.16, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.25);
    });
  } catch {}
}

// ===== Shared: bet placed blip =====
export function playBetPlaced(): void {
  if (isSoundMuted()) return;
  const ctx = ensureCtx();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(620, now);
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.09);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.12, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.16);
  } catch {}
}

// ===== MINES: gem reveal ping =====
export function playMinesGem(): void {
  if (isSoundMuted()) return;
  const ctx = ensureCtx();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(880, now);
    osc.frequency.exponentialRampToValueAtTime(1320, now + 0.08);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.11, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.17);
  } catch {}
}

// ===== MINES: bomb / bust =====
export function playMinesBomb(): void {
  playCrashBoom();
}

// ===== Chat / notification ping =====
export function playMessagePing(): void {
  if (isSoundMuted()) return;
  const ctx = ensureCtx();
  if (!ctx) return;
  try {
    [987.77, 1318.51].forEach((freq, i) => {
      const now = ctx.currentTime + i * 0.09;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.1, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.2);
    });
  } catch {}
}