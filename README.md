# Made-Up

**Half trivia. Half nonsense.** A phone-only party game for 3–8 players. No app install, no shared screen, no accounts — everyone joins a room on their own phone and plays.

Invent a lie for a strange-but-true question, write the funniest answer to a ridiculous prompt, then vote for the truth or the punchline. Five rounds take about 10–15 minutes.

> Working title. Rename it whenever you like — most of the name lives in `index.html`, `vite.config.ts` and `src/components/ui.tsx`.

## How it plays

Each game is a sequence of rounds of two kinds:

| Round type | What you write | What you vote for | Points |
| --- | --- | --- | --- |
| **True Story** | A believable lie for a strange-but-true fill-in-the-blank question | Which answer is actually true? | +2 for voting for the truth; +1 per person your lie fooled. Type the exact truth and you get +2 automatically, but sit out the vote. |
| **Quick Wit** | The funniest answer to an open prompt | Which answer is funniest? | +1 for every vote your answer gets. |

Three formats are built in:

- **Mixed Bag** (default): True Story → Quick Wit → True Story → Quick Wit → True Story ×2
- **All True Story**: six bluff rounds
- **All Quick Wit**: six comedy rounds

The last round scores double. Players can't vote for their own answer. The host picks the format, starts the game and can skip ahead; everything else advances on its own when everyone has acted or the timer runs out. If the host drops out, host controls move to the next connected player.

At the end there is a podium plus four superlatives: Best Liar, Class Clown, Sharpest and Most Trusting. The host can start a rematch with everyone still connected; players who dropped are cleared from the lobby.

### House rules

- 3–8 players; Quick Wit needs at least three to have enough answers to vote on.
- Answers are capped at 80 characters. Duplicate lies or punchlines are rejected before the vote.
- In True Story, typing the exact truth (or a listed variant) counts as a "snipe": +2, no vote needed.
- A round with fewer than two answers up for voting skips the vote. A lone Quick Wit answer wins by walkover for +1.
- Writing a blank or timing out means no answer; you can still vote if voting happens. Missing votes simply abstain.
- Timers: 60s to write a True Story lie, 45s for a Quick Wit answer, 25s to vote and 30s to read the reveal. Waiting ends early as soon as everyone has acted; the host can skip a stuck phase.
- No googling. Obviously.

## What's in the box

- **Installable PWA** built with React 19, Vite, TypeScript and `vite-plugin-pwa`. Works in mobile browsers; can be added to the home screen after the first game.
- **Phone-only flow**: create or join with a 5-letter code or a QR code, pick a name and avatar, play every phase from your own screen. No TV or host laptop needed.
- **PartyKit room server** in TypeScript on Cloudflare. One Durable Object per room, no database, no accounts. State is persisted in room storage, so a restart or refresh resumes the game.
- **Server-authoritative rules**: all scoring, timing and answer handling runs in the room; each phone gets a personalised, redacted view. The truth and other players' secrets never reach a client before the reveal.
- **Reconnect-friendly**: a seat token lives in `localStorage`. Refresh or lock your phone and you land back in your seat. Seat tokens are validated server-side.
- **34 sourced True Story prompts and 42 original Quick Wit prompts**, with source links shown at reveal. The game has no clinical content.
- **GitHub Actions** for CI and for deploying the PWA to GitHub Pages and the room server to PartyKit.

## Tech stack

| Piece | Choice |
| --- | --- |
| UI | React 19, TypeScript, hand-written CSS (Bricolage Grotesque + DM Sans via Fontsource) |
| Build | Vite 7 |
| PWA | `vite-plugin-pwa` (prompt-to-update service worker, generated manifest, offline app shell) |
| Realtime | [PartyKit](https://www.partykit.io/) 0.0.115 (`partysocket` client, Durable Object room server) |
| Tests | Vitest unit tests of the pure game reducer, plus a Puppeteer multi-phone smoke test |

## Local development

Requires [Bun](https://bun.sh/) (the repo ships a `bun.lock`) and Node 20+. Chrome or Edge is only needed for the optional screenshot/E2E script.

```bash
bun install

# Terminal 1 — PartyKit room server on http://localhost:1999
bun run dev:party

# Terminal 2 — Vite PWA on http://localhost:5173
bun run dev
```

Open `http://localhost:5173/`. Open a second browser profile or phone on the same network and use the room code (or visit `http://<your-lan-ip>:5173/#/room/CODE`) to join. In local development the client connects to `localhost:1999` by default.

To test with another PartyKit host, copy `.env.example` to `.env.local` and set:

```bash
VITE_PARTY_HOST=localhost:1999          # or your deployed <name>.<username>.partykit.dev
```

### Scripts

| Command | What it does |
| --- | --- |
| `bun run dev` | Vite dev server |
| `bun run dev:party` | PartyKit local room server on port 1999 |
| `bun run typecheck` | `tsc --noEmit` across app, server, content and tests |
| `bun run test` | Vitest unit suite (22 tests) |
| `bun run build` | Typecheck + production PWA build to `dist/` |
| `bun run preview` | Serve the built `dist/` locally |
| `bun run test:e2e` | Puppeteer smoke test against running dev servers (see below) |
| `bun run icons` | Re-render `public/icons/*.png` from `public/icons/icon.svg` |
| `bun run party:deploy` | Deploy the PartyKit room server (after `bunx partykit login`) |

### Production-style preview

The production build lives under a base path (default `/made-up/`) so it behaves like a GitHub Pages project site. Build with a reachable room server, then preview:

```bash
VITE_PARTY_HOST=localhost:1999 bun run build
bun run preview
# open http://localhost:4173/made-up/
```

PowerShell users can set `$env:VITE_PARTY_HOST = "localhost:1999"` before building.

### Multiplayer smoke test

With both dev servers running, the E2E script opens four isolated mobile browser contexts, joins them to one room, and plays a complete Mixed Bag game: writes, votes, reveals, refreshes a guest mid-game, checks the podium and starts a rematch. It also writes screenshots to `.tmp/shots/`.

```bash
node scripts/e2e.mjs http://127.0.0.1:5173/
```

Chrome/Edge is found automatically on Windows; elsewhere set `CHROME_PATH` to a Chrome/Chromium binary. The script is a development aid and is not part of the CI workflow.

## Project layout

```
content/            Prompt bank and source notes
  bluff.ts          34 True Story prompts
  wit.ts            42 Quick Wit prompts
  index.ts
party/              PartyKit room server
  game.ts           Pure reducer: rooms, rounds, scoring, awards, expiry
  view.ts           Redacted, per-player GameView builder
  main.ts           Durable Object/WebSocket handlers + storage
shared/             Contracts shared by client and server
  types.ts          Messages, views, limits
  config.ts         Timings, formats, avatars, scoring labels
src/
  App.tsx           Hash routing, session resuming, create/join flow
  hooks/            PartySocket connection + countdown
  lib/              Room codes, storage, install prompt
  components/       Landing, profile, lobby, round screens, podium
  styles.css        The whole look
public/icons/       SVG source + generated PNG icons
tests/game.test.ts  Reducer and redaction tests
scripts/            E2E and icon generation scripts
.github/workflows/  CI + Pages/PartyKit deploy
```

## How rooms stay in sync

```
Phone (React PWA, GitHub Pages)
   │  WebSocket — actions up, personalised state down
   ▼
PartyKit room on Cloudflare (one per 5-letter room code)
   • pure reducer in party/game.ts
   • truth and scoring stay server-side
   • room storage, no database
```

- **Seat auth:** creating or joining returns `{code, playerId, secret}`. The browser stores it and sends `resume` on reconnect. The server only ever binds a connection to a seat after checking that secret.
- **Redacted views:** `viewFor()` builds a `GameView` per player. During writing, nobody (not even a sniper's rivals) sees the truth. During voting, the truth is an anonymous option alongside lies; authors and tallies are hidden until the reveal.
- **Clocks:** deadlines are server timestamps. Clients correct using `serverNow`; when a countdown hits zero, every phone sends `advanceIfDue` and the server accepts only the first one that is actually due. This means a dead host or a laggy phone cannot stall the room.
- **Host skips:** `hostAdvance` includes the round and phase it was meant for. A double-tap that arrives after the game moved on is rejected as `STALE_ACTION` instead of skipping the next phase.
- **Persistence:** state is written to PartyKit room storage on every change. Finished rooms are kept for 6 hours; idle rooms expire after 24 hours. A new room code that collides with an expired room is safely reused. The client retries a fresh code if it hits an active one.
- **Late actions:** an answer or vote that arrives after its deadline is rejected, and the room is nudged forward. Hosts can skip writing or voting early; unanswered entries simply don't count.
- **Rematch:** only at the finished phase, host-only. Scores and stats reset, rounds clear, all connected players stay, disconnected players are removed. Removed seats receive a `removed` message and their tokens stop working.

### PWA notes

- `vite-plugin-pwa` generates the manifest and Workbox service worker; the app shell, fonts and icons are precached, so opening the app offline works. Joining a room does not.
- Service worker updates use prompt mode: a small "A new version of Made-Up is ready" toast appears in the app; nothing reloads mid-game unless the player taps Refresh.
- Hash routing (`#/room/ABCDE`) keeps deep links working on GitHub Pages without a 404 fallback.
- The browser install prompt is captured and offered on the podium after the first finished game. iOS uses Share → Add to Home Screen (browsers there don't expose a prompt event).

## Deployment

The frontend and room server deploy independently.

### 1. Room server → PartyKit

```bash
bunx partykit login      # once, on your machine
bun run party:deploy
```

This deploys the server in `party/main.ts` using the project name in `partykit.json` (`made-up`). If that name is taken, change `name` in `partykit.json` first. The CLI prints the deployed host, normally `<name>.<your-partykit-username>.partykit.dev`. Check it responds:

```bash
curl https://<name>.<username>.partykit.dev/parties/main/ABCDE
# {"ok":true,"service":"made-up","room":"ABCDE"}
```

For automatic deploys from GitHub Actions, add two repository secrets:

- `PARTYKIT_LOGIN` — the `login` value PartyKit wrote to `~/.partykit/config.json` after `bunx partykit login`
- `PARTYKIT_TOKEN` — the matching `access_token` value from that file

Without those secrets the Deploy workflow still publishes the PWA and simply notes that the backend was skipped.

### 2. PWA → GitHub Pages

Push this project to a GitHub repository with `main` as the default branch. Then, in the repository:

1. **Settings → Pages → Build and deployment**: set Source to **GitHub Actions**.
2. **Settings → Secrets and variables → Actions → Variables**: add `VITE_PARTY_HOST` with the PartyKit host from step 1, e.g. `made-up.your-username.partykit.dev` (no protocol, no trailing slash).
3. Optionally add a `BASE_PATH` repository variable if the site is not at `https://<owner>.github.io/<repo>/`: use `/` for a `<owner>.github.io` repository or a custom domain. Otherwise the workflow uses `/<repo-name>/`.
4. Optional backend auto-deploy: add the `PARTYKIT_LOGIN` and `PARTYKIT_TOKEN` secrets above.
5. Run the **Deploy** workflow or push to `main`. The deployment URL is printed in the workflow summary.

Open the Pages URL, tap **Start a room**, and share the QR code or 5-letter code. If `VITE_PARTY_HOST` was missing when the build ran, the app tells you so on the name screen instead of silently failing to connect.

### Custom domain

Add the domain in GitHub Pages settings. For a custom domain at the site root, set the `BASE_PATH` repository variable to `/` so the manifest scope, icons and service worker align with the new URL. PartyKit can stay on its own host.

## Content

Prompts are compact data objects in `content/bluff.ts` and `content/wit.ts`, validated by the test suite: unique ids, every prompt has a `___` blank, each kind has at least 30 prompts, True Story prompts have a truth, note and `https://` source, and no duplicate truth variants.

- **True Story**: write a fill-in-the-blank statement with one unambiguous canonical `truth`. Put fair alternative spellings or wordings in `accepted`. Keep the wording paraphrased and plain — before adding a prompt, check that searching the exact wording doesn't hand over the answer. Keep the truth short enough to be a satisfying reveal, and make sure the note and source really back it up.
- **Quick Wit**: original, playful, safe for a mixed table. One clear blank is best; avoid prompts that need specific local knowledge to be funny.
- Keep content non-clinical and free of patient or personal information. The built-in test rejects a small list of clinical words so the game doesn't drift back toward work.
- The bank is compiled into the server bundle, never the client. Because the repo is public if you host on free GitHub Pages, a determined player could read ahead in the source; for a tea-break game that's usually fine. If spoilers matter, move the active bank into a private deployment step or secret and keep only example prompts here.

Icons are generated from `public/icons/icon.svg` with `bun run icons`; change the SVG and rerun if you rebrand.

## Known limits and good next steps

- No accounts, chat, emotes, custom decks, shared-screen host mode or offline multiplayer. The game is designed to be finished in one sitting.
- Rooms live in PartyKit storage, not a database; they're meant to be ephemeral. Finished-room history isn't kept after expiry.
- Moderating user-written lies is left to the table; answers are length-capped and rendered as plain text, with no chat or persistence beyond the room.
- Content is deliberately modest (34 + 42 prompts). Adding packs is the easiest way to extend replay value.
- PartyKit 0.0.115 is what the lockfile pins; check current PartyKit docs if you upgrade.
- Browser E2E runs against the dev servers locally, not in CI. The workflow covers typecheck, reducer tests and the production build.
