import { routePartykitRequest, Server } from 'partyserver';
import type { Connection, WSMessage } from 'partyserver';
import { PROMPTS } from '../content';
import { isTimedPhase } from '../shared/config';
import type { ClientMessage, ErrorPayload, ServerMessage, Session } from '../shared/types';
import {
  advanceIfDue,
  createRoom,
  fail,
  hostAdvance,
  isExpired,
  joinRoom,
  rematch,
  resumeRoom,
  setDisconnected,
  setFormat,
  startGame,
  submitAnswer,
  submitVote,
  type Failure,
  type Result,
  type ServerState,
} from './game';
import { viewFor } from './view';

function isFailure(value: Result | Failure): value is Failure {
  return value.ok === false;
}

function decodeMessage(message: WSMessage): string {
  if (typeof message === 'string') return message;
  const bytes =
    message instanceof ArrayBuffer
      ? new Uint8Array(message)
      : new Uint8Array(message.buffer, message.byteOffset, message.byteLength);
  return new TextDecoder().decode(bytes);
}

/**
 * One Durable Object per room code, running on Cloudflare via PartyServer.
 *
 * The socket protocol is tiny: phones send actions, the server validates them
 * with the pure reducer in game.ts, then each connected phone gets its own
 * redacted view. No phone ever receives the truth before the reveal.
 */
export class MadeUpServer extends Server<Env> {
  // Keep the object resident while sockets are open so the in-memory connection
  // maps and serialized action queue stay warm. Room state is persisted to
  // storage on every change anyway, so a restart is still harmless.
  static options = { hibernate: false };

  private state: ServerState | null = null;
  private loaded = false;
  private queue: Promise<void> = Promise.resolve();
  private readonly connPlayer = new Map<string, string>();
  private readonly playerConn = new Map<string, string>();

  async onStart(): Promise<void> {
    await this.ensureLoaded();
  }

  async onConnect(_connection: Connection): Promise<void> {
    // Connections stay anonymous until they create, join or resume a seat.
  }

  onMessage(sender: Connection, message: WSMessage): Promise<void> {
    const raw = decodeMessage(message);
    return this.enqueue(() => this.handleMessage(raw, sender));
  }

  onClose(connection: Connection): Promise<void> {
    return this.enqueue(() => this.handleClose(connection));
  }

  onRequest(request: Request): Response {
    if (request.method !== 'GET') {
      return new Response('Method not allowed', { status: 405 });
    }
    return new Response(JSON.stringify({ ok: true, service: 'made-up', room: this.name }), {
      headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
    });
  }

  onError(_connection: Connection, error: unknown): void {
    // Seats are cleaned up in onClose; clearing the mapping here would leave a
    // player marked "connected" after their socket dies.
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[made-up] socket error in room ${this.name}:`, message);
  }

  /* ------------------------------ plumbing ------------------------------ */

  private enqueue(task: () => Promise<void>): Promise<void> {
    const run = this.queue.then(task, task);
    this.queue = run.catch((error) => {
      console.error(`[made-up] room ${this.name} handler failed:`, error);
    });
    return this.queue;
  }

  private async ensureLoaded(): Promise<void> {
    if (this.loaded) return;
    const stored = await this.ctx.storage.get<ServerState>('state');
    if (stored && !isExpired(stored, Date.now())) {
      this.state = stored;
    } else {
      this.state = null;
      if (stored) await this.ctx.storage.delete('state');
    }
    this.loaded = true;
  }

  private async persist(): Promise<void> {
    if (this.state) {
      await this.ctx.storage.put('state', this.state);
    } else {
      await this.ctx.storage.delete('state');
    }
  }

  private send(connection: Connection, message: ServerMessage): void {
    try {
      connection.send(JSON.stringify(message));
    } catch {
      // The socket closed between the state change and this send.
    }
  }

  private sendError(connection: Connection, error: ErrorPayload, requestType?: string): void {
    this.send(connection, { type: 'error', error, requestType });
  }

  private bindConnection(connId: string, playerId: string): void {
    const oldConnId = this.playerConn.get(playerId);
    if (oldConnId && oldConnId !== connId) {
      this.connPlayer.delete(oldConnId);
      const old = this.getConnection(oldConnId);
      if (old) {
        this.send(old, { type: 'replaced' });
        try {
          old.close(4001, 'Replaced by a newer connection');
        } catch {
          // Already closed.
        }
      }
    }
    this.connPlayer.set(connId, playerId);
    this.playerConn.set(playerId, connId);
  }

  private broadcastState(now: number = Date.now()): void {
    const state = this.state;
    if (!state) return;
    for (const connection of this.getConnections()) {
      const playerId = this.connPlayer.get(connection.id);
      if (!playerId) continue;
      if (state.players[playerId]) {
        this.send(connection, { type: 'sync', state: viewFor(state, playerId, now) });
      } else {
        this.connPlayer.delete(connection.id);
        if (this.playerConn.get(playerId) === connection.id) this.playerConn.delete(playerId);
        this.send(connection, { type: 'removed', message: 'You were removed from the room between games.' });
      }
    }
  }

  /* ------------------------------- handlers ------------------------------ */

  private async handleMessage(raw: string, sender: Connection): Promise<void> {
    await this.ensureLoaded();
    if (raw.length > 4000) {
      this.sendError(sender, { code: 'MESSAGE_TOO_LARGE', message: 'That message was too large.' });
      return;
    }

    let message: unknown;
    try {
      message = JSON.parse(raw);
    } catch {
      this.sendError(sender, { code: 'BAD_MESSAGE', message: 'Something went wrong. Try again.' });
      return;
    }
    if (!message || typeof message !== 'object' || typeof (message as { type?: unknown }).type !== 'string') {
      this.sendError(sender, { code: 'BAD_MESSAGE', message: 'Something went wrong. Try again.' });
      return;
    }
    const msg = message as ClientMessage;
    const now = Date.now();

    if (msg.type === 'create' || msg.type === 'join' || msg.type === 'resume') {
      await this.handleAuth(sender, msg, now);
      return;
    }

    const state = this.state;
    const playerId = this.connPlayer.get(sender.id);
    if (!state) {
      this.sendError(sender, { code: 'ROOM_NOT_FOUND', message: 'That room does not exist or has ended.' }, msg.type);
      return;
    }
    if (!playerId) {
      this.sendError(sender, { code: 'NOT_AUTHENTICATED', message: 'Rejoin the room to continue.' }, msg.type);
      return;
    }
    if (!state.players[playerId]) {
      this.sendError(sender, { code: 'SESSION_EXPIRED', message: 'This seat is no longer in the room.' }, msg.type);
      return;
    }

    if (msg.type === 'advanceIfDue') {
      if (advanceIfDue(state, now)) {
        await this.persist();
        this.broadcastState(now);
      }
      return;
    }

    // A late tap after the clock ran out should nudge the phase forward and
    // explain why the tap did nothing, rather than silently failing.
    if ((msg.type === 'submitAnswer' || msg.type === 'submitVote') && isTimedPhase(state.phase) && now >= state.deadline) {
      if (advanceIfDue(state, now)) {
        await this.persist();
        this.broadcastState(now);
        this.sendError(sender, { code: 'TIME_UP', message: 'Time is up — the game has moved on.' }, msg.type);
        return;
      }
    }

    let result: Result;
    switch (msg.type) {
      case 'setFormat':
        result = setFormat(state, playerId, msg.format, now);
        break;
      case 'start':
        result = startGame(state, playerId, PROMPTS, now);
        break;
      case 'submitAnswer':
        result = submitAnswer(state, playerId, msg.text, now);
        break;
      case 'submitVote':
        result = submitVote(state, playerId, msg.optionId, now);
        break;
      case 'hostAdvance': {
        const expected =
          typeof msg.roundIndex === 'number' && isTimedPhase(msg.phase)
            ? { roundIndex: msg.roundIndex, phase: msg.phase }
            : undefined;
        result = hostAdvance(state, playerId, now, Math.random, expected);
        break;
      }
      case 'rematch':
        result = rematch(state, playerId, now);
        break;
      default:
        this.sendError(sender, { code: 'UNKNOWN_ACTION', message: 'That action is not supported.' });
        return;
    }

    if (isFailure(result)) {
      this.sendError(sender, { code: result.code, message: result.message }, msg.type);
      return;
    }
    await this.persist();
    this.broadcastState(now);
  }

  private async handleAuth(
    sender: Connection,
    msg: Extract<ClientMessage, { type: 'create' | 'join' | 'resume' }>,
    now: number,
  ): Promise<void> {
    if (this.connPlayer.has(sender.id)) {
      this.sendError(sender, { code: 'ALREADY_SEATED', message: 'You are already in this room.' }, msg.type);
      return;
    }

    if (msg.type === 'create') {
      // An abandoned, expired room with the same code can be safely replaced.
      if (this.state && isExpired(this.state, now)) this.state = null;
      if (this.state) {
        this.sendError(sender, { code: 'ROOM_TAKEN', message: 'That room code is already in use. Trying another…' }, 'create');
        return;
      }
      const result = createRoom(this.name, { name: msg.name, avatar: msg.avatar }, now);
      if (isFailure(result)) {
        this.sendError(sender, { code: result.code, message: result.message }, 'create');
        return;
      }
      this.state = result.state;
      this.bindConnection(sender.id, result.playerId);
      await this.persist();
      const session: Session = { code: result.state.code, playerId: result.playerId, secret: result.secret };
      this.send(sender, { type: 'session', session });
      this.broadcastState(now);
      return;
    }

    if (!this.state) {
      this.sendError(
        sender,
        fail(
          'ROOM_NOT_FOUND',
          msg.type === 'resume'
            ? 'That room has ended or does not exist anymore.'
            : 'We could not find that room. Check the code and try again.',
        ),
        msg.type,
      );
      return;
    }

    if (msg.type === 'join') {
      const result = joinRoom(this.state, { name: msg.name, avatar: msg.avatar }, now);
      if (isFailure(result)) {
        this.sendError(sender, { code: result.code, message: result.message }, 'join');
        return;
      }
      this.bindConnection(sender.id, result.playerId);
      await this.persist();
      const session: Session = { code: this.state.code, playerId: result.playerId, secret: result.secret };
      this.send(sender, { type: 'session', session });
      this.broadcastState(now);
      return;
    }

    const result = resumeRoom(this.state, msg.playerId, msg.secret, now);
    if (isFailure(result)) {
      this.sendError(sender, { code: result.code, message: result.message }, 'resume');
      return;
    }
    this.bindConnection(sender.id, msg.playerId);
    await this.persist();
    const session: Session = { code: this.state.code, playerId: msg.playerId, secret: msg.secret };
    this.send(sender, { type: 'session', session });
    this.broadcastState(now);
  }

  private async handleClose(connection: Connection): Promise<void> {
    const playerId = this.connPlayer.get(connection.id);
    this.connPlayer.delete(connection.id);
    if (!playerId) return;
    if (this.playerConn.get(playerId) === connection.id) this.playerConn.delete(playerId);
    if (!this.state || !this.state.players[playerId]) return;
    if (setDisconnected(this.state, playerId, Date.now())) {
      await this.persist();
      this.broadcastState();
    }
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const response = await routePartykitRequest(request, env);
    if (response) return response;
    return new Response(JSON.stringify({ ok: false, error: 'Not found' }), {
      status: 404,
      headers: { 'content-type': 'application/json' },
    });
  },
} satisfies ExportedHandler<Env>;
