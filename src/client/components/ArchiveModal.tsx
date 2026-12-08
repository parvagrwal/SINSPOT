import { useEffect, type MouseEvent } from 'react';

export interface ArchiveIssueItem {
  day: number;
  issueCode: string;
  dateLabel: string;
  category: string;
  productName: string;
  sinCount: number;
  editionTag?: string | null | undefined;
  isToday?: boolean | undefined;
  completed?: boolean | undefined;
  foundCount?: number | undefined;
}

export interface ArchiveModalProps {
  open: boolean;
  currentDay: number;
  issues?: ArchiveIssueItem[];
  loading?: boolean | undefined;
  blitzBest?: number | undefined;
  onStartBlitz?: ((event: MouseEvent<HTMLButtonElement>) => void) | undefined;
  onSelectIssue?: ((day: number) => void) | undefined;
  onClose: () => void;
}

const DEFAULT_ARCHIVE_ISSUES: readonly ArchiveIssueItem[] = [
  {
    day: 5,
    issueCode: 'NO. 006',
    dateLabel: 'TUE 8 DEC',
    category: 'CHECKOUT',
    productName: 'Food-delivery checkout',
    sinCount: 3,
    isToday: true,
  },
  {
    day: 4,
    issueCode: 'NO. 005',
    dateLabel: 'MON 7 DEC',
    category: 'MEDIA',
    productName: 'Music now-playing',
    sinCount: 3,
  },
  {
    day: 3,
    issueCode: 'NO. 004',
    dateLabel: 'SUN 6 DEC',
    category: 'TRAVEL',
    productName: 'Mobile boarding pass',
    sinCount: 5,
  },
  {
    day: 2,
    issueCode: 'NO. 003',
    dateLabel: 'SAT 5 DEC',
    category: 'HEALTH',
    productName: 'Workout summary',
    sinCount: 5,
  },
  {
    day: 1,
    issueCode: 'NO. 002',
    dateLabel: 'FRI 4 DEC',
    category: 'FINANCE',
    productName: 'Instant bank transfer',
    sinCount: 3,
  },
  {
    day: 0,
    issueCode: 'NO. 001',
    dateLabel: 'THU 3 DEC',
    category: 'UTILITY',
    productName: 'Transit departures',
    sinCount: 4,
  },
];

/**
 * Practice archive drawer listing published past issues (up to 14 days).
 */
export function ArchiveModal({
  open,
  currentDay,
  issues,
  loading = false,
  blitzBest = 0,
  onStartBlitz,
  onSelectIssue,
  onClose,
}: ArchiveModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const list = issues ?? DEFAULT_ARCHIVE_ISSUES;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="archive-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="absolute inset-0 z-40 flex items-end @[640px]:items-center justify-center p-0 @[640px]:p-4 bg-black/50 backdrop-blur-[1px] animate-backdrop-fade"
    >
      <div className="surface-paper rounded-t-2xl @[640px]:rounded-xl max-w-lg w-full max-h-[min(84vh,calc(100%-16px))] flex flex-col overflow-hidden shadow-[var(--shadow-device)] animate-dialog-rise">
        <header className="px-4 py-3 border-b border-[var(--border-hairline)] flex items-center justify-between gap-3 shrink-0">
          <div>
            <div className="font-spec text-[10.5px] uppercase text-[var(--ink-secondary)]">
              Archive Desk · Practice Mode{loading ? ' · Syncing…' : ` · ${list.length} Issues`}
            </div>
            <h2 id="archive-modal-title" className="font-display text-xl leading-tight m-0">
              Past Issues
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close past issues"
            className="btn-press min-w-11 min-h-11 inline-flex items-center justify-center rounded-lg border border-[var(--border-strong)] bg-[var(--bg-paper-elevated)] text-[var(--ink-primary)] cursor-pointer"
          >
            <svg viewBox="0 0 16 16" className="w-4 h-4" fill="none" aria-hidden="true">
              <path
                d="M 4 4 L 12 12 M 12 4 L 4 12"
                stroke="currentColor"
                strokeWidth="1.75"
                strokeLinecap="round"
              />
            </svg>
          </button>
        </header>

        <div className="p-3 overflow-y-auto space-y-2">
          {onStartBlitz ? (
            <button
              type="button"
              onClick={(event) => {
                onClose();
                onStartBlitz(event);
              }}
              className="btn-press w-full min-h-11 rounded-xl border border-[var(--proof-red)] bg-[var(--proof-red-soft)] px-3.5 py-2.5 text-left flex items-center justify-between gap-3 cursor-pointer"
            >
              <div className="min-w-0 space-y-0.5">
                <div className="font-spec text-xs font-bold text-[var(--proof-red)]">
                  ⚡ ENDLESS AUDIT BLITZ · UNSCORED REMIX
                </div>
                <div className="text-[11px] text-[var(--ink-secondary)]">
                  Randomized screens across all 14 templates · 3 strikes total
                </div>
              </div>
              <span className="font-spec text-[10.5px] font-bold px-2 py-0.5 rounded border border-[var(--proof-red)] bg-[var(--bg-paper-elevated)] text-[var(--proof-red)] shrink-0">
                {blitzBest > 0 ? `BEST ${blitzBest}` : 'PLAY'}
              </span>
            </button>
          ) : null}

          {list.length === 0 ? (
            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-elevated)] px-4 py-6 text-center text-xs text-[var(--ink-secondary)]">
              No archived issues available yet.
            </div>
          ) : (
            list.map((item) => {
              const isActive = item.day === currentDay;
              const isFullSweep =
                Boolean(item.completed) && (item.foundCount ?? item.sinCount) >= item.sinCount;

              return (
                <button
                  key={item.day}
                  type="button"
                  onClick={() => {
                    onSelectIssue?.(item.day);
                    onClose();
                  }}
                  className={`btn-press w-full min-h-11 rounded-xl border px-3.5 py-2.5 text-left flex items-center justify-between gap-3 cursor-pointer ${
                    isActive
                      ? 'border-[var(--proof-red)] bg-[var(--proof-red-soft)]'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-paper-elevated)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-spec text-xs font-bold text-[var(--ink-primary)]">
                        {item.issueCode}
                      </span>
                      <span className="font-spec text-[10.5px] text-[var(--ink-secondary)]">
                        {item.dateLabel}
                      </span>
                      <span className="font-spec text-[9.5px] uppercase px-1.5 py-0.5 rounded border border-[var(--border-hairline)] bg-[var(--bg-paper-sunk)] text-[var(--ink-secondary)]">
                        {item.category}
                      </span>
                      {isActive ? (
                        <span className="font-spec text-[9.5px] font-bold uppercase px-1.5 py-0.5 rounded border border-[var(--proof-red)] bg-[var(--bg-paper-elevated)] text-[var(--proof-red)]">
                          OPEN
                        </span>
                      ) : null}
                    </div>
                    <div className="text-xs font-medium text-[var(--ink-primary)] truncate">
                      {item.productName}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {item.editionTag ? (
                      <span className="hidden @[440px]:inline font-spec text-[9.5px] uppercase px-1.5 py-0.5 rounded border border-[var(--border-hairline)] bg-[var(--bg-paper-sunk)] text-[var(--ink-secondary)]">
                        {item.editionTag}
                      </span>
                    ) : null}
                    {item.completed ? (
                      <span
                        className={`font-spec text-[10px] font-bold px-2 py-0.5 rounded border ${
                          isFullSweep
                            ? 'border-[var(--approval-forest)] bg-[var(--approval-forest-soft)] text-[var(--approval-forest)]'
                            : 'border-[var(--warning-ochre)] bg-[var(--warning-ochre-soft)] text-[var(--warning-ochre)]'
                        }`}
                      >
                        ✓ {item.foundCount ?? item.sinCount}/{item.sinCount}
                        {item.isToday ? ' · TODAY' : ''}
                      </span>
                    ) : (
                      <span
                        className={`font-spec text-[10px] font-bold px-2 py-0.5 rounded border ${
                          item.isToday
                            ? 'border-[var(--approval-forest)] bg-[var(--approval-forest-soft)] text-[var(--approval-forest)]'
                            : 'border-[var(--border-hairline)] text-[var(--ink-secondary)]'
                        }`}
                      >
                        {item.foundCount && item.foundCount > 0
                          ? `${item.foundCount}/${item.sinCount}${item.isToday ? ' · TODAY' : ''}`
                          : item.isToday
                            ? 'TODAY'
                            : `${item.sinCount} SINS`}
                      </span>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>

        <footer className="px-4 py-2.5 border-t border-[var(--border-hairline)] text-[11px] text-[var(--ink-muted)] shrink-0">
          Past issues run in unscored practice mode and never modify your daily streak.
        </footer>
      </div>
    </div>
  );
}
