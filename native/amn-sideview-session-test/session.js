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
const OWNER_TIMEOUT_MS = 15000;
const STATUS = '/run/amn-sideview-session-test/session.json';
const PRODUCTION_COOKIES = '/dev/shm/amn-sideview-cookies';
let active = false, busy = false, expiry = null, monitor = null;
let owner = null, view = null, shuttingDown = false;

function writeStatus(state, text) {
    const tmp = STATUS + '.tmp';
    try {
        fs.writeFileSync(tmp, JSON.stringify({ state: state, text: text || '', at: Date.now(), view: view }) + '\n', { mode: 0o644 });
        fs.renameSync(tmp, STATUS);
    } catch (e) {
        console.error('session status: ' + e.message);
        try { fs.unlinkSync(STATUS); } catch (e) { /* already absent */ }
    }
}
function running() { writeStatus('running', '测试会话运行中'); }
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
function response(state, text) {
    return JSON.stringify({ state: state, text: text, protocol: 1 }) + '\n';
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
function stop(done, reason) {
    if (busy) { if (done) done('测试会话正在切换'); return; }
    busy = true;
    if (expiry) { clearTimeout(expiry); expiry = null; }
    if (monitor) { clearInterval(monitor); monitor = null; }
    view = null;
    writeStatus('stopping', '正在释放摄像头并关闭浮层');
    const client = owner && !owner.destroyed ? owner : null;
    owner = null;
    if (client) {
        client.setTimeout(0);
        client.write(response('stopping', '正在释放摄像头并关闭浮层'));
    }
    setTimeout(() => sequence(UNITS.slice().reverse(), 'stop', (err) => {
        active = false; busy = false;
        err = err || reason;
        writeStatus(err ? 'error' : 'stopped', err || '测试服务已停止');
        if (client && !client.destroyed) client.end(response(err ? 'error' : 'stopped', err || '后台浮层已停止'));
        if (done) done(err);
    }), client ? 3500 : 0);
}
function handle(request, socket, done) {
    const command = request && request.cmd;
    if (command === 'start' || command === 'start-control') {
        const controlled = command === 'start-control';
        if (busy || shuttingDown) { done('测试会话正在切换'); return; }
        if (active) { done('已有测试会话，请先结束该会话'); return; }
        if (productionCameraClaimPresent()) {
            done('原侧视应用仍占用摄像头，请先正常退出，再启动隔离测试');
            return;
        }
        if (controlled) owner = socket;
        busy = true;
        writeStatus('starting', '正在启动隔离测试服务');
        sequence(UNITS, 'start', (err) => {
            busy = false;
            if (err || shuttingDown || (controlled && socket.destroyed)) {
                err = err || '应用已断开';
                if (controlled && owner === socket) owner = null;
                stop(() => done(err), err);
                return;
            }
            active = true;
            running();
            if (!controlled) expiry = setTimeout(() => stop(), MAX_MS);
            let checking = false;
            const timer = monitor = setInterval(() => {
                if (checking || busy || !active) return;
                if (productionCameraClaimPresent()) {
                    stop(null, '原侧视应用开始使用摄像头，测试会话已关闭');
                    return;
                }
                checking = true;
                child.execFile('/bin/systemctl', ['is-active'].concat(UNITS), { timeout: 15000 }, (checkErr, stdout) => {
                    checking = false;
                    if (monitor !== timer || busy || !active) return;
                    if (checkErr || String(stdout).trim().split(/\s+/).length !== UNITS.length ||
                        String(stdout).trim().split(/\s+/).some((state) => state !== 'active')) {
                        stop(null, '检测到测试服务退出，测试会话已关闭');
                    }
                });
            }, 1000);
            done(null);
        });
        return;
    }
    if (command === 'view' && active && !busy && owner === socket) {
        const next = request.view;
        if (next !== null && (!next || !Number.isSafeInteger(next.event) || next.event < 1 ||
            ['left', 'right', 'front'].indexOf(next.side) < 0)) { done('画面请求无效'); return; }
        view = next && { event: next.event, side: next.side };
        running();
        return;
    }
    if (command === 'stop' && active && owner === socket) { stop(); return; }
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
    let input = '';
    socket.on('data', (chunk) => {
        input += chunk;
        let end;
        while ((end = input.indexOf('\n')) >= 0) {
            if (end > 512) { socket.destroy(); return; }
            let request;
            try { request = JSON.parse(input.slice(0, end)); }
            catch (e) { socket.end(response('error', '请求格式无效')); return; }
            input = input.slice(end + 1);
            handle(request, socket, (err) => {
                if (socket.destroyed || !socket.writable) return;
                const reply = response(err ? 'error' : owner === socket || request.cmd === 'start' ? 'running' : 'stopped', err || '已受理');
                if (!err && owner === socket) {
                    socket.setTimeout(OWNER_TIMEOUT_MS);
                    socket.write(reply);
                } else socket.end(reply);
            });
        }
        if (input.length > 512) socket.destroy();
    });
    socket.on('close', () => { if (owner === socket && !busy) stop(); });
});
server.listen({ fd: 3 });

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
