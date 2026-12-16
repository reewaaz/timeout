import { useCallback, useEffect, useRef, useState } from 'react';
import PartySocket from 'partysocket';
import type { ClientMessage, ErrorPayload, GameView, ServerMessage, Session } from '../../shared/types';
import { generateRoomCode, isPartyConfigured, PARTY_HOST } from '../lib/party';
import type {
  Auth,
  AuthKind,
  ConnectionCallbacks,
  ConnectionError,
  ConnectionStatus,
  PartyConnection,
} from './connectionTypes';

const MAX_CREATE_ATTEMPTS = 5;

/**
 * Server-authoritative transport: a WebSocket to a PartyServer Worker
 * (Cloudflare Durable Object). Opt in with VITE_TRANSPORT=worker.
 */
export function useWorkerConnection(callbacks: ConnectionCallbacks): PartyConnection {
  const callbacksRef = useRef(callbacks);
  callbacksRef.current = callbacks;

  const [view, setView] = useState<GameView | null>(null);
  const [status, setStatus] = useState<ConnectionStatus>('idle');
  const [error, setError] = useState<ConnectionError | null>(null);
  const [clockOffset, setClockOffset] = useState(0);

  const socketRef = useRef<PartySocket | null>(null);
  const statusRef = useRef<ConnectionStatus>('idle');
  const authRef = useRef<Auth | null>(null);
  const sessionRef = useRef<Session | null>(null);
  const roomRef = useRef<string>('');
  const generationRef = useRef(0);
  const manualCloseRef = useRef(false);
  /** True once this particular socket has received a sync (reset on every open). */
  const syncedOnSocketRef = useRef(false);
  /** True only when actions can safely be sent to the current socket. */
  const readyRef = useRef(false);
  const createAttemptsRef = useRef(0);
  const errorNonceRef = useRef(0);
  const viewRef = useRef<GameView | null>(null);
  viewRef.current = view;

  const updateStatus = useCallback((next: ConnectionStatus) => {
    statusRef.current = next;
    setStatus(next);
  }, []);

  const closeSocketOnly = useCallback(() => {
    generationRef.current += 1;
    manualCloseRef.current = true;
    const socket = socketRef.current;
    socketRef.current = null;
    if (socket) {
      try {
        socket.close();
      } catch {
        // Already closed.
      }
    }
  }, []);

  const sendAuth = useCallback(() => {
    const socket = socketRef.current;
    if (!socket || socket.readyState !== WebSocket.OPEN) return;
    const session = sessionRef.current;
    let message: ClientMessage | null = null;
    if (session) {
      message = { type: 'resume', playerId: session.playerId, secret: session.secret };
    } else {
      const auth = authRef.current;
      if (auth?.type === 'create') message = { type: 'create', name: auth.name, avatar: auth.avatar };
      else if (auth?.type === 'join') message = { type: 'join', name: auth.name, avatar: auth.avatar };
    }
    if (message) socket.send(JSON.stringify(message));
  }, []);

  const socketRefHolder = useRef<{ start: (roomCode: string) => void }>({ start: () => undefined });

  const handleServerMessage = useCallback(
    (raw: string) => {
      let message: ServerMessage;
      try {
        message = JSON.parse(raw) as ServerMessage;
      } catch {
        return;
      }

      if (message.type === 'session') {
        sessionRef.current = message.session;
        callbacksRef.current.onSession(message.session);
        return;
      }

      if (message.type === 'sync') {
        syncedOnSocketRef.current = true;
        readyRef.current = true;
        viewRef.current = message.state;
        setView(message.state);
        setClockOffset(message.state.serverNow - Date.now());
        updateStatus('online');
        return;
      }

      if (message.type === 'error') {
        const { error: payload } = message;
        const auth = authRef.current;

        // A fresh room code collided with an active room: quietly try another.
        if (
          payload.code === 'ROOM_TAKEN' &&
          auth?.type === 'create' &&
          !sessionRef.current &&
          createAttemptsRef.current < MAX_CREATE_ATTEMPTS
        ) {
          createAttemptsRef.current += 1;
          const nextCode = generateRoomCode();
          roomRef.current = nextCode;
          closeSocketOnly();
          updateStatus('connecting');
          socketRefHolder.current.start(nextCode);
          return;
        }

        errorNonceRef.current += 1;
        setError({ payload, nonce: errorNonceRef.current });

        // Failures before this socket has synced are seat problems: stop
        // retrying and let the app put the player back on the join/name screen.
        if (!syncedOnSocketRef.current) {
          readyRef.current = false;
          const kind: AuthKind = sessionRef.current ? 'resume' : (auth?.type ?? 'join');
          closeSocketOnly();
          updateStatus('idle');
          callbacksRef.current.onAuthFailure(payload, kind);
        }
        return;
      }

      if (message.type === 'removed') {
        const text = message.message || 'You were removed from the room.';
        closeSocketOnly();
        updateStatus('idle');
        callbacksRef.current.onTerminated('removed', text);
        return;
      }

      if (message.type === 'replaced') {
        closeSocketOnly();
        updateStatus('idle');
        callbacksRef.current.onTerminated('replaced');
      }
    },
    [closeSocketOnly, updateStatus],
  );

  const startSocket = useCallback(
    (roomCode: string) => {
      generationRef.current += 1;
      const generation = generationRef.current;
      manualCloseRef.current = false;
      syncedOnSocketRef.current = false;
      readyRef.current = false;
      const socket = new PartySocket({
        host: PARTY_HOST,
        room: roomCode,
        minReconnectionDelay: 500,
        maxReconnectionDelay: 4000,
        connectionTimeout: 10_000,
      });
      socketRef.current = socket;

      socket.addEventListener('open', () => {
        if (generation !== generationRef.current) return;
        syncedOnSocketRef.current = false;
        readyRef.current = false;
        updateStatus('online');
        sendAuth();
      });
      socket.addEventListener('message', (event) => {
        if (generation !== generationRef.current) return;
        if (typeof event.data === 'string') handleServerMessage(event.data);
      });
      socket.addEventListener('close', () => {
        if (generation !== generationRef.current) return;
        if (manualCloseRef.current) return;
        // PartySocket reconnects automatically; the open handler re-sends resume/create.
        updateStatus('reconnecting');
      });
    },
    [handleServerMessage, sendAuth, updateStatus],
  );

  socketRefHolder.current.start = startSocket;

  const connect = useCallback(
    (roomCode: string, auth: Auth, existingSession: Session | null = null) => {
      const code = roomCode.toUpperCase();

      if (!isPartyConfigured()) {
        errorNonceRef.current += 1;
        const payload: ErrorPayload = {
          code: 'SERVER_NOT_CONFIGURED',
          message: 'The game server address is missing. Set VITE_PARTY_HOST and rebuild.',
        };
        setError({ payload, nonce: errorNonceRef.current });
        callbacksRef.current.onAuthFailure(payload, auth.type);
        return;
      }

      // React StrictMode can fire mount effects twice; don't restart an identical attempt.
      if (
        socketRef.current &&
        statusRef.current !== 'idle' &&
        roomRef.current === code &&
        authRef.current?.type === auth.type
      ) {
        return;
      }

      closeSocketOnly();
      setView(null);
      setError(null);
      setClockOffset(0);
      createAttemptsRef.current = 0;
      authRef.current = auth;
      sessionRef.current = existingSession;
      roomRef.current = code;
      updateStatus('connecting');
      startSocket(code);
    },
    [closeSocketOnly, startSocket, updateStatus],
  );

  const send = useCallback((message: ClientMessage) => {
    const socket = socketRef.current;
    if (!readyRef.current || !socket || socket.readyState !== WebSocket.OPEN) return;
    socket.send(JSON.stringify(message));
  }, []);

  const disconnect = useCallback(() => {
    closeSocketOnly();
    updateStatus('idle');
    authRef.current = null;
    sessionRef.current = null;
    roomRef.current = '';
    syncedOnSocketRef.current = false;
    readyRef.current = false;
    setView(null);
    setError(null);
    setClockOffset(0);
  }, [closeSocketOnly, updateStatus]);

  const clearError = useCallback(() => setError(null), []);

  useEffect(() => {
    return () => {
      generationRef.current += 1;
      manualCloseRef.current = true;
      try {
        socketRef.current?.close();
      } catch {
        // Ignore.
      }
      socketRef.current = null;
    };
  }, []);

  return { view, status, error, clockOffset, connect, send, disconnect, clearError };
}
