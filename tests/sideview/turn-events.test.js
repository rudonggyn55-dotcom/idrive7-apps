'use strict';
const assert = require('assert');
const { TurnEvents } = require('../../apps/amn_sideview_test/signal/indicators');

const events = new TurnEvents();
assert.strictEqual(events.update(null, 0, 0), 1);
assert.strictEqual(events.update('left', 0, 1000), 2);
assert.strictEqual(events.update(null, 0, 1600), 2);
assert.strictEqual(events.update('left', 0, 2000), 2);
assert.strictEqual(events.update(null, 0, 2100), 2);
assert.strictEqual(events.update('left', 0, 2250), 2);
assert.strictEqual(events.update(null, 0, 3000), 2);
assert.strictEqual(events.update(null, 0, 3301), 2);
assert.strictEqual(events.update('left', 0, 3400), 3);
assert.strictEqual(events.update('right', 0, 3500), 4);
assert.strictEqual(events.update('left', 9000, 3600), 5);
assert.strictEqual(events.update('left', 9000, 3900), 5);
assert.strictEqual(events.update('left', 0, 4000), 6);
console.log('PASS: blink phases reuse one event until the signal stays off');
