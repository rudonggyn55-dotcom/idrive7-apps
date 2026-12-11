'use strict';
const assert = require('assert');
const locale = require('../../apps/amn_sideview_test/locale');

assert.strictEqual(locale.translate('侧视摄像头测试'), '侧视摄像头测试');
assert.strictEqual(locale.translate('On the centre display'), '中控屏显示');
assert.strictEqual(locale.translate('LEFT CAMERA'), '左侧摄像头');
assert.strictEqual(locale.translate('Camera tool: connected'), '摄像头工具：已连接');
assert.strictEqual(locale.translate('Test: the left camera on the centre display for 8 s'), '测试：左侧画面将在中控屏显示 8 秒');
assert.strictEqual(locale.translate('/run/amn-sideview-cam-test-control.sock'), '/run/amn-sideview-cam-test-control.sock');

class StubCanvas {
    text(value, x, y, size, color, options) { return [value, x, y, size, color, options]; }
    textWidth(value, size, options) { return [value, size, options]; }
}
locale.install(StubCanvas);
const canvas = new StubCanvas();
const drawn = canvas.text('Car check', 0, 0, 12, '#fff');
assert.strictEqual(drawn[0], '车辆检测');
assert.strictEqual(drawn[5].literal, true);
assert.strictEqual(canvas.textWidth('Camera', 12)[0], '摄像头');
console.log('PASS: test app Chinese-first text and canvas localization');
