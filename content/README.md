# Writing prompts for Made-Up

Prompts are plain objects in `bluff.ts` (True Story) and `wit.ts` (Quick Wit). The tests in `tests/game.test.ts` check the structural rules before a game can ship.

## True Story

```ts
{
  id: 'unique-kebab-id',
  kind: 'bluff',
  text: 'A fill-in-the-blank fact with one ___ in it.',
  truth: 'Canonical answer',
  accepted: ['fair alternative spelling or wording'], // optional
  note: 'One short, sourced footnote shown at reveal.',
  sourceUrl: 'https://…',                            // must be https:// and actually support the note
  tags: ['history'],
}
```

Checklist before adding one:

- [ ] The fact is true and the `note` is backed by `sourceUrl`.
- [ ] There is one clear canonical answer; `accepted` covers fair variants (not whole new answers).
- [ ] The wording is paraphrased and doesn't hand the answer to a search engine. Search the exact prompt text before committing; if the answer is the first result, rewrite it.
- [ ] The blank is interesting even if you have no idea — the fun is in the invented options.
- [ ] The answer is short and punchy at reveal.
- [ ] `accepted` and `truth` don't normalize to the same thing (case, punctuation, articles and accents are ignored, so `a unicorn` and `unicorn` are duplicates).

## Quick Wit

```ts
{
  id: 'w-unique-kebab-id',
  kind: 'wit',
  text: 'A funny setup with one ___ in it.',
  tags: ['food'],
}
```

Checklist:

- [ ] Original wording, playful and safe for a mixed table.
- [ ] One clear blank; the answer is likely to be short.
- [ ] Doesn't need niche or local knowledge to be funny.
- [ ] Doesn't repeat the same joke shape as an existing prompt.

## Content boundaries

- No clinical or patient content, no medical advice. Made-Up is deliberately a general party game.
- No prompts that invite harassment, sexual content or pile-ons against real people or groups.
- Keep answers plain text; there is no image/audio support.

## Timing and scoring reminder

- True Story: +2 for voting truth; +1 per vote on your lie; +2 for sniping the truth (you sit out the vote).
- Quick Wit: +1 per vote; a lone answer wins by walkover for +1.
- Final round multiplier is 2×.
- Duplicate lies/punchlines are rejected before voting; snipes are not added as a lie.
