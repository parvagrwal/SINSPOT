import './index.css';

import {
  StrictMode,
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createRoot } from 'react-dom/client';
import type { InitResponse } from '../shared/api';
import { StartCard, StartCardLoading } from './components/StartCard';
import type { MockErrorNotice } from './fixtures/mockStates';
import {
  archiveSummaryToItems,
  fetchArchive,
  fetchInit,
  initResponseToScreenState,
  resolveTodayNavigationTarget,
  toMockErrorNotice,
} from './lib/api-core';
import {
  getHostContext,
  isDevvitHost,
  openExpandedGame,
  openRedditUrl,
  reportTelemetryAppReady,
  reportTelemetryInteraction,
} from './lib/host';
import {
  getSoundPreference,
  parseLaunchQuery,
  setPendingLaunchTarget,
  useUtcCountdown,
} from './lib/time-core';

const LazySceneView = lazy(() =>
  import('./kit/SceneView').then((m) => ({ default: m.SceneView })),
);
const LazyArchiveModal = lazy(() =>
  import('./components/ArchiveModal').then((m) => ({ default: m.ArchiveModal })),
);
const LazyErrorState = lazy(() =>
  import('./components/ErrorState').then((m) => ({ default: m.ErrorState })),
);

function playFlipIfEnabled(): void {
  if (!getSoundPreference()) return;
  void import('./lib/sound').then((m) => m.playPaperFlip(true));
}

function ScenePreviewFallback() {
  return (
    <div className="surface-paper proof-blueprint rounded-2xl p-3 space-y-2.5 h-[196px]">
      <div className="flex items-center justify-between">
        <span className="font-spec text-[9.5px] font-bold text-[var(--ink-secondary)]">
          PROOF CROP
        </span>
        <span className="font-spec text-[9.5px] text-[var(--proof-red)]">9:41</span>
      </div>
      <div className="h-14 w-full rounded-lg border border-dashed border-[var(--border-strong)] bg-[var(--bg-paper-sunk)]/45" />
      <div className="h-9 w-full rounded-lg border border-dashed border-[var(--border-strong)] bg-[var(--bg-paper-sunk)]/60" />
    </div>
  );
}

interface LaunchTarget {
  readonly day?: number | undefined;
  readonly practice?: boolean | undefined;
}

export function Splash() {
  const initialQuery = useMemo<LaunchTarget>(
    () => (typeof window !== 'undefined' ? parseLaunchQuery(window.location.search) : {}),
    [],
  );

  const [target, setTarget] = useState<LaunchTarget>(initialQuery);
  const [init, setInit] = useState<InitResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<MockErrorNotice | null>(null);
  const [archiveOpen, setArchiveOpen] = useState<boolean>(false);
  const [archiveLoading, setArchiveLoading] = useState<boolean>(false);
  const [replayKey, setReplayKey] = useState<number>(0);

  const requestIdRef = useRef<number>(0);
  const targetRef = useRef<LaunchTarget>(initialQuery);
  const countdownUtc = useUtcCountdown(init?.countdownUtc);

  const loadIssue = useCallback(
    async (
      nextDay: number | undefined,
      nextPractice: boolean | undefined,
      options?: { silent?: boolean },
    ) => {
      const requestId = requestIdRef.current + 1;
      requestIdRef.current = requestId;
      const silent = Boolean(options?.silent);
      const nextTarget: LaunchTarget = { day: nextDay, practice: nextPractice };
      targetRef.current = nextTarget;
      setTarget(nextTarget);
      if (!silent) {
        setLoading(true);
        setLoadError(null);
      }

      try {
        const res = await fetchInit({ day: nextDay, practice: nextPractice });
        if (requestIdRef.current !== requestId) return;
        setInit(res);
        setLoadError(null);
        reportTelemetryAppReady();
        if (!silent) {
          setReplayKey((k) => k + 1);
        }
      } catch (err) {
        if (requestIdRef.current !== requestId) return;
        if (!silent) {
          setLoadError(
            toMockErrorNotice(err, {
              hasCustomDay: nextDay !== undefined,
              subredditName: getHostContext().subredditName,
            }),
          );
        }
      } finally {
        if (requestIdRef.current === requestId && !silent) {
          setLoading(false);
        }
      }
    },
    [],
  );

  const handleOpenArchive = useCallback(async () => {
    setArchiveOpen(true);
    setArchiveLoading(true);
    try {
      const res = await fetchArchive();
      setInit((prev) =>
        prev
          ? {
              ...prev,
              todayDay: res.todayDay,
              archive: res.issues,
            }
          : prev,
      );
    } catch {
      // Keep hydrated `init.archive` list if refresh fails offline.
    } finally {
      setArchiveLoading(false);
    }
  }, []);

  useEffect(() => {
    const requestId = requestIdRef.current + 1;
    requestIdRef.current = requestId;
    const controller = new AbortController();

    void (async () => {
      try {
        const res = await fetchInit({
          day: initialQuery.day,
          practice: initialQuery.practice,
          signal: controller.signal,
        });
        if (controller.signal.aborted || requestIdRef.current !== requestId) return;
        setInit(res);
        setLoadError(null);
        setReplayKey((k) => k + 1);
        reportTelemetryAppReady();
      } catch (err) {
        if (controller.signal.aborted || requestIdRef.current !== requestId) return;
        setLoadError(
          toMockErrorNotice(err, {
            hasCustomDay: initialQuery.day !== undefined,
            subredditName: getHostContext().subredditName,
          }),
        );
      } finally {
        if (!controller.signal.aborted && requestIdRef.current === requestId) {
          setLoading(false);
        }
      }
    })();

    return () => controller.abort();
  }, [initialQuery.day, initialQuery.practice]);

  // Refresh silently when returning to the post tab after playing in expanded view.
  useEffect(() => {
    if (typeof document === 'undefined') return undefined;
    let lastVisibleAt = Date.now();
    const onVisibility = () => {
      if (document.visibilityState !== 'visible') return;
      const now = Date.now();
      if (now - lastVisibleAt < 1500) return;
      lastVisibleAt = now;
      const current = targetRef.current;
      void loadIssue(current.day, current.practice, { silent: true });
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [loadIssue]);

  const foundSinIds = useMemo(
    () => new Set(init ? init.round.foundTargetIds : []),
    [init],
  );

  const foundSinOrder = useMemo(() => {
    const order = new Map<string, number>();
    if (!init) return order;
    init.round.foundTargetIds.forEach((targetId, idx) => {
      order.set(targetId, idx + 1);
    });
    return order;
  }, [init]);

  const screenState = useMemo(() => {
    if (!init) return null;
    return initResponseToScreenState(init, {
      surfaceMode: 'inline',
      treatReadyAsPlaying: false,
      countdownUtc,
    });
  }, [init, countdownUtc]);

  const archiveItems = useMemo(
    () => (init ? archiveSummaryToItems(init.archive) : []),
    [init],
  );

  if (loading && !init) {
    return (
      <div style={{ touchAction: 'pan-y' }} className="h-full w-full overflow-hidden">
        <StartCardLoading dateLabel="LOADING" />
      </div>
    );
  }

  if (loadError && !init) {
    return (
      <div style={{ touchAction: 'pan-y' }} className="h-full w-full overflow-hidden">
        <Suspense fallback={null}>
          <LazyErrorState
            error={loadError}
            onPrimary={() => {
              if (loadError.code === 'missing-post') {
                void loadIssue(undefined, false);
              } else {
                void loadIssue(target.day, target.practice);
              }
            }}
            onSecondary={
              loadError.code !== 'missing-post' && target.day !== undefined
                ? () => {
                    void loadIssue(undefined, false);
                  }
                : () => {
                    const sub = getHostContext().subredditName || 'sinspot_daily';
                    openRedditUrl(`https://www.reddit.com/r/${encodeURIComponent(sub)}/`);
                  }
            }
          />
        </Suspense>
      </div>
    );
  }

  if (!init || !screenState) {
    return (
      <div style={{ touchAction: 'pan-y' }} className="h-full w-full overflow-hidden">
        <StartCardLoading dateLabel="LOADING" />
      </div>
    );
  }

  const previewNode = (
    <div
      className="max-h-[208px] @[640px]:max-h-[262px] overflow-hidden rounded-2xl pointer-events-none select-none"
      aria-hidden="true"
    >
      <Suspense fallback={<ScenePreviewFallback />}>
        <LazySceneView
          scene={init.puzzle.scene}
          compact
          foundSinIds={foundSinIds}
          foundSinOrder={foundSinOrder}
          replayKey={replayKey}
        />
      </Suspense>
    </div>
  );

  return (
    <div style={{ touchAction: 'pan-y' }} className="h-full w-full relative overflow-hidden">
      <StartCard
        state={screenState}
        replayKey={replayKey}
        previewSlot={previewNode}
        onStart={(event) => {
          playFlipIfEnabled();
          const action =
            init.round.status === 'in-progress'
              ? 'resume_audit'
              : init.isPractice
                ? 'start_practice'
                : 'start_audit';
          reportTelemetryInteraction(action, init.puzzle.issueCode);
          setPendingLaunchTarget({
            postId: init.postId,
            day: init.day,
            isPractice: init.isPractice,
          });
          openExpandedGame(event.nativeEvent, 'game', 'SINSPOT');
        }}
        onPractice={() => {
          playFlipIfEnabled();
          void handleOpenArchive();
        }}
        onPlayToday={() => {
          playFlipIfEnabled();
          const action = resolveTodayNavigationTarget(init, isDevvitHost());
          if (action.kind === 'permalink') {
            openRedditUrl(action.url);
            return;
          }
          void loadIssue(action.day, false);
        }}
        onFallbackAction={() => {
          void loadIssue(undefined, false);
        }}
      />

      {archiveOpen ? (
        <Suspense fallback={null}>
          <LazyArchiveModal
            open={archiveOpen}
            currentDay={init.day}
            loading={archiveLoading}
            issues={archiveItems}
            blitzBest={init.user.blitzBest}
            onStartBlitz={(event) => {
              playFlipIfEnabled();
              setPendingLaunchTarget({
                postId: init.postId,
                day: init.day,
                isPractice: true,
                isBlitz: true,
              });
              openExpandedGame(event.nativeEvent, 'game', 'SINSPOT');
            }}
            onSelectIssue={(selectedDay) => {
              playFlipIfEnabled();
              setArchiveOpen(false);
              void loadIssue(selectedDay, selectedDay !== init.todayDay);
            }}
            onClose={() => setArchiveOpen(false)}
          />
        </Suspense>
      ) : null}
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
