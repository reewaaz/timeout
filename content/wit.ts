import type { Prompt } from '../shared/types';

/**
 * Quick Wit prompts: original, open-ended comedy prompts.
 * Every prompt is a fill-in-the-blank so the same short-answer UI works for
 * both round types. Keep them playful, general-audience and answerable by
 * anyone at the table.
 */
export const WIT_PROMPTS: Prompt[] = [
  {
    id: 'w-minibar',
    kind: 'wit',
    text: 'The worst thing to find in a hotel minibar is ___.',
    tags: ['travel'],
  },
  {
    id: 'w-smartfridge',
    kind: 'wit',
    text: 'A terrible new feature for a smart fridge: ___.',
    tags: ['technology'],
  },
  {
    id: 'w-menu',
    kind: 'wit',
    text: 'The least reassuring thing to read on a restaurant menu: ___.',
    tags: ['food'],
  },
  {
    id: 'w-crisps',
    kind: 'wit',
    text: 'A flavour of crisps that should never be released: ___.',
    tags: ['food'],
  },
  {
    id: 'w-mowing',
    kind: 'wit',
    text: 'The real reason your neighbour was mowing the lawn at 7 a.m.: ___.',
    tags: ['neighbours'],
  },
  {
    id: 'w-perfume',
    kind: 'wit',
    text: 'A bad name for a brand-new perfume: ___.',
    tags: ['shopping'],
  },
  {
    id: 'w-pillowcase',
    kind: 'wit',
    text: 'The most suspicious thing to discover inside your pillowcase: ___.',
    tags: ['travel'],
  },
  {
    id: 'w-fortune',
    kind: 'wit',
    text: 'A suspiciously specific fortune cookie: “___.”',
    tags: ['food'],
  },
  {
    id: 'w-interview',
    kind: 'wit',
    text: 'The worst thing to say at the start of a job interview: ___.',
    tags: ['work'],
  },
  {
    id: 'w-olympics',
    kind: 'wit',
    text: 'A new Olympic sport that should definitely not exist: ___.',
    tags: ['sport'],
  },
  {
    id: 'w-pigeon',
    kind: 'wit',
    text: 'What the pigeon on the train is definitely thinking: ___.',
    tags: ['animals'],
  },
  {
    id: 'w-gameshow',
    kind: 'wit',
    text: 'The worst possible prize to win on a game show: ___.',
    tags: ['telly'],
  },
  {
    id: 'w-birthdaycake',
    kind: 'wit',
    text: 'A warning label that would be odd on a birthday cake: ___.',
    tags: ['food'],
  },
  {
    id: 'w-fridgenote',
    kind: 'wit',
    text: 'The most passive-aggressive note you could leave on the office fridge: ___.',
    tags: ['work'],
  },
  {
    id: 'w-weddingspeech',
    kind: 'wit',
    text: 'A terrible opening line for a wedding speech: ___.',
    tags: ['occasions'],
  },
  {
    id: 'w-pizzaslogan',
    kind: 'wit',
    text: 'A rejected slogan for a pizza company: ___.',
    tags: ['food'],
  },
  {
    id: 'w-suitcase',
    kind: 'wit',
    text: 'The worst thing to find in your suitcase after a holiday: ___.',
    tags: ['travel'],
  },
  {
    id: 'w-kidsparty',
    kind: 'wit',
    text: "A theme for a children's birthday party that would worry every parent: ___.",
    tags: ['occasions'],
  },
  {
    id: 'w-fortuneteller',
    kind: 'wit',
    text: 'The least helpful thing a fortune teller could tell you: ___.',
    tags: ['mystic'],
  },
  {
    id: 'w-pubquiz',
    kind: 'wit',
    text: 'A new rule that would ruin the pub quiz: ___.',
    tags: ['pub'],
  },
  {
    id: 'w-secretsanta',
    kind: 'wit',
    text: 'The worst Secret Santa gift: ___.',
    tags: ['work'],
  },
  {
    id: 'w-lastslice',
    kind: 'wit',
    text: 'What the last slice of pizza would say if it could talk: ___.',
    tags: ['food'],
  },
  {
    id: 'w-late',
    kind: 'wit',
    text: 'A terrible excuse for being late to a meeting: ___.',
    tags: ['work'],
  },
  {
    id: 'w-flight',
    kind: 'wit',
    text: 'The worst thing to hear while waiting for a delayed flight: ___.',
    tags: ['travel'],
  },
  {
    id: 'w-energydrink',
    kind: 'wit',
    text: 'A rejected name for a new energy drink: ___.',
    tags: ['food'],
  },
  {
    id: 'w-superpower',
    kind: 'wit',
    text: 'The most useless superpower: ___.',
    tags: ['heroes'],
  },
  {
    id: 'w-magicshow',
    kind: 'wit',
    text: 'A bad thing to whisper during a magic show: ___.',
    tags: ['stage'],
  },
  {
    id: 'w-tea',
    kind: 'wit',
    text: 'The worst thing to find at the bottom of your tea: ___.',
    tags: ['tea'],
  },
  {
    id: 'w-toothpaste',
    kind: 'wit',
    text: 'A flavour of toothpaste that should not exist: ___.',
    tags: ['everyday'],
  },
  {
    id: 'w-haircut',
    kind: 'wit',
    text: 'The worst thing to say when someone shows you their new haircut: ___.',
    tags: ['social'],
  },
  {
    id: 'w-famous',
    kind: 'wit',
    text: 'A thing nobody should ever be famous for: ___.',
    tags: ['social'],
  },
  {
    id: 'w-potluck',
    kind: 'wit',
    text: 'The worst thing to bring to a potluck: ___.',
    tags: ['food'],
  },
  {
    id: 'w-tvchannel',
    kind: 'wit',
    text: 'A TV channel that should not exist: ___.',
    tags: ['telly'],
  },
  {
    id: 'w-lazyinventor',
    kind: 'wit',
    text: 'A rejected invention by a very lazy genius: ___.',
    tags: ['inventions'],
  },
  {
    id: 'w-reflection',
    kind: 'wit',
    text: 'The worst thing to hear from your reflection: ___.',
    tags: ['mirror'],
  },
  {
    id: 'w-artisanal',
    kind: 'wit',
    text: 'An ingredient that should never be described as “artisanal”: ___.',
    tags: ['food'],
  },
  {
    id: 'w-spaday',
    kind: 'wit',
    text: 'The most stressful thing to hear on a spa day: ___.',
    tags: ['relaxation'],
  },
  {
    id: 'w-goldfish',
    kind: 'wit',
    text: 'A terrible name for a pet goldfish: ___.',
    tags: ['animals'],
  },
  {
    id: 'w-lift',
    kind: 'wit',
    text: 'The worst thing to see written on a lift door: ___.',
    tags: ['everyday'],
  },
  {
    id: 'w-lottery',
    kind: 'wit',
    text: 'A bad thing to say to someone who just won the lottery: ___.',
    tags: ['social'],
  },
  {
    id: 'w-sofa',
    kind: 'wit',
    text: 'The worst thing to discover on your sofa after a nap: ___.',
    tags: ['home'],
  },
  {
    id: 'w-petname',
    kind: 'wit',
    text: 'The most dramatic possible name for a village fête is ___.',
    tags: ['occasions'],
  },
];
