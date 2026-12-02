function createAsyncRefreshGate(refresh, ttlMs) {
  if (typeof refresh !== "function") throw new TypeError("A refresh function is required.");

  const freshnessWindowMs = Math.max(0, Number(ttlMs) || 0);
  let lastSuccessfulRefreshAt = null;
  let inFlight = null;

  return function refreshIfNeeded(force) {
    if (inFlight) return inFlight;
    if (!force && lastSuccessfulRefreshAt !== null &&
        Date.now() - lastSuccessfulRefreshAt < freshnessWindowMs) {
      return Promise.resolve();
    }

    inFlight = Promise.resolve()
      .then(refresh)
      .then(function (result) {
        lastSuccessfulRefreshAt = Date.now();
        return result;
      })
      .finally(function () {
        inFlight = null;
      });
    return inFlight;
  };
}

module.exports = { createAsyncRefreshGate };
