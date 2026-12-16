import { PROMPTS } from '../../content';
import { isTimedPhase } from '../../shared/config';
import type { ClientMessage, ErrorPayload, GameView, ServerMessage, Session } from '../../shared/types';
import {
  advanceIfDue,
  hostAdvance,
  joinRoom,
  rematch,
  resumeRoom,
  setDisconnected,
  setFormat,
  startGame,
  submitAnswer,
  submitVote,
  type Result,
  type ServerState,
} from '../../party/game';
import { viewFor } from '../../party/view';
import type { GuestAuth } from '../hooks/connectionTypes';
import { saveHostSnapshot } from './hostStorage';
import { MqttBus, newId, type DownEnvelope, type UpEnvelope } from './mqttBus';

/** A remote seat is marked offline when its hello heartbeat has been silent this long. */
const REMOTE_TIMEOUT_MS = 10_000;

export interface HostEngineCallbacks {
  /** The host's own personalised view changed. */
  onView: (view: GameView) => void;
  /** A local host action was rejected (shown as a toast, like server errors). */
  onError: (error: ErrorPayload, requestType?: string) => void;
  /** At least one broker is connected. */
  onStatus: (online: boolean) => void;
}

/**
 * The room authority for static (no-Worker) deployments.
 *
 * This runs the exact same pure reducer and redacted `viewFor` as the
 * PartyServer Worker, but inside the host's browser tab. Phones exchange
 * messages through public MQTT brokers; the host checks every action, sends
 * each guest only their own view, and checkpoints the room to localStorage so
 * a refresh can pick the room back up.
 */
export class HostEngine {
  private readonly bus: MqttBus<UpEnvelope, DownEnvelope>;
  private readonly clients = new Map<string, { playerId: string; lastSeen: number }>();
  private timer: number | null = null;
  private stopped = false;

  constructor(
    private readonly state: ServerState,
    private readonly hostPlayerId: string,
    private readonly hostSecret: string,
    private readonly callbacks: HostEngineCallbacks,
  ) {
    this.bus = new MqttBus<UpEnvelope, DownEnvelope>({
      role: 'host',
      code: state.code,
      onEnvelope: (envelope) => this.handleUp(envelope),
      onConnectivity: (online) => this.handleConnectivity(online),
    });
  }

  start(): void {
    this.stopped = false;
    this.persist();
    this.callbacks.onView(viewFor(this.state, this.hostPlayerId, Date.now()));
    this.bus.start();
    this.timer = window.setInterval(() => this.tick(), 1000);
  }

  stop(): void {
    if (this.stopped) return;
    this.stopped = true;
    if (this.timer !== null) {
      window.clearInterval(this.timer);
      this.timer = null;
    }
    this.persist();
    this.bus.end();
  }

  /** Actions taken on the host's own phone. */
  handleLocalAction(message: ClientMessage): void {
    if (this.stopped) return;
    this.dispatch(this.hostPlayerId, message, null, Date.now());
  }

  /* ------------------------------ internals ------------------------------ */

  private persist(): void {
    saveHostSnapshot({
      state: this.state,
      hostPlayerId: this.hostPlayerId,
      hostSecret: this.hostSecret,
      savedAt: Date.now(),
    });
  }

  private handleConnectivity(online: boolean): void {
    if (this.stopped) return;
    this.callbacks.onStatus(online);
    if (online) {
      // Guests may have been waiting for the host while the brokers were down.
      this.broadcastToClients(Date.now());
    }
  }

  private sendTo(clientId: string, message: ServerMessage): void {
    this.bus.publish({ id: newId(10), target: clientId, message });
  }

  private sendError(clientId: string, code: string, message: string, requestType?: string): void {
    this.sendTo(clientId, { type: 'error', error: { code, message }, requestType });
  }

  private sendSession(clientId: string, playerId: string): void {
    const player = this.state.players[playerId];
    if (!player) return;
    const session: Session = { code: this.state.code, playerId, secret: player.secret };
    this.sendTo(clientId, { type: 'session', session });
  }

  /** Persist, refresh the host's phone, and push every guest their own redacted view. */
  private commit(now: number): void {
    this.persist();
    this.callbacks.onView(viewFor(this.state, this.hostPlayerId, now));
    this.broadcastToClients(now);
  }

  private broadcastToClients(now: number): void {
    for (const [clientId, info] of Array.from(this.clients.entries())) {
      if (!this.state.players[info.playerId]) {
        this.clients.delete(clientId);
        this.sendTo(clientId, { type: 'removed', message: 'You were removed from the room between games.' });
        continue;
      }
      this.sendTo(clientId, { type: 'sync', state: viewFor(this.state, info.playerId, now) });
    }
  }

  private handleUp(raw: unknown): void {
    if (this.stopped || !raw || typeof raw !== 'object') return;
    const envelope = raw as Partial<UpEnvelope>;
    if (typeof envelope.clientId !== 'string' || envelope.clientId.length === 0 || envelope.clientId.length > 64) return;
    const now = Date.now();

    if (envelope.kind === 'hello') {
      if (!envelope.auth || typeof envelope.auth !== 'object') return;
      this.handleHello(envelope.clientId, envelope.auth as GuestAuth, now);
      return;
    }

    if (envelope.kind === 'action') {
      if (!envelope.action || typeof envelope.action !== 'object') return;
      const requestType = (envelope.action as { type?: unknown }).type;
      const info = this.clients.get(envelope.clientId);
      if (!info) {
        this.sendError(envelope.clientId, 'NOT_AUTHENTICATED', 'Rejoin the room to continue.', typeof requestType === 'string' ? requestType : undefined);
        return;
      }
      info.lastSeen = now;
      if (!this.state.players[info.playerId]) {
        this.clients.delete(envelope.clientId);
        this.sendError(envelope.clientId, 'SESSION_EXPIRED', 'This seat is no longer in the room.', typeof requestType === 'string' ? requestType : undefined);
        return;
      }
      this.dispatch(info.playerId, envelope.action as ClientMessage, envelope.clientId, now);
    }
  }

  private handleHello(clientId: string, auth: GuestAuth, now: number): void {
    const existing = this.clients.get(clientId);
    if (existing) {
      const player = this.state.players[existing.playerId];
      const matches =
        Boolean(player) &&
        (auth.type === 'join' || (auth.type === 'resume' && auth.playerId === existing.playerId && auth.secret === player.secret));
      if (matches && player) {
        existing.lastSeen = now;
        // A heartbeat after the host marked this seat offline brings it back.
        if (!player.connected) {
          const resumed = resumeRoom(this.state, existing.playerId, player.secret, now);
          if (resumed.ok) {
            this.commit(now);
            return;
          }
        }
        this.sendSession(clientId, existing.playerId);
        this.sendTo(clientId, { type: 'sync', state: viewFor(this.state, existing.playerId, now) });
        return;
      }
      this.clients.delete(clientId);
    }

    if (auth.type === 'resume') {
      const result = resumeRoom(this.state, auth.playerId, auth.secret, now);
      if (!result.ok) {
        this.sendError(clientId, result.code, result.message, 'resume');
        return;
      }
      // The same seat from a new client id supersedes the old connection.
      for (const [otherId, info] of Array.from(this.clients.entries())) {
        if (info.playerId === auth.playerId) {
          this.clients.delete(otherId);
          this.sendTo(otherId, { type: 'replaced' });
        }
      }
      this.clients.set(clientId, { playerId: auth.playerId, lastSeen: now });
      this.sendSession(clientId, auth.playerId);
      this.commit(now);
      return;
    }

    if (auth.type === 'join') {
      const result = joinRoom(this.state, { name: auth.name, avatar: auth.avatar }, now);
      if (!result.ok) {
        this.sendError(clientId, result.code, result.message, 'join');
        return;
      }
      this.clients.set(clientId, { playerId: result.playerId, lastSeen: now });
      this.sendSession(clientId, result.playerId);
      this.commit(now);
      return;
    }

    this.sendError(clientId, 'INVALID_AUTH', 'That action is not supported.', 'join');
  }

  private dispatch(playerId: string, message: ClientMessage, fromClientId: string | null, now: number): void {
    const report = (code: string, text: string, requestType?: string) => {
      if (fromClientId) this.sendError(fromClientId, code, text, requestType);
      else this.callbacks.onError({ code, message: text }, requestType);
    };

    if (message.type === 'create' || message.type === 'join' || message.type === 'resume') {
      report('UNKNOWN_ACTION', 'That action is not supported.', message.type);
      return;
    }

    if (message.type === 'advanceIfDue') {
      if (advanceIfDue(this.state, now)) this.commit(now);
      return;
    }

    // A late tap should explain itself and nudge the phase forward rather than
    // silently doing nothing (same behaviour as the Worker server).
    if ((message.type === 'submitAnswer' || message.type === 'submitVote') && isTimedPhase(this.state.phase) && now >= this.state.deadline) {
      if (advanceIfDue(this.state, now)) {
        this.commit(now);
        report('TIME_UP', 'Time is up — the game has moved on.', message.type);
        return;
      }
    }

    let result: Result;
    switch (message.type) {
      case 'setFormat':
        result = setFormat(this.state, playerId, message.format, now);
        break;
      case 'start':
        result = startGame(this.state, playerId, PROMPTS, now);
        break;
      case 'submitAnswer':
        result = submitAnswer(this.state, playerId, message.text, now);
        break;
      case 'submitVote':
        result = submitVote(this.state, playerId, message.optionId, now);
        break;
      case 'hostAdvance': {
        const expected =
          typeof message.roundIndex === 'number' && isTimedPhase(message.phase)
            ? { roundIndex: message.roundIndex, phase: message.phase }
            : undefined;
        result = hostAdvance(this.state, playerId, now, Math.random, expected);
        break;
      }
      case 'rematch':
        result = rematch(this.state, playerId, now);
        break;
      default:
        report('UNKNOWN_ACTION', 'That action is not supported.');
        return;
    }

    if (!result.ok) {
      report(result.code, result.message, message.type);
      return;
    }
    this.commit(now);
  }

  /** One-second heartbeat: advance due phases and mark silent remote seats offline. */
  private tick(): void {
    if (this.stopped) return;
    const now = Date.now();
    let changed = false;

    let guard = 0;
    while (isTimedPhase(this.state.phase) && now >= this.state.deadline && guard < 20) {
      if (!advanceIfDue(this.state, now)) break;
      changed = true;
      guard += 1;
    }

    const activeByPlayer = new Map<string, number>();
    for (const info of this.clients.values()) {
      if (!this.state.players[info.playerId]) continue;
      activeByPlayer.set(info.playerId, Math.max(activeByPlayer.get(info.playerId) ?? 0, info.lastSeen));
    }
    for (const info of this.clients.values()) {
      const player = this.state.players[info.playerId];
      if (!player || !player.connected) continue;
      const latest = activeByPlayer.get(info.playerId) ?? info.lastSeen;
      if (now - latest > REMOTE_TIMEOUT_MS && setDisconnected(this.state, info.playerId, now)) {
        changed = true;
      }
    }

    if (changed) this.commit(now);
  }
}
