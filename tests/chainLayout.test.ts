import assert from 'node:assert/strict';
import test from 'node:test';
import { calculateChainLayout } from '../src/components/chainLayout';
import type { DominoSymbol, PlacedTile } from '../src/types';

const symbols: DominoSymbol[] = ['▲', '●', '■', '★', '◆', '♥', '✚'];

function makeChain(length: number): PlacedTile[] {
  return Array.from({ length }, (_, index) => ({
    tile: {
      id: `test-${index}`,
      leftSymbol: symbols[index % symbols.length],
      rightSymbol: symbols[(index + 1) % symbols.length],
      leftQuestionId: `left-${index}`,
      rightQuestionId: `right-${index}`,
    },
    connectedEnd: 'right',
    isFlipped: false,
    isDouble: index === 3 || index === 7,
    order: index,
  }));
}

function closeTo(actual: number, expected: number): void {
  assert.ok(Math.abs(actual - expected) < 0.001, `${actual} is not ${expected}`);
}

test('keeps every turn endpoint connected in a 20-tile chain', () => {
  const layout = calculateChainLayout(makeChain(20), 960, 560, false);

  assert.equal(layout.slots.length, 20);
  for (let index = 0; index < layout.slots.length - 1; index += 1) {
    const current = layout.slots[index];
    const next = layout.slots[index + 1];

    if (current.rotation === 90) {
      const nextEndpoint = next.dir === 1 ? next.x : next.x + next.width;
      const turnEndpoint = next.dir === 1 ? current.x + current.width : current.x;
      closeTo(turnEndpoint, nextEndpoint);
      closeTo(current.y + current.height, next.y);
    } else if (next.rotation === 90) {
      const currentEndpoint = current.dir === 1 ? current.x + current.width : current.x;
      const turnEndpoint = current.dir === 1 ? next.x : next.x + next.width;
      closeTo(currentEndpoint, turnEndpoint);
      closeTo(current.y, next.y);
    } else if (current.dir === 1) {
      closeTo(current.x + current.width, next.x);
      closeTo(current.y, next.y);
    } else {
      closeTo(current.x, next.x + next.width);
      closeTo(current.y, next.y);
    }
  }
});

test('does not overlap adjacent rendered slot rectangles', () => {
  for (const length of [8, 13, 20, 28]) {
    const layout = calculateChainLayout(makeChain(length), 960, 560, false);
    for (let index = 0; index < layout.slots.length - 1; index += 1) {
      const first = layout.slots[index];
      const second = layout.slots[index + 1];
      const overlapWidth = Math.min(first.x + first.width, second.x + second.width) - Math.max(first.x, second.x);
      const overlapHeight = Math.min(first.y + first.height, second.y + second.height) - Math.max(first.y, second.y);

      assert.ok(overlapWidth <= 0.001 || overlapHeight <= 0.001, `slots ${index} and ${index + 1} overlap`);
    }
  }
});

test('preserves turn orientation and board bounds for both directions', () => {
  for (const [length, width, height, mobile] of [
    [8, 960, 560, false],
    [13, 960, 560, false],
    [20, 960, 560, false],
    [28, 360, 520, true],
  ] as const) {
    const layout = calculateChainLayout(makeChain(length), width, height, mobile);
    const turns = layout.slots.filter(slot => slot.rotation === 90);

    assert.ok(turns.every(slot => !slot.flip));
    assert.ok(layout.slots.some(slot => slot.dir === 1));
    assert.ok(layout.slots.some(slot => slot.dir === -1) || length <= layout.columns);

    for (const slot of layout.slots) {
      assert.ok(slot.x >= -0.001);
      assert.ok(slot.y >= -0.001);
      assert.ok(slot.x + slot.width <= width + 0.001);
      assert.ok(slot.y + slot.height <= height + 0.001);
    }
  }
});

test('keeps vertical symbols in order while reversing only horizontal rows', () => {
  const layout = calculateChainLayout(makeChain(28), 960, 560, false);
  const turns = layout.slots.filter(slot => slot.rotation === 90);

  assert.ok(turns.length >= 2);
  assert.ok(turns.every(slot => !slot.flip));
  assert.ok(layout.slots.some(slot => slot.rotation === 0 && slot.dir === -1 && slot.flip));
});
