import type { ServerState } from '../../party/game';

const HOST_KEY_PREFIX = 'madeup.host.v1.';

export interface HostSnapshot {
  state: ServerState;
  hostPlayerId: string;
  hostSecret: string;
  savedAt: number;
}

/**
 * In static mode the host's browser is the room authority, so its state is
 * checkpointed locally after every change. That lets a host refresh or reopen
 * the tab mid-game without losing the room; guests simply re-hello.
 */
export function saveHostSnapshot(snapshot: HostSnapshot): void {
  try {
    window.localStorage.setItem(HOST_KEY_PREFIX + snapshot.state.code, JSON.stringify(snapshot));
  } catch {
    // Private mode or full storage: the room still works for this tab session.
  }
}

export function loadHostSnapshot(code: string, playerId: string, secret: string): HostSnapshot | null {
  try {
    const raw = window.localStorage.getItem(HOST_KEY_PREFIX + code.toUpperCase());
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<HostSnapshot> | null;
    if (
      !parsed ||
      !parsed.state ||
      parsed.state.code !== code.toUpperCase() ||
      parsed.hostPlayerId !== playerId ||
      parsed.hostSecret !== secret ||
      typeof parsed.savedAt !== 'number'
    ) {
      return null;
    }
    const state = parsed.state;
    if (!state.players || !state.players[playerId] || state.players[playerId].secret !== secret) return null;
    return parsed as HostSnapshot;
  } catch {
    return null;
  }
}

export function deleteHostSnapshot(code: string): void {
  try {
    window.localStorage.removeItem(HOST_KEY_PREFIX + code.toUpperCase());
  } catch {
    // Ignore.
  }
}
