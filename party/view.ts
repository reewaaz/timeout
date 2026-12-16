import type {
  GameView,
  PlayerLite,
  PlayerView,
  RevealOptionView,
  RoundView,
  VoteOptionView,
} from '../shared/types';
import {
  computeAwards,
  eligibleVoterIds,
  playerLite,
  type ServerRound,
  type ServerState,
} from './game';

function lite(state: ServerState, id: string): PlayerLite {
  return playerLite(state, id) ?? { id, name: 'A mystery guest', avatar: '❔', color: '#888888' };
}

function findVote(round: ServerRound, playerId: string): string | null {
  if (round.truthVotes.includes(playerId)) return 'truth';
  const lie = round.answers.find((a) => a.votes.includes(playerId));
  return lie ? lie.id : null;
}

function buildRound(state: ServerState, round: ServerRound, viewerId: string): RoundView {
  const phase = state.phase;
  const eligible = eligibleVoterIds(state, round);
  const youEligible = round.kind === 'wit' || !round.sniperIds.includes(viewerId);
  const yourLie = round.answers.find((a) => a.playerId === viewerId);
  const youSniped = round.sniperIds.includes(viewerId);

  const yourSubmission: RoundView['yourSubmission'] = yourLie
    ? { kind: 'lie', text: yourLie.text }
    : youSniped
      ? { kind: 'truth', text: round.truth ?? '' }
      : null;

  const voteOptions: VoteOptionView[] | null =
    phase === 'voting'
      ? round.optionOrder.map((optionId) => {
          if (optionId === 'truth') {
            return { id: 'truth', text: round.truth ?? '', own: false };
          }
          const lie = round.answers.find((a) => a.id === optionId);
          return {
            id: optionId,
            text: lie?.text ?? '',
            own: lie?.playerId === viewerId,
          };
        })
      : null;

  let revealOptions: RevealOptionView[] | null = null;
  if (phase === 'reveal') {
    revealOptions = round.optionOrder.map((optionId) => {
      if (optionId === 'truth') {
        return {
          id: 'truth',
          text: round.truth ?? '',
          isTruth: true,
          own: false,
          author: null,
          voters: round.truthVotes.map((id) => lite(state, id)),
          points: 0,
        };
      }
      const lie = round.answers.find((a) => a.id === optionId);
      if (!lie) {
        return {
          id: optionId,
          text: '…',
          isTruth: false,
          own: false,
          author: null,
          voters: [],
          points: 0,
        };
      }
      const votes = lie.votes.length;
      return {
        id: lie.id,
        text: lie.text,
        isTruth: false,
        own: lie.playerId === viewerId,
        author: lite(state, lie.playerId),
        voters: lie.votes.map((id) => lite(state, id)),
        points: round.kind === 'wit' ? (round.points?.[lie.playerId] ?? 0) : votes * round.multiplier,
      };
    });
  }

  const yourVoteId = findVote(round, viewerId);
  const reveal = phase === 'reveal';

  return {
    index: round.index,
    number: round.index + 1,
    kind: round.kind,
    text: round.text,
    multiplier: round.multiplier,
    yourSubmission,
    submittedCount: round.answers.length + round.sniperIds.length,
    playerCount: state.order.length,
    voteOptions,
    eligibleCount: eligible.length,
    votedCount:
      round.truthVotes.length + round.answers.reduce((total, answer) => total + answer.votes.length, 0),
    yourVoteId,
    youEligible,
    canVote: phase === 'voting' && youEligible && yourVoteId === null,
    revealOptions,
    truth: reveal && round.kind === 'bluff' ? (round.truth ?? '') : null,
    note: reveal && round.kind === 'bluff' ? round.note : null,
    sourceUrl: reveal && round.kind === 'bluff' ? round.sourceUrl : null,
    points: reveal ? (round.points ?? {}) : null,
    skippedVoting: round.skippedVoting,
  };
}

/**
 * Build the personalised, redacted view for one phone.
 * Truth, author identities and other people's entries never leave the server
 * until the reveal phase.
 */
export function viewFor(state: ServerState, viewerId: string, now: number = Date.now()): GameView {
  const players: PlayerView[] = state.order.map((id) => {
    const p = state.players[id];
    return {
      id: p.id,
      name: p.name,
      avatar: p.avatar,
      color: p.color,
      score: p.score,
      connected: p.connected,
      isHost: state.hostId === id,
    };
  });

  const showRound = phaseHasRound(state.phase) && state.rounds[state.currentRound];
  const round = showRound ? buildRound(state, state.rounds[state.currentRound], viewerId) : null;

  return {
    code: state.code,
    rev: state.rev,
    phase: state.phase,
    format: state.format,
    hostId: state.hostId,
    youId: viewerId,
    players,
    round,
    roundCount: state.rounds.length,
    deadline: round && showRound ? state.deadline : null,
    serverNow: now,
    awards: state.phase === 'finished' ? computeAwards(state) : [],
  };
}

function phaseHasRound(phase: ServerState['phase']): boolean {
  return phase === 'writing' || phase === 'voting' || phase === 'reveal';
}
