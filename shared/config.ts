import type { FormatId, RoundKind } from './types';

/* --------------------------------- timing --------------------------------- */

export const WRITE_MS: Record<RoundKind, number> = {
  bluff: 60_000,
  wit: 45_000,
};
export const VOTE_MS = 25_000;
export const REVEAL_MS = 30_000;

/** How long finished/idle rooms stay resumable before they are swept up. */
export const ROOM_IDLE_TTL_MS = 24 * 60 * 60 * 1000;
export const ROOM_FINISHED_TTL_MS = 6 * 60 * 60 * 1000;

/* ---------------------------------- copy ---------------------------------- */

export const KIND_META: Record<
  RoundKind,
  { label: string; tagline: string; promptLabel: string; helper: string; answerCta: string; voteQuestion: string }
> = {
  bluff: {
    label: 'True Story',
    tagline: 'Invent a lie. Spot the truth.',
    promptLabel: 'Fill in the blank',
    helper: 'Make it sound real. If you actually know the answer, type the truth.',
    answerCta: 'Lock in my lie',
    voteQuestion: 'Which one is true?',
  },
  wit: {
    label: 'Quick Wit',
    tagline: 'Write the funniest answer.',
    promptLabel: 'Finish the thought',
    helper: 'Make it funny. Short and punchy wins.',
    answerCta: 'Lock in my answer',
    voteQuestion: 'Which one is funniest?',
  },
};

export interface FormatMeta {
  id: FormatId;
  label: string;
  blurb: string;
  rounds: RoundKind[];
}

export const FORMAT_ORDER: FormatId[] = ['mixed', 'bluff', 'wit'];

export const FORMATS: Record<FormatId, FormatMeta> = {
  mixed: {
    id: 'mixed',
    label: 'Mixed Bag',
    blurb: 'A bit of both — opens with a lie.',
    rounds: ['bluff', 'wit', 'bluff', 'wit', 'bluff'],
  },
  bluff: {
    id: 'bluff',
    label: 'All True Story',
    blurb: 'Six rounds of spot-the-truth.',
    rounds: ['bluff', 'bluff', 'bluff', 'bluff', 'bluff', 'bluff'],
  },
  wit: {
    id: 'wit',
    label: 'All Quick Wit',
    blurb: 'Six rounds of punchlines.',
    rounds: ['wit', 'wit', 'wit', 'wit', 'wit', 'wit'],
  },
};

export function isFormatId(value: unknown): value is FormatId {
  return value === 'mixed' || value === 'bluff' || value === 'wit';
}

export function isTimedPhase(phase: string): phase is 'writing' | 'voting' | 'reveal' {
  return phase === 'writing' || phase === 'voting' || phase === 'reveal';
}

export function phaseDurationMs(kind: RoundKind, phase: 'writing' | 'voting' | 'reveal'): number {
  if (phase === 'writing') return WRITE_MS[kind];
  if (phase === 'voting') return VOTE_MS;
  return REVEAL_MS;
}

export function ptsUnit(points: number): 'pt' | 'pts' {
  return points === 1 ? 'pt' : 'pts';
}

export function ptsLabel(points: number): string {
  return `${points} ${ptsUnit(points)}`;
}

/* --------------------------------- avatars -------------------------------- */

export interface AvatarMeta {
  emoji: string;
  name: string;
  color: string;
}

export const AVATARS: AvatarMeta[] = [
  { emoji: '🦩', name: 'Flamingo', color: '#F0502D' },
  { emoji: '🐸', name: 'Frog', color: '#2F9E44' },
  { emoji: '👻', name: 'Ghost', color: '#6D4AE0' },
  { emoji: '🍕', name: 'Pizza', color: '#E8890C' },
  { emoji: '🪩', name: 'Disco ball', color: '#D6336C' },
  { emoji: '🪐', name: 'Ringed planet', color: '#2F6FED' },
  { emoji: '🦖', name: 'Dinosaur', color: '#0B9E8E' },
  { emoji: '🍩', name: 'Doughnut', color: '#B4652A' },
  { emoji: '🧃', name: 'Juice box', color: '#7C8A00' },
  { emoji: '🌮', name: 'Taco', color: '#C77C00' },
  { emoji: '🐙', name: 'Octopus', color: '#3B5BDB' },
  { emoji: '🥑', name: 'Avocado', color: '#5C940D' },
];

export const DEFAULT_AVATAR = AVATARS[0].emoji;

export function avatarMeta(emoji: string): AvatarMeta {
  return AVATARS.find((a) => a.emoji === emoji) ?? AVATARS[0];
}


