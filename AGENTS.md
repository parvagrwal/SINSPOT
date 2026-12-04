# AGENTS.md — SINSPOT

Rules for any AI agent working in this repo. These rules override convenience and habit. If a rule here conflicts with the locked plan, stop and ask Parv — do not pick one silently.

**Project:** SINSPOT (app slug `sinspot`) — a daily game for Reddit's Game of the Day Hackathon, built on Devvit Web with Interactive Posts. Every day, one mock app screen hides deliberate UX sins; the player taps the sins. Three wrong taps ends the round.
**Locked plan:** `SINSPOT-Visual-First-Implementation-Plan-FINAL.md` — follow its task order (T01–T38) exactly. Do not re-open locked decisions in the plan.
**Roles:** Parv designs, directs, reviews, tests, and deploys. AI tools implement. Describe Parv as the architect/builder, never as the person who typed every line.

## Execution order — the gate

1. **Visuals first.** Complete all Phase B visual work (fonts, tokens, SVG proof marks, start card, play HUD, result card, all states, renderer kit, all 14 screen templates) before writing any game logic, Redis, or scheduler code.
2. **Hard gate at T12.** Do not start Phase C until Parv has reviewed the visual workbench and the live `devvit playtest` preview and explicitly signed off.
3. Work tasks in plan order, one at a time. Behind schedule at the 22:00 IST checkpoint: apply the plan's cut list (§10.2) in order. Never switch concepts, never extend hours silently.

## Git

- **Never** run `git add`, `git commit`, or `git push`.
- Prepare the files, run the checks, then print the exact commit command from the plan. Parv reviews the diff and commits himself.

## Devvit — hard rules

- **Never** run `devvit publish`. Upload privately with `devvit upload` only; the app stays unpublished for this hackathon.
- Do **not** use `@devvit/public-api`.
- All client-side Devvit calls go through `src/client/lib/host.ts` — nowhere else.
- State lives in **Devvit Redis only**. No external fetch, no LLMs, no payments, no push notifications, no Journeys, no realtime.
- Never post or comment as the user (`runAs: 'USER'` is not used). Posts and the discussion comment are made as the app. Sharing a result is clipboard-only — the player pastes their own score card.
- Store no usernames or comment text in Redis. Resolve names from Reddit at read time.
- Capabilities the plan marks **UNVERIFIED** must be tested with their stated fallback in place. Never present an unverified Devvit API as working.

## Names and facts — do not invent

- Game name: **SINSPOT**. Stamp text: `SINSPOTTED`.
- `r/sinspot_dev` is the auto-created playtest subreddit only.
- `r/sinspot_daily` is an **UNCONFIRMED placeholder** for the public demo subreddit. Do not treat it as created, free, or settled until T04 confirms it.
- Fonts are self-hosted `.woff2` in `public/fonts/` (Ortica, Apfel Grotezk, Commit Mono, Excalifont — SIL OFL 1.1, keep each licence file). No external font or CDN calls.

## Done means verified

A task is done only when its `Verify` step in the plan passes with the expected result:
- `npm run build` and `npm run test:types` clean, tests green.
- Playtest means a **real Reddit post**, not localhost.
- If a check fails, say so plainly with the actual output. Never claim a pass you did not see.

## Deadline

- **Hard freeze: Tue 8 Dec 2026, 12:00 IST.** No code, font, template, or upload changes after this.
- **Submission deadline: Wed 9 Dec 2026, 07:30 IST** (Tue 8 Dec 18:00 PT) — Devpost form submitted (not draft) and the live demo post must both exist by then.
