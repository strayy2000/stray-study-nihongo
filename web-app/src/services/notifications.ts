import type { ReminderSessionSlot } from '../types';

export const PRESET_SESSIONS_1X: ReminderSessionSlot[] = [
  { id: 'utama', label: 'Langsung', enabled: true, time: '20:00', words: 50 },
];

export const PRESET_SESSIONS_2X: ReminderSessionSlot[] = [
  { id: 'pagi', label: 'Pagi', enabled: true, time: '07:00', words: 25 },
  { id: 'malam', label: 'Malam', enabled: true, time: '20:00', words: 25 },
];

export const PRESET_SESSIONS_3X: ReminderSessionSlot[] = [
  { id: 'pagi', label: 'Pagi', enabled: true, time: '07:00', words: 20 },
  { id: 'siang', label: 'Siang', enabled: true, time: '12:30', words: 10 },
  { id: 'malam', label: 'Malam', enabled: true, time: '20:00', words: 20 },
];

export const DEFAULT_REMINDER_SESSIONS: ReminderSessionSlot[] = PRESET_SESSIONS_3X;

export const EXTRA_SESSION_CANDIDATES: ReminderSessionSlot[] = [
  { id: 'pagi', label: 'Pagi', enabled: true, time: '07:00', words: 10 },
  { id: 'siang', label: 'Siang', enabled: true, time: '12:30', words: 10 },
  { id: 'sore', label: 'Sore', enabled: true, time: '16:00', words: 10 },
  { id: 'malam', label: 'Malam', enabled: true, time: '20:00', words: 10 },
];

function parseTime(time: string, fallback: string): { hour: number; minute: number; text: string } {
  const [hStr, mStr] = (time || fallback).split(':');
  const hour = Number(hStr);
  const minute = Number(mStr);
  const safeH = Number.isFinite(hour)
    ? Math.max(0, Math.min(23, Math.floor(hour)))
    : Number(fallback.split(':')[0]);
  const safeM = Number.isFinite(minute)
    ? Math.max(0, Math.min(59, Math.floor(minute)))
    : Number(fallback.split(':')[1]);
  return {
    hour: safeH,
    minute: safeM,
    text: `${String(safeH).padStart(2, '0')}:${String(safeM).padStart(2, '0')}`,
  };
}

/**
 * Normalize 1..4 user-defined daily reminder/study sessions.
 * Preserves the user's chosen count instead of forcing 3 sessions.
 */
export function normalizeReminderSessions(
  sessions?: Partial<ReminderSessionSlot>[]
): ReminderSessionSlot[] {
  if (!Array.isArray(sessions) || sessions.length === 0) {
    return DEFAULT_REMINDER_SESSIONS.map((s) => ({ ...s }));
  }

  const seen = new Set<string>();
  const normalized: ReminderSessionSlot[] = [];
  for (let i = 0; i < sessions.length && normalized.length < 4; i++) {
    const raw = sessions[i];
    if (!raw || typeof raw !== 'object') continue;
    let id = String(raw.id || `sesi${i + 1}`)
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, '');
    if (!id) id = `sesi${i + 1}`;
    if (seen.has(id)) id = `${id}_${i + 1}`;
    seen.add(id);

    const labelRaw = String(raw.label || '').trim();
    const label = labelRaw || (id === 'utama' ? 'Langsung' : `Sesi ${normalized.length + 1}`);
    const defaultTime =
      id === 'pagi' ? '07:00' : id === 'siang' ? '12:30' : id === 'sore' ? '16:00' : '20:00';
    const time = parseTime(raw.time || defaultTime, defaultTime).text;
    const rawWords = Number(raw.words);
    const words =
      Number.isFinite(rawWords) && rawWords >= 5 && rawWords <= 100
        ? Math.round(rawWords)
        : 20;

    normalized.push({
      id,
      label,
      enabled: typeof raw.enabled === 'boolean' ? raw.enabled : true,
      time,
      words,
    });
  }

  return normalized.length > 0
    ? normalized
    : DEFAULT_REMINDER_SESSIONS.map((s) => ({ ...s }));
}

function getSlotEmoji(id: string): string {
  if (id === 'pagi') return '🌅';
  if (id === 'siang') return '☀️';
  if (id === 'sore') return '🌇';
  if (id === 'malam') return '🌙';
  return '📘';
}

function buildSessionNotification(
  slot: ReminderSessionSlot,
  activeCount: number,
  targetLevel: string,
  daysLeft: number
): { title: string; body: string } {
  const lv = targetLevel.toUpperCase();
  if (activeCount === 1) {
    return {
      title: `🎯 Target Harian · JLPT ${lv}`,
      body: `Yuk tuntaskan ${slot.words} kosakata JLPT ${lv} hari ini! (H-${daysLeft})`,
    };
  }
  const icon = getSlotEmoji(slot.id);
  return {
    title: `${icon} Sesi ${slot.label} · JLPT ${lv}`,
    body: `Target sesi ${slot.label.toLowerCase()}: hafalkan ${slot.words} kosakata JLPT ${lv}! (H-${daysLeft})`,
  };
}

export async function syncDailyReminder(opts: {
  enabled: boolean;
  time: string;
  sessions?: ReminderSessionSlot[];
  targetLevel: string;
  daysLeft: number;
  dailyGoal: number;
}): Promise<{ ok: boolean; message: string }> {
  const slots = normalizeReminderSessions(opts.sessions);
  const activeSlots = slots.filter((s) => s.enabled);

  if (!opts.enabled || activeSlots.length === 0) {
    return { ok: true, message: 'Pengingat harian dimatikan.' };
  }

  try {
    if (typeof window !== 'undefined' && 'Notification' in window) {
      if (Notification.permission === 'default') {
        await Notification.requestPermission().catch(() => {});
      }
    }
  } catch {
    // Ignore permission errors in restricted browsers
  }

  const summary = activeSlots
    .map((s) => `${s.label} ${s.time} (${s.words} kata)`)
    .join(', ');
  const permState =
    typeof window !== 'undefined' && 'Notification' in window
      ? Notification.permission
      : 'unsupported';
  const suffix =
    permState === 'denied'
      ? ' Izin notifikasi browser diblokir — pengingat tetap tampil sebagai toast saat web terbuka.'
      : ' Muncul saat tab web terbuka, atau pakai APK Android untuk notifikasi otomatis.';

  return {
    ok: true,
    message: `Pengingat aktif (${activeSlots.length} sesi): ${summary}.${suffix}`,
  };
}

export function checkDueWebReminder(
  sessions: ReminderSessionSlot[],
  targetLevel: string,
  daysLeft: number,
  notifiedKeys: Set<string>,
  now = new Date()
): { key: string; title: string; body: string } | null {
  const activeSlots = normalizeReminderSessions(sessions).filter((s) => s.enabled);
  if (activeSlots.length === 0) return null;
  const pad = (n: number) => String(n).padStart(2, '0');
  const todayKey = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const nowHHMM = `${pad(now.getHours())}:${pad(now.getMinutes())}`;

  for (const slot of activeSlots) {
    const key = `${todayKey}_${slot.id}_${slot.time}`;
    if (slot.time === nowHHMM && !notifiedKeys.has(key)) {
      notifiedKeys.add(key);
      const msg = buildSessionNotification(slot, activeSlots.length, targetLevel, daysLeft);
      try {
        if (
          typeof window !== 'undefined' &&
          'Notification' in window &&
          Notification.permission === 'granted'
        ) {
          new Notification(msg.title, { body: msg.body });
        }
      } catch {
        // Fallback to in-app toast handled by caller
      }
      return { key, ...msg };
    }
  }
  return null;
}
