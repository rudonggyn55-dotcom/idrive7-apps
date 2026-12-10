'use strict';
/* Root supervisor for the manually requested Side View vehicle test only. */
const net = require('net');
const child = require('child_process');
const fs = require('fs');

const UNITS = [
    'amn-sideview-render-test.service',
    'amn-sideview-cam-test.service',
    'amn-sideview-overlay-test.service',
];
const MAX_MS = 5 * 60 * 1000;
const STATUS = '/run/amn-sideview-session-test/session.json';
const PRODUCTION_COOKIES = '/dev/shm/amn-sideview-cookies';
let active = false, busy = false, expiry = null, monitor = null;

function writeStatus(state, text) {
    try {
        const tmp = STATUS + '.tmp';
        fs.writeFileSync(tmp, JSON.stringify({ state: state, text: text || '', at: Date.now() }) + '\n');
        fs.renameSync(tmp, STATUS);
    } catch (e) { /* status loss must never stop cleanup */ }
}
function productionCameraClaimPresent() {
    try {
        return String(fs.readFileSync(PRODUCTION_COOKIES, 'utf8')).split(/[\s,]+/).some((value) => {
            const n = Number(value);
            return value !== '' && isFinite(n) && n >= 0 && Math.floor(n) === n;
        });
    } catch (e) { return false; }
}

function systemctl(action, unit, cb) {
    child.execFile('/bin/systemctl', [action, unit], { timeout: 30000 }, (err, stdout, stderr) => {
        cb(err ? String(stderr || err.message).trim().slice(0, 180) : null);
    });
}
function sequence(items, action, done) {
    let i = 0, first = null;
    function next() {
        if (i >= items.length) { done(first); return; }
        const unit = items[i++];
        systemctl(action, unit, (err) => { if (err && !first) first = unit + ': ' + err; if (err && action === 'start') { done(first); return; } next(); });
    }
    next();
}
function stop(done) {
    if (busy) { if (done) done('busy'); return; }
    busy = true;
    if (expiry) { clearTimeout(expiry); expiry = null; }
    if (monitor) { clearInterval(monitor); monitor = null; }
    writeStatus('stopping', 'Releasing camera and overlay');
    setTimeout(() => sequence(UNITS.slice().reverse(), 'stop', (err) => {
        active = false; busy = false;
        writeStatus(err ? 'error' : 'stopped', err || 'Test services stopped');
        if (done) done(err);
    }), 9000);
}
function handle(command, done) {
    if (command === 'start') {
        if (busy) { done('busy'); return; }
        if (active) { done(null); return; }
        if (productionCameraClaimPresent()) {
            done('Production Side View still holds a camera claim; stop it normally before starting the isolated test');
            return;
        }
        busy = true;
        writeStatus('starting', 'Starting isolated test services');
        sequence(UNITS, 'start', (err) => {
            busy = false;
            if (err) {
                stop(() => { writeStatus('error', err); done(err); });
                return;
            }
            active = true;
            writeStatus('running', 'Test session active');
            expiry = setTimeout(() => stop(), MAX_MS);
            monitor = setInterval(() => {
                if (busy || !active) return;
                child.execFile('/bin/systemctl', ['is-active'].concat(UNITS), { timeout: 15000 }, (checkErr, stdout) => {
                    if (checkErr || String(stdout).trim().split(/\s+/).length !== UNITS.length ||
                        String(stdout).trim().split(/\s+/).some((state) => state !== 'active')) {
                        writeStatus('error', 'A test service exited; stopping the remaining test services');
                        stop();
                    }
                });
            }, 1000);
            done(null);
        });
        return;
    }
    if (command === 'stop') { stop(done); return; }
    done('unknown command');
}

if (process.env.LISTEN_PID !== String(process.pid) || process.env.LISTEN_FDS !== '1') {
    throw new Error('Expected the test-only systemd socket activation descriptor');
}
const server = net.createServer((socket) => {
    socket.on('error', () => {});
    socket.setTimeout(120000, () => socket.destroy());
    socket.setEncoding('utf8');
    let input = '', replied = false;
    socket.on('data', (chunk) => {
        input += chunk;
        if (input.length > 512) { socket.destroy(); return; }
        const end = input.indexOf('\n');
        if (end < 0 || replied) return;
        replied = true;
        let request;
        try { request = JSON.parse(input.slice(0, end)); }
        catch (e) { socket.end(JSON.stringify({ state: 'error', text: 'Invalid request' }) + '\n'); return; }
        handle(request && request.cmd, (err) => {
            socket.end(JSON.stringify({ state: err ? 'error' : request.cmd === 'start' ? 'running' : 'stopped', text: err || 'accepted' }) + '\n');
        });
    });
});
server.listen({ fd: 3 });

let shuttingDown = false;
function shutdown() {
    if (shuttingDown) return;
    shuttingDown = true;
    server.close();
    if (busy) { setTimeout(shutdownAfterWork, 250); return; }
    stop(() => process.exit(0));
}
function shutdownAfterWork() {
    if (busy) { setTimeout(shutdownAfterWork, 250); return; }
    stop(() => process.exit(0));
}
process.once('SIGTERM', shutdown);
process.once('SIGINT', shutdown);
