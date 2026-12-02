(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.SakamotoBarcodeScanner = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  function createBarcodeScannerDetector(options) {
    const settings = options || {};
    const maxGapMs = positiveNumber(settings.maxGapMs, 80);
    const minLength = Math.max(1, Math.trunc(positiveNumber(settings.minLength, 3)));
    const clearDelayMs = positiveNumber(settings.clearDelayMs, Math.max(160, maxGapMs * 2));
    const onScan = typeof settings.onScan === "function" ? settings.onScan : function () {};
    const shouldIgnore = typeof settings.shouldIgnore === "function" ? settings.shouldIgnore : function () { return false; };
    const setTimer = typeof settings.setTimer === "function" ? settings.setTimer : setTimeout;
    const clearTimer = typeof settings.clearTimer === "function" ? settings.clearTimer : clearTimeout;
    let buffer = "";
    let lastKeyAt = null;
    let resetTimer = null;

    function reset() {
      buffer = "";
      lastKeyAt = null;
      if (resetTimer !== null) clearTimer(resetTimer);
      resetTimer = null;
    }

    function scheduleReset() {
      if (resetTimer !== null) clearTimer(resetTimer);
      resetTimer = setTimer(reset, clearDelayMs);
    }

    function handleKeydown(event) {
      if (!event || shouldIgnore(event)) {
        reset();
        return false;
      }
      if (event.ctrlKey || event.altKey || event.metaKey || event.isComposing || event.repeat) {
        reset();
        return false;
      }

      const key = typeof event.key === "string" ? event.key : "";
      const keyAt = eventTime(event);
      if (isTerminator(event)) {
        const endedRapidly = lastKeyAt !== null && keyAt - lastKeyAt <= maxGapMs;
        const scannedValue = endedRapidly && buffer.length >= minLength ? buffer : "";
        reset();
        if (!scannedValue) return false;
        if (typeof event.preventDefault === "function") event.preventDefault();
        if (typeof event.stopPropagation === "function") event.stopPropagation();
        onScan(scannedValue, event);
        return true;
      }

      if (key.length !== 1) {
        if (key !== "Shift") reset();
        return false;
      }

      if (lastKeyAt !== null && keyAt - lastKeyAt > maxGapMs) buffer = "";
      buffer += key;
      lastKeyAt = keyAt;
      scheduleReset();
      return false;
    }

    return {
      handleKeydown,
      reset,
      bufferedValue: function () { return buffer; }
    };
  }

  function isTerminator(event) {
    return event.key === "Enter" || event.key === "Tab" || event.code === "NumpadEnter";
  }

  function eventTime(event) {
    const value = Number(event && event.timeStamp);
    return Number.isFinite(value) && value >= 0 ? value : Date.now();
  }

  function positiveNumber(value, fallback) {
    const number = Number(value);
    return Number.isFinite(number) && number > 0 ? number : fallback;
  }

  return {
    createBarcodeScannerDetector,
    isTerminator
  };
});
