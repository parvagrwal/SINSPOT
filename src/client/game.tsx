import './index.css';
import './game-effects.css';

import { StrictMode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BLITZ_MAX_STRIKES, HINT_IDLE_MS, TAP_DEBOUNCE_MS, type CrowdFocusId } from '../shared/config';
import type { InitResponse, PublicPuzzlePayload, RevealSin, TapResponse } from '../shared/api';
import { ErrorState } from './components/ErrorState';
import { PlayStage } from './components/PlayStage';
import { ResultCard } from './components/ResultCard';
import { StartCardLoading } from './components/StartCard';
import type { MockErrorNotice, MockScreenState, MockTapFeedback } from './fixtures/mockStates';
import { SceneView } from './kit/SceneView';
import {
  ApiClientError,
  archiveSummaryToItems,
  buildLiveShareText,
  buildRetryTapFeedback,
  buildTapFeedback,
  fetchArchive,
  fetchBlitzNext,
  fetchInit,
  initResponseToScreenState,
  isRoundActiveStatus,
  isRoundCompletedStatus,
  mergeFinishResponse,
  mergeFocusVoteResponse,
  mergeHintResponse,
  mergePeerPassDonateResponse,
  mergePeerPassUseResponse,
  mergeTapResponse,
  mergeVoteResponse,
  postBlitzTap,
  postFinish,
  postFocusVote,
  postHint,
  postPeerPassDonate,
  postPeerPassUse,
  postSubscribe,
  postTap,
  postVote,
  readNodeLabelFromScene,
  resolveCommentsPermalink,
  resolveTodayNavigationTarget,
  shouldRetryTapError,
  toMockErrorNotice,
} from './lib/api';
import { copyTextWithFallback } from './lib/clipboard';
import {
  endTelemetryJourney,
  getHostContext,
  isDevvitHost,
  notifyToast,
  openRedditUrl,
  promptLogin,
  reportTelemetryAppReady,
  reportTelemetryInteraction,
  reportTelemetryProgress,
  startTelemetryJourney,
} from './lib/host';
import { shareScoreResult } from './lib/share';
import { playMissThud, playPaperFlip, playPenHit, playStampThud } from './lib/sound';
import {
  consumePendingLaunchTarget,
  getSoundPreference,
  hasFollowOpened,
  markCoachMarkSeen,
  markFollowOpened,
  parseLaunchQuery,
  setSoundPreference,
  shouldShowFirstRunCoachMark,
  useUtcCountdown,
  useVisibilityElapsedTimer,
} from './lib/time';

interface LaunchTarget {
  readonly day?: number | undefined;
  readonly practice?: boolean | undefined;
  readonly blitz?: boolean | undefined;
}

interface BlitzState {
  readonly token: string;
  readonly puzzle: PublicPuzzlePayload;
  readonly foundTargetIds: readonly string[];
  readonly revealedSins: readonly RevealSin[];
  readonly strikes: number;
  readonly score: number;
  readonly screensCleared: number;
  readonly bestScore: number;
  readonly gameOver: boolean;
  readonly finalElapsedMs?: number | undefined;
  readonly showExitConfirm: boolean;
  readonly tapFeedback?: MockTapFeedback | undefined;
  readonly lastTappedNid?: string | undefined;
  readonly replayKey: number;
}

function formatClockMmSs(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function resolveInitialLaunchTarget(): LaunchTarget {
  if (typeof window === 'undefined') return {};
  const query = parseLaunchQuery(window.location.search);
  const urlBlitz = new URLSearchParams(window.location.search).get('blitz') === '1';
  const host = getHostContext();
  const pending = consumePendingLaunchTarget(host.postId);
  if (query.day !== undefined || query.practice !== undefined || urlBlitz) {
    return { ...query, ...(urlBlitz ? { blitz: true } : {}) };
  }
  if (pending) {
    return {
      day: pending.day,
      practice: pending.isPractice,
      ...(pending.isBlitz ? { blitz: true } : {}),
    };
  }
  return {};
}

function buildBlitzScreenState(
  blitz: BlitzState,
  init: InitResponse,
  elapsedMs: number,
  countdownUtc: string,
): MockScreenState {
  const polarity: 'light' | 'dark' =
    blitz.puzzle.paletteId === 'studio-obsidian' ||
    blitz.puzzle.paletteId === 'transit-board' ||
    blitz.puzzle.paletteId === 'midnight-cobalt'
      ? 'dark'
      : 'light';

  const foundSet = new Set(blitz.foundTargetIds);
  const revealedByTarget = new Map(blitz.revealedSins.map((s) => [s.targetId, s]));
  const sins = Array.from({ length: blitz.puzzle.sinCount }, (_, idx) => {
    const targetId = blitz.foundTargetIds[idx] ?? `blitz-slot-${idx}`;
    const rev = revealedByTarget.get(targetId);
    return {
      id: rev?.id ?? `bs-${idx}`,
      level: rev?.level ?? ('L1' as const),
      title: rev?.title ?? 'UX sin',
      spec: rev?.spec ?? 'BLITZ',
      location: rev?.location ?? blitz.puzzle.productName,
      reason: rev?.reason ?? '',
      elementId: targetId,
      found: Boolean(rev?.found ?? foundSet.has(targetId)),
      votes: 0,
    };
  });

  return {
    id: 'active-play',
    sectionRef: 'BLITZ',
    label: blitz.puzzle.productName,
    description: `Blitz remix · ${blitz.puzzle.sinCount} sins on ${blitz.puzzle.productName}.`,
    surfaceMode: 'expanded',
    loading: false,
    isPractice: true,
    puzzle: {
      day: blitz.puzzle.day,
      issueNumber: blitz.puzzle.issueNumber,
      issueCode: `BLITZ · ${blitz.score} PTS`,
      dateLabel: `${blitz.screensCleared} CLEARED`,
      category: blitz.puzzle.category,
      archetypeId: blitz.puzzle.archetypeId,
      productName: blitz.puzzle.productName,
      premise: `Endless Audit Blitz · ${blitz.puzzle.sinCount} sins · ${blitz.score} pts`,
      sinCount: blitz.puzzle.sinCount,
      polarity,
      builderName: 'sinspot',
    },
    user: {
      username: init.user.authenticated ? init.user.username : null,
      avatarUrl: init.user.authenticated ? (init.user.avatarUrl ?? null) : null,
      loggedIn: init.user.authenticated,
      streak: init.user.streak,
      bestStreak: init.user.bestStreak,
      plays: init.user.totalPlayed,
      flairLabel: init.user.flairLabel ?? null,
      blitzBest: blitz.bestScore,
    },
    round: {
      status: blitz.gameOver ? 'out-of-strikes' : 'playing',
      elapsedMs,
      strikes: blitz.strikes,
      maxStrikes: BLITZ_MAX_STRIKES,
      hintAvailable: false,
      showCoachMark: false,
      showGiveUpConfirm: blitz.showExitConfirm,
      countdownUtc,
      saved: true,
    },
    sins,
    ...(blitz.tapFeedback ? { tapFeedback: blitz.tapFeedback } : {}),
    community: {
      plays: 0,
      avgFound: 0,
      totalSins: blitz.puzzle.sinCount,
      mostMissedTitle: null,
      mostMissedPct: null,
      leaders: [],
      userVoteId: null,
    },
    tomorrowHook: init.tomorrowHook,
  };
}

export function App() {
  const initialTarget = useMemo<LaunchTarget>(() => resolveInitialLaunchTarget(), []);

  const [target, setTarget] = useState<LaunchTarget>(initialTarget);
  const [init, setInit] = useState<InitResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<MockErrorNotice | null>(null);
  const [loadEpoch, setLoadEpoch] = useState<number>(0);

  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => getSoundPreference());
  const [timerHidden, setTimerHidden] = useState<boolean>(false);
  const [symbolsMode, setSymbolsMode] = useState<boolean>(false);
  const [showCoachMark, setShowCoachMark] = useState<boolean>(false);
  const [showGiveUpConfirm, setShowGiveUpConfirm] = useState<boolean>(false);
  const [hintUnlocked, setHintUnlocked] = useState<boolean>(false);
  const [activeHint, setActiveHint] = useState<string | undefined>(undefined);
  const [tapFeedback, setTapFeedback] = useState<MockTapFeedback | undefined>(undefined);
  const [lastTappedNid, setLastTappedNid] = useState<string | undefined>(undefined);
  const [replayKey, setReplayKey] = useState<number>(0);
  const [copied, setCopied] = useState<boolean>(false);
  const [subscribed, setSubscribed] = useState<boolean>(false);
  const [followOpened, setFollowOpened] = useState<boolean>(() =>
    hasFollowOpened(getHostContext().subredditName),
  );
  const [subscribing, setSubscribing] = useState<boolean>(false);
  const [voting, setVoting] = useState<boolean>(false);
  const [focusVoting, setFocusVoting] = useState<boolean>(false);
  const [donatingPeerPass, setDonatingPeerPass] = useState<boolean>(false);
  const [peerPassLoading, setPeerPassLoading] = useState<boolean>(false);
  const [archiveLoading, setArchiveLoading] = useState<boolean>(false);
  const [blitz, setBlitz] = useState<BlitzState | null>(null);
  const [blitzRunEpoch, setBlitzRunEpoch] = useState<number>(0);
  const [blitzBusy, setBlitzBusy] = useState<boolean>(false);
  const [roundSaved, setRoundSaved] = useState<boolean>(true);

  const requestIdRef = useRef<number>(0);
  const tapInFlightRef = useRef<boolean>(false);
  const blitzTimerRef = useRef<number | null>(null);
  const autoBlitzStartedRef = useRef<boolean>(false);
  const hintInFlightRef = useRef<boolean>(false);
  const finishInFlightRef = useRef<boolean>(false);
  const voteInFlightRef = useRef<boolean>(false);
  const pendingRetryNidRef = useRef<string | null>(null);
  const lastTapTimestampRef = useRef<number>(0);
  const activeIdleMsRef = useRef<number>(0);
  const copyTimerRef = useRef<number | null>(null);
  const subscribeNavTimerRef = useRef<number | null>(null);
  const appReadyReportedRef = useRef<boolean>(false);
  const activeJourneyKeyRef = useRef<string | null>(null);
  const completedJourneyKeyRef = useRef<string | null>(null);

  const applyLoadedInit = useCallback(
    (res: InitResponse, silent: boolean) => {
      setInit(res);
      setLoadError(null);
      setSubscribed(res.user.subscribed);
      setFollowOpened(
        Boolean(res.user.followOpened) || hasFollowOpened(getHostContext().subredditName),
      );
      setVoting(false);
      voteInFlightRef.current = false;
      pendingRetryNidRef.current = null;
      setRoundSaved(true);
      if (!appReadyReportedRef.current) {
        appReadyReportedRef.current = true;
        reportTelemetryAppReady();
      }
      const runKey = `${res.day}:${res.isPractice ? 'practice' : 'daily'}`;
      if (!isRoundCompletedStatus(res.round.status) && activeJourneyKeyRef.current !== runKey) {
        activeJourneyKeyRef.current = runKey;
        completedJourneyKeyRef.current = null;
        void startTelemetryJourney();
      }
      setShowCoachMark(
        shouldShowFirstRunCoachMark(
          res.user.totalPlayed,
          res.round.status,
          res.isPractice,
        ),
      );
      setHintUnlocked(false);
      activeIdleMsRef.current = 0;

      if (
        (res.round.hintUsed || res.round.peerPassUsed) &&
        res.round.hintedTargetId &&
        !res.round.foundTargetIds.includes(res.round.hintedTargetId) &&
        !isRoundCompletedStatus(res.round.status)
      ) {
        setActiveHint(
          res.round.peerPassDonor
            ? `Peer Pass from u/${res.round.peerPassDonor} — check the ringed element closely.`
            : 'Highlighted area needs closer inspection — tap carefully inside the dashed frame.',
        );
      } else {
        setActiveHint(undefined);
      }

      if (!silent) {
        setLoadEpoch((e) => e + 1);
        setReplayKey((k) => k + 1);
      }
    },
    [],
  );

  const loadIssue = useCallback(
    async (
      nextDay: number | undefined,
      nextPractice: boolean | undefined,
      options?: { silent?: boolean },
    ) => {
      const requestId = requestIdRef.current + 1;
      requestIdRef.current = requestId;
      const silent = Boolean(options?.silent);

      setTarget({ day: nextDay, practice: nextPractice });
      if (!silent) {
        setLoading(true);
        setLoadError(null);
        setTapFeedback(undefined);
        setLastTappedNid(undefined);
        setShowGiveUpConfirm(false);
        setCopied(false);
      }

      try {
        const res = await fetchInit({ day: nextDay, practice: nextPractice });
        if (requestIdRef.current !== requestId) return;
        applyLoadedInit(res, silent);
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
    [applyLoadedInit],
  );

  useEffect(() => {
    const requestId = requestIdRef.current + 1;
    requestIdRef.current = requestId;
    const controller = new AbortController();

    void (async () => {
      try {
        const res = await fetchInit({
          day: initialTarget.day,
          practice: initialTarget.practice,
          signal: controller.signal,
        });
        if (controller.signal.aborted || requestIdRef.current !== requestId) return;
        applyLoadedInit(res, false);
      } catch (err) {
        if (controller.signal.aborted || requestIdRef.current !== requestId) return;
        setLoadError(
          toMockErrorNotice(err, {
            hasCustomDay: initialTarget.day !== undefined,
            subredditName: getHostContext().subredditName,
          }),
        );
      } finally {
        if (!controller.signal.aborted && requestIdRef.current === requestId) {
          setLoading(false);
        }
      }
    })();

    return () => {
      controller.abort();
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      if (subscribeNavTimerRef.current !== null) {
        window.clearTimeout(subscribeNavTimerRef.current);
      }
      if (blitzTimerRef.current !== null) {
        window.clearTimeout(blitzTimerRef.current);
      }
    };
  }, [initialTarget.day, initialTarget.practice, applyLoadedInit]);

  const roundActive = Boolean(init && isRoundActiveStatus(init.round.status));
  const roundCompleted = Boolean(init && isRoundCompletedStatus(init.round.status));
  const resetKey = init
    ? `${init.day}:${init.isPractice ? 'practice' : 'daily'}:${loadEpoch}`
    : 'none';
  const timerResetKey = blitz ? `blitz:${blitzRunEpoch}` : resetKey;
  const timerRunning = blitz
    ? !blitz.gameOver && !blitz.showExitConfirm
    : roundActive && !showGiveUpConfirm;

  const { elapsedMs, isVisible, getCurrentElapsedMs } = useVisibilityElapsedTimer({
    initialElapsedMs: blitz ? 0 : (init?.round.elapsedMs ?? 0),
    running: timerRunning,
    resetKey: timerResetKey,
  });

  const countdownUtc = useUtcCountdown(init?.countdownUtc);

  // Unlock the idle hint after `HINT_IDLE_MS` (45s) of continuous visible active play without taps.
  useEffect(() => {
    if (!init || !roundActive || init.round.hintUsed || hintUnlocked) return undefined;
    if (!isVisible || showGiveUpConfirm) return undefined;

    let lastTick = Date.now();
    const timer = window.setInterval(() => {
      const now = Date.now();
      activeIdleMsRef.current += Math.max(0, now - lastTick);
      lastTick = now;
      if (activeIdleMsRef.current >= HINT_IDLE_MS) {
        setHintUnlocked(true);
      }
    }, 1000);

    return () => window.clearInterval(timer);
  }, [init, roundActive, hintUnlocked, isVisible, showGiveUpConfirm]);

  const screenState = useMemo(() => {
    if (!init) return null;
    return initResponseToScreenState(init, {
      surfaceMode: 'expanded',
      treatReadyAsPlaying: true,
      elapsedMs: roundCompleted ? init.round.elapsedMs : elapsedMs,
      countdownUtc,
      hintAvailable: hintUnlocked && !init.round.hintUsed && !activeHint,
      hintText: activeHint,
      showCoachMark,
      showGiveUpConfirm,
      tapFeedback,
      saved: roundSaved,
    });
  }, [
    init,
    roundCompleted,
    elapsedMs,
    countdownUtc,
    hintUnlocked,
    activeHint,
    showCoachMark,
    showGiveUpConfirm,
    tapFeedback,
    roundSaved,
  ]);

  const archiveItems = useMemo(
    () => (init ? archiveSummaryToItems(init.archive) : []),
    [init],
  );

  const handleTapElement = useCallback(
    async (nid: string, options?: { bypassDebounce?: boolean }) => {
      if (!init || isRoundCompletedStatus(init.round.status)) return;
      if (tapInFlightRef.current) return;

      const now = Date.now();
      if (!options?.bypassDebounce && now - lastTapTimestampRef.current < TAP_DEBOUNCE_MS) {
        return;
      }
      lastTapTimestampRef.current = now;
      activeIdleMsRef.current = 0;

      const nodeLabel = readNodeLabelFromScene(init.puzzle.scene, nid);
      const currentElapsedMs = getCurrentElapsedMs();
      tapInFlightRef.current = true;

      const tapPayload = {
        day: init.day,
        targetId: nid,
        ...(nodeLabel ? { nodeLabel } : {}),
        elapsedMs: currentElapsedMs,
        practice: init.isPractice,
      };

      const applyTapSuccess = (tapRes: TapResponse) => {
        pendingRetryNidRef.current = null;
        setInit((prev) => (prev ? mergeTapResponse(prev, tapRes) : prev));
        setRoundSaved(tapRes.saved !== false);

        const runKey = `${init.day}:${init.isPractice ? 'practice' : 'daily'}`;
        const foundCount = tapRes.round.foundTargetIds.length;
        const progress = foundCount / Math.max(1, init.puzzle.sinCount);
        const computedScore =
          foundCount * 100 +
          Math.max(0, 3 - tapRes.round.strikes) * 25 +
          (!init.isPractice ? tapRes.user.streak * 10 : 0);

        if (tapRes.outcome === 'hit') {
          playPenHit(soundEnabled);
          if (showCoachMark) {
            markCoachMarkSeen();
            setShowCoachMark(false);
          }
          if (
            tapRes.sin &&
            init.round.hintedTargetId &&
            tapRes.sin.targetId === init.round.hintedTargetId
          ) {
            setActiveHint(undefined);
          }
          setTapFeedback(buildTapFeedback(tapRes));
          if (tapRes.completed) {
            playStampThud(soundEnabled, 0.24);
            setReplayKey((k) => k + 1);
            if (completedJourneyKeyRef.current !== runKey) {
              completedJourneyKeyRef.current = runKey;
              void endTelemetryJourney({
                complete: true,
                win: true,
                score: computedScore,
              });
            }
          } else {
            reportTelemetryProgress(progress, 'sin_found', tapRes.sin?.level);
          }
        } else if (tapRes.outcome === 'miss') {
          setLastTappedNid(nid);
          playMissThud(soundEnabled);
          setTapFeedback(buildTapFeedback(tapRes));
          if (tapRes.completed) {
            playStampThud(soundEnabled, 0.24);
            setReplayKey((k) => k + 1);
            if (completedJourneyKeyRef.current !== runKey) {
              completedJourneyKeyRef.current = runKey;
              void endTelemetryJourney({
                complete: true,
                win: false,
                score: foundCount * 100,
              });
            }
          } else {
            reportTelemetryInteraction('tap_miss', `strike_${tapRes.round.strikes}`);
          }
        } else {
          setTapFeedback({
            kind: 'hit',
            headline: 'Already marked',
            spec: 'NO STRIKE',
            detail: 'That UX defect is already counted in your audit.',
            targetElementId: tapRes.targetId,
          });
        }
      };

      try {
        const tapRes = await postTap(tapPayload);
        applyTapSuccess(tapRes);
      } catch (err) {
        if (err instanceof ApiClientError && err.code === 'ROUND_LOCKED') {
          await loadIssue(init.day, init.isPractice, { silent: true });
          return;
        }
        let finalErr: unknown = err;
        if (shouldRetryTapError(err)) {
          await new Promise<void>((resolve) => window.setTimeout(resolve, 350));
          try {
            const retryRes = await postTap(tapPayload);
            applyTapSuccess(retryRes);
            return;
          } catch (retryErr) {
            if (retryErr instanceof ApiClientError && retryErr.code === 'ROUND_LOCKED') {
              await loadIssue(init.day, init.isPractice, { silent: true });
              return;
            }
            finalErr = retryErr;
          }
        }
        pendingRetryNidRef.current = nid;
        setTapFeedback(buildRetryTapFeedback(nid, finalErr));
      } finally {
        tapInFlightRef.current = false;
      }
    },
    [init, getCurrentElapsedMs, soundEnabled, showCoachMark, loadIssue],
  );

  const handleRetryTap = useCallback(() => {
    const nid = pendingRetryNidRef.current;
    if (!nid) return;
    void handleTapElement(nid, { bypassDebounce: true });
  }, [handleTapElement]);

  const handleRequestHint = useCallback(async () => {
    if (!init || isRoundCompletedStatus(init.round.status)) return;
    if (init.round.hintUsed || hintInFlightRef.current) return;

    hintInFlightRef.current = true;
    try {
      const hintRes = await postHint({
        day: init.day,
        practice: init.isPractice,
      });
      playPaperFlip(soundEnabled);
      setInit((prev) => (prev ? mergeHintResponse(prev, hintRes) : prev));
      reportTelemetryInteraction('hint_requested', init.puzzle.issueCode);
      setActiveHint(
        hintRes.hintText ?? 'Inspect the dashed element closely for subtle contrast or sizing issues.',
      );
      setHintUnlocked(false);
    } catch (err) {
      if (err instanceof ApiClientError && err.code === 'ROUND_LOCKED') {
        await loadIssue(init.day, init.isPractice, { silent: true });
        return;
      }
      notifyToast(err instanceof Error ? err.message : 'Hint is unavailable right now.');
    } finally {
      hintInFlightRef.current = false;
    }
  }, [init, soundEnabled, loadIssue]);

  const handleConfirmGiveUp = useCallback(async () => {
    if (!init || isRoundCompletedStatus(init.round.status)) return;
    if (finishInFlightRef.current) return;

    finishInFlightRef.current = true;
    try {
      const finishRes = await postFinish({
        day: init.day,
        reason: 'give-up',
        elapsedMs: getCurrentElapsedMs(),
        practice: init.isPractice,
      });
      playPaperFlip(soundEnabled);
      playStampThud(soundEnabled, 0.22);
      setInit((prev) => (prev ? mergeFinishResponse(prev, finishRes) : prev));
      setRoundSaved(finishRes.saved !== false);
      const runKey = `${init.day}:${init.isPractice ? 'practice' : 'daily'}`;
      if (completedJourneyKeyRef.current !== runKey) {
        completedJourneyKeyRef.current = runKey;
        void endTelemetryJourney({
          complete: false,
          win: false,
          score: finishRes.round.foundTargetIds.length * 100,
        });
      }
      setShowGiveUpConfirm(false);
      setTapFeedback(undefined);
      setActiveHint(undefined);
      setReplayKey((k) => k + 1);
    } catch (err) {
      if (err instanceof ApiClientError && err.code === 'ROUND_LOCKED') {
        setShowGiveUpConfirm(false);
        await loadIssue(init.day, init.isPractice, { silent: true });
        return;
      }
      notifyToast(err instanceof Error ? err.message : 'Could not end round right now.');
    } finally {
      finishInFlightRef.current = false;
    }
  }, [init, getCurrentElapsedMs, soundEnabled, loadIssue]);

  const handleCopyResult = useCallback(async () => {
    if (!init) return;
    const shareText = buildLiveShareText(
      init.puzzle,
      init.round,
      init.revealedSins,
      init.isPractice,
    );
    const ok = await copyTextWithFallback(shareText);
    if (ok) {
      reportTelemetryInteraction('copy_result', init.puzzle.issueCode);
      setCopied(true);
      notifyToast('Score card copied to clipboard.');
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      if (subscribeNavTimerRef.current !== null) {
        window.clearTimeout(subscribeNavTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => setCopied(false), 2000);
    } else {
      notifyToast('Copy unavailable in this preview browser.');
    }
  }, [init]);

  const handleShare = useCallback(async () => {
    if (!init) return;
    const shareText = buildLiveShareText(
      init.puzzle,
      init.round,
      init.revealedSins,
      init.isPractice,
    );
    const outcome = await shareScoreResult({
      title: `Sinspot #${init.puzzle.issueNumber}`,
      text: shareText,
      permalink: resolveCommentsPermalink(init, getHostContext()),
    });
    if (outcome.method === 'share-sheet') {
      reportTelemetryInteraction('share_sheet', init.puzzle.issueCode);
    } else if (outcome.method === 'clipboard') {
      reportTelemetryInteraction('share_clipboard', init.puzzle.issueCode);
      setCopied(true);
      notifyToast('Share card copied to clipboard.');
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      if (subscribeNavTimerRef.current !== null) {
        window.clearTimeout(subscribeNavTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => setCopied(false), 2000);
    } else if (outcome.method === 'failed') {
      notifyToast('Share unavailable in this preview browser.');
    }
  }, [init]);

  const handleOpenComments = useCallback(() => {
    if (!init) {
      const sub = getHostContext().subredditName || 'sinspot_daily';
      openRedditUrl(`https://www.reddit.com/r/${encodeURIComponent(sub)}/`);
      return;
    }
    reportTelemetryInteraction('open_comments', init.puzzle.issueCode);
    openRedditUrl(resolveCommentsPermalink(init, getHostContext()));
  }, [init]);

  const handleSubscribe = useCallback(async () => {
    if (subscribing || subscribed) return;
    setSubscribing(true);
    const sub = getHostContext().subredditName ?? 'sinspot_daily';
    const openSubFallback = (url?: string) => {
      markFollowOpened(sub);
      setFollowOpened(true);
      setInit((prev) =>
        prev ? { ...prev, user: { ...prev.user, followOpened: true } } : prev,
      );
      reportTelemetryInteraction('subscribe_fallback');
      notifyToast(`Opening r/${sub} — tap Join to follow SINSPOT.`);
      const targetUrl = url || `https://www.reddit.com/r/${encodeURIComponent(sub)}/`;
      if (subscribeNavTimerRef.current !== null) {
        window.clearTimeout(subscribeNavTimerRef.current);
        subscribeNavTimerRef.current = null;
      }
      if (isDevvitHost()) {
        subscribeNavTimerRef.current = window.setTimeout(() => {
          subscribeNavTimerRef.current = null;
          openRedditUrl(targetUrl);
        }, 450);
      } else {
        openRedditUrl(targetUrl);
      }
    };
    try {
      const res = await postSubscribe();
      if (res.subscribed) {
        setSubscribed(true);
        setInit((prev) =>
          prev ? { ...prev, user: { ...prev.user, subscribed: true } } : prev,
        );
        reportTelemetryInteraction('subscribe_success');
        notifyToast('Subscribed to daily SINSPOT updates ✓');
      } else {
        openSubFallback(res.fallbackUrl);
      }
    } catch {
      openSubFallback();
    } finally {
      setSubscribing(false);
    }
  }, [subscribing, subscribed]);

  const handleVoteSin = useCallback(
    async (sinId: string) => {
      if (!init || voteInFlightRef.current || init.community.userVoteId) return;
      const targetDay = init.puzzle.day;
      voteInFlightRef.current = true;
      setVoting(true);
      try {
        const res = await postVote({ day: targetDay, sinId });
        setInit((prev) => (prev ? mergeVoteResponse(prev, res) : prev));
        reportTelemetryInteraction('worst_sin_vote', sinId);
        if (res.userVoteId !== sinId) {
          notifyToast('Your vote for this issue was already locked in.');
        }
      } catch (err) {
        if (err instanceof ApiClientError && err.status === 401) {
          notifyToast('Sign in to Reddit or enable cookies to vote.');
        } else {
          notifyToast('Could not submit your vote right now.');
        }
      } finally {
        voteInFlightRef.current = false;
        setVoting(false);
      }
    },
    [init],
  );

  const handleVoteFocus = useCallback(
    async (focusId: CrowdFocusId) => {
      if (!init || focusVoting || init.community.tomorrowFocus?.userFocusVoteId) return;
      setFocusVoting(true);
      try {
        const res = await postFocusVote({ day: init.puzzle.day, focusId });
        setInit((prev) => (prev ? mergeFocusVoteResponse(prev, res) : prev));
        reportTelemetryInteraction('focus_vote', focusId);
      } catch (err) {
        notifyToast(err instanceof Error ? err.message : 'Could not save focus vote right now.');
      } finally {
        setFocusVoting(false);
      }
    },
    [init, focusVoting],
  );

  const handleDonatePeerPass = useCallback(async () => {
    if (!init || donatingPeerPass || init.community.userDonatedPeerPass) return;
    setDonatingPeerPass(true);
    try {
      const res = await postPeerPassDonate({ day: init.puzzle.day });
      setInit((prev) => (prev ? mergePeerPassDonateResponse(prev, res) : prev));
      reportTelemetryInteraction('peer_pass_donate', init.puzzle.issueCode);
      notifyToast(
        res.donatedNow
          ? 'Peer Pass added to today’s rescue pool ✓'
          : 'You already donated a Peer Pass today ✓',
      );
    } catch (err) {
      notifyToast(err instanceof Error ? err.message : 'Could not donate Peer Pass right now.');
    } finally {
      setDonatingPeerPass(false);
    }
  }, [init, donatingPeerPass]);

  const handleUsePeerPass = useCallback(async () => {
    if (!init || isRoundCompletedStatus(init.round.status)) return;
    if (init.round.peerPassUsed || peerPassLoading) return;
    setPeerPassLoading(true);
    try {
      const res = await postPeerPassUse({ day: init.day, practice: init.isPractice });
      playPaperFlip(soundEnabled);
      setInit((prev) => (prev ? mergePeerPassUseResponse(prev, res) : prev));
      reportTelemetryInteraction('peer_pass_use', init.puzzle.issueCode);
      setTapFeedback(undefined);
      setActiveHint(
        res.donorUsername
          ? `Peer Pass from u/${res.donorUsername}: ${res.hintText}`
          : res.hintText,
      );
    } catch (err) {
      notifyToast(err instanceof Error ? err.message : 'Peer Pass unavailable right now.');
    } finally {
      setPeerPassLoading(false);
    }
  }, [init, peerPassLoading, soundEnabled]);

  const handleOpenArchive = useCallback(async () => {
    reportTelemetryInteraction('open_archive');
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

  const handleStartBlitz = useCallback(async () => {
    if (blitzBusy) return;
    if (blitzTimerRef.current !== null) {
      window.clearTimeout(blitzTimerRef.current);
      blitzTimerRef.current = null;
    }
    setBlitzBusy(true);
    try {
      const excludeArch = blitz?.puzzle.archetypeId;
      const deal = await fetchBlitzNext(excludeArch);
      playPaperFlip(soundEnabled);
      reportTelemetryInteraction('start_blitz');
      setBlitzRunEpoch((n) => n + 1);
      setBlitz({
        token: deal.token,
        puzzle: deal.puzzle,
        foundTargetIds: [],
        revealedSins: [],
        strikes: 0,
        score: 0,
        screensCleared: 0,
        bestScore: Math.max(deal.bestScore, init?.user.blitzBest ?? 0),
        gameOver: false,
        showExitConfirm: false,
        replayKey: 1,
      });
    } catch (err) {
      notifyToast(err instanceof Error ? err.message : 'Could not deal Endless Blitz screen.');
    } finally {
      setBlitzBusy(false);
    }
  }, [blitzBusy, blitz, init, soundEnabled]);

  useEffect(() => {
    if (initialTarget.blitz && init && !blitz && !autoBlitzStartedRef.current) {
      autoBlitzStartedRef.current = true;
      void handleStartBlitz();
    }
  }, [initialTarget.blitz, init, blitz, handleStartBlitz]);

  const handleBlitzTap = useCallback(
    async (nid: string) => {
      if (!blitz || blitz.gameOver || tapInFlightRef.current) return;
      const now = Date.now();
      if (now - lastTapTimestampRef.current < TAP_DEBOUNCE_MS) return;
      lastTapTimestampRef.current = now;
      tapInFlightRef.current = true;

      try {
        const res = await postBlitzTap({
          token: blitz.token,
          targetId: nid,
          foundTargetIds: blitz.foundTargetIds,
          strikes: blitz.strikes,
          score: blitz.score,
        });

        setInit((prev) =>
          prev && res.bestScore > (prev.user.blitzBest ?? 0)
            ? { ...prev, user: { ...prev.user, blitzBest: res.bestScore } }
            : prev,
        );

        const nextFound =
          res.outcome === 'hit' && res.sin
            ? [...blitz.foundTargetIds, res.sin.targetId]
            : blitz.foundTargetIds;

        if (res.outcome === 'hit' && res.sin) {
          playPenHit(soundEnabled);
          const feedback: MockTapFeedback = {
            kind: 'hit',
            headline: res.sin.title,
            spec: res.screenCompleted ? '+150 PTS · CLEARED!' : '+100 PTS',
            detail: res.sin.reason,
            targetElementId: res.sin.targetId,
          };
          setBlitz((prev) =>
            prev
              ? {
                  ...prev,
                  foundTargetIds: nextFound,
                  revealedSins: res.revealedSins,
                  score: res.nextScore,
                  bestScore: Math.max(prev.bestScore, res.bestScore),
                  tapFeedback: feedback,
                  lastTappedNid: res.sin?.targetId,
                  screensCleared: res.screenCompleted
                    ? prev.screensCleared + 1
                    : prev.screensCleared,
                }
              : prev,
          );
          if (res.screenCompleted) {
            playStampThud(soundEnabled, 0.3);
            const carriedScore = res.nextScore;
            const carriedStrikes = res.nextStrikes;
            const carriedCleared = blitz.screensCleared + 1;
            const carriedBest = Math.max(blitz.bestScore, res.bestScore);
            const prevArch = blitz.puzzle.archetypeId;
            blitzTimerRef.current = window.setTimeout(() => {
              void (async () => {
                try {
                  const nextDeal = await fetchBlitzNext(prevArch);
                  playPaperFlip(soundEnabled);
                  setBlitz({
                    token: nextDeal.token,
                    puzzle: nextDeal.puzzle,
                    foundTargetIds: [],
                    revealedSins: [],
                    strikes: carriedStrikes,
                    score: carriedScore,
                    screensCleared: carriedCleared,
                    bestScore: Math.max(carriedBest, nextDeal.bestScore),
                    gameOver: false,
                    showExitConfirm: false,
                    replayKey: Date.now(),
                  });
                } catch {
                  notifyToast('Network glitch dealing next Blitz screen.');
                }
              })();
            }, 650);
          }
        } else if (res.outcome === 'miss') {
          playMissThud(soundEnabled);
          if (res.gameOver) {
            playStampThud(soundEnabled, 0.25);
          }
          const finalElapsedMs = res.gameOver ? getCurrentElapsedMs() : undefined;
          const missFeedback: MockTapFeedback = {
            kind: 'miss',
            headline: 'Not a sin',
            spec: `STRIKE ${res.nextStrikes} OF ${BLITZ_MAX_STRIKES}`,
            detail: res.decoyHint ?? 'Clean UI element — watch your remaining strikes.',
            targetElementId: nid,
          };
          setBlitz((prev) =>
            prev
              ? {
                  ...prev,
                  strikes: res.nextStrikes,
                  revealedSins: res.revealedSins,
                  bestScore: Math.max(prev.bestScore, res.bestScore),
                  gameOver: res.gameOver,
                  ...(finalElapsedMs !== undefined ? { finalElapsedMs } : {}),
                  tapFeedback: missFeedback,
                  lastTappedNid: nid,
                }
              : prev,
          );
        }
      } catch (err) {
        notifyToast(err instanceof Error ? err.message : 'Could not submit Blitz tap.');
      } finally {
        tapInFlightRef.current = false;
      }
    },
    [blitz, soundEnabled, getCurrentElapsedMs],
  );

  if (loading && !init) {
    return (
      <div className="h-dvh w-full overflow-hidden">
        <StartCardLoading dateLabel="LOADING" />
      </div>
    );
  }

  if (loadError && !init) {
    return (
      <div className="h-dvh w-full overflow-hidden">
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
      <div className="h-dvh w-full overflow-hidden">
        <StartCardLoading dateLabel="LOADING" />
      </div>
    );
  }

  if (blitz) {
    if (blitz.gameOver) {
      return (
        <div className="h-dvh w-full overflow-y-auto surface-desk p-4 flex items-center justify-center">
          <div className="surface-paper rounded-xl max-w-lg w-full p-4 space-y-3 shadow-[var(--shadow-device)]">
            <div className="space-y-1">
              <div className="font-spec text-[10.5px] uppercase text-[var(--ink-secondary)]">
                ENDLESS AUDIT BLITZ · UNSCORED REMIX
              </div>
              <h1 className="font-display text-2xl leading-tight m-0">Blitz Run Ended</h1>
              <div className="font-spec text-xs font-bold text-[var(--ink-primary)] pt-0.5">
                {blitz.score} PTS · {blitz.screensCleared} SCREENS CLEARED ·{' '}
                {formatClockMmSs(blitz.finalElapsedMs ?? elapsedMs)} · BEST {blitz.bestScore}
              </div>
            </div>

            {blitz.revealedSins.length > 0 ? (
              <div className="divide-y divide-[var(--border-hairline)] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-elevated)] overflow-hidden">
                {blitz.revealedSins.map((s) => (
                  <div key={s.id} className="px-3 py-2 text-xs">
                    <div className="font-margin text-xs text-[var(--proof-red)]">
                      {s.found ? '✓ ' : '✗ '}
                      {s.title}
                    </div>
                    <div className="text-[11px] text-[var(--ink-muted)]">
                      {s.location} — {s.reason}
                    </div>
                  </div>
                ))}
              </div>
            ) : null}

            <div className="flex flex-wrap gap-2 pt-0.5">
              <button
                type="button"
                disabled={blitzBusy}
                onClick={() => {
                  void handleStartBlitz();
                }}
                className="btn-primary-squash min-h-11 px-4 rounded-lg text-xs font-bold cursor-pointer"
              >
                {blitzBusy ? 'Dealing…' : 'Play Blitz Again'}
              </button>
              <button
                type="button"
                onClick={() => {
                  playPaperFlip(soundEnabled);
                  setBlitz(null);
                }}
                className="btn-secondary-quiet min-h-11 px-4 rounded-lg text-xs font-medium cursor-pointer"
              >
                Back to Issue
              </button>
            </div>
          </div>
        </div>
      );
    }

    const blitzScreen = buildBlitzScreenState(blitz, init, elapsedMs, countdownUtc);
    const blitzFoundSet = new Set(blitz.foundTargetIds);
    const blitzOrder = new Map<string, number>();
    blitz.foundTargetIds.forEach((id, idx) => blitzOrder.set(id, idx + 1));

    return (
      <div className="h-dvh w-full overflow-hidden">
        <PlayStage
          state={blitzScreen}
          replayKey={blitz.replayKey}
          coachMessage="Blitz mode: spot every sin to advance · 3 strikes ends the streak."
          soundEnabled={soundEnabled}
          timerHidden={timerHidden}
          symbolsMode={symbolsMode}
          screenSlot={
            <SceneView
              scene={blitz.puzzle.scene}
              foundSinIds={blitzFoundSet}
              foundSinOrder={blitzOrder}
              missedNid={
                blitz.tapFeedback?.kind === 'miss' ? blitz.lastTappedNid : undefined
              }
              symbolsMode={symbolsMode}
              shake={blitz.tapFeedback?.kind === 'miss'}
              tremble={blitz.tapFeedback?.kind === 'hit'}
              replayKey={blitz.replayKey}
              onTapNode={(nid) => {
                void handleBlitzTap(nid);
              }}
            />
          }
          onToggleSound={() => {
            const next = !soundEnabled;
            setSoundEnabled(next);
            setSoundPreference(next);
            if (next) playPaperFlip(true);
          }}
          onToggleTimer={() => setTimerHidden((v) => !v)}
          onToggleSymbols={() => setSymbolsMode((v) => !v)}
          onTapElement={(nid) => {
            void handleBlitzTap(nid);
          }}
          onDismissMarginNote={() => {
            setBlitz((prev) => (prev ? { ...prev, tapFeedback: undefined } : prev));
          }}
          onOpenGiveUp={() => {
            playPaperFlip(soundEnabled);
            setBlitz((prev) => (prev ? { ...prev, showExitConfirm: true } : prev));
          }}
          onCancelGiveUp={() => {
            playPaperFlip(soundEnabled);
            setBlitz((prev) => (prev ? { ...prev, showExitConfirm: false } : prev));
          }}
          onConfirmGiveUp={() => {
            playPaperFlip(soundEnabled);
            if (blitzTimerRef.current !== null) {
              window.clearTimeout(blitzTimerRef.current);
              blitzTimerRef.current = null;
            }
            setBlitz(null);
          }}
        />
      </div>
    );
  }

  if (roundCompleted) {
    return (
      <div className="h-dvh w-full overflow-hidden">
        <ResultCard
          state={screenState}
          replayKey={replayKey}
          copied={copied}
          subscribed={subscribed}
          followOpened={followOpened}
          subscribing={subscribing}
          symbolsMode={symbolsMode}
          voteDisabled={voting || Boolean(init.community.userVoteId)}
          focusVoting={focusVoting}
          donatingPeerPass={donatingPeerPass}
          archiveLoading={archiveLoading}
          archiveIssues={archiveItems}
          subredditName={getHostContext().subredditName}
          onToggleSymbols={() => setSymbolsMode((v) => !v)}
          onCopyResult={() => {
            void handleCopyResult();
          }}
          onOpenComments={handleOpenComments}
          onShare={() => {
            void handleShare();
          }}
          onSubscribe={() => {
            void handleSubscribe();
          }}
          onSignIn={() => {
            if (!promptLogin()) {
              notifyToast('Open SINSPOT inside Reddit to sign in and save your streak.');
            }
          }}
          onVoteSin={(sinId) => {
            void handleVoteSin(sinId);
          }}
          onVoteFocus={(focusId) => {
            void handleVoteFocus(focusId);
          }}
          onDonatePeerPass={() => {
            void handleDonatePeerPass();
          }}
          onStartBlitz={() => {
            void handleStartBlitz();
          }}
          onOpenArchive={() => {
            void handleOpenArchive();
          }}
          onSelectArchiveIssue={(selectedDay) => {
            playPaperFlip(soundEnabled);
            void loadIssue(selectedDay, selectedDay !== init.todayDay);
          }}
          onPlayToday={() => {
            playPaperFlip(soundEnabled);
            const action = resolveTodayNavigationTarget(init, isDevvitHost());
            if (action.kind === 'permalink') {
              openRedditUrl(action.url);
              return;
            }
            void loadIssue(action.day, false);
          }}
        />
      </div>
    );
  }

  const foundSinIds = new Set(init.round.foundTargetIds);
  const foundSinOrder = new Map<string, number>();
  init.round.foundTargetIds.forEach((targetId, idx) => {
    foundSinOrder.set(targetId, idx + 1);
  });

  const firstRunCoachTarget =
    showCoachMark &&
    !activeHint &&
    !tapFeedback &&
    init.coachTargetId &&
    !foundSinIds.has(init.coachTargetId)
      ? init.coachTargetId
      : undefined;

  const activeCoachSinId =
    init.round.hintedTargetId &&
    (init.round.hintUsed || init.round.peerPassUsed) &&
    !foundSinIds.has(init.round.hintedTargetId)
      ? init.round.hintedTargetId
      : firstRunCoachTarget;

  const isShake = tapFeedback?.kind === 'miss';
  const isTremble = tapFeedback?.kind === 'hit';

  return (
    <div className="h-dvh w-full overflow-hidden">
      <PlayStage
        state={screenState}
        replayKey={replayKey}
        activeHint={activeHint}
        coachMessage={
          firstRunCoachTarget
            ? 'This obvious UX flaw is ringed in red — tap it to mark your first sin.'
            : 'Spot the UX sins hiding in this app screen — tap every broken element.'
        }
        soundEnabled={soundEnabled}
        timerHidden={timerHidden}
        symbolsMode={symbolsMode}
        screenSlot={
          <SceneView
            scene={init.puzzle.scene}
            foundSinIds={foundSinIds}
            foundSinOrder={foundSinOrder}
            coachSinId={activeCoachSinId}
            missedNid={isShake ? lastTappedNid : undefined}
            symbolsMode={symbolsMode}
            shake={isShake}
            tremble={isTremble}
            replayKey={replayKey}
            onTapNode={(nid) => {
              void handleTapElement(nid);
            }}
          />
        }
        onToggleSound={() => {
          const next = !soundEnabled;
          setSoundEnabled(next);
          setSoundPreference(next);
          if (next) playPaperFlip(true);
        }}
        onToggleTimer={() => setTimerHidden((v) => !v)}
        onToggleSymbols={() => setSymbolsMode((v) => !v)}
        onTapElement={(nid) => {
          void handleTapElement(nid);
        }}
        onDismissCoachMark={() => {
          markCoachMarkSeen();
          setShowCoachMark(false);
        }}
        onDismissMarginNote={() => {
          pendingRetryNidRef.current = null;
          setActiveHint(undefined);
          setTapFeedback(undefined);
        }}
        onRetryTap={handleRetryTap}
        onRequestHint={() => {
          void handleRequestHint();
        }}
        onUsePeerPass={() => {
          void handleUsePeerPass();
        }}
        peerPassLoading={peerPassLoading}
        onOpenGiveUp={() => {
          playPaperFlip(soundEnabled);
          setShowGiveUpConfirm(true);
        }}
        onCancelGiveUp={() => {
          playPaperFlip(soundEnabled);
          setShowGiveUpConfirm(false);
        }}
        onConfirmGiveUp={() => {
          void handleConfirmGiveUp();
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
