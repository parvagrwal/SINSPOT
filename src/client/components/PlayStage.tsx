import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import type { MockScreenState } from '../fixtures/mockStates';
import { CoachMark } from './CoachMark';
import { GameHeader } from './GameHeader';
import { GiveUpDialog } from './GiveUpDialog';
import { MarginNote } from './MarginNote';
import { DeviceStatusBar, ProofPen, RedPenOval } from './ProofMarks';

export interface PlayStageProps {
  state: MockScreenState;
  replayKey?: number;
  activeHint?: string | undefined;
  coachMessage?: string | undefined;
  soundEnabled?: boolean;
  timerHidden?: boolean;
  symbolsMode?: boolean;
  screenSlot?: ReactNode;
  onToggleSound?: (() => void) | undefined;
  onToggleTimer?: (() => void) | undefined;
  onToggleSymbols?: (() => void) | undefined;
  onTapElement?: ((elementId: string) => void) | undefined;
  onRetryTap?: (() => void) | undefined;
  onDismissCoachMark?: (() => void) | undefined;
  onDismissMarginNote?: (() => void) | undefined;
  onRequestHint?: (() => void) | undefined;
  onUsePeerPass?: (() => void) | undefined;
  peerPassLoading?: boolean | undefined;
  onOpenGiveUp?: (() => void) | undefined;
  onCancelGiveUp?: (() => void) | undefined;
  onConfirmGiveUp?: (() => void) | undefined;
}

function MockAuditPhone({
  state,
  replayKey,
  symbolsMode = false,
  missedNid,
  onTapElement,
}: {
  state: MockScreenState;
  replayKey: number;
  symbolsMode?: boolean;
  missedNid?: string | undefined;
  onTapElement?: ((elementId: string) => void) | undefined;
}) {
  const foundMap = new Map<string, number>();
  let order = 0;
  for (const s of state.sins) {
    if (s.found) {
      order += 1;
      foundMap.set(s.elementId, order);
    }
  }
  const showCoach = state.round.showCoachMark;
  const isShake = state.tapFeedback?.kind === 'miss';
  const isTremble = state.tapFeedback?.kind === 'hit';
  const isBank = state.puzzle.archetypeId === 'bank-transfer';

  const handleTap = (elementId: string) => {
    onTapElement?.(elementId);
  };

  const missClassFor = (elementId: string) =>
    isShake && missedNid === elementId ? 'animate-miss-shake' : '';

  const tagFor = (elementId: string): string | undefined => {
    if (!symbolsMode) return undefined;
    const idx = foundMap.get(elementId);
    if (idx) return `S${idx}`;
    if (showCoach && elementId === 'checkout-cta') return 'TAP';
    return undefined;
  };

  return (
    <div
      key={replayKey}
      className={`mock-screen-isolated rounded-2xl overflow-hidden border border-[#d6d3cd] bg-[#ffffff] text-[#18181b] shadow-[var(--shadow-device)] select-none ${
        isShake ? 'animate-miss-shake' : isTremble ? 'animate-paper-tremble' : ''
      }`}
    >
      <DeviceStatusBar polarity={state.puzzle.polarity} notch />

      <div className="px-3.5 pb-3 pt-1.5 space-y-2.5">
        <div className="flex items-center justify-between border-b border-[#eceae4] pb-2">
          <button
            type="button"
            data-nid="merchant-header"
            onClick={() => handleTap('merchant-header')}
            className={`btn-press text-left bg-transparent border-0 p-0 cursor-pointer ${missClassFor('merchant-header')}`}
          >
            <div className="text-[12.5px] font-bold tracking-tight text-[#18181b]">
              {isBank ? 'Northstar Bank' : 'Bento & Bowl'}
            </div>
            <div className="text-[10.5px] text-[#71717a] inline-flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="w-1.5 h-1.5 rounded-full bg-[#16a34a] animate-alive-pulse shrink-0"
              />
              <span>{isBank ? 'Instant transfer · Checking' : 'Delivery in 20–30 min'}</span>
            </div>
          </button>

          <button
            type="button"
            data-nid="edit-note-btn"
            aria-label="Edit order note"
            onClick={() => handleTap('edit-note-btn')}
            className={`btn-press relative inline-flex items-center justify-center w-5 h-5 rounded bg-[#f4f4f5] text-[10px] font-bold text-[#3f3f46] border-0 cursor-pointer ${missClassFor('edit-note-btn')}`}
          >
            ✎
            {foundMap.has('edit-note-btn') ? (
              <RedPenOval
                variant={1}
                tag={tagFor('edit-note-btn')}
                tagPosition="bottom-left"
                className="absolute -inset-1.5 w-[calc(100%+12px)] h-[calc(100%+12px)]"
              />
            ) : null}
          </button>
        </div>

        <button
          type="button"
          data-nid="address-row"
          onClick={() => handleTap('address-row')}
          className={`btn-press w-full text-left rounded-lg bg-[#fafaf9] border border-[#eceae4] px-3 py-1.5 cursor-pointer ${missClassFor('address-row')}`}
        >
          <div className="text-[10px] uppercase tracking-wider text-[#71717a] font-semibold">
            {isBank ? 'Recipient' : 'Deliver to'}
          </div>
          <div className="text-[11.5px] font-medium text-[#18181b]">
            {isBank ? 'Maya Lin · **** 4821' : '418 Valencia St, Apt 4B'}
          </div>
        </button>

        <div className="rounded-lg bg-[#fafaf9] border border-[#eceae4] p-2.5 space-y-1.5 text-[11.5px]">
          <button
            type="button"
            data-nid="dish-row"
            onClick={() => handleTap('dish-row')}
            className={`btn-press w-full flex justify-between bg-transparent border-0 p-0 text-left cursor-pointer ${missClassFor('dish-row')}`}
          >
            <span className="text-[#52525b]">
              {isBank ? 'Transfer amount' : 'Spicy Katsu Bowl'}
            </span>
            <span className="font-medium text-[#18181b]">
              {isBank ? '$240.00' : '$16.50'}
            </span>
          </button>

          <button
            type="button"
            data-nid="service-fee-value"
            onClick={() => handleTap('service-fee-value')}
            className={`btn-press w-full flex justify-between bg-transparent border-0 p-0 text-left cursor-pointer ${missClassFor('service-fee-value')}`}
          >
            <span className="text-[#a1a1aa]">{isBank ? 'Routing fee' : 'Service fee'}</span>
            <span className="relative font-medium text-[#a1a1aa] px-1">
              {isBank ? '$0.00' : '$3.25'}
              {foundMap.has('service-fee-value') ? (
                <RedPenOval
                  variant={2}
                  tag={tagFor('service-fee-value')}
                  className="absolute -inset-1.5 w-[calc(100%+12px)] h-[calc(100%+12px)]"
                />
              ) : null}
            </span>
          </button>

          <button
            type="button"
            data-nid="total-row"
            onClick={() => handleTap('total-row')}
            className={`btn-press w-full flex justify-between border-t border-[#eceae4] pt-2 font-semibold bg-transparent border-x-0 border-b-0 px-0 pb-0 text-left cursor-pointer ${missClassFor('total-row')}`}
          >
            <span className="text-[#18181b]">Total</span>
            <span className="text-[#18181b]">{isBank ? '$240.00' : '$19.75'}</span>
          </button>
        </div>

        <div className="relative overflow-visible pt-0.5">
          <button
            type="button"
            data-nid="checkout-cta"
            onClick={() => handleTap('checkout-cta')}
            className={`btn-press relative w-full rounded-lg bg-[#18181b] text-white text-center font-semibold text-xs py-2.5 translate-x-3 border-0 cursor-pointer ${missClassFor('checkout-cta')}`}
          >
            {isBank ? 'Send $240.00 Now' : 'Place Order · $19.75'}
            {foundMap.has('checkout-cta') || showCoach ? (
              <RedPenOval
                variant={0}
                tag={tagFor('checkout-cta')}
                className="absolute -inset-1.5 w-[calc(100%+12px)] h-[calc(100%+12px)]"
              />
            ) : null}
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * Fullscreen/modal 100dvh Play Stage with pinned HUD header, isolated mock screen,
 * margin callouts, first-run coach mark, and pinned Hint/Audio/Timer/A11y/Give-up footer.
 */
export function PlayStage({
  state,
  replayKey = 0,
  activeHint,
  coachMessage,
  soundEnabled = true,
  timerHidden = false,
  symbolsMode = false,
  screenSlot,
  onToggleSound,
  onToggleTimer,
  onToggleSymbols,
  onTapElement,
  onRetryTap,
  onDismissCoachMark,
  onDismissMarginNote,
  onRequestHint,
  onUsePeerPass,
  peerPassLoading = false,
  onOpenGiveUp,
  onCancelGiveUp,
  onConfirmGiveUp,
}: PlayStageProps) {
  const penAnchorRef = useRef<HTMLDivElement>(null);
  const strikeTimerRef = useRef<number | null>(null);
  const [lastTappedNid, setLastTappedNid] = useState<string | undefined>(undefined);
  const [penStrike, setPenStrike] = useState<{ key: number; dx: number; dy: number } | null>(null);
  const [zoomed, setZoomed] = useState<boolean>(false);

  useEffect(() => {
    return () => {
      if (strikeTimerRef.current !== null) {
        window.clearTimeout(strikeTimerRef.current);
      }
    };
  }, []);

  const handlePhonePointerTap = (event: MouseEvent<HTMLDivElement>) => {
    const target = event.target;
    if (target instanceof Element) {
      const nid = target.closest('[data-nid]')?.getAttribute('data-nid');
      if (nid) setLastTappedNid(nid);
    }

    const anchor = penAnchorRef.current;
    if (!anchor) return;
    const rect = anchor.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.25;
    const cy = rect.top + rect.height * 0.75;
    const dx = event.clientX - cx;
    const dy = event.clientY - cy;

    if (strikeTimerRef.current !== null) {
      window.clearTimeout(strikeTimerRef.current);
    }
    setPenStrike({ key: Date.now(), dx, dy });
    strikeTimerRef.current = window.setTimeout(() => {
      setPenStrike(null);
      strikeTimerRef.current = null;
    }, 240);
  };

  const foundCount = state.sins.filter((s) => s.found).length;
  const remaining = Math.max(0, state.puzzle.sinCount - foundCount);
  const peerPassPool = state.community.peerPassPool ?? 0;
  const finalStrikeReady = state.round.strikes >= Math.max(1, state.round.maxStrikes - 1);
  const peerPassReady = !state.round.peerPassUsed && peerPassPool > 0 && finalStrikeReady;
  const peerPassStandby = !state.round.peerPassUsed && peerPassPool > 0 && !finalStrikeReady;
  const justFound = state.tapFeedback?.kind === 'hit';
  const justMissed = state.tapFeedback?.kind === 'miss';
  const activeMissedNid = justMissed
    ? (state.tapFeedback?.targetElementId ?? lastTappedNid)
    : undefined;

  return (
    <div className="@container surface-desk relative h-full w-full flex flex-col justify-between overflow-hidden">
      <GameHeader
        issueCode={state.puzzle.issueCode}
        foundCount={foundCount}
        totalSins={state.puzzle.sinCount}
        elapsedMs={state.round.elapsedMs}
        strikes={state.round.strikes}
        maxStrikes={state.round.maxStrikes}
        communityPlays={state.community.plays}
        isPractice={state.isPractice}
        justFound={justFound}
        justMissed={justMissed}
        timerHidden={timerHidden}
        symbolsMode={symbolsMode}
      />

      <main
        style={zoomed ? { overflow: 'auto' } : undefined}
        className="flex-1 overflow-y-auto px-3 @[640px]:px-6 py-3 flex flex-col items-center justify-start min-h-0"
      >
        <div
          style={zoomed ? { width: 390, maxWidth: 'none' } : undefined}
          className="w-full max-w-[312px] my-auto flex flex-col gap-2.5 animate-sheet-in"
        >
          <div
            onClick={handlePhonePointerTap}
            style={
              zoomed
                ? {
                    width: 312,
                    transform: 'scale(1.25)',
                    transformOrigin: 'top left',
                    marginBottom: 112,
                  }
                : undefined
            }
            className="relative w-full"
          >
            <div
              ref={penAnchorRef}
              className="z-30 pointer-events-none absolute -right-2 -top-6 @[420px]:-right-10 @[420px]:top-3 @[640px]:-right-11 w-8 h-8 @[640px]:w-9 @[640px]:h-9"
            >
              <ProofPen
                key={penStrike ? `strike-${penStrike.key}` : 'pen-idle'}
                state={penStrike ? 'strike' : 'idle'}
                strikeDx={penStrike?.dx ?? 0}
                strikeDy={penStrike?.dy ?? 0}
                className="w-full h-full"
              />
            </div>

            {screenSlot ?? (
              <MockAuditPhone
                state={state}
                replayKey={replayKey}
                symbolsMode={symbolsMode}
                missedNid={activeMissedNid}
                onTapElement={onTapElement}
              />
            )}
          </div>

          {state.round.showCoachMark || activeHint || state.tapFeedback ? (
            <div className="pointer-events-none">
              {activeHint ? (
                <div className="pointer-events-auto">
                  <MarginNote
                    kind="hint"
                    headline={state.round.peerPassUsed ? 'Peer Pass rescue' : 'Proof hint'}
                    spec={
                      state.round.peerPassUsed
                        ? state.round.peerPassDonor
                          ? `FROM u/${state.round.peerPassDonor}`
                          : 'PEER PASS'
                        : 'IDLE AID'
                    }
                    deltaBadge={state.round.peerPassUsed ? '🛡 RESCUE' : '! HINT'}
                    detail={activeHint}
                    onDismiss={onDismissMarginNote}
                  />
                </div>
              ) : state.tapFeedback ? (
                <div className="pointer-events-auto">
                  <MarginNote
                    kind={state.tapFeedback.kind}
                    headline={state.tapFeedback.headline}
                    spec={state.tapFeedback.spec}
                    deltaBadge={
                      state.tapFeedback.kind === 'hit'
                        ? `✓ +1 · ${remaining} LEFT`
                        : state.tapFeedback.kind === 'retry'
                          ? '! OFFLINE'
                          : `✕ −1 LIFE`
                    }
                    detail={state.tapFeedback.detail}
                    onRetry={
                      state.tapFeedback.kind === 'retry'
                        ? onRetryTap
                        : state.tapFeedback.kind === 'miss' && peerPassReady
                          ? onUsePeerPass
                          : undefined
                    }
                    retryLabel={
                      state.tapFeedback.kind === 'miss' && peerPassReady
                        ? peerPassLoading
                          ? 'Rescuing…'
                          : `🛡 Redeem Pass (${peerPassPool})`
                        : undefined
                    }
                    onDismiss={onDismissMarginNote}
                  />
                </div>
              ) : state.round.showCoachMark ? (
                <CoachMark
                  {...(coachMessage ? { message: coachMessage } : {})}
                  onDismiss={onDismissCoachMark}
                />
              ) : null}
            </div>
          ) : null}
        </div>
      </main>

      {peerPassReady ? (
        <div
          role="region"
          aria-label="Peer Pass rescue prompt"
          className="shrink-0 border-t border-[var(--approval-forest)] bg-[var(--approval-forest-soft)] px-3 @[640px]:px-5 py-2 flex flex-wrap items-center justify-between gap-2"
        >
          <div className="min-w-0">
            <p className="text-xs font-bold text-[var(--approval-forest)]">
              Final strike — 🛡 Peer Pass ready ({peerPassPool} in pool)
            </p>
            <p className="text-[11px] text-[var(--ink-secondary)]">
              Redeem 1 community pass to reveal 1 sin for free before your last life ends.
            </p>
          </div>
          <button
            type="button"
            disabled={peerPassLoading}
            onClick={onUsePeerPass}
            className="btn-press min-h-11 px-3 rounded-lg border border-[var(--approval-forest)] bg-[var(--bg-card)] text-[var(--approval-forest)] text-xs font-bold cursor-pointer disabled:opacity-60 shrink-0"
          >
            {peerPassLoading ? 'Rescuing…' : `🛡 Use Pass (${peerPassPool})`}
          </button>
        </div>
      ) : peerPassStandby ? (
        <div
          role="status"
          aria-label="Peer Pass pool indicator"
          className="shrink-0 border-t border-[var(--border-hairline)] bg-[var(--bg-paper-elevated)] px-3 @[640px]:px-5 py-1 flex items-center justify-between gap-2 text-[11px] text-[var(--ink-secondary)]"
        >
          <span className="font-spec font-bold text-[var(--approval-forest)]">
            🛡 Pass ({peerPassPool}) waiting{' '}
          </span>
          <span>Unlocks on your final strike</span>
        </div>
      ) : null}

      <footer className="surface-paper border-x-0 border-b-0 px-2.5 @[640px]:px-5 py-1.5 flex flex-wrap items-center justify-between gap-1.5 shrink-0">
        <button
          type="button"
          onClick={onOpenGiveUp}
          className="btn-press min-h-11 px-3 rounded-lg text-xs font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-paper-sunk)] cursor-pointer bg-transparent border-0 shrink-0"
        >
          Give up
        </button>

        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-label={soundEnabled ? 'Mute sound effects' : 'Enable sound effects'}
            aria-pressed={soundEnabled}
            onClick={onToggleSound}
            className={`btn-press min-h-11 min-w-11 px-2 rounded-lg border text-[10.5px] font-spec font-bold inline-flex items-center justify-center gap-1 cursor-pointer ${
              soundEnabled
                ? 'border-[var(--border-strong)] bg-[var(--bg-paper-elevated)] text-[var(--ink-primary)]'
                : 'border-[var(--border-hairline)] bg-transparent text-[var(--ink-muted)]'
            }`}
          >
            <svg viewBox="0 0 16 16" className="w-3.5 h-3.5 shrink-0" fill="none" aria-hidden="true">
              <path
                d="M 2.5 6.2 H 5 L 8.5 3.2 V 12.8 L 5 9.8 H 2.5 Z"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinejoin="round"
              />
              {soundEnabled ? (
                <path
                  d="M 11 5.5 C 12.2 6.8, 12.2 9.2, 11 10.5 M 13 3.8 C 15 6.1, 15 9.9, 13 12.2"
                  stroke="currentColor"
                  strokeWidth="1.4"
                  strokeLinecap="round"
                />
              ) : (
                <path
                  d="M 11 6 L 14.5 10 M 14.5 6 L 11 10"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                />
              )}
            </svg>
            <span className="hidden @[420px]:inline">{soundEnabled ? 'SFX' : 'MUTE'}</span>
          </button>

          <button
            type="button"
            aria-label={timerHidden ? 'Show timer' : 'Hide timer'}
            aria-pressed={timerHidden}
            onClick={onToggleTimer}
            className={`btn-press min-h-11 min-w-11 px-2 rounded-lg border text-[10.5px] font-spec font-bold inline-flex items-center justify-center gap-1 cursor-pointer ${
              timerHidden
                ? 'border-[var(--border-strong)] bg-[var(--bg-paper-sunk)] text-[var(--ink-secondary)]'
                : 'border-[var(--border-hairline)] bg-transparent text-[var(--ink-secondary)]'
            }`}
          >
            <svg viewBox="0 0 16 16" className="w-3.5 h-3.5 shrink-0" fill="none" aria-hidden="true">
              <circle cx="8" cy="9" r="5" stroke="currentColor" strokeWidth="1.4" />
              <path d="M 6.2 2.2 H 9.8 M 8 6.5 V 9 L 9.8 10" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
            </svg>
            <span className="hidden @[460px]:inline">{timerHidden ? 'SHOW' : 'HIDE'}</span>
          </button>

          <button
            type="button"
            aria-label={symbolsMode ? 'Disable colorblind symbols' : 'Enable colorblind symbols'}
            aria-pressed={symbolsMode}
            onClick={onToggleSymbols}
            className={`btn-press min-h-11 min-w-11 px-2 rounded-lg border text-[10.5px] font-spec font-bold inline-flex items-center justify-center cursor-pointer ${
              symbolsMode
                ? 'border-[var(--ink-primary)] bg-[var(--ink-primary)] text-[var(--bg-paper)]'
                : 'border-[var(--border-hairline)] bg-transparent text-[var(--ink-secondary)]'
            }`}
          >
            AA
          </button>

          <button
            type="button"
            aria-label={zoomed ? 'Reset 1.25x screen zoom' : 'Zoom mock screen 1.25x'}
            aria-pressed={zoomed}
            onClick={() => setZoomed((z) => !z)}
            className={`btn-press min-h-11 min-w-11 px-2 rounded-lg border text-[10.5px] font-spec font-bold inline-flex items-center justify-center cursor-pointer ${
              zoomed
                ? 'border-[var(--ink-primary)] bg-[var(--ink-primary)] text-[var(--bg-paper)]'
                : 'border-[var(--border-hairline)] bg-transparent text-[var(--ink-secondary)]'
            }`}
          >
            1.25×
          </button>

          {state.round.hintAvailable ? (
            <button
              type="button"
              onClick={onRequestHint}
              className="btn-press min-h-11 px-3 rounded-lg border border-[var(--warning-ochre)] bg-[var(--warning-ochre-soft)] text-[var(--warning-ochre)] text-xs font-bold cursor-pointer"
            >
              Hint
            </button>
          ) : null}

          {!state.round.peerPassUsed &&
          peerPassPool > 0 &&
          (finalStrikeReady || Boolean(activeHint)) ? (
            <button
              type="button"
              disabled={peerPassLoading}
              onClick={onUsePeerPass}
              className="btn-press min-h-11 px-2.5 rounded-lg border border-[var(--approval-forest)] bg-[var(--approval-forest-soft)] text-[var(--approval-forest)] text-xs font-bold cursor-pointer disabled:opacity-60"
            >
              {peerPassLoading ? 'Rescuing…' : `🛡 Pass (${peerPassPool})`}
            </button>
          ) : null}
        </div>
      </footer>

      <GiveUpDialog
        open={state.round.showGiveUpConfirm}
        foundCount={foundCount}
        totalSins={state.puzzle.sinCount}
        isPractice={state.isPractice}
        onCancel={onCancelGiveUp ?? (() => {})}
        onConfirm={onConfirmGiveUp ?? (() => {})}
      />
    </div>
  );
}
