/**
 * Manages image translation requests with monotonically increasing request IDs.
 * When a new photo is selected while a previous request is in flight, a new
 * request starts immediately and any stale response or error is discarded.
 */
export function createImageTranslationRunner() {
  let latestId = 0;
  let activeId = 0;

  return {
    get latestId() {
      return latestId;
    },
    get isBusy() {
      return activeId !== 0;
    },
    invalidate(onBusyChange) {
      latestId += 1;
      if (activeId !== 0) {
        activeId = 0;
        onBusyChange?.(false);
      }
      return latestId;
    },
    async run(taskFn, { force = false, onBusyChange, onSuccess, onError } = {}) {
      if (activeId !== 0 && !force) {
        return { ignored: true, stale: false };
      }

      const requestId = ++latestId;
      activeId = requestId;
      onBusyChange?.(true);

      try {
        const result = await taskFn(requestId);
        if (requestId !== latestId) {
          return { ignored: false, stale: true };
        }
        onSuccess?.(result);
        return { ignored: false, stale: false, result };
      } catch (err) {
        if (requestId !== latestId) {
          return { ignored: false, stale: true };
        }
        onError?.(err);
        return { ignored: false, stale: false, error: err };
      } finally {
        if (activeId === requestId) {
          activeId = 0;
          onBusyChange?.(false);
        }
      }
    },
  };
}
