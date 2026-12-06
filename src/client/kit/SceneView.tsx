import '../game-effects.css';
import type { KeyboardEvent, MouseEvent } from 'react';
import { getProductPalette, type ProductScene } from '../../shared/scene';
import { DeviceStatusBar } from '../components/ProofMarks';
import { SceneNodeView } from './primitives';

export interface SceneViewProps {
  scene: ProductScene;
  foundSinIds?: ReadonlySet<string> | undefined;
  foundSinOrder?: ReadonlyMap<string, number> | undefined;
  coachSinId?: string | undefined;
  missedNid?: string | undefined;
  symbolsMode?: boolean | undefined;
  compact?: boolean;
  shake?: boolean;
  tremble?: boolean;
  replayKey?: number;
  onTapNode?: ((nid: string) => void) | undefined;
  className?: string;
}

/**
 * Isolated mock device frame rendering a ProductScene.
 * Preserves the product's own palette polarity regardless of Reddit dark mode.
 */
export function SceneView({
  scene,
  foundSinIds,
  foundSinOrder,
  coachSinId,
  missedNid,
  symbolsMode,
  compact = false,
  shake = false,
  tremble = false,
  replayKey = 0,
  onTapNode,
  className = '',
}: SceneViewProps) {
  const palette = getProductPalette(scene.paletteId);

  const handleClick = (event: MouseEvent<HTMLDivElement>) => {
    if (!onTapNode) return;
    const target = event.target;
    if (!(target instanceof Element)) return;
    const hitEl = target.closest('[data-nid]');
    const nid = hitEl?.getAttribute('data-nid');
    if (nid) {
      onTapNode(nid);
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!onTapNode) return;
    if (event.key !== 'Enter' && event.key !== ' ') return;
    const target = event.target;
    if (!(target instanceof Element)) return;
    const hitEl = target.closest('[data-nid]');
    const nid = hitEl?.getAttribute('data-nid');
    if (nid) {
      event.preventDefault();
      onTapNode(nid);
    }
  };

  return (
    <div
      key={replayKey}
      onClick={handleClick}
      onKeyDown={handleKeyDown}
      style={{
        backgroundColor: palette.bg,
        borderColor: palette.border,
        color: palette.textPrimary,
      }}
      className={`mock-screen-isolated rounded-2xl overflow-hidden border shadow-[var(--shadow-device)] select-none ${
        shake ? 'animate-miss-shake' : tremble ? 'animate-paper-tremble' : ''
      } ${onTapNode ? 'cursor-pointer' : ''} ${className}`}
    >
      <DeviceStatusBar polarity={palette.polarity} notch={!compact} />
      <SceneNodeView
        node={scene.root}
        ctx={{
          palette,
          archetypeId: scene.archetypeId,
          foundSinIds,
          foundSinOrder,
          coachSinId,
          missedNid,
          symbolsMode,
          compact,
          interactive: Boolean(onTapNode),
        }}
      />
    </div>
  );
}
