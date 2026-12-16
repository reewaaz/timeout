import { useCallback, useEffect, useRef, useState } from 'react';
import type { ClientMessage, GameView, ServerMessage, Session } from '../../shared/types';
import { createRoom, isExpired, resumeRoom, type ServerState } from '../../party/game';
import type {
  Auth,
  AuthKind,
  ConnectionCallbacks,
  ConnectionError,
  ConnectionStatus,
  GuestAuth,
  PartyConnection,
} from './connectionTypes';
import { HostEngine } from '../lib/hostEngine';
import { deleteHostSnapshot, loadHostSnapshot, type HostSnapshot } from '../lib/hostStorage';
import { MqttBus, newId, type DownEnvelope, type UpEnvelope } from '../lib/mqttBus';

const HELLO_INTERVAL_MS = 2500;
const HOST_SILENCE_MS = 8000;
const CONNECT_GRACE_MS = 8000;

/**
 * Platform-free transport. The host's tab runs the authoritative game engine
 * (HostEngine) and guests exchange joins and redacted views through public
 * MQTT-over-WebSocket brokers. No backend has to be deployed.
 *
 * Host identities are recovered from a localStorage checkpoint in hostStorage;
 * guests recover from their seat token exactly like in worker mode.
 */
export function useMqttConnection(callbacks: ConnectionCallbacks): PartyConnection {
  const callbacksRef = useRef(callbacks);
  callbacksRef.current = callbacks;

  const [view, setView] = useState<GameView | null>(null);
  const [status, setStatus] = useState<ConnectionStatus>('idle');
  const [error, setError] = useState<ConnectionError | null>(null);
  const [clockOffset, setClockOffset] = useState(0);

  const statusRef = useRef<ConnectionStatus>('idle');
  const errorNonceRef = useRef(0);

  /* resources of the active connection */
  const hostEngineRef = useRef<HostEngine | null>(null);
  const busRef = useRef<MqttBus<DownEnvelope, UpEnvelope> | null>(null);
  const heartbeatRef = useRef<number | null>(null);
  const watchdogRef = useRef<number | null>(null);
  const connectTimerRef = useRef<number | null>(null);

  /* identity / protocol state */
  const roleRef = useRef<'host' | 'guest' | null>(null);
  const clientIdRef = useRef<string | null>(null);
  const guestAuthRef = useRef<GuestAuth | null>(null);
  const sessionRef = useRef<Session | null>(null);
  const roomRef = useRef<string>('');
  const authKindRef = useRef<AuthKind | null>(null);
  const generationRef = useRef(0);
  const syncedRef = useRef(false);
  const readyRef = useRef(false);
  const lastHostMessageRef = useRef(0);

  /* ------------------------------ primitives ----------------------------- */

  function updateStatus(next: ConnectionStatus): void {
    statusRef.current = next;
    setStatus(next);
  }

  function updateView(next: GameView | null): void {
    setView(next);
  }

  function pushError(payload: ConnectionError['payload']): void {
    errorNonceRef.current += 1;
    setError({ payload, nonce: errorNonceRef.current });
  }

  function clearConnectTimer(): void {
    if (connectTimerRef.current !== null) {
      window.clearTimeout(connectTimerRef.current);
      connectTimerRef.current = null;
    }
  }

  function armConnectTimer(generation: number): void {
    clearConnectTimer();
    connectTimerRef.current = window.setTimeout(() => {
      if (generation === generationRef.current && statusRef.current === 'connecting') {
        updateStatus('reconnecting');
      }
    }, CONNECT_GRACE_MS);
  }

  /** Stop timers, transport and host engine without touching React view state. */
  function teardown(): void {
    generationRef.current += 1;
    if (heartbeatRef.current !== null) {
      window.clearInterval(heartbeatRef.current);
      heartbeatRef.current = null;
    }
    if (watchdogRef.current !== null) {
      window.clearInterval(watchdogRef.current);
      watchdogRef.current = null;
    }
    clearConnectTimer();

    const engine = hostEngineRef.current;
    hostEngineRef.current = null;
    if (engine) {
      try {
        engine.stop();
      } catch {
        // Best effort on teardown.
      }
    }
    const bus = busRef.current;
    busRef.current = null;
    if (bus) {
      try {
        bus.end();
      } catch {
        // Best effort on teardown.
      }
    }

    roleRef.current = null;
    clientIdRef.current = null;
    guestAuthRef.current = null;
    sessionRef.current = null;
    roomRef.current = '';
    authKindRef.current = null;
    syncedRef.current = false;
    readyRef.current = false;
    lastHostMessageRef.current = 0;
  }

  /* --------------------------------- host -------------------------------- */

  function startHost(hostPlayerId: string, hostSecret: string, state: ServerState, generation: number): void {
    roleRef.current = 'host';
    sessionRef.current = { code: state.code, playerId: hostPlayerId, secret: hostSecret };
    syncedRef.current = true;
    readyRef.current = true;
    lastHostMessageRef.current = Date.now();

    const engine = new HostEngine(state, hostPlayerId, hostSecret, {
      onView: (nextView) => {
        if (generation !== generationRef.current) return;
        updateView(nextView);
        setClockOffset(0);
      },
      onError: (payload) => {
        if (generation !== generationRef.current) return;
        pushError(payload);
      },
      onStatus: (online) => {
        if (generation !== generationRef.current) return;
        clearConnectTimer();
        if (online) updateStatus('online');
        else if (statusRef.current !== 'idle') updateStatus('reconnecting');
      },
    });
    hostEngineRef.current = engine;
    armConnectTimer(generation);
    engine.start();
    callbacksRef.current.onSession(sessionRef.current);
  }

  function startHostNew(code: string, auth: Extract<Auth, { type: 'create' }>, generation: number): void {
    const created = createRoom(code, { name: auth.name, avatar: auth.avatar }, Date.now());
    if (!created.ok) {
      updateStatus('idle');
      callbacksRef.current.onAuthFailure({ code: created.code, message: created.message }, 'create');
      return;
    }
    startHost(created.playerId, created.secret, created.state, generation);
  }

  function startHostResume(snapshot: HostSnapshot, generation: number): boolean {
    const now = Date.now();
    if (isExpired(snapshot.state, now)) {
      deleteHostSnapshot(snapshot.state.code);
      return false;
    }
    const resumed = resumeRoom(snapshot.state, snapshot.hostPlayerId, snapshot.hostSecret, now);
    if (!resumed.ok) {
      deleteHostSnapshot(snapshot.state.code);
      return false;
    }
    startHost(snapshot.hostPlayerId, snapshot.hostSecret, snapshot.state, generation);
    return true;
  }

  /* -------------------------------- guest -------------------------------- */

  function sendHello(generation: number): void {
    if (generation !== generationRef.current) return;
    const bus = busRef.current;
    const clientId = clientIdRef.current;
    if (!bus || !clientId) return;
    const session = sessionRef.current;
    let auth: GuestAuth | null = null;
    if (session) auth = { type: 'resume', playerId: session.playerId, secret: session.secret };
    else if (guestAuthRef.current) auth = guestAuthRef.current;
    if (!auth) return;
    const envelope: UpEnvelope = { id: newId(10), clientId, kind: 'hello', auth };
    bus.publish(envelope);
  }

  function startGuest(
    code: string,
    auth: GuestAuth,
    existingSession: Session | null,
    generation: number,
  ): void {
    roleRef.current = 'guest';
    clientIdRef.current = newId(14);
    guestAuthRef.current = auth;
    sessionRef.current = existingSession;
    syncedRef.current = false;
    readyRef.current = false;
    lastHostMessageRef.current = 0;

    const bus = new MqttBus<DownEnvelope, UpEnvelope>({
      role: 'guest',
      code,
      onEnvelope: (envelope) => {
        if (generation === generationRef.current) handleDown(envelope, generation);
      },
      onConnectivity: (online) => {
        if (generation !== generationRef.current) return;
        if (online) sendHello(generation);
        else if (statusRef.current === 'online') updateStatus('reconnecting');
      },
    });
    busRef.current = bus;
    armConnectTimer(generation);
    bus.start();

    heartbeatRef.current = window.setInterval(() => sendHello(generation), HELLO_INTERVAL_MS);
    sendHello(generation);

    watchdogRef.current = window.setInterval(() => {
      if (generation !== generationRef.current) return;
      if (statusRef.current === 'online' && Date.now() - lastHostMessageRef.current > HOST_SILENCE_MS) {
        updateStatus('reconnecting');
      }
    }, 1000);
  }

  function handleDown(raw: unknown, generation: number): void {
    if (generation !== generationRef.current || !raw || typeof raw !== 'object') return;
    const envelope = raw as Partial<DownEnvelope>;
    if (typeof envelope.target !== 'string' || typeof envelope.id !== 'string') return;
    const myClientId = clientIdRef.current;
    if (!myClientId || (envelope.target !== myClientId && envelope.target !== '*')) return;
    const message = envelope.message as ServerMessage | undefined;
    if (!message || typeof message !== 'object' || typeof (message as { type?: unknown }).type !== 'string') return;

    // Any message addressed to us proves the host's room engine is alive.
    lastHostMessageRef.current = Date.now();

    switch (message.type) {
      case 'session': {
        if (!message.session || typeof message.session.playerId !== 'string' || typeof message.session.secret !== 'string') return;
        const prev = sessionRef.current;
        sessionRef.current = message.session;
        if (
          !prev ||
          prev.code !== message.session.code ||
          prev.playerId !== message.session.playerId ||
          prev.secret !== message.session.secret
        ) {
          callbacksRef.current.onSession(message.session);
        }
        return;
      }
      case 'sync': {
        syncedRef.current = true;
        readyRef.current = true;
        clearConnectTimer();
        updateView(message.state);
        setClockOffset(message.state.serverNow - Date.now());
        updateStatus('online');
        return;
      }
      case 'error': {
        const payload = message.error;
        if (!syncedRef.current) {
          const kind: AuthKind = sessionRef.current ? 'resume' : (guestAuthRef.current?.type ?? 'join');
          teardown();
          updateStatus('idle');
          callbacksRef.current.onAuthFailure(payload, kind);
          return;
        }
        if (payload.code === 'INVALID_SESSION' || payload.code === 'ROOM_NOT_FOUND' || payload.code === 'SESSION_EXPIRED') {
          const text = payload.message;
          teardown();
          updateStatus('idle');
          callbacksRef.current.onTerminated('removed', text);
          return;
        }
        pushError(payload);
        return;
      }
      case 'removed': {
        const text = message.message || 'You were removed from the room.';
        teardown();
        updateStatus('idle');
        callbacksRef.current.onTerminated('removed', text);
        return;
      }
      case 'replaced': {
        teardown();
        updateStatus('idle');
        callbacksRef.current.onTerminated('replaced');
        return;
      }
      default:
        return;
    }
  }

  /* ------------------------------- public api ---------------------------- */

  function connect(roomCode: string, auth: Auth, existingSession: Session | null = null): void {
    const code = roomCode.toUpperCase();

    // React StrictMode can fire mount effects twice; don't restart an identical attempt.
    if (
      (hostEngineRef.current || busRef.current) &&
      statusRef.current !== 'idle' &&
      roomRef.current === code &&
      authKindRef.current === auth.type
    ) {
      return;
    }

    teardown();
    updateView(null);
    setError(null);
    setClockOffset(0);

    generationRef.current += 1;
    const generation = generationRef.current;
    roomRef.current = code;
    authKindRef.current = auth.type;
    updateStatus('connecting');

    if (auth.type === 'create') {
      startHostNew(code, auth, generation);
      return;
    }
    if (auth.type === 'resume') {
      const snapshot = loadHostSnapshot(code, auth.playerId, auth.secret);
      if (snapshot && startHostResume(snapshot, generation)) return;
      startGuest(code, auth, existingSession, generation);
      return;
    }
    startGuest(code, auth, null, generation);
  }

  function send(message: ClientMessage): void {
    if (roleRef.current === 'host') {
      hostEngineRef.current?.handleLocalAction(message);
      return;
    }
    if (roleRef.current === 'guest') {
      const bus = busRef.current;
      const clientId = clientIdRef.current;
      if (!bus || !clientId || !readyRef.current) return;
      const envelope: UpEnvelope = { id: newId(10), clientId, kind: 'action', action: message };
      bus.publish(envelope);
    }
  }

  function disconnect(): void {
    teardown();
    updateStatus('idle');
    updateView(null);
    setError(null);
    setClockOffset(0);
  }

  function clearError(): void {
    setError(null);
  }

  const implRef = useRef({ connect, send, disconnect, clearError, teardown });
  implRef.current = { connect, send, disconnect, clearError, teardown };

  const stableConnect = useCallback((roomCode: string, auth: Auth, existingSession: Session | null = null) => {
    implRef.current.connect(roomCode, auth, existingSession);
  }, []);
  const stableSend = useCallback((message: ClientMessage) => implRef.current.send(message), []);
  const stableDisconnect = useCallback(() => implRef.current.disconnect(), []);
  const stableClearError = useCallback(() => implRef.current.clearError(), []);

  useEffect(() => {
    return () => implRef.current.teardown();
  }, []);

  return {
    view,
    status,
    error,
    clockOffset,
    connect: stableConnect,
    send: stableSend,
    disconnect: stableDisconnect,
    clearError: stableClearError,
  };
}
