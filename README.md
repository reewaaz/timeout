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
- **Zero-backend host mode (default)**: nothing to deploy beyond GitHub Pages. The room host's tab runs the authoritative game engine; phones exchange joins, actions and per-player views through two public MQTT-over-WebSocket brokers. The host room is checkpointed in `localStorage`, so refreshing the host phone resumes the room.
- **Optional Worker mode**: the same reducer can instead run as a [PartyServer](https://github.com/cloudflare/partykit/tree/main/packages/partyserver) Cloudflare Worker (Durable Object per room, server-side seats, timers and storage). Turn it on with `VITE_TRANSPORT=worker` and a Worker host — see [Deployment](#deployment).
- **One rule engine, redacted views**: scoring, timers, answer checks and `viewFor()` live in one pure TypeScript module used by both transports. Every guest phone gets a personalised view; the truth and other players' entries never reach a guest before reveal. (In host mode the host's tab holds the room authority; in Worker mode the server does.)
- **Reconnect-friendly**: a seat token lives in `localStorage`. Guests resume after a refresh or lock screen; the host's tab restores from its local checkpoint. Host controls move to the next connected player if the host drops in Worker mode.
- **34 sourced True Story prompts and 42 original Quick Wit prompts**, with source links shown at reveal. The game has no clinical content.
- **GitHub Actions** for CI and for deploying the PWA to GitHub Pages, with an optional Cloudflare Worker deploy when secrets are configured.

## Tech stack

| Piece | Choice |
| --- | --- |
| UI | React 19, TypeScript, hand-written CSS (Bricolage Grotesque + DM Sans via Fontsource) |
| Build | Vite 7 |
| PWA | `vite-plugin-pwa` (prompt-to-update service worker, generated manifest, offline app shell) |
| Realtime | Default: host-engine + `mqtt.js` over WSS to HiveMQ and EMQX public brokers. Optional: [PartyServer](https://github.com/cloudflare/partykit/tree/main/packages/partyserver) 0.5 Worker on Cloudflare (Durable Objects) with a `partysocket` client |
| Tests | Vitest unit tests of the pure game reducer, plus a Puppeteer multi-phone smoke test |

## Local development

Requires [Bun](https://bun.sh/) (the repo ships a `bun.lock`) and Node 20+. Chrome or Edge is only needed for the optional screenshot/E2E script. No accounts, environment variables or backend are required for the default mode.

```bash
bun install
bun run dev
```

Open `http://localhost:5173/`, tap **Start a room**, and join from another browser profile or phone using `http://<your-lan-ip>:5173/#/room/CODE` (the QR code points at whatever address the host opened the app on, so from a phone use the deployed site or your LAN address). In the default host mode, realtime traffic goes through public MQTT brokers, so once everyone has loaded the app, phones don't need to reach your dev machine for game messages.

### Optional: run the authoritative Worker locally

The PartyServer Worker is a second transport, not required for the default game. To develop against it:

```bash
# Terminal 1 — local Worker + Durable Object on http://localhost:1999 (no Cloudflare login needed)
bun run dev:party

# Terminal 2 — Vite with the Worker transport enabled
# PowerShell: $env:VITE_TRANSPORT = "worker"; $env:VITE_PARTY_HOST = "localhost:1999"; bun run dev
VITE_TRANSPORT=worker VITE_PARTY_HOST=localhost:1999 bun run dev
```

In Worker preview builds set `VITE_TRANSPORT=worker` and `VITE_PARTY_HOST=<worker host>`; see `.env.example`.

### Scripts

| Command | What it does |
| --- | --- |
| `bun run dev` | Vite dev server (host mode by default) |
| `bun run dev:party` | Optional local Cloudflare Worker / PartyServer room server on port 1999 via `wrangler dev` |
| `bun run typecheck` | `tsc --noEmit` across app, Worker, host engine, content and tests |
| `bun run test` | Vitest unit suite (22 tests) |
| `bun run build` | Typecheck + production PWA build to `dist/` |
| `bun run preview` | Serve the built `dist/` locally |
| `bun run test:e2e` | Puppeteer four-phone smoke test against a running dev/preview site (see below) |
| `bun run icons` | Re-render `public/icons/*.png` from `public/icons/icon.svg` |
| `bun run party:deploy` | Optional: deploy the Worker with `wrangler deploy` (after `bunx wrangler login`) |
| `bun run party:types` | Regenerate `worker-configuration.d.ts` from `wrangler.jsonc` after binding changes |

### Production-style preview

The production build lives under a base path (default `/timeout/`, matching the GitHub repo) so it behaves like a GitHub Pages project site. No environment is needed for host mode:

```bash
bun run build
bun run preview
# open http://localhost:4173/timeout/
```

### Multiplayer smoke test

With `bun run dev` running, the E2E script opens four isolated mobile browser contexts, joins them to one room, and plays a complete Mixed Bag game: writes, votes, reveals, refreshes the host and a guest mid-game, checks the podium and starts a rematch. It also writes screenshots to `.tmp/shots/`. In host mode the script talks to the real public brokers, so it also checks that the zero-backend path works.

```bash
node scripts/e2e.mjs http://127.0.0.1:5173/
```

Chrome/Edge is found automatically on Windows; elsewhere set `CHROME_PATH` to a Chrome/Chromium binary. The script is a development aid and is not part of the CI workflow.

## Project layout

```
content/             Prompt bank and source notes
  bluff.ts           34 True Story prompts
  wit.ts             42 Quick Wit prompts
  index.ts
party/
  game.ts            Pure reducer: rooms, rounds, scoring, awards, expiry (used by both modes)
  view.ts            Redacted per-player GameView builder (used by both modes)
  main.ts            Optional PartyServer Worker: Durable Object + WebSocket handlers + fetch
wrangler.jsonc       Worker, Durable Object binding and SQLite migration config
worker-configuration.d.ts  Generated Wrangler types (committed for CI)
shared/
  types.ts           Messages, views, limits
  config.ts          Timings, formats, avatars, scoring labels
src/
  App.tsx            Hash routing, session resuming, create/join flow
  hooks/
    usePartyConnection.ts   Picks host or Worker transport
    useMqttConnection.ts    Host-mode React hook (host engine + guest side)
    useWorkerConnection.ts  Optional PartyServer WebSocket hook
    connectionTypes.ts      Shared hook contracts
    useCountdown.ts         Server-corrected countdown
  lib/
    hostEngine.ts    Room authority that runs in the host's tab
    mqttBus.ts       Dual public MQTT broker transport
    hostStorage.ts   Host checkpoint in localStorage
    party.ts         Room codes, join links, transport switch
    storage.ts       Session/profile storage, install prompt
  components/        Landing, profile, lobby, round screens, podium
  styles.css         The whole look
public/icons/        SVG source + generated PNG icons
tests/game.test.ts   Reducer and redaction tests
scripts/             E2E and icon generation scripts
.github/workflows/   CI + Pages/optional Worker deploy
```

## How rooms stay in sync

Both transports use the same pure reducer (`party/game.ts`), the same redacted `viewFor()` and the same client protocol messages.

### Host mode (default, zero backend)

```
Host phone (React PWA)                        Guest phones (React PWA)
  HostEngine + reducer                           guest side of useMqttConnection
  localStorage checkpoint                              │
        │                                              │
        └──────► HiveMQ public broker  ◄───────────────┤   hello / actions → up
                 EMQX public broker    ◄───────────────┤   target syncs / session ← down
                 (MQTT over WSS, both)                 ┘
```

- **Authority on the host:** the host's tab creates the room, runs every reducer call (`joinRoom`, `submitAnswer`, `submitVote`, `startGame`, scoring, timers, rematch) and builds one `GameView` per guest. Guest phones only ever receive their own redacted sync.
- **Heartbeat protocol:** each guest has a random client id and publishes a `hello` (join or resume) every 2.5 seconds. The host replies with the guest's `session` plus a targeted `sync`. Actions (`submitAnswer`, `submitVote`, etc.) travel the same way and are validated by the host engine. Host replies tell a guest the host is alive; after 8 seconds of silence the guest shows its reconnecting state.
- **Dual brokers + dedupe:** every message is published to both brokers with a random envelope id. Either broker can deliver it; duplicates are ignored by id and a dead broker just adds a little chatter. The host listens on both and publishes each targeted view to both.
- **Presence:** a remote seat with no hello for 10 seconds is marked offline by the host, which also lets the lobby show who is still around. The next hello resumes the seat automatically.
- **Host checkpoint:** after every change the host engine writes the full room state to `localStorage`. Refreshing the host phone reloads the room, rebuilds guest bindings from their next hello, and carries on. If the host closes the tab for good, the room waits for them; host migration is a Worker-mode feature.
- **Honest limits:** host mode is built for a casual tea-break game. The public brokers are unauthenticated — anyone who knows the room topic could observe or inject traffic — and the prompt bank (including the truths) ships in the client bundle for the host engine. Seat links are random and guests only see redacted views, but don't use host mode for anything private or competitive. Use Worker mode when you need a real server boundary.

### Worker mode (optional, authoritative server)

```
Guest/Host phones (React PWA) ── WebSocket ──► PartyServer Worker on Cloudflare
   actions up, personalised state down           (one Durable Object per room code)
```

- **Seat auth and storage:** joining returns `{code, playerId, secret}`. Only the Worker checks secrets, scores rounds and holds state, persisting to Durable Object storage on every change. Finished rooms are kept for 6 hours; idle rooms expire after 24 hours.
- **Clocks:** deadlines are server timestamps. A countdown hitting zero sends `advanceIfDue`; the server accepts only the first one that is actually due. In host mode the host engine's one-second tick does the same job.
- **Host skips / late taps:** `hostAdvance` carries the round and phase it was meant for. A double-tap arriving after the game moved on is rejected as `STALE_ACTION` instead of skipping the next phase. Late answers or votes are rejected and the room is nudged forward; unanswered entries simply don't count.
- **Host migration:** if the host drops, controls move to the next connected player. Removed seats after a rematch get a `removed` message and their tokens stop working.

### Shared rules notes

- **Redacted views:** during writing, nobody (not even a sniper's rivals) sees the truth. During voting, the truth is an anonymous option alongside lies; authors and tallies are hidden until reveal.
- **Rematch:** only at the finished phase and host-only. Scores and stats reset, rounds clear, connected players stay, disconnected players are removed.

### PWA notes

- `vite-plugin-pwa` generates the manifest and Workbox service worker; the app shell, fonts and icons are precached, so opening the app offline works. Joining a room does not.
- Service worker updates use prompt mode: a small "A new version of Made-Up is ready" toast appears in the app; nothing reloads mid-game unless the player taps Refresh.
- Hash routing (`#/room/ABCDE`) keeps deep links working on GitHub Pages without a 404 fallback.
- The browser install prompt is captured and offered on the podium after the first finished game. iOS uses Share → Add to Home Screen (browsers there don't expose a prompt event).

## Deployment

**Default (host mode) needs only GitHub Pages** — no backend, secrets or repository variables are required. Optionally switch to an authoritative Cloudflare Worker later.

### 1. PWA → GitHub Pages (default host mode)

Push this project to a GitHub repository with `main` as the default branch. Then, in the repository:

1. **Settings → Pages → Build and deployment**: set Source to **GitHub Actions**. On a brand-new repository enable Pages once, for example: `gh api --method POST repos/<owner>/<repo>/pages -f build_type=workflow`.
2. Optionally add a `BASE_PATH` Actions variable if the site is not at `https://<owner>.github.io/<repo>/`: use `/` for a `<owner>.github.io` repository or a custom domain. Otherwise the workflow uses `/<repo-name>/`.
3. Leave `VITE_TRANSPORT` unset. Run the **Deploy** workflow (or push to `main`); the deployment URL is printed in the workflow summary.

Open the Pages URL, tap **Start a room**, and share the QR code or 5-letter code. The host's tab runs the room engine; phones talk through the public MQTT brokers.

### 2. Optional: authoritative Worker on Cloudflare

The hosted PartyKit platform shut down in October 2026, so the server mode runs as a [PartyServer](https://github.com/cloudflare/partykit/tree/main/packages/partyserver) Worker in your own Cloudflare account. Local `bun run dev:party` needs no login; deploying does.

```bash
bunx wrangler login      # once, in an interactive terminal on your machine
bun run party:deploy
```

The Worker name is `timeout` in `wrangler.jsonc`; change it there first if you already have a Worker with that name. Wrangler prints the deployed host, normally `https://timeout.<your-subdomain>.workers.dev`. Check it responds:

```bash
curl https://timeout.<your-subdomain>.workers.dev/parties/main/ABCDE
# {"ok":true,"service":"made-up","room":"ABCDE"}
```

Then switch the deployed PWA to it in **Settings → Secrets and variables → Actions → Variables**:

- `VITE_TRANSPORT` = `worker`
- `VITE_PARTY_HOST` = `timeout.<your-subdomain>.workers.dev` (no protocol, no trailing slash)

Rerun **Deploy**. To return to the default host mode, remove or blank `VITE_TRANSPORT`.

For automatic Worker deploys from GitHub Actions, add two repository secrets:

- `CLOUDFLARE_API_TOKEN` — a Cloudflare API token allowed to edit Workers (the "Edit Cloudflare Workers" template works)
- `CLOUDFLARE_ACCOUNT_ID` — your Cloudflare account ID

Without those secrets the Deploy workflow still publishes the PWA and simply notes that the Worker deploy was skipped.

Clients use `partysocket` and the `/parties/main/<room-code>` path, so only the host changes. The `v1` migration in `wrangler.jsonc` creates the SQLite-backed Durable Object class on first deploy. If you change the binding or class name, add a migration entry and run `bun run party:types` to refresh the committed `worker-configuration.d.ts`.

### Custom domain

Add the domain in GitHub Pages settings. For a custom domain at the site root, set the `BASE_PATH` repository variable to `/` so the manifest scope, icons and service worker align with the new URL. The Worker can stay on its `workers.dev` host or get its own custom domain in Cloudflare.

## Content

Prompts are compact data objects in `content/bluff.ts` and `content/wit.ts`, validated by the test suite: unique ids, every prompt has a `___` blank, each kind has at least 30 prompts, True Story prompts have a truth, note and `https://` source, and no duplicate truth variants.

- **True Story**: write a fill-in-the-blank statement with one unambiguous canonical `truth`. Put fair alternative spellings or wordings in `accepted`. Keep the wording paraphrased and plain — before adding a prompt, check that searching the exact wording doesn't hand over the answer. Keep the truth short enough to be a satisfying reveal, and make sure the note and source really back it up.
- **Quick Wit**: original, playful, safe for a mixed table. One clear blank is best; avoid prompts that need specific local knowledge to be funny.
- Keep content non-clinical and free of patient or personal information. The built-in test rejects a small list of clinical words so the game doesn't drift back toward work.
- In host mode the bank ships inside the client bundle so the host's tab can run the game; in Worker mode it lives in the Worker and prompt content is only sent to clients as part of views. Either way the repo is public, so a determined player can read ahead in the source. For a tea-break game that's usually fine. If spoilers matter, use Worker mode with the bank kept out of the public repo (for example via a private deploy step).

Icons are generated from `public/icons/icon.svg` with `bun run icons`; change the SVG and rerun if you rebrand.

## Known limits and good next steps

- No accounts, chat, emotes, custom decks, shared-screen host mode or offline multiplayer. The game is designed to be finished in one sitting.
- **Default host mode:** the host's tab must stay open and online for the room to progress; closing it pauses the game until the same host browser reopens it. There is no host migration. The public MQTT brokers are best-effort, unauthenticated infrastructure — anyone who knows the room topic could observe or inject messages, and a technically savvy host/guest could inspect traffic or the client bundle. It's fine for casual tea-break games, not for private or competitive use.
- **Worker mode:** avoids the public-broker and host-tab limits (server-held truth, seat auth, host migration, Durable Object storage), but needs a Cloudflare account and deploy. Deploying via `bun run party:deploy` requires an interactive `wrangler login` (or `CLOUDFLARE_API_TOKEN`). The hosted PartyKit service referenced by older docs is retired; do not use `partykit deploy`.
- Rooms are ephemeral in both modes: finished-room history isn't kept after expiry, and there is no database.
- Moderating user-written lies is left to the table; answers are length-capped and rendered as plain text, with no chat or persistence beyond the room.
- Content is deliberately modest (34 + 42 prompts). Adding packs is the easiest way to extend replay value.
- PartyServer 0.5.10 and Wrangler 4.110.0 are pinned in the lockfile; bump them together if you upgrade, and rerun `bun run party:types` if the Wrangler config changes. The Worker's newest supported compatibility date is `2026-07-01` with this Wrangler version.
- Browser E2E runs against a local dev/preview server (and real public brokers in host mode), not in CI. The workflow covers typecheck, reducer tests and the production build.
