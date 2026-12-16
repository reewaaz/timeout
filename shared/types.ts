/** Shared contracts between the PartyServer room Worker and the React client. */

export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 8;
export const MAX_NAME_LENGTH = 16;
export const MAX_ANSWER_LENGTH = 80;

export type RoundKind = 'bluff' | 'wit';
export type FormatId = 'mixed' | 'bluff' | 'wit';
export type Phase = 'lobby' | 'writing' | 'voting' | 'reveal' | 'finished';
export type TimedPhase = 'writing' | 'voting' | 'reveal';

export interface Prompt {
  id: string;
  kind: RoundKind;
  text: string;
  /** True Story only: the canonical truth shown at reveal. */
  truth?: string;
  /** True Story only: other spellings/wordings accepted as the truth for sniping. */
  accepted?: string[];
  /** True Story only: a one-line sourced footnote shown at reveal. */
  note?: string;
  sourceUrl?: string;
  tags?: string[];
}

export interface Session {
  code: string;
  playerId: string;
  secret: string;
}

export interface ErrorPayload {
  code: string;
  message: string;
}

/* ----------------------------- client -> server ---------------------------- */

export type ClientMessage =
  | { type: 'create'; name: string; avatar: string }
  | { type: 'join'; name: string; avatar: string }
  | { type: 'resume'; playerId: string; secret: string }
  | { type: 'setFormat'; format: FormatId }
  | { type: 'start' }
  | { type: 'submitAnswer'; text: string }
  | { type: 'submitVote'; optionId: string }
  | { type: 'hostAdvance'; roundIndex: number; phase: 'writing' | 'voting' | 'reveal' }
  | { type: 'advanceIfDue' }
  | { type: 'rematch' };

export type ClientMessageType = ClientMessage['type'];

/* ----------------------------- server -> client ---------------------------- */

export type ServerMessage =
  | { type: 'session'; session: Session }
  | { type: 'sync'; state: GameView }
  | { type: 'error'; error: ErrorPayload; requestType?: string }
  | { type: 'removed'; message: string }
  | { type: 'replaced' };

export interface PlayerLite {
  id: string;
  name: string;
  avatar: string;
  color: string;
}

export interface PlayerView extends PlayerLite {
  score: number;
  connected: boolean;
  isHost: boolean;
}

export interface VoteOptionView {
  id: string;
  text: string;
  own: boolean;
}

export interface RevealOptionView {
  id: string;
  text: string;
  isTruth: boolean;
  own: boolean;
  author: PlayerLite | null;
  voters: PlayerLite[];
  /** Points this answer generated for its author this round. */
  points: number;
}

export interface RoundView {
  index: number;
  number: number;
  kind: RoundKind;
  text: string;
  multiplier: number;

  /** Writing phase (and kept for context later). Never exposes someone else's entry. */
  yourSubmission: { kind: 'lie' | 'truth'; text: string } | null;
  submittedCount: number;
  playerCount: number;

  /** Voting phase. */
  voteOptions: VoteOptionView[] | null;
  eligibleCount: number;
  votedCount: number;
  yourVoteId: string | null;
  youEligible: boolean;
  canVote: boolean;

  /** Reveal phase. */
  revealOptions: RevealOptionView[] | null;
  truth: string | null;
  note: string | null;
  sourceUrl: string | null;
  points: Record<string, number> | null;
  skippedVoting: boolean;
}

export interface AwardView {
  id: string;
  label: string;
  emoji: string;
  description: string;
  winnerIds: string[];
}

export interface GameView {
  code: string;
  rev: number;
  phase: Phase;
  format: FormatId;
  hostId: string;
  youId: string;
  players: PlayerView[];
  round: RoundView | null;
  roundCount: number;
  deadline: number | null;
  serverNow: number;
  awards: AwardView[];
}
