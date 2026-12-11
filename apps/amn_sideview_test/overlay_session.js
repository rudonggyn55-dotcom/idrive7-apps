'use strict';
const net = require('net');

class OverlaySession {
    constructor(onState) {
        this.onState = onState;
        this.state = 'stopped';
        this.socket = null;
        this.view = '';
        this.viewAt = 0;
    }

    start() {
        if (this.socket) return;
        const socket = this.socket = net.connect('/run/amn-sideview-session-test/session.sock');
        let input = '', error = '';
        this.update('starting', '正在启动后台浮层');
        socket.setEncoding('utf8');
        const startup = setTimeout(() => socket.destroy(new Error('启动超时')), 100000);
        socket.on('connect', () => socket.write('{"cmd":"start-control"}\n'));
        socket.on('data', (chunk) => {
            input += chunk;
            if (input.length > 4096) { socket.destroy(new Error('会话响应过长')); return; }
            let end;
            while ((end = input.indexOf('\n')) !== -1) {
                let reply;
                try { reply = JSON.parse(input.slice(0, end)); }
                catch (e) { socket.destroy(new Error('会话响应无效')); return; }
                input = input.slice(end + 1);
                if (reply.protocol !== 1) {
                    socket.destroy(new Error('请更新后台浮层会话组件'));
                    return;
                }
                if (reply.state !== 'starting') clearTimeout(startup);
                if (reply.state === 'error') error = reply.text;
                this.update(reply.state, reply.text);
            }
        });
        socket.on('error', (e) => { error = e.code === 'ENOENT' ? '后台浮层会话组件未安装或未启用' : e.message; });
        socket.on('close', () => {
            clearTimeout(startup);
            this.socket = null;
            this.view = '';
            this.viewAt = 0;
            this.update(error ? 'error' : 'stopped', error || '后台浮层已停止');
        });
    }

    stop() {
        if (!this.socket) return;
        const socket = this.socket;
        const ready = this.state === 'running';
        this.update('stopping', '正在关闭后台浮层');
        if (!ready) socket.destroy();
        else socket.write('{"cmd":"stop"}\n');
    }

    setView(view) {
        if (this.state !== 'running' || !this.socket) return;
        const message = JSON.stringify({ cmd: 'view', view: view });
        const now = Date.now();
        if (this.view === message && now - this.viewAt < 1000) return;
        this.view = message;
        this.viewAt = now;
        this.socket.write(message + '\n');
    }

    update(state, text) {
        this.state = state;
        this.onState(state, text);
    }
}

module.exports = { OverlaySession };
