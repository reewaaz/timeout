import type { Session } from '../../shared/types';
import { DEFAULT_AVATAR } from '../../shared/config';

const SESSION_KEY = 'madeup.session.v1';
const PROFILE_KEY = 'madeup.profile.v1';

export interface Profile {
  name: string;
  avatar: string;
}

function safeGet(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSet(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Private mode or full storage: the game still works for this tab.
  }
}

function safeRemove(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Ignore.
  }
}

export function loadSession(): Session | null {
  const raw = safeGet(SESSION_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<Session> | null;
    if (
      parsed &&
      typeof parsed.code === 'string' &&
      /^[A-Z]{5}$/.test(parsed.code) &&
      typeof parsed.playerId === 'string' &&
      parsed.playerId.length > 0 &&
      typeof parsed.secret === 'string' &&
      parsed.secret.length > 0
    ) {
      return { code: parsed.code, playerId: parsed.playerId, secret: parsed.secret };
    }
  } catch {
    // Corrupt entry: fall through and clear it.
  }
  return null;
}

export function saveSession(session: Session): void {
  safeSet(SESSION_KEY, JSON.stringify(session));
}

export function clearSession(): void {
  safeRemove(SESSION_KEY);
}

export function loadProfile(): Profile {
  const raw = safeGet(PROFILE_KEY);
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as Partial<Profile> | null;
      if (parsed && typeof parsed.name === 'string' && typeof parsed.avatar === 'string') {
        return { name: parsed.name.slice(0, 16), avatar: parsed.avatar };
      }
    } catch {
      // Corrupt entry: use defaults.
    }
  }
  return { name: '', avatar: DEFAULT_AVATAR };
}

export function saveProfile(profile: Profile): void {
  safeSet(PROFILE_KEY, JSON.stringify(profile));
}
