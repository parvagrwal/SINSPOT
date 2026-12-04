import './index.css';

import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { PlayStage } from './components/PlayStage';
import {
  MOCK_STATE_ORDER,
  MOCK_STATES,
  type MockScreenState,
  type ScreenStateId,
} from './fixtures/mockStates';
import { getHostContext } from './lib/host';

function createInitialGameState(): MockScreenState {
  const host = getHostContext();
  let stateId: ScreenStateId = 'coach-mark';

  if (typeof window !== 'undefined') {
    const param = new URLSearchParams(window.location.search).get('state');
    if (param && (MOCK_STATE_ORDER as readonly string[]).includes(param)) {
      stateId = param as ScreenStateId;
    }
  }

  const base = MOCK_STATES[stateId];
  return {
    ...base,
    user: {
      ...base.user,
      username: host.username ?? base.user.username,
      loggedIn: host.isReddit ? Boolean(host.username) : base.user.loggedIn,
    },
  };
}

export function App() {
  const [state, setState] = useState<MockScreenState>(createInitialGameState);
  const [replayKey, setReplayKey] = useState(0);
  const [activeHint, setActiveHint] = useState<string | undefined>(undefined);

  useEffect(() => {
    if (state.round.status !== 'playing') return;
    const id = window.setInterval(() => {
      setState((prev) =>
        prev.round.status === 'playing' && !prev.round.showGiveUpConfirm
          ? {
              ...prev,
              round: {
                ...prev.round,
                elapsedMs: prev.round.elapsedMs + 1000,
              },
            }
          : prev,
      );
    }, 1000);
    return () => window.clearInterval(id);
  }, [state.round.status]);

  const handleTapElement = (elementId: string) => {
    if (state.round.status !== 'playing') return;
    setActiveHint(undefined);

    const matchedSin = state.sins.find((s) => s.elementId === elementId);
    if (matchedSin) {
      if (matchedSin.found) return;
      const nextSins = state.sins.map((s) =>
        s.id === matchedSin.id ? { ...s, found: true, foundAtMs: state.round.elapsedMs } : s,
      );
      const allFound = nextSins.every((s) => s.found);
      setReplayKey((k) => k + 1);
      setState((prev) => ({
        ...prev,
        sins: nextSins,
        round: {
          ...prev.round,
          showCoachMark: false,
          status: allFound ? 'clean-sweep' : 'playing',
        },
        tapFeedback: {
          kind: 'hit',
          headline: matchedSin.title,
          spec: matchedSin.spec,
          detail: matchedSin.reason,
          targetElementId: matchedSin.elementId,
        },
      }));
      return;
    }

    const nextStrikes = Math.min(state.round.maxStrikes, state.round.strikes + 1);
    const outOfStrikes = nextStrikes >= state.round.maxStrikes;
    setReplayKey((k) => k + 1);
    setState((prev) => ({
      ...prev,
      round: {
        ...prev.round,
        strikes: nextStrikes,
        showCoachMark: false,
        status: outOfStrikes ? 'out-of-strikes' : 'playing',
      },
      tapFeedback: {
        kind: 'miss',
        headline: 'Not a sin',
        spec: `STRIKE ${nextStrikes} OF ${state.round.maxStrikes}`,
        detail: 'That element passes spacing, contrast, and target checks.',
      },
    }));
  };

  return (
    <div className="h-dvh w-full overflow-hidden">
      <PlayStage
        state={state}
        replayKey={replayKey}
        activeHint={activeHint}
        onTapElement={handleTapElement}
        onDismissCoachMark={() =>
          setState((prev) => ({
            ...prev,
            round: { ...prev.round, showCoachMark: false },
          }))
        }
        onDismissMarginNote={() => {
          setActiveHint(undefined);
          setState((prev) => {
            const { tapFeedback: _omit, ...rest } = prev;
            return rest;
          });
        }}
        onRequestHint={() =>
          setActiveHint(
            state.round.hintText ?? 'Inspect small interactive icons and subtle fee contrast.',
          )
        }
        onOpenGiveUp={() =>
          setState((prev) => ({
            ...prev,
            round: { ...prev.round, showGiveUpConfirm: true },
          }))
        }
        onCancelGiveUp={() =>
          setState((prev) => ({
            ...prev,
            round: { ...prev.round, showGiveUpConfirm: false },
          }))
        }
        onConfirmGiveUp={() =>
          setState((prev) => ({
            ...prev,
            round: {
              ...prev.round,
              showGiveUpConfirm: false,
              status: 'gave-up',
            },
          }))
        }
      />
    </div>
  );
}

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
