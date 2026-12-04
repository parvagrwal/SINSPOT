import {
  getProductPalette,
  PRODUCT_PALETTES,
  type ProductPalette,
  type ProductPaletteId,
} from '../../shared/scene';

export { getProductPalette, PRODUCT_PALETTES };
export type { ProductPalette, ProductPaletteId };

export const PALETTE_IDS: readonly ProductPaletteId[] = [
  'warm-stone',
  'ledger-slate',
  'studio-obsidian',
  'transit-board',
  'botanical-mint',
  'sky-daylight',
  'midnight-cobalt',
  'editorial-mono',
] as const;

export function selectPaletteForSeed(
  pair: readonly [ProductPaletteId, ProductPaletteId],
  seedBit: number,
): ProductPalette {
  const id = pair[Math.abs(seedBit) % 2] ?? pair[0];
  return getProductPalette(id);
}
