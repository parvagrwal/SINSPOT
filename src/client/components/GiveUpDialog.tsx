import { useEffect } from 'react';

export interface GiveUpDialogProps {
  open: boolean;
  foundCount: number;
  totalSins: number;
  isPractice: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

/**
 * Confirmation modal/popover before ending an audit early via "Give up".
 */
export function GiveUpDialog({
  open,
  foundCount,
  totalSins,
  isPractice,
  onCancel,
  onConfirm,
}: GiveUpDialogProps) {
  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onCancel]);

  if (!open) return null;

  const detail = isPractice
    ? 'Practice mode — ending now reveals the full marked-up answer key.'
    : foundCount >= 1
      ? `You’ve found ${foundCount} of ${totalSins} sins — your streak still counts today, and we’ll reveal the full answer key.`
      : 'You haven’t spotted a sin yet — ending now reveals the answer key without advancing your streak.';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="give-up-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
      className="absolute inset-0 z-30 flex items-center justify-center p-4 bg-black/45 backdrop-blur-[1px] animate-backdrop-fade"
    >
      <div className="surface-paper rounded-xl p-5 max-w-sm w-full space-y-4 shadow-[var(--shadow-device)] animate-dialog-rise">
        <div className="space-y-1.5">
          <div className="font-spec text-[10.5px] uppercase text-[var(--proof-red)] font-bold">
            Confirm Early End
          </div>
          <h2 id="give-up-title" className="font-display text-xl leading-tight m-0">
            End this audit early?
          </h2>
          <p className="text-sm text-[var(--ink-secondary)] leading-relaxed m-0">
            {detail}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2.5 pt-1">
          <button
            type="button"
            onClick={onCancel}
            className="btn-primary-squash min-h-11 px-4 rounded-lg text-xs font-bold cursor-pointer"
          >
            Keep hunting
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="btn-secondary-quiet min-h-11 px-4 rounded-lg text-xs font-bold cursor-pointer"
          >
            End audit
          </button>
        </div>
      </div>
    </div>
  );
}
