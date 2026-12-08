# SINSPOT

Daily UX-bug spotting game built on **Devvit Web** Interactive Posts for Reddit (`sinspot`).

Every UTC day (`00:05 UTC` scheduled post, `00:00 UTC` puzzle rollover), one mock product screen hides deliberate UX defects ("sins") grounded in real UI layout, contrast, sizing, and hierarchy rules. Players spot and tap the broken elements inside the Reddit post before taking three strikes (`MAX_STRIKES = 3`).

---

## How to Play

1. **Inspect & Tap:** Open today’s post and tap **Start Audit**. Tap each broken UI element (`3–5` sins per issue depending on the day of week; use **1.25×** screen zoom or **AA** colorblind symbols in the footer whenever needed).
2. **First-Run Coach Mark:** New players (`totalPlayed === 0` on a fresh non-practice issue) see one `L1` sin ringed in red (`coachTargetId`) so the core mechanic is clear on tap one.
3. **3 Strikes Max (or 2 on Crowd Strict Days):** Wrong taps trigger a `120ms` shake, a Margin Note diagnostic, and cost one strike. Finding a sin marks it with a hand-drawn red oval and technical spec callout.
4. **Safety-Net Hint & Peer Pass Rescue:** After `45s` (`HINT_IDLE_MS = 45_000`) of active idle time, **Hint** unlocks without costing a strike. Whenever the daily pool holds donated passes, **PlayStage** displays a `🛡 Pass (N) waiting` standby bar from strike `0`, unlocking the pinned **`Final strike — 🛡 Peer Pass ready`** rescue banner and **`MarginNote`** redeem CTA at final strike (or after using your idle hint) with live `u/<donor>` attribution. Practice archive rounds preview available passes without decrementing the daily pool.
5. **One Result Card & Crowd Loops:** Finishing stamps the review sheet (`SINSPOTTED` / `CLOSED`), reveals the full Answer Key + Editorial Par, updates streaks (**Streak Shield** unlocks at `3+` days to absorb 1 missed day), records your **14-Screen Stamp Passport**, and opens two 1-tap votes: **Worst Sin Poll** and **Shape Tomorrow’s Issue** (`Type/Contrast`, `Targets/Layout`, or `2-Strike Strict Rule`).
6. **Practice Past Issues & Endless Audit Blitz:** Open **Practice past issues** to replay up to `14` earlier issues (`ARCHIVE_LIMIT = 14`) unscored, or launch **Endless Audit Blitz** for continuous randomized remix screens (`3` strikes total, tracks `blitzBest` without mutating daily streaks).

---

## Daily Puzzle & Weekday Difficulty Curve

Puzzles are generated deterministically from the UTC day index (`ANCHOR_UTC_ISO = 2026-12-03T00:00:00Z`) across **14 app archetypes** (`src/server/content/archetypes/`) and **18 pure sin transforms** (`L1`: 8, `L2`: 7, `L3`: 3):

- **Monday:** `3` sins (`3×L1`)
- **Tuesday:** `3` sins (`2×L1`, `1×L2`)
- **Wednesday:** `4` sins (`2×L1`, `2×L2`)
- **Thursday:** `4` sins (`1×L1`, `2×L2`, `1×L3`)
- **Friday:** `5` sins (`2×L1`, `2×L2`, `1×L3`)
- **Saturday:** `5` sins (`1×L1`, `3×L2`, `1×L3`)
- **Sunday ("Sunday Audit"):** `5` sins (`1×L1`, `2×L2`, `2×L3`)

**14 App Archetypes:** Food Checkout, Bank Transfer, Music Player, Shopping Cart, Ride Summary, Streaming Episode, Fitness Summary, Boarding Pass, Calendar Event, Weather Dashboard, Chat Thread, Profile Settings, Signup Form, and Transit Departures.

---

## Reddit-Native Integration & Graceful Fallbacks

- **Daily App Comment & Sticky (`runAs: 'APP'`):** Each daily post receives strictly one spoiler-free discussion prompt authored by `u/sinspot` (`ensureDailyDiscussionComment`), distinguished/stickied when permitted and degrading silently to un-stickied if rejected.
- **Spoiler-Free Score Sharing:** **Copy score card** copies a spoiler-free emoji grid (`🟩` / `🟥`), solve count, time, and strikes cleanly to the clipboard; **Share post** opens Reddit's native Share Sheet with clipboard fallback; **Open comments** links directly to the post thread.
- **Streak User Flair:** Syncs silently via `syncStreakFlairSilent` across `🔍 Sinspoter` (`1+`), `🔍 Sharp eye` (`3+`), `🔍 Week streak` (`7+`), `🔍 Fortnight` (`14+`), and `🔍 Month` (`30+`) while preserving non-SINSPOT custom user flairs.
- **Community Benchmark, Editorial Par & Polls:** Displays Editorial Par immediately and full subreddit average / hardest sin once `COMMUNITY_MIN_PLAYS = 3` plays exist. Includes a 1-vote-per-day Worst-Sin poll, **Shape Tomorrow’s Issue** Crowd Audit Focus vote (`day >= 7`), **Peer Pass** Clean-Sweep rescue pool, and Top-3 Fastest Clean Sweeps (`LEADERS_MIN_ENTRIES = 3`, server-verified timing bounds, live username resolution).
- **Subscribe with Fallback:** [devvit.json](./devvit.json) declares `permissions.reddit.asUser: ["SUBSCRIBE_TO_SUBREDDIT"]` (never `SUBMIT_POST` or `SUBMIT_COMMENT`). When Reddit denies `SUBSCRIBE_TO_SUBREDDIT` on private/unallowlisted apps or for guests, `handleSubscribe` displays a toast and navigates cleanly to `r/<subreddit>` so the visitor can tap **Join**.
- **Devvit Journeys Telemetry:** `permissions.journeys: true` wires `@devvit/analytics/client/reddit` -> `/api/telemetry/journey/*` -> `TelemetryPluginDefinition` to real round lifecycle events, degrading silently when telemetry is unrecorded on playtest/unpublished versions.

---

## Architecture & Endpoints

- **Runtime:** Devvit Web (`@devvit/web`, `@devvit/start`, `0.15.6`), React 19, Vite, Hono, Tailwind CSS v4, TypeScript, Node `>= 24.0.0`.
- **Client Entrypoints:**
  - `src/client/splash.html` / `src/client/splash.tsx` — compact `512px` inline Start Card (`touch-action: pan-y`, critical gzipped JS+CSS budget `< 90 KiB`).
  - `src/client/game.html` / `src/client/game.tsx` — expanded `100dvh` (`h-dvh`) audit canvas, HUD, Margin Notes, and Result Card.
  - `src/client/lib/host.ts` — sole client boundary importing `@devvit/web/client` and `@devvit/analytics/client/reddit`.
- **Server Routes (`src/server/routes/`):**
  - Public `/api/*`: `GET /api/ping`, `GET /api/t12/templates`, `GET /api/init`, `GET /api/archive`, `POST /api/tap`, `POST /api/finish`, `POST /api/hint`, `POST /api/vote`, `POST /api/focus-vote`, `POST /api/peer-pass/{donate,use}`, `GET /api/blitz/next`, `POST /api/blitz/tap`, `POST /api/subscribe`, `POST /api/telemetry/journey/{app-ready,start,progress,interaction,end}`.
  - Internal `/internal/*`: `/internal/menu/*` (post today, post specific day, reset today), `/internal/form/post-specific`, `/internal/scheduler/{daily-post,heal-post}` (`5 0 * * *` and `25 * * * *`), `/internal/triggers/{on-app-install,on-app-upgrade,on-post-delete}`.
- **Resilience:** Client tap requests auto-retry once (`350ms`) on transient network/`5xx` failures before surfacing a non-strike `Retry tap` margin note; Redis write/quota failures degrade gracefully to `saved: false`; missing `postData` recovers via `postMeta` then `todayDay`; post deletion cleans up `postMap` / `postMeta`.

---

## Project Layout

```text
devvit.json             Devvit Web config, permissions, scheduler crons, triggers, mod menus
public/fonts/           Self-hosted SIL OFL 1.1 .woff2 fonts (Ortica, Apfel Grotezk, Commit Mono, Excalifont)
qa/                     Local QA Workbench (vite.config.ts, WorkbenchApp.tsx) & 45-issue Chromium script (render.mjs)
src/shared/             Isomorphic puzzle constants, UTC day math, scene schema, API types
src/client/             Inline splash, expanded game, kit renderer, paper/cutting-mat CSS, host wrapper
src/server/             Hono routes, pure core domain/validation logic, archetypes, sins, Devvit & memory adapters
tests/                  Node test suites (T13–T30 & security/depth coverage via node:test + MemoryKv/MemoryRedditApi)
```

---

## Commands, Workbench & Devvit Setup

- `npm run dev` — Run `devvit playtest` against the configured `dev.subreddit` (`sinspot_dev`).
- `npm run qa:ui` — Launch the interactive local visual workbench (`qa/vite.config.ts`) with light/dark theme toggle, `320px`/`360px`/`880px` viewport presets, kit showcase, and template gallery.
- `npm run qa:content` — Render 45 consecutive issues (`day 0..44`, covering multi-cycle copy variants) in headless Chromium across `320×568`, `390×844`, and `880×512`, generating `qa/out/report.json` and contact sheets.
- `npm run test:types` — Run TypeScript typechecking (`tsc --build`).
- `npm run lint` — Run ESLint across `src/**/*.{ts,tsx}`.
- `npm test` — Run all automated tests (`tests/**/*.test.ts`).
- `npm run build` — Build production client (`dist/client/`) and server (`dist/server/`) bundles (`vite build`).
- `npm run deploy` — Run `test:types`, `lint`, and private `devvit upload` (**do not run `devvit publish` for private hackathon builds**).

---

## Data, Privacy & Compliance

- **Answer Key & Timing Integrity:** `/api/init` strips server-only `location` and raw `sinFlags` metadata (compiling neutral `fx-01..fx-14` styling codes server-side), uses a per-installation Redis salt (`installSalt`) for future days (`day >= 7`), and enforces server wall-clock bounds on Fastest Clean Sweep leaderboard entries.
- **Redis-Only Storage:** All game sessions, post mappings, daily aggregates, and streak/vote counters stay in Devvit Redis.
- **No Stored PII:** Usernames and comment text are never persisted in Redis; leaderboard usernames, Peer Pass donors, display names, and Snoovatars are resolved live from Reddit at read time.
- **Strict Sandbox Isolation:** Zero external `fetch()` calls, zero LLMs, zero external font/CDN URLs, zero free-text HTML inputs (`<input>`, `<textarea>`, `contentEditable`), zero paid gates, and zero Reddit IP assets.

---

## Typography & Third-Party Licences

- **Fonts (self-hosted `.woff2` in `public/fonts/`, SIL OFL 1.1, zero external font requests):**
  - **Ortica** (`Ortica-Linear.woff2`, `Ortica-Angular.woff2`)
  - **Apfel Grotezk** (`ApfelGrotezk-Regular.woff2`, `ApfelGrotezk-Mittel.woff2`, `ApfelGrotezk-Fett.woff2`)
  - **Commit Mono** (`CommitMono-400.woff2`, `CommitMono-700.woff2`)
  - **Excalifont** (`Excalifont-Regular.woff2`)
- **Packages:** `lucide-react` (ISC); React, React DOM, Hono, Tailwind CSS, Vite (MIT).
- **Codebase Licence:** BSD-3-Clause (see [LICENSE](./LICENSE)).

---

## Known Limitations (Unpublished Hackathon App)

- **Journeys Telemetry:** Private/unpublished Devvit versions return `JOURNEY_RECEIPT_DENIED_PLAYTEST` from Reddit's Telemetry service; client & server telemetry hooks degrade silently without impacting play.
- **One-Tap Subscribe (`SUBSCRIBE_TO_SUBREDDIT`):** Reddit requires per-app backend allowlisting for `asUser` subreddit subscription; when denied or logged out, SINSPOT notifies the player, opens `r/<subreddit>/` directly so the visitor can tap **Join**, and remembers that the subreddit page was opened (`Open r/<subreddit> ↗`) without falsely claiming native subscription succeeded.
- **Push Notifications / Game Badges:** `@devvit/notifications` is allowlist-gated (`PERMISSION_DENIED` until Reddit approves an app and notification copy), so retention relies on `00:05 UTC` scheduled posts and the Result Card UTC countdown rather than fake notification prompts or comment/PM workarounds.

---

**Architect & Builder:** Parv Agarwal (design, direction, verification, and deployment; implementation assisted by AI tooling).
