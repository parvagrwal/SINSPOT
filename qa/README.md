# SINSPOT QA & Content Verification Harness

This directory holds SINSPOT's visual workbench, 60-day Foundry proof runner, and the 30-day multi-viewport Playwright Chromium QA harness (`qa/render.mjs`).

## Scripts

- **`npm run qa:content`** — Runs `qa/render.mjs` across **30 consecutive issues** (`day 0`–`29`) and 3 viewports (`320×568`, `390×844`, `880×512`).
- **`npm run qa:ui`** — Launches the interactive Visual Workbench (`qa/workbench.html`) at `http://localhost:4173`.
- **`npm run foundry`** — Runs the full 60-day solver + difficulty + variety Foundry suite (`qa/content/`).

## Prerequisites

- **Chromium binary:** Automatically discovered from `%LOCALAPPDATA%/ms-playwright/chromium-*` (Playwright Chromium cache), Chrome, or Edge.
- No extra runtime dependencies are needed outside the repo's `node_modules`.

## What `npm run qa:content` Checks

For every issue `day 0..29` at `320×568`, `390×844`, and `880×512`:

1. **Evidence box visibility & framing:** Every injected sin node renders visibly inside the phone frame without HUD occlusion and measures `>= 24×24px` (or covers `>= 60%` of its frame bounds cleanly).
2. **Zero overlapping evidence rects:** Pairwise sin evidence bounding boxes never overlap (`<= 2px²`).
3. **Baseline contrast `>= 4.5:1`:** All baseline text/control nodes in the unmodified issue template meet WCAG `4.5:1` minimum contrast against their effective blended background.
4. **Zero baseline overflow:** Unmodified baselines exhibit zero horizontal overflow at all 3 viewports (plus zero inline `StartCard` overflow at `880×512`).
5. **L2 low-contrast floor `>= 1.6:1`:** Every `sin-low-contrast` defect stays subtly legible (`>= 1.6:1`) rather than invisible.

## Outputs (`qa/out/`)

- `qa/out/report.json` — Per-issue, per-viewport pass/fail report and measured contrast/layout telemetry.
- `qa/out/contact-sheet-320x568.png`
- `qa/out/contact-sheet-390x844.png`
- `qa/out/contact-sheet-880x512.png`
