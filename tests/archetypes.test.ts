import assert from 'node:assert/strict';
import test from 'node:test';
import { ARCHETYPES } from '../src/server/content/archetypes/index';
import { PRODUCT_PALETTES, type SceneNode } from '../src/shared/scene';

const EXPECTED_IDS = new Set([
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
]);

function flattenNodes(root: SceneNode): SceneNode[] {
  const out: SceneNode[] = [root];
  if ('children' in root && Array.isArray(root.children)) {
    for (const child of root.children) {
      out.push(...flattenNodes(child));
    }
  }
  return out;
}

test('T14 archetypes: 14 templates exist with paired palettes, >=8 roled slots, and zero baseline sins', () => {
  assert.equal(ARCHETYPES.length, 14);
  const seenIds = new Set<string>();

  for (const archetype of ARCHETYPES) {
    assert.ok(EXPECTED_IDS.has(archetype.archetypeId), `Unexpected archetype ${archetype.archetypeId}`);
    assert.ok(!seenIds.has(archetype.archetypeId), `Duplicate archetype ${archetype.archetypeId}`);
    seenIds.add(archetype.archetypeId);

    assert.ok(archetype.productName.length > 0);
    assert.ok(archetype.category.length > 0);
    assert.equal(archetype.palettes.length, 2);
    assert.ok(PRODUCT_PALETTES[archetype.palettes[0]]);
    assert.ok(PRODUCT_PALETTES[archetype.palettes[1]]);
    assert.notEqual(archetype.palettes[0], archetype.palettes[1]);

    assert.equal(archetype.root.type, 'screen');
    const nodes = flattenNodes(archetype.root);
    const nodeIds = new Set<string>();
    let roledCount = 0;

    for (const node of nodes) {
      assert.ok(!nodeIds.has(node.id), `Duplicate node id "${node.id}" in ${archetype.archetypeId}`);
      nodeIds.add(node.id);
      assert.equal(node.sinFlags ?? undefined, undefined, `Clean template "${archetype.archetypeId}" must have no baseline sinFlags`);
      if (node.role && node.location) {
        roledCount += 1;
      }
    }

    assert.ok(
      roledCount >= 8,
      `Expected >=8 role-tagged slots in ${archetype.archetypeId}, found ${roledCount}`,
    );
  }
});
