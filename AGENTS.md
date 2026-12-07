# AGENTS.md — SINSPOT

Rules for any AI agent working in this repo. These rules override convenience and habit. If a rule here conflicts with the locked plan, stop and ask Parv — do not pick one silently.

**Project:** SINSPOT (app slug `sinspot`) — a daily game for Reddit's Game of the Day Hackathon, built on Devvit Web with Interactive Posts. Every day, one mock app screen hides deliberate UX sins; the player taps the sins. Three wrong taps ends the round.
**Locked plan:** `SINSPOT-Visual-First-Implementation-Plan-FINAL.md` — follow its task order (T01–T38, plus T27.5 Reddity Depth Pass) carefully. Do not re-open locked visual/product decisions without Parv's sign-off.
**Roles:** Parv designs, directs, reviews, tests, and deploys. AI tools implement. Describe Parv as the architect/builder, never as the person who typed every line.

## Execution order — the gate

1. **Visuals first.** Complete all Phase B visual work (fonts, tokens, SVG proof marks, start card, play HUD, result card, all states, renderer kit, all 14 screen templates) before writing any game logic, Redis, or scheduler code.
2. **Hard gate at T12.** Do not start Phase C until Parv has reviewed the visual workbench and the live `devvit playtest` preview and explicitly signed off.
3. Work tasks cleanly in order. Behind schedule at the 22:00 IST checkpoint: apply the plan's cut list (§10.2) in order, while keeping T27.5's restored Reddity community loops and Journeys telemetry intact.

## Git

- Do **not** run `git push` automatically; Parv pushes after reviewing commits.
- During task implementation (including T27.5), leave changes in the working tree for Parv to inspect and print the exact commit/rebase commands unless Parv explicitly requests git history reordering on a local branch (`T27.5` -> `T28` -> `T29`).

## Devvit — hard rules

- **Never** run `devvit publish`. Upload privately with `devvit upload` only; the app stays unpublished for this hackathon.
- Do **not** use `@devvit/public-api`.
- All client-side Devvit calls (including `@devvit/web/client` and `@devvit/analytics/client/reddit`) go through `src/client/lib/host.ts` — nowhere else.
- **Game state lives in Devvit Redis.** External non-Reddit `fetch`, LLMs, payments, and realtime remain disallowed.
- **Devvit Journeys enabled (T27.5):** `permissions.journeys: true` in `devvit.json` plus `@devvit/analytics/client/reddit` -> Hono `/api/telemetry/journey/*` -> `TelemetryPluginDefinition` is permitted and wired to real T20 round events, degrading silently if unallowlisted or in playtest.
- **Notifications audit (T27.5):** `@devvit/notifications` push notifications and Game Badges are an experimental, allowlist-gated beta (`PERMISSION_DENIED` until Reddit approves an app and its notification copy). Do **not** ship unapproved notification toggles or simulate alerts via spammy comments/PMs; rely on the daily `00:05 UTC` scheduled post, Journeys completion/progress signals, and the live UTC tomorrow hook on the Result Card.
- Never post or comment as the user (`runAs: 'USER'` is not used). Posts and the single daily discussion comment per post are made as the app. Sharing a result is clipboard/share-sheet only — the player pastes their own score card.
- Store no usernames or comment text in Redis. Resolve names from Reddit at read time.
- Capabilities the plan marks **UNVERIFIED** (such as sticky `comment.distinguish(true)`, streak flair, Snoovatar, subscribe, Journeys receipts) must be tested in `r/sinspot_dev` with silent fallbacks in place. Never present an unverified or denied Devvit API as working.

## Names and facts — do not invent

- Game name: **SINSPOT**. Stamp text: `SINSPOTTED`.
- `r/sinspot_dev` is the playtest subreddit configured in `devvit.json` (`dev.subreddit`).
- `r/sinspot_daily` is the planned public demo subreddit target; treat it as unconfirmed until explicitly created/verified live.
- Fonts are self-hosted `.woff2` in `public/fonts/` (Ortica, Apfel Grotezk, Commit Mono, Excalifont — SIL OFL 1.1, keep each licence file). No external font or CDN calls.

## Done means verified

A task is done only when its `Verify` step passes with the expected result:
- `npm run build`, `npm run test:types`, and `npm test` all green.
- Playtest means a **real Reddit post** (including `r/sinspot_dev` full-day verification for T27.5), not localhost.
- Report observed platform receipts and behaviors honestly (categorized cleanly per system); never claim a pass you did not see.

## Deadline

- **Hard freeze: Tue 8 Dec 2026, 12:00 IST.** No code, font, template, or upload changes after this.
- **Submission deadline: Wed 9 Dec 2026, 07:30 IST** (Tue 8 Dec 18:00 PT) — Devpost form submitted (not draft) and the live demo post must both exist by then.
