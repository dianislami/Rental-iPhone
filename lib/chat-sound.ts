"use client";

let audioCtx: AudioContext | null = null;

/**
 * Plays a gentle, crisp Apple-inspired 2-tone notification chime
 * using the Web Audio API (no external audio files required).
 */
export function playChatNotificationSound() {
  if (typeof window === "undefined") return;
  try {
    const AudioContextCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioContextCtor) return;

    if (!audioCtx) {
      audioCtx = new AudioContextCtor();
    }
    if (audioCtx.state === "suspended") {
      audioCtx.resume().catch(() => {});
    }

    const now = audioCtx.currentTime;

    const playTone = (freq: number, start: number, duration: number, peak: number) => {
      if (!audioCtx) return;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, start);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(peak, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(start);
      osc.stop(start + duration + 0.02);
    };

    // Crisp harmonic chime (E6 -> A6)
    playTone(1318.5, now, 0.14, 0.09);
    playTone(1760.0, now + 0.1, 0.22, 0.08);
  } catch {
    // Ignore autoplay / audio context restrictions
  }
}

export function formatChatDateKey(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  } catch {
    return "";
  }
}

export function formatChatDateDivider(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    const now = new Date();
    const todayKey = formatChatDateKey(now.toISOString());
    const yest = new Date(now);
    yest.setDate(now.getDate() - 1);
    const yestKey = formatChatDateKey(yest.toISOString());
    const targetKey = formatChatDateKey(iso);

    if (targetKey === todayKey) return "Hari Ini";
    if (targetKey === yestKey) return "Kemarin";

    return d.toLocaleDateString("id-ID", {
      weekday: "long",
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  } catch {
    return "";
  }
}

export function formatChatDateTime(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    const datePart = d.toLocaleDateString("id-ID", {
      day: "2-digit",
      month: "short",
    });
    const timePart = d.toLocaleTimeString("id-ID", {
      hour: "2-digit",
      minute: "2-digit",
    });
    return `${datePart} • ${timePart}`;
  } catch {
    return "";
  }
}
