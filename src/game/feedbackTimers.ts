export const ANSWER_FEEDBACK_MS = 1600;
export const TIMEOUT_FEEDBACK_MS = 1800;
export const LAST_SCORED_INDICATOR_MS = 1800;

export type FeedbackTimerKey = 'turn-transition' | 'last-scored';

type TimerHandle = ReturnType<typeof setTimeout>;

export interface FeedbackTimerManager {
  beginSession(): number;
  cancelAll(): void;
  clear(key: FeedbackTimerKey): void;
  getSessionToken(): number;
  isCurrent(sessionToken: number): boolean;
  schedule(
    key: FeedbackTimerKey,
    sessionToken: number,
    delayMs: number,
    callback: () => void,
  ): boolean;
  pendingCount(): number;
}

/**
 * Owns every delayed feedback callback for one solo game lifecycle.
 *
 * Only one timer can be pending per key, and every callback is gated by the
 * session token captured when it was scheduled. Starting a new game or leaving
 * the game invalidates all older callbacks, even though `useGameState()` stays
 * mounted at the application level.
 */
export function createFeedbackTimerManager(): FeedbackTimerManager {
  let sessionToken = 0;
  let active = false;
  const timers = new Map<FeedbackTimerKey, TimerHandle>();

  function clear(key: FeedbackTimerKey) {
    const handle = timers.get(key);
    if (handle === undefined) return;
    clearTimeout(handle);
    timers.delete(key);
  }

  function clearAllTimers() {
    for (const handle of timers.values()) clearTimeout(handle);
    timers.clear();
  }

  function beginSession() {
    clearAllTimers();
    active = true;
    sessionToken += 1;
    return sessionToken;
  }

  function cancelAll() {
    clearAllTimers();
    active = false;
    sessionToken += 1;
  }

  function isCurrent(token: number) {
    return active && token === sessionToken;
  }

  function schedule(
    key: FeedbackTimerKey,
    token: number,
    delayMs: number,
    callback: () => void,
  ) {
    if (!isCurrent(token)) return false;
    clear(key);

    const handle = setTimeout(() => {
      if (timers.get(key) === handle) timers.delete(key);
      if (!isCurrent(token)) return;
      callback();
    }, delayMs);
    timers.set(key, handle);
    return true;
  }

  return {
    beginSession,
    cancelAll,
    clear,
    getSessionToken: () => sessionToken,
    isCurrent,
    schedule,
    pendingCount: () => timers.size,
  };
}
