import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ANSWER_FEEDBACK_MS,
  LAST_SCORED_INDICATOR_MS,
  TIMEOUT_FEEDBACK_MS,
  createFeedbackTimerManager,
} from '../src/game/feedbackTimers.ts';

function wait(ms: number) {
  return new Promise<void>(resolve => setTimeout(resolve, ms));
}

test('keeps the existing feedback durations', () => {
  assert.equal(ANSWER_FEEDBACK_MS, 1600);
  assert.equal(TIMEOUT_FEEDBACK_MS, 1800);
  assert.equal(LAST_SCORED_INDICATOR_MS, 1800);
});

test('leaving after a correct answer cancels the pending feedback transition', async () => {
  const timers = createFeedbackTimerManager();
  const session = timers.beginSession();
  const game = {
    status: 'question' as string,
    currentPlayerIndex: 0,
    chain: [] as string[],
    lastScoredPlayerId: 1 as number | null,
  };

  timers.schedule('last-scored', session, 20, () => {
    game.lastScoredPlayerId = null;
  });
  timers.schedule('turn-transition', session, 20, () => {
    game.chain.push('tile-1');
    game.currentPlayerIndex = 1;
    game.status = 'handoff';
  });
  assert.equal(timers.pendingCount(), 2);

  // The player leaves for Home before the 1600 ms feedback finishes.
  game.status = 'home';
  timers.cancelAll();

  await wait(120);

  assert.equal(game.status, 'home');
  assert.equal(game.currentPlayerIndex, 0);
  assert.deepEqual(game.chain, []);
  assert.equal(game.lastScoredPlayerId, 1);
  assert.equal(timers.pendingCount(), 0);
});

test('leaving after a wrong answer does not advance the turn', async () => {
  const timers = createFeedbackTimerManager();
  const session = timers.beginSession();
  const game = {
    status: 'question' as string,
    currentPlayerIndex: 0,
    passCount: 0,
  };

  timers.schedule('turn-transition', session, 20, () => {
    game.currentPlayerIndex = 1;
    game.passCount = 0;
    game.status = 'handoff';
  });

  game.status = 'home';
  timers.cancelAll();
  await wait(120);

  assert.equal(game.status, 'home');
  assert.equal(game.currentPlayerIndex, 0);
  assert.equal(game.passCount, 0);
});

test('leaving during timeout feedback does not change the game state', async () => {
  const timers = createFeedbackTimerManager();
  const session = timers.beginSession();
  const game = {
    status: 'question' as string,
    currentPlayerIndex: 0,
    answerResult: { timeout: true, isCorrect: false } as { timeout: boolean; isCorrect: boolean } | null,
  };

  timers.schedule('turn-transition', session, 20, () => {
    game.answerResult = null;
    game.currentPlayerIndex = 1;
    game.status = 'handoff';
  });

  game.status = 'home';
  timers.cancelAll();
  await wait(120);

  assert.equal(game.status, 'home');
  assert.equal(game.currentPlayerIndex, 0);
  assert.deepEqual(game.answerResult, { timeout: true, isCorrect: false });
});

test('a cancelled game cannot mutate the next game', async () => {
  const timers = createFeedbackTimerManager();
  const firstSession = timers.beginSession();
  const game = {
    id: 'A',
    currentPlayerIndex: 0,
    chain: [] as string[],
  };

  timers.schedule('turn-transition', firstSession, 20, () => {
    game.chain.push('stale-A');
    game.currentPlayerIndex = 1;
  });

  timers.cancelAll();
  const secondSession = timers.beginSession();
  game.id = 'B';
  game.currentPlayerIndex = 0;

  // A callback from the old session cannot even be scheduled again.
  assert.equal(timers.schedule('turn-transition', firstSession, 10, () => {
    game.chain.push('stale-scheduled-A');
  }), false);

  timers.schedule('turn-transition', secondSession, 40, () => {
    game.chain.push('B');
    game.currentPlayerIndex = 1;
  });

  await wait(180);

  assert.deepEqual(game.chain, ['B']);
  assert.equal(game.currentPlayerIndex, 1);
  assert.equal(timers.isCurrent(firstSession), false);
  assert.equal(timers.isCurrent(secondSession), true);
});

test('normal correct, wrong, and timeout transitions still apply exactly once', async () => {
  const timers = createFeedbackTimerManager();
  const session = timers.beginSession();

  const correct = {
    status: 'question' as string,
    currentPlayerIndex: 0,
    passCount: 1,
    hand: ['tile-1', 'tile-2'],
    chain: [] as string[],
  };
  timers.schedule('turn-transition', session, 20, () => {
    correct.chain.push(correct.hand.shift()!);
    correct.passCount = 0;
    correct.currentPlayerIndex = 1;
    correct.status = 'handoff';
  });
  await wait(100);
  assert.deepEqual(correct.chain, ['tile-1']);
  assert.deepEqual(correct.hand, ['tile-2']);
  assert.equal(correct.passCount, 0);
  assert.equal(correct.currentPlayerIndex, 1);
  assert.equal(correct.status, 'handoff');

  const wrong = {
    status: 'question' as string,
    currentPlayerIndex: 0,
    hand: ['tile-1'],
  };
  timers.schedule('turn-transition', session, 20, () => {
    wrong.currentPlayerIndex = 1;
    wrong.status = 'handoff';
  });
  await wait(100);
  assert.deepEqual(wrong.hand, ['tile-1']);
  assert.equal(wrong.currentPlayerIndex, 1);
  assert.equal(wrong.status, 'handoff');

  const timedOut = {
    status: 'question' as string,
    currentPlayerIndex: 0,
    answerResult: { timeout: true } as { timeout: boolean } | null,
  };
  timers.schedule('turn-transition', session, 20, () => {
    timedOut.answerResult = null;
    timedOut.currentPlayerIndex = 1;
    timedOut.status = 'handoff';
  });
  await wait(100);
  assert.equal(timedOut.answerResult, null);
  assert.equal(timedOut.currentPlayerIndex, 1);
  assert.equal(timedOut.status, 'handoff');
  assert.equal(timers.pendingCount(), 0);
});

test('answer and timeout resolutions cannot both apply a turn transition', async () => {
  const timers = createFeedbackTimerManager();
  const session = timers.beginSession();
  const applied: string[] = [];

  timers.schedule('turn-transition', session, 20, () => {
    applied.push('answer');
  });
  timers.schedule('turn-transition', session, 20, () => {
    applied.push('timeout');
  });

  await wait(120);

  assert.deepEqual(applied, ['timeout']);
  assert.equal(timers.pendingCount(), 0);
});

test('cancelAll clears every managed timeout and blocks later callbacks', async () => {
  const timers = createFeedbackTimerManager();
  const session = timers.beginSession();
  let calls = 0;

  timers.schedule('last-scored', session, 20, () => {
    calls += 1;
  });
  timers.schedule('turn-transition', session, 20, () => {
    calls += 1;
  });
  assert.equal(timers.pendingCount(), 2);

  timers.cancelAll();
  assert.equal(timers.pendingCount(), 0);
  assert.equal(timers.schedule('turn-transition', session, 5, () => {
    calls += 1;
  }), false);

  await wait(120);

  assert.equal(calls, 0);
  assert.equal(timers.pendingCount(), 0);
});

test('starting a new session clears pending timers from the previous game', async () => {
  const timers = createFeedbackTimerManager();
  const firstSession = timers.beginSession();
  let calls = 0;

  timers.schedule('turn-transition', firstSession, 20, () => {
    calls += 1;
  });

  timers.beginSession();
  assert.equal(timers.pendingCount(), 0);

  await wait(120);

  assert.equal(calls, 0);
});
