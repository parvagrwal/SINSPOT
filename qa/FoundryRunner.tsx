import './qa.css';

import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { PlayStage } from '../src/client/components/PlayStage';
import { StartCard } from '../src/client/components/StartCard';
import type { MockScreenState, WorkbenchTheme } from '../src/client/fixtures/mockStates';
import { SceneView } from '../src/client/kit/SceneView';
import type { ProductScene } from '../src/shared/scene';

export interface FoundryRenderPayload {
  day: number;
  issueCode: string;
  dateLabel: string;
  category: string;
  productName: string;
  sinCount: number;
  editionTag: string | null;
  scene: ProductScene;
  theme: WorkbenchTheme;
  surfaceMode: 'inline' | 'expanded';
  viewportWidth: number;
  viewportHeight: number;
  compact: boolean;
  foundSinIds?: string[];
}

declare global {
  interface Window {
    __FOUNDRY_SET__?: ((payload: FoundryRenderPayload) => void) | undefined;
    __FOUNDRY_READY__?: boolean | undefined;
    __FOUNDRY_LAST_TAP_NID__?: string | null | undefined;
  }
}

function buildMockStateFromPayload(p: FoundryRenderPayload): MockScreenState {
  return {
    id: 'active-play',
    label: 'Foundry Render',
    description: `Day ${p.day}`,
    sectionRef: p.issueCode,
    surfaceMode: p.surfaceMode,
    puzzle: {
      day: p.day,
      issueCode: p.issueCode,
      dateLabel: p.dateLabel,
      category: p.category,
      productName: p.productName,
      archetypeId: p.scene.archetypeId,
      polarity: 'light',
      sinCount: p.sinCount,
      premise: `${p.sinCount} UX sins are hiding in today's ${p.productName} screen. Tap them.`,
      builderName: 'sinspot',
      editionTag: p.editionTag,
    },
    round: {
      status: 'playing',
      strikes: 0,
      maxStrikes: 3,
      elapsedMs: 12000,
      showCoachMark: false,
      showGiveUpConfirm: false,
      hintAvailable: false,
      countdownUtc: '08:14:22',
    },
    user: {
      loggedIn: true,
      username: 'auditor',
      avatarUrl: null,
      streak: 3,
      bestStreak: 5,
      plays: 4,
      subscribed: false,
    },
    community: {
      plays: 18,
      totalSins: p.sinCount,
      avgFound: Math.max(1, p.sinCount - 0.6),
      mostMissedTitle: 'Contrast / target',
      mostMissedPct: 48,
      leaders: [],
      userVoteId: null,
    },
    sins: [],
    tomorrowHook: 'Tomorrow: a new screen drops at 00:00 UTC.',
  };
}

function FoundryApp() {
  const [payload, setPayload] = useState<FoundryRenderPayload | null>(null);

  useEffect(() => {
    window.__FOUNDRY_SET__ = (next: FoundryRenderPayload) => {
      document.documentElement.dataset.theme = next.theme;
      window.__FOUNDRY_LAST_TAP_NID__ = null;
      setPayload(next);
    };
    window.__FOUNDRY_READY__ = true;
    return () => {
      window.__FOUNDRY_SET__ = undefined;
      window.__FOUNDRY_READY__ = false;
    };
  }, []);

  if (!payload) {
    return (
      <div className="surface-desk min-h-screen flex items-center justify-center font-spec text-xs">
        FOUNDRY READY
      </div>
    );
  }

  const state = buildMockStateFromPayload(payload);
  const foundSet = payload.foundSinIds ? new Set(payload.foundSinIds) : undefined;
  const foundOrder = payload.foundSinIds
    ? new Map(payload.foundSinIds.map((id, i) => [id, i + 1]))
    : undefined;

  return (
    <div
      data-theme={payload.theme}
      data-testid="foundry-root"
      style={{
        width: payload.viewportWidth,
        height: payload.viewportHeight,
      }}
      className="surface-desk overflow-hidden"
    >
      {payload.surfaceMode === 'inline' ? (
        <StartCard
          state={state}
          previewSlot={<SceneView scene={payload.scene} compact />}
        />
      ) : (
        <PlayStage
          state={state}
          screenSlot={
            <SceneView
              scene={payload.scene}
              compact={payload.compact}
              foundSinIds={foundSet}
              foundSinOrder={foundOrder}
              onTapNode={(nid) => {
                window.__FOUNDRY_LAST_TAP_NID__ = nid;
              }}
            />
          }
        />
      )}
    </div>
  );
}

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(
    <StrictMode>
      <FoundryApp />
    </StrictMode>,
  );
}
