import type {
  IllustrationId,
  ProductPaletteId,
  ProductScene,
  SinVisualFlag,
} from '../../shared/scene';

export interface SinPreviewSpec {
  id: 'clean' | SinVisualFlag;
  label: string;
  level: 'BASELINE' | 'L1' | 'L2' | 'L3';
  note: string;
}

export const ILLUSTRATION_OPTIONS: readonly { id: IllustrationId; label: string }[] = [
  { id: 'food-bowl', label: 'food-bowl' },
  { id: 'map-route', label: 'map-route' },
  { id: 'album-cover', label: 'album-cover' },
  { id: 'barcode', label: 'barcode' },
  { id: 'sparkline', label: 'sparkline' },
  { id: 'weather-sky', label: 'weather-sky' },
  { id: 'video-thumb', label: 'video-thumb' },
] as const;

export const PALETTE_OPTIONS: readonly { id: ProductPaletteId; label: string }[] = [
  { id: 'warm-stone', label: 'Warm Stone (Light)' },
  { id: 'ledger-slate', label: 'Ledger Slate (Light)' },
  { id: 'studio-obsidian', label: 'Studio Obsidian (Dark)' },
  { id: 'transit-board', label: 'Transit Board (Dark)' },
  { id: 'botanical-mint', label: 'Botanical Mint (Light)' },
  { id: 'sky-daylight', label: 'Sky Daylight (Light)' },
  { id: 'midnight-cobalt', label: 'Midnight Cobalt (Dark)' },
  { id: 'editorial-mono', label: 'Editorial Mono (Light)' },
] as const;

export const SIN_PREVIEW_OPTIONS: readonly SinPreviewSpec[] = [
  { id: 'clean', label: 'Clean Baseline', level: 'BASELINE', note: 'All 17 primitives passing spacing, contrast, and affordance.' },
  { id: 'sin-clip', label: 'L1 · Clipped text', level: 'L1', note: 'Label clipped mid-word without ellipsis.' },
  { id: 'sin-overlap', label: 'L1 · Overlapping elements', level: 'L1', note: 'Status chip collides over adjacent card.' },
  { id: 'sin-typo', label: 'L1 · Typo', level: 'L1', note: 'Misspelled primary headline ("Checkuot").' },
  { id: 'sin-offedge', label: 'L1 · Cut off at edge', level: 'L1', note: 'Primary CTA shifted past right viewport edge.' },
  { id: 'sin-broken-img', label: 'L1 · Broken image', level: 'L1', note: 'Missing artwork renders 404 broken asset card.' },
  { id: 'sin-stretched', label: 'L1 · Stretched image', level: 'L1', note: 'Artwork squashed and stretched out of aspect.' },
  { id: 'sin-wrong-icon', label: 'L1 · Wrong icon', level: 'L1', note: 'Trash icon placed on primary Save/Favorite slot.' },
  { id: 'sin-duplicate-label', label: 'L1 · Duplicate label', level: 'L1', note: 'Identical repeated heading/row label.' },
  { id: 'sin-low-contrast', label: 'L2 · Low contrast', level: 'L2', note: 'Fee line drops to ~1.8–2.0:1 against surface.' },
  { id: 'sin-misaligned', label: 'L2 · Misaligned row', level: 'L2', note: 'Row shifts off the vertical baseline grid.' },
  { id: 'sin-mismatched-corners', label: 'L2 · Mismatched corners', level: 'L2', note: 'Sharp 0px card inside rounded radius system.' },
  { id: 'sin-tiny-target', label: 'L2 · Tiny tap target', level: 'L2', note: 'Interactive icon shrinks to 20×20px (<44px).' },
  { id: 'sin-wrong-font', label: 'L2 · Wrong typeface', level: 'L2', note: 'Unstyled italic Georgia serif inside sans UI.' },
  { id: 'sin-mixed-align', label: 'L2 · Mixed alignment', level: 'L2', note: 'Right-aligned label inside left-aligned stack.' },
  { id: 'sin-broken-price', label: 'L2 · Broken price', level: 'L2', note: 'Unformatted "$NaN" / "$19.7" price string.' },
  { id: 'sin-inverted-hierarchy', label: 'L3 · Inverted hierarchy', level: 'L3', note: 'Primary heading shrunk below secondary caption.' },
  { id: 'sin-no-affordance', label: 'L3 · No tap affordance', level: 'L3', note: 'Primary CTA stripped to flat inert text.' },
  { id: 'sin-inconsistent-icon', label: 'L3 · Inconsistent icon', level: 'L3', note: 'Heavy filled icon mixed with light outline icons.' },
] as const;

export function buildKitSampleScene({
  art,
  paletteId,
  sin,
}: {
  art: IllustrationId;
  paletteId: ProductPaletteId;
  sin: 'clean' | SinVisualFlag;
}): ProductScene {
  const has = (flag: SinVisualFlag) => sin === flag;

  return {
    archetypeId: 'kit-showcase',
    productName: 'Kit Showcase',
    category: 'SHOWCASE',
    paletteId,
    root: {
      id: 'kit-screen',
      type: 'screen',
      title: has('sin-typo') ? 'Order Checkuot' : 'Order Review',
      subtitle: 'Today · 17 Primitives',
      leadingIcon: 'arrow-left',
      trailingIcon: 'bell',
      children: [
        {
          id: 'kit-tabs',
          type: 'tabs',
          activeId: 'delivery',
          items: [
            { id: 'delivery', label: 'Delivery', icon: 'shopping-bag' },
            { id: 'pickup', label: 'Pickup', icon: 'map-pin' },
          ],
        },
        {
          id: 'kit-hero-art',
          type: 'image',
          art,
          aspect: art === 'barcode' ? 'banner' : 'wide',
          caption: `Illustration: ${art}`,
          sinFlags: has('sin-broken-img')
            ? ['sin-broken-img']
            : has('sin-stretched')
              ? ['sin-stretched']
              : has('sin-mismatched-corners')
                ? ['sin-mismatched-corners']
                : undefined,
        },
        {
          id: 'kit-summary-card',
          type: 'stack',
          surface: 'card',
          padding: 'sm',
          gap: 'xs',
          sinFlags: has('sin-overlap')
            ? ['sin-overlap']
            : has('sin-mismatched-corners')
              ? ['sin-mismatched-corners']
              : undefined,
          children: [
            {
              id: 'kit-header-row',
              type: 'row',
              justify: 'between',
              children: [
                {
                  id: 'kit-item-title',
                  type: 'text',
                  text: has('sin-clip')
                    ? 'Chef Signature Harvest Bowl'
                    : 'Harvest Bento Bowl',
                  variant: 'heading',
                  sinFlags: has('sin-clip')
                    ? ['sin-clip']
                    : has('sin-wrong-font')
                      ? ['sin-wrong-font']
                      : has('sin-inverted-hierarchy')
                        ? ['sin-inverted-hierarchy']
                        : has('sin-mixed-align')
                          ? ['sin-mixed-align']
                          : undefined,
                },
                {
                  id: 'kit-fav-icon',
                  type: 'icon',
                  name: has('sin-wrong-icon') ? 'trash' : 'heart',
                  interactive: true,
                  containerSurface: 'subtle',
                  label: 'Favorite item',
                  sinFlags: has('sin-tiny-target')
                    ? ['sin-tiny-target']
                    : has('sin-inconsistent-icon')
                      ? ['sin-inconsistent-icon']
                      : has('sin-wrong-icon')
                        ? ['sin-wrong-icon']
                        : undefined,
                },
              ],
            },
            {
              id: 'kit-meta-row',
              type: 'row',
              gap: 'xs',
              wrap: true,
              sinFlags: has('sin-misaligned') ? ['sin-misaligned'] : undefined,
              children: [
                { id: 'kit-avatar', type: 'avatar', initials: 'ML', size: 'sm', status: 'online' },
                {
                  id: 'kit-courier',
                  type: 'text',
                  text: has('sin-duplicate-label') ? 'Harvest Bento Bowl' : 'Courier Maya · 12 min',
                  variant: 'caption',
                  tone: 'secondary',
                },
                { id: 'kit-chip', type: 'chip', label: 'PRIORITY', tone: 'accent', icon: 'zap' },
              ],
            },
            { id: 'kit-div', type: 'divider', dashed: true },
            {
              id: 'kit-fee-row',
              type: 'row',
              justify: 'between',
              children: [
                {
                  id: 'kit-fee-label',
                  type: 'text',
                  text: 'Service fee',
                  variant: 'caption',
                  tone: 'secondary',
                  sinFlags: has('sin-low-contrast') ? ['sin-low-contrast'] : undefined,
                },
                {
                  id: 'kit-fee-price',
                  type: 'text',
                  text: has('sin-broken-price') ? '$NaN' : '$3.25',
                  variant: 'price',
                  sinFlags: has('sin-low-contrast')
                    ? ['sin-low-contrast']
                    : has('sin-broken-price')
                      ? ['sin-broken-price']
                      : undefined,
                },
              ],
            },
          ],
        },
        {
          id: 'kit-grid',
          type: 'grid',
          columns: 2,
          gap: 'xs',
          children: [
            {
              id: 'kit-input',
              type: 'input',
              value: 'Leave at porch',
              leadingIcon: 'edit',
            },
            {
              id: 'kit-list',
              type: 'list',
              surface: 'subtle',
              padding: 'xs',
              children: [
                {
                  id: 'kit-toggle',
                  type: 'toggle',
                  label: 'No utensils',
                  checked: true,
                },
              ],
            },
          ],
        },
        {
          id: 'kit-progress',
          type: 'progress',
          label: 'Kitchen prep',
          valueLabel: '75%',
          value: 75,
          tone: 'success',
        },
        { id: 'kit-spacer', type: 'spacer', size: 'xs' },
        {
          id: 'kit-cta',
          type: 'button',
          label: has('sin-broken-price') ? 'Pay $19.7' : 'Place Order · $19.75',
          variant: 'primary',
          fullWidth: true,
          sinFlags: has('sin-offedge')
            ? ['sin-offedge']
            : has('sin-no-affordance')
              ? ['sin-no-affordance']
              : undefined,
        },
      ],
    },
  };
}
