'use strict';
const fs = require('fs');
const { RenderClient } = require('./kit/runtime/renderd');
const { Recorder } = require('./kit/runtime/record');

const STATUS = '/run/amn-sideview-cam-test/status.json';
const SESSION = '/run/amn-sideview-session-test/session.json';
const VIDEO = '/dev/shm/mgu-video-amn-sideview-test';
const SOCKET = '/run/amn-sideview-render-test/render.sock';
const APP_ID = 'amn-sideview-overlay-test';
const VIDEO_ID = 901;
const VIDEO_W = 1088, VIDEO_H = 408;
const CLOSE_SIZE = 56, CLOSE_PAD = 12;
const CLOSE_RECT = { x: VIDEO_W - CLOSE_PAD - CLOSE_SIZE, y: CLOSE_PAD, w: CLOSE_SIZE, h: CLOSE_SIZE };
const STATUS_MAX_AGE_MS = 1500;
const FRAME_MAX_AGE_MS = 1200;

function active(status, at, now) {
    return !!(status && status.target === 'cid' && status.state === 'showing' &&
        Number.isFinite(at) && now - at >= 0 && now - at < STATUS_MAX_AGE_MS);
}
function validHead(first, second) {
    return !!(first && second && first.length === 24 && second.length === 24 &&
        first.equals(second) && first.readUInt32LE(0) === 0x4656474d &&
        first.readUInt32LE(4) === 1 && first.readUInt32LE(16) > 0);
}
function readFrameHead(fd) {
    const first = Buffer.alloc(24), second = Buffer.alloc(24);
    if (fs.readSync(fd, first, 0, first.length, 0) !== first.length ||
        fs.readSync(fd, second, 0, second.length, 0) !== second.length) return null;
    if (!validHead(first, second)) return null;
    return { seq: first.readUInt32LE(16) };
}
function freshFrame(head, previous, now) {
    if (!head) return { seq: previous.seq, freshAt: previous.freshAt, fresh: false };
    const freshAt = head.seq !== previous.seq ? now : previous.freshAt;
    return { seq: head.seq, freshAt: freshAt, fresh: freshAt > 0 && now - freshAt < FRAME_MAX_AGE_MS };
}
function insideClose(x, y) {
    return x >= CLOSE_RECT.x && x < CLOSE_RECT.x + CLOSE_RECT.w &&
        y >= CLOSE_RECT.y && y < CLOSE_RECT.y + CLOSE_RECT.h;
}
function closeTouch(phase, x, y, pressed) {
    if (phase === 1) return { pressed: insideClose(x, y), dismiss: false };
    if (phase === 2) return { pressed: pressed && insideClose(x, y), dismiss: false };
    if (phase === 3) return { pressed: false, dismiss: pressed && insideClose(x, y) };
    return { pressed: false, dismiss: false };
}
function frame(w, h, close) {
    const rec = new Recorder(w, h);
    rec.clear('#000000').video(VIDEO_ID, 0, 0, w, h);
    if (close) {
        const x = w - CLOSE_PAD - CLOSE_SIZE, y = CLOSE_PAD;
        rec.fillRect(x, y, CLOSE_SIZE, CLOSE_SIZE, '#161618e6');
        rec.line(x + 18, y + 18, x + 38, y + 38, 4, '#ffffff');
        rec.line(x + 38, y + 18, x + 18, y + 38, 4, '#ffffff');
    }
    return rec;
}
function viewEvent(session, now, dismissedEvent) {
    if (!session || session.state !== 'running' || !session.view) return null;
    const age = now - session.at;
    const event = session.view.event;
    return age >= 0 && age < 3000 && Number.isSafeInteger(event) && event > 0 && event !== dismissedEvent
        ? event : null;
}
function start() {
    const gpu = new RenderClient(APP_ID, console, { native: true, socket: SOCKET });
    let supported = false, registered = false, fileSeq = -1, freshAt = 0, identity = null;
    let recording = null, visibleEvent = null, dismissedEvent = null;
    gpu.on('ready', () => {
        supported = !!(gpu.native && gpu.info && gpu.info.video && gpu.info.sideviewOverlay);
        registered = false;
        const x = Math.round((gpu.screen.w - VIDEO_W) / 2);
        const y = Math.round((gpu.screen.h - VIDEO_H) / 2);
        gpu.place({ x: x, y: y, w: VIDEO_W, h: VIDEO_H, scale: 1, ox: 0, oy: 0 });
        const close = supported && gpu.info.overlayClose;
        recording = frame(VIDEO_W, VIDEO_H, close);
        if (close) gpu.setOverlayCloseRect(VIDEO_W - CLOSE_PAD - CLOSE_SIZE, CLOSE_PAD, CLOSE_SIZE, CLOSE_SIZE);
        else if (supported) console.warn('Wayland touch unavailable for overlay close button');
        gpu.show(false);
        if (!supported) console.error('Isolated renderer did not grant test overlay capability');
    });
    const dismiss = () => {
        if (visibleEvent === null) return;
        dismissedEvent = visibleEvent;
        visibleEvent = null;
        gpu.show(false);
        console.info('overlay dismissed for turn event ' + dismissedEvent);
    };
    let closePressed = false;
    gpu.on('touch', (phase, x, y) => {
        const touch = closeTouch(phase, x, y, closePressed);
        closePressed = touch.pressed;
        if (touch.dismiss) dismiss();
    });
    const timer = setInterval(() => {
        let on = false;
        let event = null;
        try { event = viewEvent(JSON.parse(fs.readFileSync(SESSION, 'utf8')), Date.now(), dismissedEvent); } catch (e) { /* no requested view */ }
        try {
            const stat = fs.statSync(STATUS);
            on = event !== null &&
                active(JSON.parse(fs.readFileSync(STATUS, 'utf8')), stat.mtime.getTime(), Date.now());
        } catch (e) { /* no active camera status */ }
        try {
            const stat = fs.statSync(VIDEO), nextIdentity = String(stat.dev) + ':' + String(stat.ino);
            if (identity !== nextIdentity) {
                if (registered) gpu.dropVideo(VIDEO_ID);
                identity = nextIdentity; registered = false; fileSeq = -1; freshAt = 0;
            }
            const fd = fs.openSync(VIDEO, 'r');
            let head;
            try { head = readFrameHead(fd); } finally { fs.closeSync(fd); }
            const state = freshFrame(head, { seq: fileSeq, freshAt: freshAt }, Date.now());
            fileSeq = state.seq; freshAt = state.freshAt; on = on && state.fresh;
        } catch (e) { on = false; }
        if (!gpu.ready || !supported) return;
        if (on && !registered) registered = gpu.video(VIDEO_ID, VIDEO);
        if (on && registered) {
            gpu.frame(recording);
            gpu.show(true);
            visibleEvent = event;
        } else {
            visibleEvent = null;
            gpu.show(false);
        }
    }, 100);
    const close = () => { clearInterval(timer); gpu.show(false); gpu.dropVideo(VIDEO_ID); gpu.close(); process.exit(0); };
    process.once('SIGTERM', close); process.once('SIGINT', close);
    gpu.connect();
}
if (require.main === module) start();
module.exports = { active, closeTouch, frame, freshFrame, insideClose, validHead, readFrameHead, viewEvent };
