'use strict';
const fs = require('fs');
const { RenderClient } = require('./renderd');
const STATUS = '/run/amn-sideview-cam/status.json';
const VIDEO = '/dev/shm/mgu-video-amn-sideview';
function active(status, modified, now) {
    return !!(status && status.target === 'cid' && status.state === 'showing' && now - modified >= 0 && now - modified < 1500);
}
function frame(w, h) {
    const u = new Uint32Array(9), f = new Float32Array(u.buffer);
    u[0] = 1; u[1] = 0x000000ff; // CLEAR opaque black
    u[2] = 19; f[3] = 0; f[4] = 0; f[5] = w; f[6] = h; f[7] = 0; u[8] = 901;
    return { words: () => u, atlases: new Set(), ramps: new Set(), images: new Set(), layersUsed: new Set() };
}
function start() {
    const gpu = new RenderClient('amn-sideview-overlay', console, { native: true, socket: '/run/mgu-render/render.sock' });
    let supported = false, registered = false, fileSeq = -1, freshAt = 0;
    gpu.on('ready', () => {
        supported = !!(gpu.native && gpu.info && gpu.info.video && gpu.info.sideviewOverlay);
        registered = false;
        gpu.place({ x: 0, y: 0, w: gpu.screen.w, h: gpu.screen.h, scale: 1, ox: 0, oy: 0 });
        gpu.show(false);
        if (!supported) console.error('Side View overlay requires patched mgu-render with capability 1024');
    });
    const timer = setInterval(() => {
        let on = false;
        try { const stat = fs.statSync(STATUS); on = active(JSON.parse(fs.readFileSync(STATUS, 'utf8')), stat.mtime.getTime(), Date.now()); } catch (e) {}
        try {
            const fd = fs.openSync(VIDEO, 'r'), head = Buffer.alloc(24);
            try { fs.readSync(fd, head, 0, 24, 0); } finally { fs.closeSync(fd); }
            if (head.readUInt32LE(0) !== 0x4656474d) on = false;
            const seq = head.readUInt32LE(16);
            if (seq !== fileSeq) { fileSeq = seq; freshAt = Date.now(); }
            on = on && seq > 0 && Date.now() - freshAt < 1200;
        } catch (e) { on = false; }
        if (!gpu.ready || !supported) return;
        if (on && !registered) registered = gpu.video(901, VIDEO);
        if (on && registered) { gpu.frame(frame(gpu.screen.w, gpu.screen.h)); gpu.show(true); }
        else gpu.show(false);
    }, 100);
    const close = () => { clearInterval(timer); gpu.show(false); gpu.close(); process.exit(0); };
    process.once('SIGTERM', close); process.once('SIGINT', close);
    gpu.connect();
}
if (require.main === module) start();
module.exports = { active, frame };
