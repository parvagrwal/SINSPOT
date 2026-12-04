import './index.css';

import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { StartCard } from './components/StartCard';
import {
  MOCK_STATE_ORDER,
  MOCK_STATES,
  type MockScreenState,
  type ScreenStateId,
} from './fixtures/mockStates';
import { getHostContext, openExpandedGame, openRedditUrl } from './lib/host';
import { playPaperFlip } from './lib/sound';

function resolveInitialSplashState(): MockScreenState {
  const host = getHostContext();
  let stateId: ScreenStateId = 'start-fresh';

  if (typeof window !== 'undefined') {
    const param = new URLSearchParams(window.location.search).get('state');
    if (param && (MOCK_STATE_ORDER as readonly string[]).includes(param)) {
      stateId = param as ScreenStateId;
    }
  }

  const base = MOCK_STATES[stateId];
  if (!host.isReddit) return base;

  return {
    ...base,
    user: {
      ...base.user,
      username: host.username ?? base.user.username,
      loggedIn: Boolean(host.username),
    },
  };
}

export function Splash() {
  const [state, setState] = useState<MockScreenState>(resolveInitialSplashState);

  return (
    <div className="h-full min-h-[512px] w-full">
      <StartCard
        state={state}
        onStart={(event) => {
          playPaperFlip(true);
          openExpandedGame(event.nativeEvent, 'game', 'SINSPOT');
        }}
        onPractice={() => {
          playPaperFlip(true);
          setState(MOCK_STATES.practice);
        }}
        onPlayToday={() => {
          playPaperFlip(true);
          setState(MOCK_STATES['start-fresh']);
        }}
        onFallbackAction={() => openRedditUrl('https://www.reddit.com/r/sinspot_daily')}
      />
    </div>
  );
}

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(
    <StrictMode>
      <Splash />
    </StrictMode>,
  );
}
