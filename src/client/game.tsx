import './index.css';

import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ErrorState } from './components/ErrorState';
import { PlayStage } from './components/PlayStage';
import { ResultCard } from './components/ResultCard';
import {
  MOCK_STATE_ORDER,
  MOCK_STATES,
  type MockScreenState,
  type ScreenStateId,
} from './fixtures/mockStates';
import {
  getHostContext,
  notifyToast,
  openRedditUrl,
  openShareSheet,
  promptLogin,
} from './lib/host';
import { playMissThud, playPaperFlip, playPenHit, playStampThud } from './lib/sound';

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

function buildShareText(state: MockScreenState): string {
  const tiles = state.sins.map((s) => (s.found ? '🟩' : '🟥')).join('');
  const found = state.sins.filter((s) => s.found).length;
  const totalSec = Math.max(0, Math.floor(state.round.elapsedMs / 1000));
  const mm = String(Math.floor(totalSec / 60)).padStart(2, '0');
  const ss = String(totalSec % 60).padStart(2, '0');
  return `Sinspot #${state.puzzle.issueNumber} · ${state.puzzle.productName}\n${tiles} ${found}/${state.puzzle.sinCount} · ${mm}:${ss} · ${state.round.strikes} strike${state.round.strikes === 1 ? '' : 's'}`;
}

export function App() {
  const [state, setState] = useState<MockScreenState>(createInitialGameState);
  const [replayKey, setReplayKey] = useState(0);
  const [activeHint, setActiveHint] = useState<string | undefined>(undefined);
  const [copied, setCopied] = useState(false);
  const [subscribed, setSubscribed] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [timerHidden, setTimerHidden] = useState(false);
  const [symbolsMode, setSymbolsMode] = useState(false);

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
      playPenHit(soundEnabled);
      if (allFound) {
        playStampThud(soundEnabled, 0.22);
      }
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
    playMissThud(soundEnabled);
    if (outOfStrikes) {
      playStampThud(soundEnabled, 0.22);
    }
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

  const handleCopy = () => {
    const shareText = buildShareText(state);
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(shareText).catch(() => {});
    }
    setCopied(true);
    notifyToast('Copied score card!');
    window.setTimeout(() => setCopied(false), 2200);
  };

  const handleShare = () => {
    void openShareSheet({
      title: `SINSPOT ${state.puzzle.issueCode}`,
      text: buildShareText(state),
    }).then((opened) => {
      if (!opened) handleCopy();
    });
  };

  if (state.error && state.error.code !== 'unsaved') {
    return (
      <div className="h-dvh w-full overflow-hidden">
        <ErrorState
          error={state.error}
          onPrimary={() => setState(MOCK_STATES['active-play'])}
          onSecondary={() => setState(MOCK_STATES['result-sweep'])}
        />
      </div>
    );
  }

  const isFinished =
    state.round.status === 'clean-sweep' ||
    state.round.status === 'out-of-strikes' ||
    state.round.status === 'gave-up';

  if (isFinished) {
    return (
      <div className="h-dvh w-full overflow-hidden">
        <ResultCard
          state={state}
          replayKey={replayKey}
          copied={copied}
          subscribed={subscribed}
          symbolsMode={symbolsMode}
          onToggleSymbols={() => setSymbolsMode((v) => !v)}
          onCopyResult={handleCopy}
          onOpenComments={() => openRedditUrl('https://www.reddit.com/r/sinspot_daily')}
          onShare={handleShare}
          onSubscribe={() => {
            setSubscribed(true);
            notifyToast('Subscribed to r/sinspot_daily');
          }}
          onSignIn={() => {
            void promptLogin();
          }}
          onVoteSin={(sinId) =>
            setState((prev) => ({
              ...prev,
              sins: prev.sins.map((s) =>
                s.id === sinId && prev.community.userVoteId !== sinId
                  ? { ...s, votes: s.votes + 1 }
                  : s,
              ),
              community: {
                ...prev.community,
                userVoteId: sinId,
              },
            }))
          }
          onSelectArchiveIssue={() => {
            playPaperFlip(soundEnabled);
            setState(MOCK_STATES['practice-result']);
          }}
          onPlayToday={() => {
            playPaperFlip(soundEnabled);
            setState(MOCK_STATES['active-play']);
          }}
        />
      </div>
    );
  }

  return (
    <div className="h-dvh w-full overflow-hidden">
      <PlayStage
        state={state}
        replayKey={replayKey}
        activeHint={activeHint}
        soundEnabled={soundEnabled}
        timerHidden={timerHidden}
        symbolsMode={symbolsMode}
        onToggleSound={() => {
          const next = !soundEnabled;
          setSoundEnabled(next);
          if (next) playPaperFlip(true);
        }}
        onToggleTimer={() => setTimerHidden((v) => !v)}
        onToggleSymbols={() => setSymbolsMode((v) => !v)}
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
        onOpenGiveUp={() => {
          playPaperFlip(soundEnabled);
          setState((prev) => ({
            ...prev,
            round: { ...prev.round, showGiveUpConfirm: true },
          }));
        }}
        onCancelGiveUp={() => {
          playPaperFlip(soundEnabled);
          setState((prev) => ({
            ...prev,
            round: { ...prev.round, showGiveUpConfirm: false },
          }));
        }}
        onConfirmGiveUp={() => {
          playPaperFlip(soundEnabled);
          playStampThud(soundEnabled, 0.22);
          setState((prev) => ({
            ...prev,
            round: {
              ...prev.round,
              showGiveUpConfirm: false,
              status: 'gave-up',
            },
          }));
        }}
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
