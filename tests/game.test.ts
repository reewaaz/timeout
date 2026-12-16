import { describe, expect, it } from 'vitest';
import { PROMPTS } from '../content';
import { AVATARS, FORMATS, REVEAL_MS, VOTE_MS, WRITE_MS } from '../shared/config';
import {
  advanceIfDue,
  cleanAnswer,
  cleanName,
  computeAwards,
  createRoom,
  hostAdvance,
  isExpired,
  joinRoom,
  normalizeAnswer,
  rematch,
  resumeRoom,
  setDisconnected,
  setFormat,
  startGame,
  submitAnswer,
  submitVote,
  type ServerState,
} from '../party/game';

import { viewFor } from '../party/view';
import type { FormatId, Prompt } from '../shared/types';

const T0 = 1_700_000_000_000;
const rng = () => 0.5;
const avatar = (i: number) => AVATARS[i % AVATARS.length].emoji;

function bluffBank(count = 8): Prompt[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `b${i}`,
    kind: 'bluff' as const,
    text: `Bluff question ${i}: ___`,
    truth: `Truth ${i}`,
    accepted: [`accepted ${i}`],
    note: `Note ${i}`,
    sourceUrl: `https://example.com/${i}`,
  }));
}

function witBank(count = 8): Prompt[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `w${i}`,
    kind: 'wit' as const,
    text: `Wit question ${i}: ___`,
  }));
}

const BANK: Prompt[] = [...bluffBank(), ...witBank()];

interface Room {
  state: ServerState;
  ids: string[];
  secrets: string[];
}

function makeRoom(players = 3, format: FormatId | null = 'bluff', now = T0): Room {
  const created = createRoom('ABCDE', { name: 'Host', avatar: avatar(0) }, now);
  if (!created.ok) throw new Error(created.message);
  const state = created.state;
  const ids = [created.playerId];
  const secrets = [created.secret];
  for (let i = 1; i < players; i += 1) {
    const joined = joinRoom(state, { name: `Player ${i + 1}`, avatar: avatar(i) }, now + i);
    if (!joined.ok) throw new Error(joined.message);
    ids.push(joined.playerId);
    secrets.push(joined.secret);
  }
  if (format) {
    const formatted = setFormat(state, ids[0], format, now);
    if (!formatted.ok) throw new Error(formatted.message);
    const started = startGame(state, ids[0], BANK, now, rng);
    if (!started.ok) throw new Error(started.message);
  }
  return { state, ids, secrets };
}

function current(state: ServerState) {
  return state.rounds[state.currentRound];
}

function idOfOptionText(state: ServerState, text: string): string {
  const round = current(state);
  const view = viewFor(state, state.order[0]);
  const option = view.round?.voteOptions?.find((o) => o.text === text);
  if (!option) throw new Error(`No vote option with text "${text}" in round ${round.index}`);
  return option.id;
}

function submitLies(state: ServerState, ids: string[], now: number, texts?: string[]) {
  ids.forEach((id, i) => {
    const res = submitAnswer(state, id, texts?.[i] ?? `lie ${state.currentRound}-${i}`, now);
    expect(res.ok).toBe(true);
  });
}

describe('normalisation and input hygiene', () => {
  it('normalises case, punctuation, accents and leading articles', () => {
    expect(normalizeAnswer('  The  Flying-Saucer! ')).toBe('flying saucer');
    expect(normalizeAnswer('Türkiye')).toBe('turkiye');
    expect(normalizeAnswer('forced labour')).toBe('forced labour');
    expect(normalizeAnswer('A pie & a pint')).toBe('pie and pint');
  });

  it('cleans names and answers', () => {
    expect(cleanName('  Ada   Lovelace \n ')).toBe('Ada Lovelace');
    expect(cleanAnswer('  a   joke ')).toBe('a joke');
    expect(cleanName(null)).toBe('');
  });
});

describe('room lifecycle', () => {
  it('creates a room, enforces limits, and rejects bad codes', () => {
    expect(createRoom('abc', { name: 'Host', avatar: avatar(0) }, T0).ok).toBe(false);
    expect(createRoom('ABCDI', { name: 'Host', avatar: avatar(0) }, T0).ok).toBe(false);
    const created = createRoom('ABCDE', { name: 'Host', avatar: avatar(0) }, T0);
    if (!created.ok) throw new Error('room failed');
    expect(created.state.hostId).toBe(created.playerId);
    expect(created.state.phase).toBe('lobby');
    expect(created.state.format).toBe('mixed');
    const state = created.state;
    expect(joinRoom(state, { name: '  ', avatar: avatar(1) }, T0 + 1)).toMatchObject({ ok: false, code: 'NAME_REQUIRED' });
    expect(joinRoom(state, { name: 'x'.repeat(17), avatar: avatar(1) }, T0 + 1)).toMatchObject({ ok: false, code: 'NAME_TOO_LONG' });
    expect(joinRoom(state, { name: 'host', avatar: avatar(1) }, T0 + 1)).toMatchObject({ ok: false, code: 'NAME_TAKEN' });
    for (let i = 1; i < 8; i += 1) {
      expect(joinRoom(state, { name: `P${i}`, avatar: avatar(i) }, T0 + i).ok).toBe(true);
    }
    expect(joinRoom(state, { name: 'P8', avatar: avatar(8) }, T0 + 20)).toMatchObject({ ok: false, code: 'ROOM_FULL' });
  });

  it('only the host sets the format and starts; needs three players; late joins fail', () => {
    const room = makeRoom(2, null);
    const { state, ids } = room;
    expect(setFormat(state, ids[1], 'wit', T0 + 10)).toMatchObject({ ok: false, code: 'NOT_HOST' });
    expect(setFormat(state, ids[0], 'nope' as FormatId, T0 + 10)).toMatchObject({ ok: false, code: 'INVALID_FORMAT' });
    expect(startGame(state, ids[1], BANK, T0 + 10, rng)).toMatchObject({ ok: false, code: 'NOT_HOST' });
    expect(startGame(state, ids[0], BANK, T0 + 10, rng)).toMatchObject({ ok: false, code: 'NOT_ENOUGH_PLAYERS' });
    expect(joinRoom(state, { name: 'Player 3', avatar: avatar(2) }, T0 + 11).ok).toBe(true);
    expect(setFormat(state, ids[0], 'mixed', T0 + 12).ok).toBe(true);
    expect(startGame(state, ids[0], BANK, T0 + 12, rng).ok).toBe(true);
    expect(state.phase).toBe('writing');
    expect(state.rounds.map((r) => r.kind)).toEqual(['bluff', 'wit', 'bluff', 'wit', 'bluff']);
    expect(state.rounds[4].multiplier).toBe(2);
    expect(state.rounds[0].multiplier).toBe(1);
    expect(joinRoom(state, { name: 'Late', avatar: avatar(3) }, T0 + 20)).toMatchObject({ ok: false, code: 'IN_PROGRESS' });
    expect(setFormat(state, ids[0], 'wit', T0 + 20)).toMatchObject({ ok: false, code: 'INVALID_PHASE' });
  });

  it('fails cleanly when the prompt bank is too small for a format', () => {
    const room = makeRoom(3, null);
    const tiny = bluffBank(2);
    expect(startGame(room.state, room.ids[0], tiny, T0 + 20, rng)).toMatchObject({ ok: false, code: 'CONTENT_MISSING' });
    expect(room.state.phase).toBe('lobby');
  });

  it('recovers seats with the right secret and rejects the wrong one', () => {
    const room = makeRoom(3, null);
    expect(resumeRoom(room.state, room.ids[1], 'nope', T0 + 5)).toMatchObject({ ok: false, code: 'INVALID_SESSION' });
    expect(resumeRoom(room.state, 'missing', room.secrets[1], T0 + 5)).toMatchObject({ ok: false, code: 'INVALID_SESSION' });
    expect(resumeRoom(room.state, room.ids[1], room.secrets[1], T0 + 5).ok).toBe(true);
    expect(room.state.players[room.ids[1]].connected).toBe(true);
  });

  it('hands host controls over when the host drops, and keeps them when they return', () => {
    const room = makeRoom(3, null);
    expect(setDisconnected(room.state, room.ids[0], T0 + 5)).toBe(true);
    expect(room.state.hostId).toBe(room.ids[1]);
    expect(setFormat(room.state, room.ids[1], 'wit', T0 + 6).ok).toBe(true);
    expect(setFormat(room.state, room.ids[0], 'bluff', T0 + 7)).toMatchObject({ ok: false, code: 'NOT_HOST' });
    expect(hostAdvance(room.state, room.ids[0], T0 + 8)).toMatchObject({ ok: false, code: 'NOT_HOST' });
    expect(resumeRoom(room.state, room.ids[0], room.secrets[0], T0 + 10).ok).toBe(true);
    expect(room.state.hostId).toBe(room.ids[1]);
    expect(setDisconnected(room.state, room.ids[1], T0 + 11)).toBe(true);
    expect(room.state.hostId).toBe(room.ids[0]);
  });

  it('expires finished rooms sooner than lively ones', () => {
    const room = makeRoom(3, null);
    expect(isExpired(room.state, T0 + 23 * 60 * 60 * 1000)).toBe(false);
    expect(isExpired(room.state, T0 + 25 * 60 * 60 * 1000)).toBe(true);
    room.state.phase = 'finished';
    room.state.updatedAt = T0;
    expect(isExpired(room.state, T0 + 7 * 60 * 60 * 1000)).toBe(true);
  });
});

describe('True Story rounds', () => {
  it('redacts truth and lies while writing, and rejects duplicates and late entries', () => {
    const now = T0 + 1000;
    const { state, ids } = makeRoom(4, 'bluff', now);
    const round = current(state);
    const truth = round.truth as string;
    expect(state.deadline).toBe(now + WRITE_MS.bluff);

    expect(submitAnswer(state, ids[0], '   ', now + 500)).toMatchObject({ ok: false, code: 'EMPTY_ANSWER' });
    expect(submitAnswer(state, ids[0], 'x'.repeat(81), now + 500)).toMatchObject({ ok: false, code: 'TOO_LONG' });
    expect(submitAnswer(state, ids[0], 'A duck', now + 500).ok).toBe(true);
    expect(submitAnswer(state, ids[0], 'Another duck', now + 500)).toMatchObject({ ok: false, code: 'ALREADY_SUBMITTED' });
    expect(submitAnswer(state, ids[1], 'a duck!', now + 600)).toMatchObject({ ok: false, code: 'DUPLICATE_ANSWER' });
    expect(submitAnswer(state, ids[1], 'A goose', now + 600).ok).toBe(true);
    expect(submitAnswer(state, ids[2], round.accepted[0].toUpperCase(), now + 700).ok).toBe(true);

    // A player who has not submitted sees only the prompt, never the truth or other entries.
    const waitingView = viewFor(state, ids[3], now + 800);
    expect(state.phase).toBe('writing');
    expect(waitingView.round?.yourSubmission).toBeNull();
    expect(waitingView.round?.submittedCount).toBe(3);
    expect(waitingView.round?.playerCount).toBe(4);
    const waitingJson = JSON.stringify(waitingView);
    expect(waitingJson).not.toContain(truth);
    expect(waitingJson).not.toContain('A duck');
    expect(waitingJson).not.toContain('A goose');
    expect(waitingView.round?.revealOptions).toBeNull();
    expect(waitingView.round?.voteOptions).toBeNull();

    // The sniper sees their own truth submission, not as a lie.
    const sniperView = viewFor(state, ids[2], now + 800);
    expect(sniperView.round?.yourSubmission).toEqual({ kind: 'truth', text: truth });

    // Duplicate of the truth is treated as a snipe, not added as a lie (covered by accepted variant above).
    expect(round.answers).toHaveLength(2);
    expect(round.sniperIds).toEqual([ids[2]]);

    // Past the deadline, writes are rejected.
    expect(submitAnswer(state, ids[3], 'Too slow', state.deadline, rng)).toMatchObject({ ok: false, code: 'TIME_UP' });
    // Before the deadline, advanceIfDue is a no-op; force advance works for the host only.
    expect(advanceIfDue(state, state.deadline - 1, rng)).toBe(false);
    expect(hostAdvance(state, ids[1], now + 900, rng)).toMatchObject({ ok: false, code: 'NOT_HOST' });
    expect(hostAdvance(state, ids[0], now + 900, rng).ok).toBe(true);
    expect(state.phase).toBe('voting');
    expect(state.deadline).toBe(now + 900 + VOTE_MS);
    expect(round.optionOrder).toHaveLength(3);
    expect(round.optionOrder).toContain('truth');
  });

  it('shuffles anonymous ballot options, blocks self-votes, scores, and reveals everything', () => {
    let now = T0 + 1000;
    const { state, ids } = makeRoom(4, 'bluff', now);
    const round = current(state);
    submitLies(state, ids.slice(0, 3), now + 500, ['A duck', 'A goose', 'A wobbling jelly']);
    now += 600;
    expect(hostAdvance(state, ids[0], now, rng).ok).toBe(true);
    expect(state.phase).toBe('voting');
    const [p1, p2, p3, p4] = ids;

    const view1 = viewFor(state, p1, now + 10);
    expect(view1.round?.voteOptions).toHaveLength(4);
    expect(view1.round?.voteOptions?.every((o) => Object.keys(o).sort().join(',') === 'id,own,text')).toBe(true);
    expect(view1.round?.voteOptions?.find((o) => o.text === 'A duck')?.own).toBe(true);
    expect(view1.round?.revealOptions).toBeNull();
    expect(view1.round?.truth).toBeNull();
    expect(view1.round?.canVote).toBe(true);
    expect(view1.round?.eligibleCount).toBe(4);
    expect(view1.round?.submittedCount).toBe(3);

    const duckId = idOfOptionText(state, 'A duck');
    const gooseId = idOfOptionText(state, 'A goose');
    const jellyId = idOfOptionText(state, 'A wobbling jelly');
    expect(duckId).not.toBe('truth');

    expect(submitVote(state, p1, duckId, now + 20)).toMatchObject({ ok: false, code: 'OWN_ANSWER' });
    expect(submitVote(state, p1, 'nope', now + 20)).toMatchObject({ ok: false, code: 'INVALID_OPTION' });
    expect(submitVote(state, p1, 'truth', now + 20).ok).toBe(true);
    expect(submitVote(state, p1, 'truth', now + 21)).toMatchObject({ ok: false, code: 'ALREADY_VOTED' });
    expect(submitVote(state, p2, duckId, now + 22).ok).toBe(true);
    // Waiting views hide the running tally; only the voter sees their own choice.
    const midView = viewFor(state, p3, now + 23);
    expect(midView.round?.votedCount).toBe(2);
    expect(midView.round?.yourVoteId).toBeNull();
    expect(JSON.stringify(midView.round?.voteOptions)).not.toContain('votes');
    expect(submitVote(state, p3, 'truth', now + 23).ok).toBe(true);
    expect(submitVote(state, p4, gooseId, now + 24).ok).toBe(true);
    expect(state.phase).toBe('reveal');

    expect(state.players[p1].score).toBe(3); // 2 for truth + 1 for fooling p2
    expect(state.players[p2].score).toBe(1); // 1 for fooling p4
    expect(state.players[p3].score).toBe(2); // 2 for spotting the truth
    expect(state.players[p4].score).toBe(0);
    expect(round.points).toEqual({ [p1]: 3, [p2]: 1, [p3]: 2, [p4]: 0 });
    expect(state.stats[p1]).toMatchObject({ truthVotes: 1, fooledOthers: 1, timesFooled: 0 });
    expect(state.stats[p2]).toMatchObject({ fooledOthers: 1, timesFooled: 1 });
    expect(state.stats[p3]).toMatchObject({ truthVotes: 1, timesFooled: 0 });
    expect(state.stats[p4]).toMatchObject({ timesFooled: 1 });
    expect(round.truthVotes).toEqual([p1, p3]);
    expect(round.answers.find((a) => a.id === duckId)?.votes).toEqual([p2]);
    expect(round.answers.find((a) => a.id === gooseId)?.votes).toEqual([p4]);
    expect(round.answers.find((a) => a.id === jellyId)?.votes).toEqual([]);

    const revealView = viewFor(state, p4, now + 30);
    expect(revealView.phase).toBe('reveal');
    expect(revealView.round?.truth).toBe(round.truth);
    expect(revealView.round?.note).toBe(round.note);
    expect(revealView.round?.voteOptions).toBeNull();
    expect(revealView.round?.canVote).toBe(false);
    expect(revealView.round?.yourVoteId).toBe(gooseId);
    const options = revealView.round?.revealOptions ?? [];
    const truthOption = options.find((o) => o.id === 'truth');
    expect(truthOption).toMatchObject({ isTruth: true, author: null, points: 0 });
    expect(truthOption?.voters.map((v) => v.id)).toEqual([p1, p3]);
    const duckOption = options.find((o) => o.id === duckId);
    expect(duckOption).toMatchObject({ isTruth: false, own: false, points: 1 });
    expect(duckOption?.author?.id).toBe(p1);
    expect(duckOption?.voters.map((v) => v.id)).toEqual([p2]);
    expect(revealView.round?.points).toEqual({ [p1]: 3, [p2]: 1, [p3]: 2, [p4]: 0 });
    expect(revealView.deadline).toBe(now + 24 + REVEAL_MS);

    // The next reveal deadline advances to the next writing phase, keeping scores.
    now = state.deadline;
    expect(advanceIfDue(state, now, rng)).toBe(true);
    expect(state.phase).toBe('writing');
    expect(state.currentRound).toBe(1);
    expect(state.players[p1].score).toBe(3);
    expect(advanceIfDue(state, now, rng)).toBe(false);
  });

  it('lets a truth-sniper sit out the vote and blocks them from voting', () => {
    const now = T0 + 1000;
    const { state, ids } = makeRoom(3, 'bluff', now);
    const round = current(state);
    // p1 snipes, p2 snipes, p3 lies -> eligible voters are only p3 and truth is on the ballot.
    expect(submitAnswer(state, ids[0], (round.truth as string).toUpperCase(), now + 100).ok).toBe(true);
    expect(submitAnswer(state, ids[1], `${(round.accepted[0] as string).toUpperCase()}!`, now + 200).ok).toBe(true);
    expect(submitAnswer(state, ids[2], 'A wobbly lie', now + 300).ok).toBe(true);
    expect(state.phase).toBe('voting');
    expect(state.rounds[0].sniperIds).toEqual([ids[0], ids[1]]);
    expect(viewFor(state, ids[0], now + 310).round?.youEligible).toBe(false);
    expect(viewFor(state, ids[0], now + 310).round?.canVote).toBe(false);
    expect(viewFor(state, ids[2], now + 310).round?.eligibleCount).toBe(1);
    expect(submitVote(state, ids[0], 'truth', now + 320)).toMatchObject({ ok: false, code: 'NOT_ELIGIBLE' });
    const lieId = idOfOptionText(state, 'A wobbly lie');
    expect(submitVote(state, ids[2], lieId, now + 330)).toMatchObject({ ok: false, code: 'OWN_ANSWER' });
    expect(submitVote(state, ids[2], 'truth', now + 340).ok).toBe(true);
    expect(state.phase).toBe('reveal');
    expect(state.rounds[0].points).toEqual({ [ids[0]]: 2, [ids[1]]: 2, [ids[2]]: 2 });
    expect(state.stats[ids[0]]).toMatchObject({ truthSnipes: 1 });
    expect(state.stats[ids[2]]).toMatchObject({ truthVotes: 1 });
  });

  it('skips voting when everyone snipes, and handles an empty write phase', () => {
    const now = T0 + 1000;
    const first = makeRoom(3, 'bluff', now);
    const round = current(first.state);
    first.ids.forEach((id, i) => {
      expect(submitAnswer(first.state, id, round.truth as string, now + 100 + i).ok).toBe(true);
    });
    expect(first.state.phase).toBe('reveal');
    expect(round.skippedVoting).toBe(true);
    expect(round.points).toEqual({ [first.ids[0]]: 2, [first.ids[1]]: 2, [first.ids[2]]: 2 });
    const revealView = viewFor(first.state, first.ids[0], now + 500);
    expect(revealView.round?.skippedVoting).toBe(true);
    expect(revealView.round?.revealOptions).toHaveLength(1);

    const second = makeRoom(3, 'bluff', T0 + 5000);
    expect(hostAdvance(second.state, second.ids[0], now + 10, rng).ok).toBe(true); // writing -> reveal (skipped)
    expect(second.state.phase).toBe('reveal');
    expect(current(second.state).skippedVoting).toBe(true);
    expect(second.state.rounds[0].points).toEqual({ [second.ids[0]]: 0, [second.ids[1]]: 0, [second.ids[2]]: 0 });
  });

  it('rejects a host skip aimed at a phase that has already moved on', () => {
    const now = T0 + 1000;
    const { state, ids } = makeRoom(3, 'bluff', now);
    const host = ids[0];
    expect(submitAnswer(state, ids[1], 'a duck', now + 50).ok).toBe(true);
    expect(hostAdvance(state, host, now + 100, rng, { roundIndex: 0, phase: 'writing' }).ok).toBe(true);
    expect(state.phase).toBe('voting');
    // A double tap that was meant for writing must not skip voting.
    expect(hostAdvance(state, host, now + 110, rng, { roundIndex: 0, phase: 'writing' })).toMatchObject({
      ok: false,
      code: 'STALE_ACTION',
    });
    expect(state.phase).toBe('voting');
    expect(hostAdvance(state, host, now + 120, rng, { roundIndex: 0, phase: 'voting' }).ok).toBe(true);
    expect(state.phase).toBe('reveal');
    expect(hostAdvance(state, host, now + 130, rng, { roundIndex: 0, phase: 'reveal' }).ok).toBe(true);
    expect(state.phase).toBe('writing');
    expect(state.currentRound).toBe(1);
    // A late tap aimed at the reveal must not skip the next round's writing phase.
    expect(hostAdvance(state, host, now + 140, rng, { roundIndex: 0, phase: 'reveal' })).toMatchObject({
      ok: false,
      code: 'STALE_ACTION',
    });
    expect(state.phase).toBe('writing');
    expect(state.currentRound).toBe(1);
  });

  it('rejects votes that arrive after the voting deadline', () => {
    const now = T0 + 1000;
    const { state, ids } = makeRoom(3, 'bluff', now);
    submitLies(state, ids.slice(0, 2), now + 100);
    expect(hostAdvance(state, ids[0], now + 200, rng).ok).toBe(true);
    const deadline = state.deadline;
    expect(submitVote(state, ids[0], 'truth', deadline)).toMatchObject({ ok: false, code: 'TIME_UP' });
    expect(advanceIfDue(state, deadline, rng)).toBe(true);
    expect(state.phase).toBe('reveal');
  });
});

describe('Quick Wit rounds', () => {
  it('collects jokes, votes anonymously, and scores one point per vote', () => {
    const now = T0 + 1000;
    const { state, ids } = makeRoom(4, 'wit', now);
    const round = current(state);
    expect(state.deadline).toBe(now + WRITE_MS.wit);
    expect(submitAnswer(state, ids[0], 'A haunted kettle', now + 100).ok).toBe(true);
    expect(submitAnswer(state, ids[1], 'a HAUNTED kettle!', now + 110)).toMatchObject({ ok: false, code: 'DUPLICATE_ANSWER' });
    expect(submitAnswer(state, ids[1], 'A tiny angry cloud', now + 120).ok).toBe(true);
    expect(submitAnswer(state, ids[2], 'The ghost of a biscuit', now + 130).ok).toBe(true);
    expect(state.phase).toBe('writing');
    expect(hostAdvance(state, ids[0], now + 200, rng).ok).toBe(true);
    expect(state.phase).toBe('voting');
    expect(round.optionOrder).toHaveLength(3);
    const [p1, p2, p3, p4] = ids;
    expect(viewFor(state, p1, now + 210).round?.eligibleCount).toBe(4);
    expect(viewFor(state, p1, now + 210).round?.voteOptions?.every((o) => o.text !== '')).toBe(true);

    const kettle = idOfOptionText(state, 'A haunted kettle');
    const cloud = idOfOptionText(state, 'A tiny angry cloud');
    const biscuit = idOfOptionText(state, 'The ghost of a biscuit');
    expect(viewFor(state, p1, now + 211).round?.voteOptions?.find((o) => o.id === kettle)?.own).toBe(true);
    expect(submitVote(state, p1, kettle, now + 220)).toMatchObject({ ok: false, code: 'OWN_ANSWER' });
    expect(submitVote(state, p1, cloud, now + 230).ok).toBe(true);
    expect(submitVote(state, p2, cloud, now + 240)).toMatchObject({ ok: false, code: 'OWN_ANSWER' });
    expect(submitVote(state, p2, biscuit, now + 241).ok).toBe(true);
    expect(submitVote(state, p3, cloud, now + 250).ok).toBe(true);
    expect(submitVote(state, p4, cloud, now + 260).ok).toBe(true);
    expect(state.phase).toBe('reveal');
    expect(round.points).toEqual({ [p1]: 0, [p2]: 3, [p3]: 1, [p4]: 0 });
    expect(state.players[p2].score).toBe(3);
    expect(state.stats[p2].witVotes).toBe(3);
    expect(state.stats[p3].witVotes).toBe(1);
    const reveal = viewFor(state, p1, now + 300).round;
    expect(reveal?.truth).toBeNull();
    expect(reveal?.note).toBeNull();
    expect(reveal?.sourceUrl).toBeNull();
    const cloudOption = reveal?.revealOptions?.find((o) => o.id === cloud);
    expect(cloudOption).toMatchObject({ isTruth: false, author: { id: p2 }, points: 3 });
    expect(cloudOption?.voters.map((v) => v.id)).toEqual([p1, p3, p4]);
  });

  it('skips voting when only one answer arrives and awards a walkover point', () => {
    const now = T0 + 1000;
    const { state, ids } = makeRoom(3, 'wit', now);
    expect(submitAnswer(state, ids[1], 'Just the one', now + 100).ok).toBe(true);
    expect(hostAdvance(state, ids[0], now + 200, rng).ok).toBe(true);
    expect(state.phase).toBe('reveal');
    const round = current(state);
    expect(round.skippedVoting).toBe(true);
    expect(round.points).toEqual({ [ids[0]]: 0, [ids[1]]: 1, [ids[2]]: 0 });
    expect(state.players[ids[1]].score).toBe(1);
    expect(state.stats[ids[1]].witVotes).toBe(1);
  });

  it('awards nothing when nobody writes anything', () => {
    const now = T0 + 1000;
    const { state, ids } = makeRoom(3, 'wit', now);
    expect(hostAdvance(state, ids[0], state.deadline, rng).ok).toBe(true);
    expect(state.phase).toBe('reveal');
    expect(current(state).skippedVoting).toBe(true);
    expect(state.players[ids[0]].score).toBe(0);
    expect(viewFor(state, ids[0], state.deadline).round?.revealOptions).toEqual([]);
  });
});

describe('Mixed Bag full game', () => {
  it('plays every round, doubles the finale, finishes with awards, and rematches cleanly', () => {
    let now = T0 + 1000;
    const { state, ids } = makeRoom(3, 'mixed', now);
    expect(state.rounds.map((r) => r.kind)).toEqual(['bluff', 'wit', 'bluff', 'wit', 'bluff']);
    expect(state.rounds.map((r) => r.multiplier)).toEqual([1, 1, 1, 1, 2]);

    for (let roundIndex = 0; roundIndex < state.rounds.length; roundIndex += 1) {
      const round = current(state);
      const idsBefore = [...state.order];
      expect(round.index).toBe(roundIndex);
      expect(state.phase).toBe('writing');

      // All players write; each round has a unique prompt so strings never collide.
      submitLies(
        state,
        idsBefore,
        now + 100 + roundIndex * 10,
        idsBefore.map((_, i) => `answer ${roundIndex}-${i}`),
      );
      expect(state.phase).toBe('voting');
      expect(round.skippedVoting).toBe(false);

      // Vote for the next player's answer in a cycle.
      for (let i = 0; i < idsBefore.length; i += 1) {
        const target = (i + 1) % idsBefore.length;
        const text = `answer ${roundIndex}-${target}`;
        const optionId = round.kind === 'bluff' ? idOfOptionText(state, text) : idOfOptionText(state, text);
        now += 10;
        const vote = submitVote(state, idsBefore[i], optionId, now);
        expect(vote.ok).toBe(true);
      }
      expect(state.phase).toBe('reveal');
      const expectedPerPlayer = round.kind === 'bluff' ? 1 * round.multiplier : 1 * round.multiplier;
      expect(round.points).toEqual(Object.fromEntries(idsBefore.map((id) => [id, expectedPerPlayer])));
      now += 100;
      expect(hostAdvance(state, state.hostId, now, rng).ok).toBe(true);
      now += 100;
    }

    expect(state.phase).toBe('finished');
    // Round 1,2,3,4 gave 1 each; final double round gave 2 each -> 6 each.
    for (const id of ids) {
      expect(state.players[id].score).toBe(6);
      expect(state.stats[id]).toMatchObject({ fooledOthers: 3, witVotes: 2, truthVotes: 0, truthSnipes: 0 });
    }

    const finishedView = viewFor(state, ids[1], now);
    expect(finishedView.phase).toBe('finished');
    expect(finishedView.round).toBeNull();
    expect(finishedView.deadline).toBeNull();
    expect(finishedView.roundCount).toBe(5);
    expect(finishedView.awards.map((a) => a.id)).toEqual(['best-liar', 'class-clown', 'most-trusting']);
    expect([...finishedView.awards[0].winnerIds].sort()).toEqual([...ids].sort());
    expect(computeAwards(state)).toEqual(finishedView.awards);
    expect(advanceIfDue(state, now + 999999, rng)).toBe(false);
    expect(hostAdvance(state, ids[0], now + 10, rng)).toMatchObject({ ok: false, code: 'INVALID_PHASE' });

    // A player drops before the rematch: they don't linger in the next lobby.
    expect(setDisconnected(state, ids[2], now + 20)).toBe(true);
    expect(rematch(state, ids[1], now + 30)).toMatchObject({ ok: false, code: 'NOT_HOST' });
    now += 1000;
    expect(rematch(state, ids[0], now).ok).toBe(true);
    expect(state.phase).toBe('lobby');
    expect(state.order).toEqual([ids[0], ids[1]]);
    expect(state.players[ids[2]]).toBeUndefined();
    expect(state.rounds).toEqual([]);
    expect(state.players[ids[0]].score).toBe(0);
    expect(state.players[ids[1]].score).toBe(0);
    expect(state.gameNumber).toBe(2);
    expect(viewFor(state, ids[0], now).round).toBeNull();
    // New players can join the rematch lobby and a fresh game can start once there are three.
    const joined = joinRoom(state, { name: 'New Friend', avatar: avatar(5) }, now + 10);
    expect(joined.ok).toBe(true);
    expect(startGame(state, ids[0], BANK, now + 20, rng).ok).toBe(true);
    expect(state.phase).toBe('writing');
    expect(state.rounds[0].answers).toEqual([]);
    expect(state.players[ids[0]].score).toBe(0);
  });

  it('allows all-bluff and all-wit formats with six single-kind rounds', () => {
    const bluff = makeRoom(3, 'bluff', T0 + 10);
    expect(bluff.state.rounds.map((r) => r.kind)).toEqual(Array(6).fill('bluff'));
    expect(bluff.state.rounds[5].multiplier).toBe(2);
    const wit = makeRoom(3, 'wit', T0 + 20);
    expect(wit.state.rounds.map((r) => r.kind)).toEqual(Array(6).fill('wit'));
    expect(wit.state.rounds[5].multiplier).toBe(2);
  });

  it('auto-advances a phase the instant everyone has voted, without waiting for the host', () => {
    const now = T0 + 1000;
    const { state, ids } = makeRoom(3, 'bluff', now);
    const round = current(state);
    ids.forEach((id, i) => expect(submitAnswer(state, id, `lie ${i}`, now + 10 + i).ok).toBe(true));
    expect(state.phase).toBe('voting');
    expect(submitVote(state, ids[0], 'truth', now + 100).ok).toBe(true);
    expect(submitVote(state, ids[1], 'truth', now + 101).ok).toBe(true);
    expect(submitVote(state, ids[2], 'truth', now + 102).ok).toBe(true);
    expect(state.phase).toBe('reveal');
    expect(round.truthVotes).toEqual(ids);
    ids.forEach((id) => expect(state.players[id].score).toBe(2));
  });
});

describe('content bank', () => {
  it('has at least 30 prompts of each kind with unique ids and safe metadata', () => {
    const bluff = PROMPTS.filter((p) => p.kind === 'bluff');
    const wit = PROMPTS.filter((p) => p.kind === 'wit');
    expect(bluff.length).toBeGreaterThanOrEqual(30);
    expect(wit.length).toBeGreaterThanOrEqual(30);
    const ids = PROMPTS.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const prompt of PROMPTS) {
      expect(prompt.text, prompt.id).toContain('___');
      expect(prompt.text.trim().length, prompt.id).toBeGreaterThan(10);
      if (prompt.kind === 'bluff') {
        expect(prompt.truth, prompt.id).toBeTruthy();
        expect(prompt.note, prompt.id).toBeTruthy();
        expect(prompt.sourceUrl, prompt.id).toMatch(/^https:\/\//);
        expect(prompt.accepted ?? [], prompt.id).not.toContain(prompt.truth);
      } else {
        expect(prompt.truth, prompt.id).toBeUndefined();
        expect(prompt.note, prompt.id).toBeUndefined();
      }
    }
    // No clinical/anaesthesia content in the bank.
    const text = PROMPTS.map((p) => `${p.text} ${p.note ?? ''}`).join(' ').toLowerCase();
    for (const word of ['anaesth', 'anesth', 'patient', 'surgery', 'surgical']) {
      expect(text, word).not.toContain(word);
    }
    // Every format has enough prompts to run.
    for (const format of Object.values(FORMATS)) {
      const needBluff = format.rounds.filter((k) => k === 'bluff').length;
      const needWit = format.rounds.filter((k) => k === 'wit').length;
      expect(bluff.length).toBeGreaterThanOrEqual(needBluff);
      expect(wit.length).toBeGreaterThanOrEqual(needWit);
    }
  });

  it('paraphrases truth variants consistently for sniping', () => {
    const accepted = (truth: string, variants: string[]) => {
      const canonical = normalizeAnswer(truth);
      for (const variant of variants) expect(normalizeAnswer(variant)).not.toBe('');
      return [canonical, ...variants.map(normalizeAnswer)];
    };
    const robot = PROMPTS.find((p) => p.id === 'robot');
    expect(robot).toBeTruthy();
    const forms = accepted(robot!.truth!, robot!.accepted ?? []);
    expect(forms).toContain(normalizeAnswer('forced labor'));
    expect(forms).toContain(normalizeAnswer('Forced Labour!'));
  });
});
