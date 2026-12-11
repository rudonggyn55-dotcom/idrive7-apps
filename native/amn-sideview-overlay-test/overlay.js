'use strict';
const fs = require('fs');
const { RenderClient } = require('./kit/runtime/renderd');

const STATUS = '/run/amn-sideview-cam-test/status.json';
const VIDEO = '/dev/shm/mgu-video-amn-sideview-test';
const SOCKET = '/run/amn-sideview-render-test/render.sock';
const APP_ID = 'amn-sideview-overlay-test';
const VIDEO_ID = 901;
const VIDEO_W = 1088, VIDEO_H = 408;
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
function frame(w, h) {
    const u = new Uint32Array(9), f = new Float32Array(u.buffer);
    u[0] = 1; u[1] = 0x000000ff;
    u[2] = 19; f[3] = 0; f[4] = 0; f[5] = w; f[6] = h; f[7] = 0; u[8] = VIDEO_ID;
    return { words: () => u, atlases: new Set(), ramps: new Set(), images: new Set(), layersUsed: new Set() };
}
function start() {
    const gpu = new RenderClient(APP_ID, console, { native: true, socket: SOCKET });
    let supported = false, registered = false, fileSeq = -1, freshAt = 0, identity = null;
    gpu.on('ready', () => {
        supported = !!(gpu.native && gpu.info && gpu.info.video && gpu.info.sideviewOverlay);
        registered = false;
        const x = Math.round((gpu.screen.w - VIDEO_W) / 2);
        const y = Math.round((gpu.screen.h - VIDEO_H) / 2);
        gpu.place({ x: x, y: y, w: VIDEO_W, h: VIDEO_H, scale: 1, ox: 0, oy: 0 });
        gpu.show(false);
        if (!supported) console.error('Isolated renderer did not grant test overlay capability');
    });
    const timer = setInterval(() => {
        let on = false;
        try {
            const stat = fs.statSync(STATUS);
            on = active(JSON.parse(fs.readFileSync(STATUS, 'utf8')), stat.mtime.getTime(), Date.now());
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
        if (on && registered) { gpu.frame(frame(VIDEO_W, VIDEO_H)); gpu.show(true); }
        else gpu.show(false);
    }, 100);
    const close = () => { clearInterval(timer); gpu.show(false); gpu.dropVideo(VIDEO_ID); gpu.close(); process.exit(0); };
    process.once('SIGTERM', close); process.once('SIGINT', close);
    gpu.connect();
}
if (require.main === module) start();
module.exports = { active, frame, freshFrame, validHead, readFrameHead };
