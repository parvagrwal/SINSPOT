# SINSPOT

Daily UX-bug spotting game built on **Devvit Web** Interactive Posts for Reddit (`sinspot`).

Every UTC day at `00:00 UTC`, one mock mobile app screen hides deliberate UX defects ("sins") drawn from real design principles and failure modes. Players tap broken elements before taking three strikes (`MAX_STRIKES = 3`).

## How It Works

- **Tap to Audit:** Spot all hidden UX sins (tiers `L1`, `L2`, `L3`) on an interactive product screen inside Reddit. Three wrong taps ends the round.
- **Safety Net Hint:** After `45s` of active idle time (`HINT_IDLE_MS = 45_000`), players can reveal one unfound target zone without a strike.
- **Weekly Difficulty Curve:**
  - **Monday:** 3 sins (`3×L1`)
  - **Tuesday:** 3 sins (`2×L1`, `1×L2`)
  - **Wednesday:** 4 sins (`2×L1`, `2×L2`)
  - **Thursday:** 4 sins (`1×L1`, `2×L2`, `1×L3`)
  - **Friday:** 5 sins (`2×L1`, `2×L2`, `1×L3`)
  - **Saturday:** 5 sins (`1×L1`, `3×L2`, `1×L3`)
  - **Sunday ("Sunday Audit"):** 5 sins (`1×L1`, `2×L2`, `2×L3`)
- **14 App Archetypes (`src/server/content/archetypes/`):** Food Checkout, Bank Transfer, Music Player, Shopping Cart, Ride Summary, Streaming Episode, Fitness Summary, Boarding Pass, Calendar Event, Weather Dashboard, Chat Thread, Profile Settings, Signup Form, and Transit Departures.
- **Practice Archive:** Replay up to 14 past issues (`ARCHIVE_LIMIT = 14`) in Practice Mode without affecting daily streaks or community stats.
- **Community & Leaderboard:** Includes a once-per-day Worst-Sin poll (`POST /api/vote`), community completion benchmarks, and a top-clean-sweep daily leaderboard (usernames resolved live at read time).

## Architecture & Devvit Compliance

- **Runtime:** Devvit Web (`@devvit/web`), React 19, Vite, Hono, Tailwind CSS, TypeScript, Node `>= 24.0.0`.
- **Client Surfaces:** Inline compact preview (`splash.html`) and expanded game webview (`game.html`), with all client Devvit host calls isolated to `src/client/lib/host.ts`.
- **Server Endpoints (`src/server/routes/`):**
  - Public API: `/api/ping`, `/api/t12/templates`, `/api/init`, `/api/archive`, `/api/tap`, `/api/finish`, `/api/hint`, `/api/vote`, `/api/subscribe`
  - Internal Devvit handlers: `/internal/menu/*`, `/internal/form/*`, `/internal/scheduler/*`, `/internal/triggers/*`
- **Redis-Only State & Privacy:** All persistence lives in Devvit Redis. No external network `fetch`, LLMs, payments, or external CDN calls exist. Usernames and comment text are never stored in Redis; display names and avatars are resolved from Reddit at read time.
- **Reddit Compliance:**
  - App posts, daily comment pins, and streak flairs run as the app (`runAs: 'APP'`); `runAs: 'USER'` is never used.
  - Score sharing copies/shares text via clipboard or Web Share — players paste their own score cards.
  - Zero free-text user inputs (`<input>`, `<textarea>`, `contentEditable`), zero external links outside Reddit, and zero hardcoded Snoo IP assets.
- **Resilience:**
  - Client taps auto-retry once (`350ms`) on transient network/`5xx` errors and present a non-strike `Retry tap` margin callout on failure.
  - Redis write/quota failures degrade gracefully (`saved: false` surfaced to the player on `/api/tap` and `/api/finish`; `POST /api/vote` returns structured `503 RATE_LIMITED`).
  - Missing `postData` falls back through `loadPostMetaById` and `todayDay`.
  - Post deletion hits `/internal/triggers/on-post-delete` to clean `postMeta` and `postMap` entries (`clearPostByPostId`).

## Typography & Icons

- **Self-hosted `.woff2` fonts in `public/fonts/`** (SIL OFL 1.1; zero external font requests):
  - **Ortica** (`Ortica-Linear.woff2`, `Ortica-Angular.woff2`)
  - **Apfel Grotezk** (`ApfelGrotezk-Regular.woff2`, `ApfelGrotezk-Mittel.woff2`, `ApfelGrotezk-Fett.woff2`)
  - **Commit Mono** (`CommitMono-400.woff2`, `CommitMono-700.woff2`)
  - **Excalifont** (`Excalifont-Regular.woff2`)
- **Icons:** `lucide-react`

## Commands

- `npm run dev` — Run `devvit playtest` in a test subreddit.
- `npm run test:types` — Run TypeScript typechecking (`tsc --build`).
- `npm run lint` — Run ESLint across `src/**/*.{ts,tsx}`.
- `npm test` — Run all automated tests (`tests/**/*.test.ts`).
- `npm run qa:content` — Run scene and content QA verification.
- `npm run qa:ui` — Launch the local visual workbench (`qa/vite.config.ts`).
- `npm run build` — Build client and server bundles (`vite build`).
- `npm run deploy` — Typecheck, lint, and upload a private build via `devvit upload` (do not run `devvit publish` for private hackathon builds).

## License

Codebase license: BSD-3-Clause (see [LICENSE](./LICENSE)).
