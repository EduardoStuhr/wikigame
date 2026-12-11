const NICKNAME_KEY = 'wikirace_br_nickname';
const PLAYER_ID_KEY = 'wikirace_br_player_id';

export function getSavedNickname(): string {
  try {
    return sessionStorage.getItem(NICKNAME_KEY) ?? '';
  } catch {
    return '';
  }
}

export function saveNickname(nickname: string): void {
  try {
    sessionStorage.setItem(NICKNAME_KEY, nickname.trim());
  } catch {
    // Ignore storage unavailability
  }
}

export function getOrCreatePlayerId(): string {
  try {
    const existing = sessionStorage.getItem(PLAYER_ID_KEY);
    if (existing && /^[a-zA-Z0-9_-]{8,64}$/.test(existing)) {
      return existing;
    }
    const created =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `p_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    sessionStorage.setItem(PLAYER_ID_KEY, created);
    return created;
  } catch {
    return `p_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  }
}

export function savePlayerId(playerId: string): void {
  try {
    sessionStorage.setItem(PLAYER_ID_KEY, playerId);
  } catch {
    // Ignore storage unavailability
  }
}

export function extractRoomIdFromPath(pathname: string): string | null {
  const match = pathname.match(/^\/sala\/([a-zA-Z0-9-]+)\/?$/);
  if (!match) return null;
  return match[1].toLowerCase().replace(/^sala-/, '');
}

export function formatDurationMs(ms: number): string {
  const safe = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatPreciseTimeMs(ms: number): string {
  const safe = Math.max(0, ms);
  const totalSec = Math.floor(safe / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  const tenths = Math.floor((safe % 1000) / 100);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}
