function createAsyncValueCache(loader, ttlMs, maxEntries) {
  if (typeof loader !== "function") throw new TypeError("A cache loader is required.");

  const freshnessWindowMs = Math.max(0, Number(ttlMs) || 0);
  const entryLimit = Math.max(1, Math.floor(Number(maxEntries) || 100));
  const entries = new Map();

  function prune(now) {
    entries.forEach(function (entry, key) {
      if (!entry.promise && entry.expiresAt <= now) entries.delete(key);
    });
    while (entries.size > entryLimit) {
      entries.delete(entries.keys().next().value);
    }
  }

  return function getCachedValue(key) {
    const cacheKey = String(key);
    const now = Date.now();
    const existing = entries.get(cacheKey);
    if (existing && (existing.promise || existing.expiresAt > now)) {
      entries.delete(cacheKey);
      entries.set(cacheKey, existing);
      return existing.promise || Promise.resolve(existing.value);
    }
    if (existing) entries.delete(cacheKey);

    const entry = { promise: null, value: undefined, expiresAt: Infinity };
    entries.set(cacheKey, entry);
    entry.promise = Promise.resolve().then(function () { return loader(cacheKey); });
    const pending = entry.promise;
    pending.then(function (value) {
      if (entries.get(cacheKey) !== entry) return;
      entry.value = value;
      entry.promise = null;
      entry.expiresAt = Date.now() + freshnessWindowMs;
      prune(Date.now());
    }, function () {
      if (entries.get(cacheKey) === entry) entries.delete(cacheKey);
    });
    prune(now);
    return pending;
  };
}

module.exports = { createAsyncValueCache };
