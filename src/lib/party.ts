/** Client-side helpers for room codes, join links and the room server host. */

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
export const ROOM_CODE_LENGTH = 5;

function stripProtocolAndSlash(value: string): string {
  return value.replace(/^https?:\/\//i, '').replace(/\/+$/, '');
}

const configuredHost = stripProtocolAndSlash((import.meta.env.VITE_PARTY_HOST ?? '').trim());

/**
 * How rooms connect:
 * - `mqtt` (default): no backend to deploy. The room host's tab runs the game
 *   engine and phones talk through public MQTT-over-WebSocket brokers.
 * - `worker`: a PartyServer Cloudflare Worker is the authoritative server.
 *   Set VITE_TRANSPORT=worker and VITE_PARTY_HOST at build time.
 */
export type TransportMode = 'mqtt' | 'worker';
export const TRANSPORT_MODE: TransportMode = import.meta.env.VITE_TRANSPORT === 'worker' ? 'worker' : 'mqtt';

/**
 * Where the PartyServer room Worker lives (only used in worker mode).
 * - Local dev: `wrangler dev --port 1999` listens on localhost:1999 by default.
 * - Production: VITE_PARTY_HOST is injected at build time (repo variable in CI).
 */
export const PARTY_HOST = configuredHost || (import.meta.env.DEV ? 'localhost:1999' : '');

export function isPartyConfigured(): boolean {
  return PARTY_HOST.length > 0;
}

export function generateRoomCode(): string {
  const bytes = new Uint8Array(ROOM_CODE_LENGTH);
  crypto.getRandomValues(bytes);
  let code = '';
  for (let i = 0; i < ROOM_CODE_LENGTH; i += 1) {
    code += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return code;
}

export function normalizeCodeInput(value: string): string {
  return value
    .toUpperCase()
    .replace(/[^A-Z]/g, '')
    .slice(0, ROOM_CODE_LENGTH);
}

export function joinUrl(code: string): string {
  return `${window.location.origin}${window.location.pathname}${window.location.search}#/room/${code}`;
}

export type Route = { name: 'home' } | { name: 'room'; code: string };

export function parseHash(hash: string = window.location.hash): Route {
  const match = /^#\/room\/([A-Za-z]{5})\/?$/.exec(hash.trim());
  if (match) return { name: 'room', code: match[1].toUpperCase() };
  return { name: 'home' };
}
