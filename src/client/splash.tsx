import './index.css';

import { StrictMode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { InitResponse } from '../shared/api';
import { ArchiveModal } from './components/ArchiveModal';
import { ErrorState } from './components/ErrorState';
import { StartCard, StartCardLoading } from './components/StartCard';
import type { MockErrorNotice } from './fixtures/mockStates';
import { SceneView } from './kit/SceneView';
import {
  archiveSummaryToItems,
  fetchArchive,
  fetchInit,
  initResponseToScreenState,
  resolveTodayNavigationTarget,
  toMockErrorNotice,
} from './lib/api';
import {
  getHostContext,
  isDevvitHost,
  openExpandedGame,
  openRedditUrl,
  reportTelemetryAppReady,
  reportTelemetryInteraction,
} from './lib/host';
import { playPaperFlip } from './lib/sound';
import {
  getSoundPreference,
  parseLaunchQuery,
  setPendingLaunchTarget,
  useUtcCountdown,
} from './lib/time';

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
      <div className="h-full min-h-[512px] w-full">
        <StartCardLoading dateLabel="LOADING" />
      </div>
    );
  }

  if (loadError && !init) {
    return (
      <div className="h-full min-h-[512px] w-full">
        <ErrorState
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
      </div>
    );
  }

  if (!init || !screenState) {
    return (
      <div className="h-full min-h-[512px] w-full">
        <StartCardLoading dateLabel="LOADING" />
      </div>
    );
  }

  const previewNode = (
    <div
      className="max-h-[208px] @[640px]:max-h-[262px] overflow-hidden rounded-2xl pointer-events-none select-none"
      aria-hidden="true"
    >
      <SceneView
        scene={init.puzzle.scene}
        compact
        foundSinIds={foundSinIds}
        foundSinOrder={foundSinOrder}
        replayKey={replayKey}
      />
    </div>
  );

  return (
    <div className="h-full min-h-[512px] w-full relative">
      <StartCard
        state={screenState}
        replayKey={replayKey}
        previewSlot={previewNode}
        onStart={(event) => {
          playPaperFlip(getSoundPreference());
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
          playPaperFlip(getSoundPreference());
          void handleOpenArchive();
        }}
        onPlayToday={() => {
          playPaperFlip(getSoundPreference());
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

      <ArchiveModal
        open={archiveOpen}
        currentDay={init.day}
        loading={archiveLoading}
        issues={archiveItems}
        onSelectIssue={(selectedDay) => {
          playPaperFlip(getSoundPreference());
          setArchiveOpen(false);
          void loadIssue(selectedDay, selectedDay !== init.todayDay);
        }}
        onClose={() => setArchiveOpen(false)}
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
