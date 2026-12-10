'use strict';
const fs = require('fs');
const { RenderClient } = require('./kit/runtime/renderd');

const STATUS = '/run/amn-sideview-cam-test/status.json';
const VIDEO = '/dev/shm/mgu-video-amn-sideview-test';
const SOCKET = '/run/amn-sideview-render-test/render.sock';
const APP_ID = 'amn-sideview-overlay-test';
const VIDEO_ID = 901;
const VIDEO_W = 1088, VIDEO_H = 408;

function active(status, modified, now) {
    return !!(status && status.target === 'cid' && status.state === 'showing' &&
        now - modified >= 0 && now - modified < 1500);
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
            const st = fs.statSync(STATUS);
            on = active(JSON.parse(fs.readFileSync(STATUS, 'utf8')), st.mtime.getTime(), Date.now());
        } catch (e) { /* no active camera status */ }
        try {
            const stat = fs.statSync(VIDEO), nextIdentity = String(stat.dev) + ':' + String(stat.ino);
            if (identity !== nextIdentity) {
                if (registered) gpu.dropVideo(VIDEO_ID);
                identity = nextIdentity; registered = false; fileSeq = -1; freshAt = 0;
            }
            const fd = fs.openSync(VIDEO, 'r'), head = Buffer.alloc(24);
            try { fs.readSync(fd, head, 0, 24, 0); } finally { fs.closeSync(fd); }
            if (head.readUInt32LE(0) !== 0x4656474d) on = false;
            const seq = head.readUInt32LE(16);
            if (seq !== fileSeq) { fileSeq = seq; freshAt = Date.now(); }
            on = on && seq > 0 && Date.now() - freshAt < 1200;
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
module.exports = { active, frame };
