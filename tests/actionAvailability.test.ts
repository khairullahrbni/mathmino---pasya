import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveDeckActions } from '../src/game/actionAvailability.ts';

test('FIX-09 without overrides keeps the previous Solo deck behavior', () => {
  assert.deepEqual(
    resolveDeckActions({ hasPlayableTile: false, remainingCount: 3 }),
    { drawEnabled: true, skipEnabled: false },
  );
  assert.deepEqual(
    resolveDeckActions({ hasPlayableTile: false, remainingCount: 0 }),
    { drawEnabled: false, skipEnabled: true },
  );
  assert.deepEqual(
    resolveDeckActions({ hasPlayableTile: true, remainingCount: 3 }),
    { drawEnabled: false, skipEnabled: false },
  );
  assert.deepEqual(
    resolveDeckActions({ hasPlayableTile: true, remainingCount: 0 }),
    { drawEnabled: false, skipEnabled: false },
  );
});

test('FIX-09 a server-authorized skip stays enabled when the draw pile is empty', () => {
  assert.deepEqual(
    resolveDeckActions({
      hasPlayableTile: false,
      remainingCount: 0,
      canDraw: false,
      canSkip: true,
    }),
    { drawEnabled: false, skipEnabled: true },
  );
});

test('FIX-09 server overrides keep both actions available after a dead draw', () => {
  assert.deepEqual(
    resolveDeckActions({
      hasPlayableTile: false,
      remainingCount: 2,
      canDraw: true,
      canSkip: true,
    }),
    { drawEnabled: true, skipEnabled: true },
  );
});

test('FIX-09 server overrides disable both actions while the turn is locked', () => {
  assert.deepEqual(
    resolveDeckActions({
      hasPlayableTile: false,
      remainingCount: 0,
      canDraw: false,
      canSkip: false,
    }),
    { drawEnabled: false, skipEnabled: false },
  );
  assert.deepEqual(
    resolveDeckActions({
      hasPlayableTile: true,
      remainingCount: 2,
      canDraw: false,
      canSkip: false,
    }),
    { drawEnabled: false, skipEnabled: false },
  );
});
