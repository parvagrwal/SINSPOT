import type { MouseEvent } from 'react';
import { getProductPalette, type ProductScene } from '../../shared/scene';
import { DeviceStatusBar } from '../components/ProofMarks';
import { SceneNodeView } from './primitives';

export interface SceneViewProps {
  scene: ProductScene;
  foundSinIds?: ReadonlySet<string> | undefined;
  coachSinId?: string | undefined;
  compact?: boolean;
  shake?: boolean;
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
  coachSinId,
  compact = false,
  shake = false,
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

  return (
    <div
      key={replayKey}
      onClick={handleClick}
      style={{
        backgroundColor: palette.bg,
        borderColor: palette.border,
        color: palette.textPrimary,
      }}
      className={`mock-screen-isolated rounded-2xl overflow-hidden border shadow-[var(--shadow-device)] select-none ${
        shake ? 'animate-miss-shake' : ''
      } ${onTapNode ? 'cursor-pointer' : ''} ${className}`}
    >
      <DeviceStatusBar polarity={palette.polarity} notch={!compact} />
      <SceneNodeView
        node={scene.root}
        ctx={{
          palette,
          foundSinIds,
          coachSinId,
          compact,
        }}
      />
    </div>
  );
}
