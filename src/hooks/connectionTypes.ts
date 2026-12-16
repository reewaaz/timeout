import type { ClientMessage, ErrorPayload, GameView, Session } from '../../shared/types';

export type Auth =
  | { type: 'create'; name: string; avatar: string }
  | { type: 'join'; name: string; avatar: string }
  | { type: 'resume'; playerId: string; secret: string };

export type GuestAuth = Exclude<Auth, { type: 'create' }>;
export type AuthKind = Auth['type'];
export type ConnectionStatus = 'idle' | 'connecting' | 'online' | 'reconnecting';

export interface ConnectionError {
  payload: ErrorPayload;
  nonce: number;
}

export interface ConnectionCallbacks {
  onSession: (session: Session) => void;
  onAuthFailure: (error: ErrorPayload, kind: AuthKind) => void;
  onTerminated: (reason: 'removed' | 'replaced', message?: string) => void;
}

export interface PartyConnection {
  view: GameView | null;
  status: ConnectionStatus;
  error: ConnectionError | null;
  clockOffset: number;
  connect: (roomCode: string, auth: Auth, existingSession?: Session | null) => void;
  send: (message: ClientMessage) => void;
  disconnect: () => void;
  clearError: () => void;
}
