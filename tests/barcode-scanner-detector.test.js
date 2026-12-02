const assert = require("node:assert/strict");
const test = require("node:test");

const { createBarcodeScannerDetector, isTerminator } = require("../assets/js/barcode-scanner-detector");

function event(key, timeStamp, extra) {
  return Object.assign({
    key,
    timeStamp,
    prevented: false,
    stopped: false,
    preventDefault() { this.prevented = true; },
    stopPropagation() { this.stopped = true; }
  }, extra || {});
}

function detector(scans, overrides) {
  return createBarcodeScannerDetector(Object.assign({
    maxGapMs: 80,
    minLength: 3,
    setTimer: function () { return 1; },
    clearTimer: function () {},
    onScan: function (value) { scans.push(value); }
  }, overrides || {}));
}

test("rapid scanner keystrokes ending in Enter produce one scan", function () {
  const scans = [];
  const scanner = detector(scans);
  "48000123".split("").forEach(function (key, index) {
    scanner.handleKeydown(event(key, index * 20));
  });
  const terminator = event("Enter", 160);

  assert.equal(scanner.handleKeydown(terminator), true);
  assert.deepEqual(scans, ["48000123"]);
  assert.equal(terminator.prevented, true);
  assert.equal(terminator.stopped, true);
});

test("slow human keystrokes are not classified as a barcode scan", function () {
  const scans = [];
  const scanner = detector(scans);
  scanner.handleKeydown(event("1", 0));
  scanner.handleKeydown(event("2", 140));
  scanner.handleKeydown(event("3", 280));

  assert.equal(scanner.handleKeydown(event("Enter", 420)), false);
  assert.deepEqual(scans, []);
});

test("scanner input is ignored and reset while an editable field is active", function () {
  const scans = [];
  let editing = false;
  const scanner = detector(scans, { shouldIgnore: function () { return editing; } });
  scanner.handleKeydown(event("1", 0));
  scanner.handleKeydown(event("2", 20));
  editing = true;
  scanner.handleKeydown(event("9", 40));
  editing = false;
  scanner.handleKeydown(event("3", 60));
  scanner.handleKeydown(event("Enter", 80));

  assert.deepEqual(scans, []);
});

test("short bursts and unterminated bursts do not produce scans", function () {
  const scans = [];
  const scanner = detector(scans);
  scanner.handleKeydown(event("1", 0));
  scanner.handleKeydown(event("2", 20));
  scanner.handleKeydown(event("Enter", 40));
  "123456".split("").forEach(function (key, index) {
    scanner.handleKeydown(event(key, 100 + index * 20));
  });

  assert.deepEqual(scans, []);
});

test("Enter, numpad Enter, and Tab are supported scanner terminators", function () {
  assert.equal(isTerminator({ key: "Enter", code: "Enter" }), true);
  assert.equal(isTerminator({ key: "Enter", code: "NumpadEnter" }), true);
  assert.equal(isTerminator({ key: "Tab", code: "Tab" }), true);
  assert.equal(isTerminator({ key: " ", code: "Space" }), false);
});
