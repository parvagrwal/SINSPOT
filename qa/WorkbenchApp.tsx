import './qa.css';

import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  CornerCropMarks,
  DeviceStatusBar,
  MarginBracket,
  ProofArrow,
  ProofTile,
  RedPenOval,
  RubberStamp,
} from '../src/client/components/ProofMarks';
import {
  MOCK_STATE_ORDER,
  MOCK_STATES,
  VIEWPORT_PRESETS,
  type MockScreenState,
  type ScreenStateId,
  type ViewportPresetId,
  type WorkbenchTheme,
} from '../src/client/fixtures/mockStates';

function formatDuration(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function getInitialParam<T extends string>(
  key: string,
  validValues: readonly T[],
  fallback: T,
): T {
  const value = new URLSearchParams(window.location.search).get(key);
  if (value && (validValues as readonly string[]).includes(value)) {
    return value as T;
  }
  return fallback;
}

function MiniScreenSample({
  state,
  compact = false,
  replayKey,
}: {
  state: MockScreenState;
  compact?: boolean;
  replayKey: number;
}) {
  const foundIds = new Set(state.sins.filter((s) => s.found).map((s) => s.elementId));
  const showCoach = state.round.showCoachMark;
  const isShake = state.tapFeedback?.kind === 'miss';

  return (
    <div
      key={replayKey}
      className={`mock-screen-isolated rounded-xl overflow-hidden border border-[#d6d3cd] bg-[#ffffff] text-[#18181b] shadow-[var(--shadow-device)] ${
        isShake ? 'animate-miss-shake' : ''
      }`}
    >
      <DeviceStatusBar polarity={state.puzzle.polarity} notch={!compact} />
      <div className={compact ? 'px-3 pb-3 pt-1 space-y-2' : 'px-3.5 pb-3.5 pt-1.5 space-y-2.5'}>
        <div className="flex items-center justify-between border-b border-[#eceae4] pb-2">
          <div>
            <div className="text-[11px] font-bold tracking-tight text-[#18181b]">
              {state.isPractice ? 'Northstar Bank' : 'Bento & Bowl'}
            </div>
            <div className="text-[10px] text-[#71717a]">
              {state.isPractice ? 'Instant transfer · Checking' : 'Delivery in 20–30 min'}
            </div>
          </div>
          <div className="relative inline-flex items-center justify-center">
            <span className="inline-flex items-center justify-center w-5 h-5 rounded bg-[#f4f4f5] text-[10px] font-bold text-[#3f3f46]">
              ✎
            </span>
            {foundIds.has('edit-note-btn') && (
              <RedPenOval
                variant={1}
                className="absolute -inset-2 w-[calc(100%+16px)] h-[calc(100%+16px)]"
              />
            )}
          </div>
        </div>

        <div className="rounded-lg bg-[#fafaf9] border border-[#eceae4] p-2.5 space-y-1.5 text-[11px]">
          <div className="flex justify-between">
            <span className="text-[#52525b]">Spicy Katsu Bowl</span>
            <span className="font-medium">$16.50</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#a1a1aa]">Service fee</span>
            <span
              className={
                foundIds.has('service-fee-value')
                  ? 'relative font-medium text-[#a1a1aa] px-1'
                  : 'text-[#a1a1aa]'
              }
            >
              $3.25
              {foundIds.has('service-fee-value') && (
                <RedPenOval
                  variant={2}
                  className="absolute -inset-1.5 w-[calc(100%+12px)] h-[calc(100%+12px)]"
                />
              )}
            </span>
          </div>
          {!compact && (
            <div className="flex justify-between border-t border-[#eceae4] pt-1.5 font-semibold">
              <span>Total</span>
              <span>$19.75</span>
            </div>
          )}
        </div>

        <div className="relative overflow-visible">
          <div
            className={`relative rounded-lg bg-[#18181b] text-white text-center font-semibold text-xs py-2.5 ${
              compact ? 'translate-x-2' : 'translate-x-3'
            }`}
          >
            Place Order · $19.75
            {(foundIds.has('checkout-cta') || showCoach) && (
              <RedPenOval
                variant={0}
                className="absolute -inset-1.5 w-[calc(100%+12px)] h-[calc(100%+12px)]"
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function WorkbenchStagePreview({
  state,
  isWide,
  replayKey,
}: {
  state: MockScreenState;
  isWide: boolean;
  replayKey: number;
}) {
  const foundCount = state.sins.filter((s) => s.found).length;
  const isInline = state.surfaceMode === 'inline';

  if (state.loading) {
    return (
      <div className="surface-desk h-full w-full p-5 flex flex-col justify-between">
        <div className="flex items-center justify-between">
          <span className="font-display text-2xl">SINSPOT</span>
          <span className="font-spec text-[11px] uppercase px-2 py-0.5 rounded border border-[var(--border-hairline)] text-[var(--ink-secondary)]">
            {state.puzzle.issueCode} · {state.puzzle.dateLabel}
          </span>
        </div>
        <div className="surface-paper rounded-xl p-4 space-y-3 my-auto">
          <div className="h-4 w-3/4 rounded paper-shimmer" />
          <div className="h-3 w-1/2 rounded paper-shimmer" />
          <div className="h-40 w-full rounded-lg paper-shimmer" />
        </div>
        <div className="h-11 w-full rounded-lg paper-shimmer" />
      </div>
    );
  }

  if (state.error && state.error.code !== 'unsaved') {
    return (
      <div className="surface-desk h-full w-full p-5 flex items-center justify-center">
        <div className="surface-paper rounded-xl p-5 max-w-md w-full space-y-4">
          <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-3">
            <span className="font-display text-xl">SINSPOT</span>
            <span className="font-spec text-[11px] uppercase text-[var(--proof-red)]">
              {state.error.code === 'network' ? 'OFFLINE' : 'UNAVAILABLE'}
            </span>
          </div>
          <div className="space-y-1.5">
            <h2 className="font-display text-xl leading-tight">{state.error.title}</h2>
            <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">
              {state.error.message}
            </p>
          </div>
          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              className="min-h-11 px-4 rounded-lg bg-[var(--ink-primary)] text-[var(--bg-paper)] text-sm font-medium cursor-pointer"
            >
              {state.error.actionLabel}
            </button>
            {state.error.secondaryLabel && (
              <button
                type="button"
                className="min-h-11 px-4 rounded-lg border border-[var(--border-strong)] text-sm font-medium cursor-pointer"
              >
                {state.error.secondaryLabel}
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (isInline) {
    const isCompleted = state.round.status === 'clean-sweep';
    return (
      <div className="surface-desk h-full w-full p-4 sm:p-5 flex flex-col justify-between overflow-hidden">
        <div className="flex items-start justify-between gap-2">
          <div className={isWide ? 'flex items-baseline gap-2.5 min-w-0' : 'min-w-0'}>
            <span className="font-display text-2xl leading-none block sm:inline">SINSPOT</span>
            <span
              className={`font-spec text-[10.5px] text-[var(--ink-secondary)] whitespace-nowrap ${
                isWide ? '' : 'block mt-1'
              }`}
            >
              {state.puzzle.issueCode} · {state.puzzle.dateLabel}
            </span>
          </div>
          <span className="font-spec text-[10px] uppercase px-2 py-0.5 rounded border border-[var(--border-strong)] bg-[var(--bg-paper)] text-[var(--ink-secondary)] shrink-0">
            {state.isPractice ? 'PRACTICE · NOT SCORED' : state.puzzle.category}
          </span>
        </div>

        <div
          className={`my-auto grid gap-4 items-center ${
            isWide ? 'grid-cols-[1.1fr_0.9fr]' : 'grid-cols-1'
          }`}
        >
          <div className="space-y-3">
            <p className="text-sm leading-snug text-[var(--ink-primary)]">
              {isCompleted
                ? `Today’s audit logged: ${foundCount}/${state.puzzle.sinCount} sins in ${formatDuration(state.round.elapsedMs)}.`
                : state.puzzle.premise}
            </p>

            {isCompleted ? (
              <div className="surface-paper rounded-lg p-3 space-y-2">
                <div className="flex items-center gap-2">
                  {state.sins.map((sin) => (
                    <ProofTile
                      key={sin.id}
                      status={sin.found ? 'found' : 'missed'}
                      size="sm"
                    />
                  ))}
                  <span className="font-spec text-xs text-[var(--ink-secondary)] ml-auto">
                    NEXT IN {state.round.countdownUtc}
                  </span>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-spec text-[11px] px-2.5 py-1 rounded-full surface-paper text-[var(--ink-primary)]">
                  🔥 {state.user.streak}-DAY STREAK · BEST {state.user.bestStreak}
                </span>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                className="btn-press min-h-11 px-5 rounded-lg bg-[var(--proof-red)] hover:bg-[var(--proof-red-hover)] text-white text-sm font-bold tracking-tight shadow-[var(--shadow-btn-red)] cursor-pointer"
              >
                {isCompleted ? 'View Review' : 'Start Audit'}
              </button>
              <span className="text-xs underline text-[var(--ink-secondary)]">
                {state.isPractice ? 'Play today’s issue' : 'Practice past issues'}
              </span>
            </div>
          </div>

          <div className={isWide ? 'relative px-3.5' : 'relative px-4 max-w-[254px] mx-auto w-full'}>
            <div className="relative -rotate-[1.5deg]">
              <MiniScreenSample state={state} compact replayKey={replayKey} />
              <CornerCropMarks className="z-10" />
              <span className="z-20 absolute -top-2.5 right-2 rotate-[1.5deg] font-spec text-[10px] font-bold px-2 py-0.5 rounded bg-[var(--proof-red)] text-white border border-white/25 shadow-[var(--shadow-tag)]">
                {state.puzzle.sinCount} SINS HIDING
              </span>
            </div>
          </div>
        </div>

        <div className="proof-rule flex items-center justify-between gap-2 text-[11px] text-[var(--ink-muted)] pt-2">
          <span className="truncate">by u/{state.puzzle.builderName}</span>
          <span className="font-spec shrink-0">{state.puzzle.productName}</span>
        </div>
      </div>
    );
  }

  const isFinished =
    state.round.status === 'clean-sweep' ||
    state.round.status === 'out-of-strikes' ||
    state.round.status === 'gave-up';

  if (isFinished) {
    const isSweep = state.round.status === 'clean-sweep';
    return (
      <div className="surface-desk h-full w-full overflow-y-auto p-4 sm:p-5">
        <div className="max-w-2xl mx-auto surface-paper rounded-xl p-4 sm:p-5 space-y-3.5">
          {state.error?.code === 'unsaved' && (
            <div className="rounded-lg border border-[var(--warning-ochre)] bg-[var(--warning-ochre-soft)] px-3 py-2 text-xs">
              <strong className="font-medium">{state.error.title}:</strong> {state.error.message}
            </div>
          )}

          <div className="flex items-start justify-between gap-3 border-b border-[var(--border-hairline)] pb-3">
            <div>
              <div className="font-spec text-[11px] text-[var(--ink-secondary)]">
                {state.puzzle.issueCode} · {state.puzzle.dateLabel} · {state.puzzle.category}
              </div>
              <h2 className="font-display text-2xl mt-0.5">
                {isSweep ? 'Clean Sweep' : 'Out of Strikes'}
              </h2>
              <div className="font-spec text-xs text-[var(--ink-secondary)] mt-1">
                {foundCount}/{state.puzzle.sinCount} SINS · {formatDuration(state.round.elapsedMs)} ·{' '}
                {state.round.strikes} STRIKE{state.round.strikes === 1 ? '' : 'S'}
              </div>
            </div>
            <RubberStamp
              key={replayKey}
              text={isSweep ? 'SINSPOTTED' : 'CLOSED'}
              subtext={
                isSweep
                  ? `${state.puzzle.issueCode} · CLEAN SWEEP`
                  : `${state.round.strikes}/3 STRIKES`
              }
              tone={isSweep ? 'red' : 'ochre'}
              animated
              className="shrink-0"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              {state.sins.map((sin) => (
                <ProofTile
                  key={sin.id}
                  status={sin.found ? 'found' : 'missed'}
                  size="md"
                  animated={sin.found}
                />
              ))}
            </div>

            {state.user.loggedIn ? (
              <div className="font-spec text-xs">
                u/{state.user.username} · 🔥 {state.user.streak}-DAY STREAK · BEST{' '}
                {state.user.bestStreak}
              </div>
            ) : (
              <button
                type="button"
                className="btn-press min-h-11 px-3.5 rounded-lg border border-[var(--proof-red)] text-[var(--proof-red)] text-xs font-bold cursor-pointer"
              >
                Sign in to save your streak
              </button>
            )}
          </div>

          <div className="surface-paper-sunk rounded-lg px-3 py-2 text-xs text-[var(--ink-secondary)]">
            {state.community.plays < 3 ? (
              <span>
                Early desk check: {state.community.plays} plays so far — community stats unlock at
                3 plays.
              </span>
            ) : (
              <span>
                r/sinspot_daily today: avg {state.community.avgFound}/{state.community.totalSins} ·{' '}
                {state.community.plays} plays · most missed:{' '}
                <strong className="text-[var(--ink-primary)]">
                  {state.community.mostMissedTitle} ({state.community.mostMissedPct}%)
                </strong>
              </span>
            )}
          </div>

          <div className="space-y-2">
            <div className="font-spec text-[11px] uppercase text-[var(--ink-secondary)]">
              Marked-up Answer Key
            </div>
            {state.sins.map((sin) => (
              <div
                key={sin.id}
                className="rounded-lg border border-[var(--border-hairline)] p-2.5 flex items-start gap-2.5"
              >
                <ProofTile status={sin.found ? 'found' : 'missed'} size="sm" />
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-margin text-sm text-[var(--proof-red)]">{sin.title}</span>
                    <span className="font-spec text-[10px] px-1.5 py-0.5 rounded bg-[var(--bg-paper-sunk)] text-[var(--ink-secondary)]">
                      {sin.spec}
                    </span>
                  </div>
                  <div className="text-xs text-[var(--ink-secondary)]">
                    {sin.location} — {sin.reason}
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-0.5">
            <button
              type="button"
              className="btn-press min-h-11 rounded-lg bg-[var(--ink-primary)] text-[var(--bg-paper)] shadow-[var(--shadow-btn-ink)] text-xs font-bold cursor-pointer"
            >
              Copy result
            </button>
            <button
              type="button"
              className="btn-press min-h-11 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-paper-elevated)] text-xs font-medium cursor-pointer"
            >
              Open comments
            </button>
            <button
              type="button"
              className="btn-press min-h-11 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-paper-elevated)] text-xs font-medium cursor-pointer"
            >
              Share
            </button>
            <button
              type="button"
              className="btn-press min-h-11 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-paper-elevated)] text-xs font-medium cursor-pointer"
            >
              Subscribe
            </button>
          </div>

          <div className="proof-rule-dashed flex items-center justify-between text-xs text-[var(--ink-muted)] pt-2">
            <span>{state.tomorrowHook}</span>
            <span className="underline">Practice past issues</span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="surface-desk h-full w-full flex flex-col justify-between overflow-hidden">
      <header className="surface-paper border-x-0 border-t-0 px-4 py-2.5 flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5">
          <span className="font-display text-lg">SINSPOT</span>
          <span className="font-spec text-xs text-[var(--ink-secondary)]">
            {state.puzzle.issueCode}
          </span>
        </div>
        <div className="flex items-center gap-3 font-spec text-xs">
          <span className="font-bold text-[var(--approval-forest)]">
            {foundCount}/{state.puzzle.sinCount} FOUND
          </span>
          <span>{formatDuration(state.round.elapsedMs)}</span>
          <div className="flex items-center gap-1" aria-label="Strikes">
            {[0, 1, 2].map((idx) => (
              <span
                key={idx}
                className={`w-2.5 h-2.5 rounded-full border ${
                  idx < state.round.strikes
                    ? 'bg-[var(--proof-red)] border-[var(--proof-red)]'
                    : 'border-[var(--border-strong)]'
                }`}
              />
            ))}
          </div>
        </div>
      </header>

      <main className="flex-1 overflow-y-auto px-4 py-4 flex flex-col items-center justify-center gap-3">
        <div className="w-full max-w-[300px]">
          <MiniScreenSample state={state} replayKey={replayKey} />
        </div>

        {state.round.showCoachMark && (
          <div className="surface-tag rounded-lg px-3 py-2 max-w-[300px] w-full flex items-center gap-2.5">
            <ProofArrow direction="up" className="w-6 h-7 shrink-0" />
            <div className="text-xs">
              <div className="font-margin text-sm text-[var(--proof-red)]">
                This button runs off the edge. Tap it!
              </div>
              <div className="font-spec text-[10px] text-[var(--ink-secondary)]">
                3 WRONG TAPS ENDS THE ROUND
              </div>
            </div>
          </div>
        )}

        {state.tapFeedback && (
          <div className="surface-tag rounded-lg px-3 py-2 max-w-[300px] w-full flex items-center gap-2">
            <MarginBracket
              side="left"
              color={
                state.tapFeedback.kind === 'hit' ? 'var(--proof-red)' : 'var(--warning-ochre)'
              }
              className="w-3.5 h-9 shrink-0"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span
                  className="font-margin text-sm"
                  style={{
                    color:
                      state.tapFeedback.kind === 'hit'
                        ? 'var(--proof-red)'
                        : 'var(--warning-ochre)',
                  }}
                >
                  {state.tapFeedback.headline}
                </span>
                {state.tapFeedback.spec && (
                  <span className="font-spec text-[10px] text-[var(--ink-secondary)]">
                    {state.tapFeedback.spec}
                  </span>
                )}
              </div>
              <div className="text-xs text-[var(--ink-secondary)]">{state.tapFeedback.detail}</div>
            </div>
          </div>
        )}
      </main>

      <footer className="surface-paper border-x-0 border-b-0 px-4 py-2 flex items-center justify-between shrink-0">
        <button
          type="button"
          className="min-h-11 px-3 text-xs font-medium text-[var(--ink-secondary)] cursor-pointer"
        >
          Give up
        </button>
        {state.round.hintAvailable ? (
          <button
            type="button"
            className="min-h-11 px-3.5 rounded-full border border-[var(--warning-ochre)] text-[var(--warning-ochre)] text-xs font-bold cursor-pointer"
          >
            Hint available
          </button>
        ) : (
          <span className="font-spec text-[11px] text-[var(--ink-muted)]">TAP THE SINS</span>
        )}
      </footer>
    </div>
  );
}

export function WorkbenchApp() {
  const [stateId, setStateId] = useState<ScreenStateId>(() =>
    getInitialParam('state', MOCK_STATE_ORDER, 'start-fresh'),
  );
  const [viewportId, setViewportId] = useState<ViewportPresetId>(() =>
    getInitialParam(
      'viewport',
      ['inline-mobile', 'inline-desktop', 'expanded-mobile', 'expanded-modal'] as const,
      'inline-mobile',
    ),
  );
  const [theme, setTheme] = useState<WorkbenchTheme>(() =>
    getInitialParam('theme', ['light', 'dark'] as const, 'light'),
  );
  const [fitToWindow, setFitToWindow] = useState(true);
  const [replayKey, setReplayKey] = useState(0);
  const [windowWidth, setWindowWidth] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1280,
  );

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    const onResize = () => setWindowWidth(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const currentState = MOCK_STATES[stateId];
  const currentPreset =
    VIEWPORT_PRESETS.find((preset) => preset.id === viewportId) ?? VIEWPORT_PRESETS[0]!;
  const stateIdx = MOCK_STATE_ORDER.indexOf(stateId);

  const stepState = (delta: number) => {
    const nextIdx = (stateIdx + delta + MOCK_STATE_ORDER.length) % MOCK_STATE_ORDER.length;
    const nextId = MOCK_STATE_ORDER[nextIdx];
    if (nextId) {
      setStateId(nextId);
    }
  };

  const availableWidth = Math.max(280, windowWidth - 48);
  const scale =
    fitToWindow && currentPreset.width > availableWidth
      ? Math.min(1, availableWidth / currentPreset.width)
      : 1;

  return (
    <div
      data-theme={theme}
      className="surface-desk min-h-screen flex flex-col text-[var(--ink-primary)]"
    >
      <header className="sticky top-0 z-30 surface-paper border-x-0 border-t-0 px-4 py-2.5">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="font-display text-lg leading-none">SINSPOT</span>
            <span className="font-spec text-[11px] uppercase px-2 py-0.5 rounded bg-[var(--bg-paper-sunk)] border border-[var(--border-hairline)] text-[var(--ink-secondary)]">
              QA Workbench
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Screen state selector */}
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label="Previous state"
                onClick={() => stepState(-1)}
                className="h-9 px-2.5 rounded-md border border-[var(--border-strong)] bg-[var(--bg-paper-elevated)] font-spec text-xs cursor-pointer"
              >
                ‹
              </button>
              <label htmlFor="wb-state-select" className="sr-only">
                Screen State
              </label>
              <select
                id="wb-state-select"
                value={stateId}
                onChange={(e) => setStateId(e.target.value as ScreenStateId)}
                className="h-9 px-2.5 rounded-md border border-[var(--border-strong)] bg-[var(--bg-paper-elevated)] text-xs font-medium text-[var(--ink-primary)] cursor-pointer"
              >
                {MOCK_STATE_ORDER.map((id) => (
                  <option key={id} value={id}>
                    {MOCK_STATES[id].label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                aria-label="Next state"
                onClick={() => stepState(1)}
                className="h-9 px-2.5 rounded-md border border-[var(--border-strong)] bg-[var(--bg-paper-elevated)] font-spec text-xs cursor-pointer"
              >
                ›
              </button>
            </div>

            {/* Viewport preset selector */}
            <div
              role="group"
              aria-label="Viewport size"
              className="inline-flex rounded-md border border-[var(--border-strong)] bg-[var(--bg-paper-sunk)] p-0.5"
            >
              {VIEWPORT_PRESETS.map((preset) => {
                const active = preset.id === viewportId;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setViewportId(preset.id)}
                    className={`h-8 px-2.5 rounded text-[11px] font-spec cursor-pointer transition-colors ${
                      active
                        ? 'bg-[var(--ink-primary)] text-[var(--bg-paper)] font-bold'
                        : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            {/* Theme toggle */}
            <div
              role="group"
              aria-label="Theme"
              className="inline-flex rounded-md border border-[var(--border-strong)] bg-[var(--bg-paper-sunk)] p-0.5"
            >
              {(['light', 'dark'] as const).map((mode) => {
                const active = mode === theme;
                return (
                  <button
                    key={mode}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setTheme(mode)}
                    className={`h-8 px-2.5 rounded text-[11px] font-spec uppercase cursor-pointer transition-colors ${
                      active
                        ? 'bg-[var(--proof-red)] text-white font-bold'
                        : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                    }`}
                  >
                    {mode}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setFitToWindow((v) => !v)}
              aria-pressed={fitToWindow}
              className="h-9 px-2.5 rounded-md border border-[var(--border-strong)] bg-[var(--bg-paper-elevated)] font-spec text-[11px] cursor-pointer"
            >
              {fitToWindow ? 'FIT: ON' : 'FIT: 1:1'}
            </button>

            <button
              type="button"
              onClick={() => setReplayKey((k) => k + 1)}
              className="h-9 px-3 rounded-md border border-[var(--border-strong)] bg-[var(--bg-paper-elevated)] font-spec text-[11px] cursor-pointer"
            >
              Replay Anim
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 flex flex-col items-center px-6 py-5 gap-4">
        <div className="w-full max-w-4xl flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <span className="font-spec px-1.5 py-0.5 rounded bg-[var(--bg-paper-sunk)] border border-[var(--border-hairline)] text-[var(--ink-secondary)]">
              {currentState.sectionRef}
            </span>
            <span className="font-medium">{currentState.description}</span>
          </div>
          <span className="font-spec text-[var(--ink-secondary)]">
            {currentPreset.width}×{currentPreset.height}px · {currentPreset.surface.toUpperCase()}
            {scale < 1 ? ` · SCALE ${Math.round(scale * 100)}%` : ''}
          </span>
        </div>

        <div
          style={{
            width: Math.round(currentPreset.width * scale),
            height: Math.round(currentPreset.height * scale),
          }}
          className="relative shrink-0"
        >
          <div
            data-testid="workbench-viewport"
            data-theme={theme}
            style={{
              width: currentPreset.width,
              height: currentPreset.height,
              transform: scale < 1 ? `scale(${scale})` : undefined,
              transformOrigin: 'top left',
            }}
            className="rounded-xl overflow-hidden border border-[var(--border-strong)] shadow-[var(--shadow-device)] bg-[var(--bg-desk)]"
          >
            <WorkbenchStagePreview
              state={currentState}
              isWide={currentPreset.width >= 640}
              replayKey={replayKey}
            />
          </div>
        </div>
      </main>
    </div>
  );
}

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(
    <StrictMode>
      <WorkbenchApp />
    </StrictMode>,
  );
}
