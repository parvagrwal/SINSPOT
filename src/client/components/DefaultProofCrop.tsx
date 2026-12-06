import type { MockScreenState } from '../fixtures/mockStates';
import { DeviceStatusBar, RedPenOval } from './ProofMarks';

export function DefaultProofCrop({
  state,
  showFoundMarks,
  replayKey,
}: {
  state: MockScreenState;
  showFoundMarks: boolean;
  replayKey: number;
}) {
  const isBank = state.puzzle.archetypeId === 'bank-transfer';
  const foundIds = new Set(state.sins.filter((s) => s.found).map((s) => s.elementId));

  return (
    <div
      key={replayKey}
      className="mock-screen-isolated rounded-xl overflow-hidden border border-[#d6d3cd] bg-[#ffffff] text-[#18181b] shadow-[var(--shadow-device)]"
    >
      <DeviceStatusBar polarity={state.puzzle.polarity} />
      <div className="px-3 pb-3 pt-1 space-y-2">
        <div className="flex items-center justify-between border-b border-[#eceae4] pb-1.5">
          <div>
            <div className="text-[11px] font-bold tracking-tight text-[#18181b]">
              {isBank ? 'Northstar Bank' : 'Bento & Bowl'}
            </div>
            <div className="text-[9.5px] text-[#71717a]">
              {isBank ? 'Instant transfer · Checking' : 'Delivery in 20–30 min'}
            </div>
          </div>
          <div className="relative inline-flex items-center justify-center">
            <span className="inline-flex items-center justify-center w-5 h-5 rounded bg-[#f4f4f5] text-[10px] font-bold text-[#3f3f46]">
              ✎
            </span>
            {showFoundMarks && foundIds.has('edit-note-btn') && (
              <RedPenOval
                variant={1}
                animated={false}
                className="absolute -inset-1.5 w-[calc(100%+12px)] h-[calc(100%+12px)]"
              />
            )}
          </div>
        </div>

        <div className="rounded-lg bg-[#fafaf9] border border-[#eceae4] p-1.5 space-y-1 text-[10px]">
          <div className="flex justify-between">
            <span className="text-[#52525b]">
              {isBank ? 'Recipient · Maya Lin' : 'Spicy Katsu Bowl'}
            </span>
            <span className="font-medium">{isBank ? '$240.00' : '$16.50'}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#a1a1aa]">{isBank ? 'Routing fee' : 'Service fee'}</span>
            <span className="relative text-[#a1a1aa] px-0.5">
              {isBank ? '$0.00' : '$3.25'}
              {showFoundMarks && foundIds.has('service-fee-value') && (
                <RedPenOval
                  variant={2}
                  animated={false}
                  className="absolute -inset-1 w-[calc(100%+8px)] h-[calc(100%+8px)]"
                />
              )}
            </span>
          </div>
        </div>

        <div className="relative overflow-visible">
          <div className="relative rounded-lg bg-[#18181b] text-white text-center font-semibold text-[11px] py-1.5 translate-x-2.5">
            {isBank ? 'Send $240.00 Now' : 'Place Order · $19.75'}
            {showFoundMarks && foundIds.has('checkout-cta') && (
              <RedPenOval
                variant={0}
                animated={false}
                className="absolute -inset-1 w-[calc(100%+8px)] h-[calc(100%+8px)]"
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
