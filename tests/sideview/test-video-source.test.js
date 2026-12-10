'use strict';
const assert = require('assert');
const fs = require('fs');
const vm = require('vm');
const path = require('path');

const file = path.join(__dirname, '../../apps/amn_sideview_test/cam/camera_source.js');
const source = fs.readFileSync(file, 'utf8');
const sandbox = { require, process, Buffer, console, setInterval, clearInterval, setTimeout, module: { exports: {} } };
vm.runInNewContext(source, sandbox);

const camera = new sandbox.module.exports.Camera({ ctx: {}, log: { info() {}, warn() {} } });
const sent = [];
camera._send = (message) => { sent.push(message); return true; };
camera.want = 'right';
camera.stateRaw = { application: 'DR_ACTIVE', perspective: 4 };
camera._cluster();

assert.strictEqual(JSON.stringify(sent), JSON.stringify([{ cmd: 'display', on: '1' }]));
assert(source.includes("'/run/amn-sideview-cam-test-control.sock'"));
assert(!source.includes('/dev/shm/amn-sideview-cam/ctl.sock'));

camera.want = null;
camera._cluster();
assert.strictEqual(JSON.stringify(sent[1]), JSON.stringify({ cmd: 'display', on: '0' }));
console.log('PASS: isolated test camera control socket and display protocol');
