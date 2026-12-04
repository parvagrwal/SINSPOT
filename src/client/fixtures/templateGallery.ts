import type { ProductArchetype, ProductScene, SceneNode, SlotRole } from '../../shared/scene';

export const ARCHETYPE_ORDER = [
  'food-checkout',
  'bank-transfer',
  'music-player',
  'shopping-cart',
  'ride-summary',
  'streaming-episode',
  'fitness-summary',
  'boarding-pass',
  'calendar-event',
  'weather-dashboard',
  'chat-thread',
  'profile-settings',
  'signup-form',
  'transit-departures',
] as const;

export type ArchetypeId = (typeof ARCHETYPE_ORDER)[number];

export interface RoleSlotEntry {
  id: string;
  role: SlotRole;
  location: string;
  nodeType: SceneNode['type'];
}

export interface TemplateGalleryItem {
  archetype: ProductArchetype;
  slots: RoleSlotEntry[];
  nodeById: ReadonlyMap<string, SceneNode>;
}

const rawModules = import.meta.glob<ProductArchetype>(
  '../../server/content/archetypes/*.json',
  { eager: true, import: 'default' },
);

function collectNodes(
  node: SceneNode,
  slots: RoleSlotEntry[],
  nodeById: Map<string, SceneNode>,
): void {
  nodeById.set(node.id, node);
  if (node.role && node.location) {
    slots.push({
      id: node.id,
      role: node.role,
      location: node.location,
      nodeType: node.type,
    });
  }
  if ('children' in node && Array.isArray(node.children)) {
    for (const child of node.children) {
      collectNodes(child, slots, nodeById);
    }
  }
}

const byId = new Map<string, ProductArchetype>();
for (const archetype of Object.values(rawModules)) {
  byId.set(archetype.archetypeId, archetype);
}

export const TEMPLATE_GALLERY: readonly TemplateGalleryItem[] = ARCHETYPE_ORDER.map((id) => {
  const archetype = byId.get(id);
  if (!archetype) {
    throw new Error(`Missing product archetype JSON: ${id}`);
  }
  const slots: RoleSlotEntry[] = [];
  const nodeById = new Map<string, SceneNode>();
  collectNodes(archetype.root, slots, nodeById);
  return { archetype, slots, nodeById };
});

export function buildSceneForTemplate(
  archetype: ProductArchetype,
  paletteSlot: 0 | 1,
): ProductScene {
  return {
    archetypeId: archetype.archetypeId,
    productName: archetype.productName,
    category: archetype.category,
    paletteId: archetype.palettes[paletteSlot],
    root: archetype.root,
  };
}

export const T11_VIEWPORT_PRESETS = [
  { id: 't11-320', label: '320×568 SE', width: 320, height: 568 },
  { id: 't11-390', label: '390×844 Mobile', width: 390, height: 844 },
  { id: 't11-880', label: '880×512 Wide', width: 880, height: 512 },
] as const;

export type T11ViewportPresetId = (typeof T11_VIEWPORT_PRESETS)[number]['id'];
