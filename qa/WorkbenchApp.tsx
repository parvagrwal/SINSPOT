import './qa.css';

import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ErrorState } from '../src/client/components/ErrorState';
import { PlayStage } from '../src/client/components/PlayStage';
import { ResultCard } from '../src/client/components/ResultCard';
import { StartCard } from '../src/client/components/StartCard';
import {
  MOCK_STATE_ORDER,
  MOCK_STATES,
  VIEWPORT_PRESETS,
  type MockScreenState,
  type ScreenStateId,
  type ViewportPresetId,
  type WorkbenchTheme,
} from '../src/client/fixtures/mockStates';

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

function WorkbenchStagePreview({
  state,
  replayKey,
  onSelectState,
}: {
  state: MockScreenState;
  replayKey: number;
  onSelectState: (id: ScreenStateId) => void;
}) {
  const [votedSinId, setVotedSinId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [subscribed, setSubscribed] = useState(false);

  const isInline = state.surfaceMode === 'inline';

  if (isInline) {
    return (
      <StartCard
        state={state}
        replayKey={replayKey}
        onStart={() =>
          onSelectState(state.round.status === 'clean-sweep' ? 'result-sweep' : 'active-play')
        }
        onPractice={() => onSelectState('practice')}
        onPlayToday={() => onSelectState('start-fresh')}
        onFallbackAction={() => onSelectState('start-fresh')}
      />
    );
  }

  if (state.error && state.error.code !== 'unsaved') {
    return (
      <ErrorState
        error={state.error}
        onPrimary={() => onSelectState('active-play')}
        onSecondary={() => onSelectState('result-sweep')}
      />
    );
  }

  const isFinished =
    state.round.status === 'clean-sweep' ||
    state.round.status === 'out-of-strikes' ||
    state.round.status === 'gave-up';

  if (isFinished) {
    const activeVote = votedSinId ?? state.community.userVoteId;
    const interactiveState: MockScreenState = {
      ...state,
      sins: state.sins.map((sin) => ({
        ...sin,
        votes: sin.votes + (votedSinId === sin.id && state.community.userVoteId !== sin.id ? 1 : 0),
      })),
      community: {
        ...state.community,
        userVoteId: activeVote,
      },
    };

    return (
      <ResultCard
        state={interactiveState}
        replayKey={replayKey}
        copied={copied}
        subscribed={subscribed}
        onCopyResult={() => setCopied(true)}
        onOpenComments={() => {}}
        onShare={() => {}}
        onSubscribe={() => setSubscribed((v) => !v)}
        onSignIn={() => onSelectState('result-sweep')}
        onVoteSin={(sinId) => setVotedSinId(sinId)}
        onSelectArchiveIssue={() => onSelectState('practice-result')}
        onPlayToday={() => onSelectState('start-fresh')}
      />
    );
  }

  return (
    <PlayStage
      state={state}
      replayKey={replayKey}
      onOpenGiveUp={() => onSelectState('give-up-confirm')}
      onCancelGiveUp={() => onSelectState('active-play')}
      onConfirmGiveUp={() => onSelectState('result-strikes')}
      onDismissCoachMark={() => onSelectState('active-play')}
      onDismissMarginNote={() => onSelectState('active-play')}
      onRequestHint={() => onSelectState('tap-feedback-hit')}
    />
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
              replayKey={replayKey}
              onSelectState={setStateId}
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
