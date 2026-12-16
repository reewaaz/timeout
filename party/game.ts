import {
  AVATARS,
  avatarMeta,
  FORMATS,
  isFormatId,
  isTimedPhase,
  REVEAL_MS,
  ROOM_FINISHED_TTL_MS,
  ROOM_IDLE_TTL_MS,
  VOTE_MS,
  WRITE_MS,
} from '../shared/config';
import {
  MAX_ANSWER_LENGTH,
  MAX_NAME_LENGTH,
  MAX_PLAYERS,
  MIN_PLAYERS,
  type AwardView,
  type FormatId,
  type Phase,
  type PlayerLite,
  type Prompt,
  type RoundKind,
} from '../shared/types';

/* --------------------------------- types ---------------------------------- */

export interface ServerPlayer {
  id: string;
  secret: string;
  name: string;
  avatar: string;
  color: string;
  score: number;
  connected: boolean;
  joinedAt: number;
}

export interface ServerAnswer {
  id: string;
  playerId: string;
  text: string;
  votes: string[];
}

export interface ServerRound {
  index: number;
  promptId: string;
  kind: RoundKind;
  text: string;
  truth: string | null;
  accepted: string[];
  note: string | null;
  sourceUrl: string | null;
  multiplier: number;
  answers: ServerAnswer[];
  sniperIds: string[];
  /** Option ids in shuffled order. 'truth' is the real answer in a bluff round. */
  optionOrder: string[];
  truthVotes: string[];
  skippedVoting: boolean;
  points: Record<string, number> | null;
}

export interface PlayerStats {
  truthVotes: number;
  truthSnipes: number;
  fooledOthers: number;
  witVotes: number;
  timesFooled: number;
}

export interface ServerState {
  code: string;
  rev: number;
  createdAt: number;
  updatedAt: number;
  phase: Phase;
  format: FormatId;
  hostId: string;
  order: string[];
  players: Record<string, ServerPlayer>;
  rounds: ServerRound[];
  currentRound: number;
  phaseStartedAt: number;
  deadline: number;
  stats: Record<string, PlayerStats>;
  gameNumber: number;
}

export interface Failure {
  ok: false;
  code: string;
  message: string;
}

export type Result = { ok: true } | Failure;

export interface Credentials {
  playerId: string;
  secret: string;
}

/* -------------------------------- utilities ------------------------------- */

export function fail(code: string, message: string): Failure {
  return { ok: false, code, message };
}

function zeroStats(): PlayerStats {
  return { truthVotes: 0, truthSnipes: 0, fooledOthers: 0, witVotes: 0, timesFooled: 0 };
}

function randomId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`;
}

function randomSecret(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function shuffle<T>(items: T[], rng: () => number = Math.random): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function cleanName(input: unknown): string {
  if (typeof input !== 'string') return '';
  return input
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function cleanAnswer(input: unknown): string {
  if (typeof input !== 'string') return '';
  return input
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Normalise an answer for duplicate checks and exact-truth matches. */
export function normalizeAnswer(input: string): string {
  return input
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\b(a|an|the)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function codePointLength(value: string): number {
  return Array.from(value).length;
}

function touch(state: ServerState, now: number): void {
  state.rev += 1;
  state.updatedAt = now;
}

function isPlayer(state: ServerState, playerId: string): boolean {
  return Object.prototype.hasOwnProperty.call(state.players, playerId);
}

function currentRound(state: ServerState): ServerRound | null {
  return state.rounds[state.currentRound] ?? null;
}

function cleanValidatedName(input: unknown): { ok: true; name: string } | Failure {
  const name = cleanName(input);
  if (!name) return fail('NAME_REQUIRED', 'Pick a name first.');
  if (codePointLength(name) > MAX_NAME_LENGTH) {
    return fail('NAME_TOO_LONG', `Keep your name to ${MAX_NAME_LENGTH} characters or fewer.`);
  }
  return { ok: true, name };
}

function makePlayer(name: string, avatar: string, now: number): { player: ServerPlayer; stats: PlayerStats } {
  const meta = avatarMeta(avatar);
  const player: ServerPlayer = {
    id: randomId('p'),
    secret: randomSecret(),
    name,
    avatar: meta.emoji,
    color: meta.color,
    score: 0,
    connected: true,
    joinedAt: now,
  };
  return { player, stats: zeroStats() };
}

/* --------------------------------- room life ------------------------------- */

export function createRoom(
  rawCode: string,
  host: { name: unknown; avatar: unknown },
  now: number = Date.now(),
): ({ ok: true; state: ServerState } & Credentials) | Failure {
  const code = String(rawCode ?? '').toUpperCase();
  if (!/^[A-HJ-NP-Z]{5}$/.test(code)) {
    return fail('INVALID_ROOM', 'That room code is not valid.');
  }
  const nameCheck = cleanValidatedName(host.name);
  if (!nameCheck.ok) return nameCheck;
  const { player } = makePlayer(nameCheck.name, String(host.avatar ?? ''), now);
  const state: ServerState = {
    code,
    rev: 1,
    createdAt: now,
    updatedAt: now,
    phase: 'lobby',
    format: 'mixed',
    hostId: player.id,
    order: [player.id],
    players: { [player.id]: player },
    rounds: [],
    currentRound: 0,
    phaseStartedAt: 0,
    deadline: 0,
    stats: { [player.id]: zeroStats() },
    gameNumber: 1,
  };
  return { ok: true, state, playerId: player.id, secret: player.secret };
}

export function joinRoom(
  state: ServerState,
  input: { name: unknown; avatar: unknown },
  now: number = Date.now(),
): ({ ok: true } & Credentials) | Failure {
  if (state.phase !== 'lobby') {
    return fail(
      'IN_PROGRESS',
      state.phase === 'finished' ? 'That game has finished. Ask the host for a rematch.' : 'That game is already underway.',
    );
  }
  if (state.order.length >= MAX_PLAYERS) {
    return fail('ROOM_FULL', `This room is full — ${MAX_PLAYERS} players is the limit.`);
  }
  const nameCheck = cleanValidatedName(input.name);
  if (!nameCheck.ok) return nameCheck;
  const folded = nameCheck.name.toLocaleLowerCase();
  const taken = state.order.some((id) => state.players[id]?.name.toLocaleLowerCase() === folded);
  if (taken) return fail('NAME_TAKEN', 'That name is already at the table. Add an initial?');

  const { player } = makePlayer(nameCheck.name, String(input.avatar ?? ''), now);
  state.players[player.id] = player;
  state.stats[player.id] = zeroStats();
  state.order.push(player.id);
  ensureHost(state);
  touch(state, now);
  return { ok: true, playerId: player.id, secret: player.secret };
}

export function resumeRoom(state: ServerState, playerId: string, secret: string, now: number = Date.now()): Result {
  const player = state.players[playerId];
  if (!player || typeof secret !== 'string' || player.secret !== secret) {
    return fail('INVALID_SESSION', 'That seat has expired. You can join again from the lobby.');
  }
  player.connected = true;
  ensureHost(state);
  touch(state, now);
  return { ok: true };
}

export function setDisconnected(state: ServerState, playerId: string, now: number = Date.now()): boolean {
  const player = state.players[playerId];
  if (!player || !player.connected) return false;
  player.connected = false;
  ensureHost(state);
  touch(state, now);
  return true;
}

/** If the host is offline, hand the controls to the next connected player. */
export function ensureHost(state: ServerState): void {
  const host = state.players[state.hostId];
  if (host?.connected) return;
  const next = state.order.map((id) => state.players[id]).find((p) => p?.connected);
  if (next) {
    state.hostId = next.id;
  } else if (!host) {
    state.hostId = state.order[0] ?? '';
  }
}

export function isExpired(state: ServerState, now: number = Date.now()): boolean {
  const idleFor = now - state.updatedAt;
  if (state.phase === 'finished') return idleFor > ROOM_FINISHED_TTL_MS;
  if (idleFor > ROOM_IDLE_TTL_MS) return true;
  return false;
}

/* -------------------------------- lobby flow ------------------------------ */

function requireHost(state: ServerState, playerId: string): Failure | null {
  if (!isPlayer(state, playerId)) return fail('NOT_AUTHENTICATED', 'Rejoin the room to continue.');
  if (state.hostId !== playerId) return fail('NOT_HOST', 'Only the host can do that.');
  return null;
}

export function setFormat(state: ServerState, playerId: string, format: unknown, now: number = Date.now()): Result {
  if (!isPlayer(state, playerId)) return fail('NOT_AUTHENTICATED', 'Rejoin the room to continue.');
  if (state.phase !== 'lobby') return fail('INVALID_PHASE', 'The format is locked once the game starts.');
  if (state.hostId !== playerId) return fail('NOT_HOST', 'Only the host can pick the format.');
  if (!isFormatId(format)) return fail('INVALID_FORMAT', 'That format does not exist.');
  if (state.format === format) return { ok: true };
  state.format = format;
  touch(state, now);
  return { ok: true };
}

function newStats(): PlayerStats {
  return zeroStats();
}

export function startGame(
  state: ServerState,
  playerId: string,
  bank: Prompt[],
  now: number = Date.now(),
  rng: () => number = Math.random,
): Result {
  const hostError = requireHost(state, playerId);
  if (hostError) return hostError;
  if (state.phase !== 'lobby') return fail('INVALID_PHASE', 'The game has already started.');
  if (state.order.length < MIN_PLAYERS) {
    return fail('NOT_ENOUGH_PLAYERS', `You need at least ${MIN_PLAYERS} players to start.`);
  }

  const kinds = FORMATS[state.format].rounds;
  const need: Record<RoundKind, number> = { bluff: 0, wit: 0 };
  for (const kind of kinds) need[kind] += 1;
  const pools: Record<RoundKind, Prompt[]> = {
    bluff: shuffle(
      bank.filter((p) => p.kind === 'bluff' && p.text && p.truth),
      rng,
    ),
    wit: shuffle(
      bank.filter((p) => p.kind === 'wit' && p.text),
      rng,
    ),
  };
  if (pools.bluff.length < need.bluff || pools.wit.length < need.wit) {
    return fail('CONTENT_MISSING', 'That format needs more prompts than are loaded. Try another format.');
  }

  let bluffIndex = 0;
  let witIndex = 0;
  const rounds: ServerRound[] = kinds.map((kind, index) => {
    const prompt = kind === 'bluff' ? pools.bluff[bluffIndex++] : pools.wit[witIndex++];
    return {
      index,
      promptId: prompt.id,
      kind,
      text: prompt.text,
      truth: kind === 'bluff' ? (prompt.truth ?? '') : null,
      accepted: prompt.accepted ?? [],
      note: prompt.note ?? null,
      sourceUrl: prompt.sourceUrl ?? null,
      multiplier: index === kinds.length - 1 ? 2 : 1,
      answers: [],
      sniperIds: [],
      optionOrder: [],
      truthVotes: [],
      skippedVoting: false,
      points: null,
    };
  });

  for (const id of state.order) {
    state.players[id].score = 0;
    state.stats[id] = newStats();
  }
  state.rounds = rounds;
  state.currentRound = 0;
  state.phase = 'writing';
  state.phaseStartedAt = now;
  state.deadline = now + WRITE_MS[rounds[0].kind];
  touch(state, now);
  return { ok: true };
}

export function rematch(state: ServerState, playerId: string, now: number = Date.now()): Result {
  const hostError = requireHost(state, playerId);
  if (hostError) return hostError;
  if (state.phase !== 'finished') return fail('INVALID_PHASE', 'Finish this game before starting a rematch.');

  // Players who dropped out don't linger as ghosts in the next lobby.
  const staying = state.order.filter((id) => state.players[id]?.connected || id === state.hostId);
  for (const id of Object.keys(state.players)) {
    if (!staying.includes(id)) {
      delete state.players[id];
      delete state.stats[id];
    }
  }
  state.order = staying;
  ensureHost(state);
  for (const id of state.order) {
    state.players[id].score = 0;
    state.stats[id] = newStats();
  }
  state.rounds = [];
  state.currentRound = 0;
  state.phase = 'lobby';
  state.phaseStartedAt = 0;
  state.deadline = 0;
  state.gameNumber += 1;
  touch(state, now);
  return { ok: true };
}

/* ------------------------------- round helpers ---------------------------- */

function allPlayersActed(state: ServerState, round: ServerRound): boolean {
  return state.order.every(
    (id) => round.answers.some((a) => a.playerId === id) || round.sniperIds.includes(id),
  );
}

export function eligibleVoterIds(state: ServerState, round: ServerRound): string[] {
  if (round.kind === 'wit') return [...state.order];
  return state.order.filter((id) => !round.sniperIds.includes(id));
}

function hasVoted(round: ServerRound, playerId: string): boolean {
  return round.truthVotes.includes(playerId) || round.answers.some((a) => a.votes.includes(playerId));
}

function allEligibleVoted(state: ServerState, round: ServerRound): boolean {
  const eligible = eligibleVoterIds(state, round);
  return eligible.length > 0 && eligible.every((id) => hasVoted(round, id));
}

/* ------------------------------ writing phase ----------------------------- */

export function submitAnswer(
  state: ServerState,
  playerId: string,
  rawText: unknown,
  now: number = Date.now(),
  rng: () => number = Math.random,
): Result {
  if (!isPlayer(state, playerId)) return fail('NOT_AUTHENTICATED', 'Rejoin the room to continue.');
  if (state.phase !== 'writing') return fail('INVALID_PHASE', 'That round has moved on.');
  const round = currentRound(state);
  if (!round) return fail('INVALID_PHASE', 'There is no active round.');
  if (now >= state.deadline) return fail('TIME_UP', 'Time is up!');

  const alreadyIn = round.answers.some((a) => a.playerId === playerId) || round.sniperIds.includes(playerId);
  if (alreadyIn) return fail('ALREADY_SUBMITTED', "You're already locked in.");

  const text = cleanAnswer(rawText);
  if (!text) return fail('EMPTY_ANSWER', 'Write something first.');
  if (codePointLength(text) > MAX_ANSWER_LENGTH) {
    return fail('TOO_LONG', `Keep it to ${MAX_ANSWER_LENGTH} characters or fewer.`);
  }

  if (round.kind === 'bluff') {
    const accepted = [round.truth ?? '', ...round.accepted].map(normalizeAnswer).filter(Boolean);
    if (accepted.includes(normalizeAnswer(text))) {
      round.sniperIds.push(playerId);
    } else {
      const normalized = normalizeAnswer(text);
      if (round.answers.some((a) => normalizeAnswer(a.text) === normalized)) {
        return fail('DUPLICATE_ANSWER', 'Someone beat you to it — try another.');
      }
      round.answers.push({ id: `l${round.answers.length + 1}`, playerId, text, votes: [] });
    }
  } else {
    const normalized = normalizeAnswer(text);
    if (round.answers.some((a) => normalizeAnswer(a.text) === normalized)) {
      return fail('DUPLICATE_ANSWER', 'Someone beat you to it — try another.');
    }
    round.answers.push({ id: `l${round.answers.length + 1}`, playerId, text, votes: [] });
  }

  if (allPlayersActed(state, round)) advanceFromWriting(state, round, now, rng);
  touch(state, now);
  return { ok: true };
}

function advanceFromWriting(state: ServerState, round: ServerRound, now: number, rng: () => number): void {
  const ids = round.kind === 'bluff' ? ['truth', ...round.answers.map((a) => a.id)] : round.answers.map((a) => a.id);
  round.optionOrder = shuffle(ids, rng);
  const eligible = eligibleVoterIds(state, round);
  if (round.optionOrder.length < 2 || eligible.length === 0) {
    round.skippedVoting = true;
    beginReveal(state, round, now);
    return;
  }
  round.skippedVoting = false;
  state.phase = 'voting';
  state.phaseStartedAt = now;
  state.deadline = now + VOTE_MS;
}

/* ------------------------------- voting phase ----------------------------- */

export function submitVote(
  state: ServerState,
  playerId: string,
  optionId: unknown,
  now: number = Date.now(),
): Result {
  if (!isPlayer(state, playerId)) return fail('NOT_AUTHENTICATED', 'Rejoin the room to continue.');
  if (state.phase !== 'voting') return fail('INVALID_PHASE', 'Voting has closed.');
  const round = currentRound(state);
  if (!round) return fail('INVALID_PHASE', 'There is no active round.');
  if (now >= state.deadline) return fail('TIME_UP', 'Time is up!');

  if (round.kind === 'bluff' && round.sniperIds.includes(playerId)) {
    return fail('NOT_ELIGIBLE', "You already spotted the truth — sit tight, you're sitting this vote out.");
  }
  if (hasVoted(round, playerId)) return fail('ALREADY_VOTED', 'Your vote is already locked in.');
  if (typeof optionId !== 'string' || !round.optionOrder.includes(optionId)) {
    return fail('INVALID_OPTION', "That option isn't on the ballot anymore.");
  }

  if (round.kind === 'bluff' && optionId === 'truth') {
    round.truthVotes.push(playerId);
  } else {
    const lie = round.answers.find((a) => a.id === optionId);
    if (!lie) return fail('INVALID_OPTION', "That option isn't on the ballot anymore.");
    if (lie.playerId === playerId) return fail('OWN_ANSWER', "You can't vote for your own answer.");
    lie.votes.push(playerId);
  }

  if (allEligibleVoted(state, round)) beginReveal(state, round, now);
  touch(state, now);
  return { ok: true };
}

/* ------------------------------- reveal phase ----------------------------- */

function beginReveal(state: ServerState, round: ServerRound, now: number): void {
  const points: Record<string, number> = {};
  for (const id of state.order) points[id] = 0;
  const bump = (id: string, amount: number) => {
    if (points[id] === undefined) return;
    points[id] += amount;
  };
  const mult = round.multiplier;

  if (round.kind === 'bluff') {
    for (const lie of round.answers) {
      const votes = lie.votes.length;
      bump(lie.playerId, votes * mult);
      state.stats[lie.playerId].fooledOthers += votes;
      for (const voterId of lie.votes) {
        if (state.stats[voterId]) state.stats[voterId].timesFooled += 1;
      }
    }
    for (const voterId of round.truthVotes) {
      bump(voterId, 2 * mult);
      if (state.stats[voterId]) state.stats[voterId].truthVotes += 1;
    }
    for (const sniperId of round.sniperIds) {
      bump(sniperId, 2 * mult);
      if (state.stats[sniperId]) state.stats[sniperId].truthSnipes += 1;
    }
  } else if (round.answers.length === 1) {
    // A lone answer wins by walkover.
    const only = round.answers[0];
    bump(only.playerId, 1 * mult);
    state.stats[only.playerId].witVotes += 1;
  } else {
    for (const answer of round.answers) {
      const votes = answer.votes.length;
      bump(answer.playerId, votes * mult);
      state.stats[answer.playerId].witVotes += votes;
    }
  }

  for (const [id, amount] of Object.entries(points)) {
    if (state.players[id]) state.players[id].score += amount;
  }
  round.points = points;
  state.phase = 'reveal';
  state.phaseStartedAt = now;
  state.deadline = now + REVEAL_MS;
}

/* ------------------------------- phase advance ---------------------------- */

function advanceCurrentPhase(state: ServerState, now: number, rng: () => number): void {
  if (state.phase === 'writing') {
    const round = currentRound(state);
    if (round) advanceFromWriting(state, round, now, rng);
    return;
  }
  if (state.phase === 'voting') {
    const round = currentRound(state);
    if (round) beginReveal(state, round, now);
    return;
  }
  if (state.phase === 'reveal') {
    const next = state.currentRound + 1;
    if (next < state.rounds.length) {
      state.currentRound = next;
      state.phase = 'writing';
      state.phaseStartedAt = now;
      state.deadline = now + WRITE_MS[state.rounds[next].kind];
    } else {
      state.phase = 'finished';
      state.phaseStartedAt = now;
      state.deadline = 0;
    }
  }
}

export function hostAdvance(
  state: ServerState,
  playerId: string,
  now: number = Date.now(),
  rng: () => number = Math.random,
  expected?: { roundIndex: number; phase: Phase },
): Result {
  const hostError = requireHost(state, playerId);
  if (hostError) return hostError;
  if (!isTimedPhase(state.phase)) return fail('INVALID_PHASE', 'There is nothing to skip right now.');
  // A host tap that was already in flight when the clock ran out must not
  // spill over and skip the phase that just started.
  if (expected && (state.currentRound !== expected.roundIndex || state.phase !== expected.phase)) {
    return fail('STALE_ACTION', 'The game has already moved on.');
  }
  advanceCurrentPhase(state, now, rng);
  touch(state, now);
  return { ok: true };
}

/** Any player may nudge the server once the clock has run out. */
export function advanceIfDue(state: ServerState, now: number = Date.now(), rng: () => number = Math.random): boolean {
  if (!isTimedPhase(state.phase)) return false;
  if (now < state.deadline) return false;
  advanceCurrentPhase(state, now, rng);
  touch(state, now);
  return true;
}

/* --------------------------------- awards --------------------------------- */

function topWinners(state: ServerState, score: (s: PlayerStats) => number): string[] {
  let best = 0;
  for (const id of state.order) {
    const value = score(state.stats[id] ?? zeroStats());
    if (value > best) best = value;
  }
  if (best <= 0) return [];
  return state.order.filter((id) => score(state.stats[id] ?? zeroStats()) === best);
}

export function computeAwards(state: ServerState): AwardView[] {
  const awards: AwardView[] = [
    {
      id: 'best-liar',
      label: 'Best Liar',
      emoji: '🤥',
      description: 'Fooled the most people with pure fiction.',
      winnerIds: topWinners(state, (s) => s.fooledOthers),
    },
    {
      id: 'class-clown',
      label: 'Class Clown',
      emoji: '😂',
      description: 'Collected the most laughs — or at least votes.',
      winnerIds: topWinners(state, (s) => s.witVotes),
    },
    {
      id: 'sharpest',
      label: 'Sharpest',
      emoji: '🎯',
      description: 'Most often spotted the truth.',
      winnerIds: topWinners(state, (s) => s.truthVotes + s.truthSnipes),
    },
    {
      id: 'most-trusting',
      label: 'Most Trusting',
      emoji: '🙈',
      description: 'Believed the most beautifully crafted nonsense.',
      winnerIds: topWinners(state, (s) => s.timesFooled),
    },
  ];
  return awards.filter((a) => a.winnerIds.length > 0);
}

export function playerLite(state: ServerState, playerId: string): PlayerLite | null {
  const p = state.players[playerId];
  if (!p) return null;
  return { id: p.id, name: p.name, avatar: p.avatar, color: p.color };
}

export { AVATARS };
