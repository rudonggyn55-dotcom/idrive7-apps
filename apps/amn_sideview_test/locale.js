'use strict';
/* Chinese-first text for this isolated vehicle test app only. Protocol names, paths and raw ECU data stay intact. */
const EXACT = {
    'LEFT': '左侧', 'RIGHT': '右侧', 'LEFT SIDE': '左侧画面', 'RIGHT SIDE': '右侧画面',
    'Signals off': '转向灯关闭', 'Left is on': '左转向灯开启', 'Right is on': '右转向灯开启',
    'Test camera': '测试摄像头', 'Night look': '夜间模式', 'Car check': '车辆检测', 'Settings': '设置',
    'Camera': '摄像头', 'Front camera': '前置摄像头', 'Cameras': '摄像头画面',
    'Test left': '测试左侧画面', 'Test right': '测试右侧画面',
    'Signals': '转向灯', 'Display': '中控显示', 'Version': '版本',
    'From the car': '车辆实时信号', 'Learned': '已学习', 'Waiting': '等待中',
    'Off': '关闭', 'Front': '前方', 'Left': '左侧', 'Right': '右侧',
    'Recording': '正在记录', 'Record': '记录', 'Hazards': '双闪',
    'Normal colours': '标准色彩', 'On the centre display': '中控屏显示',
    'Now showing': '当前画面', 'Car check': '车辆检测', 'Turn signals': '转向灯状态',
    'Waiting for the turn signals': '等待转向灯信号',
    'Hazards: nothing shown': '双闪开启：不显示画面',
    'Nothing on the cluster': '中控屏当前无画面',
    'Front camera': '前置摄像头', 'Left camera': '左侧摄像头', 'Right camera': '右侧摄像头',
    'LEFT CAMERA': '左侧摄像头', 'RIGHT CAMERA': '右侧摄像头', 'FRONT CAMERA': '前置摄像头',
    'Camera feed not connected yet': '摄像头视频流尚未连接',
    'Camera off in Settings': '摄像头已在设置中关闭',
    'Camera starting...': '摄像头正在启动…',
    'Centre display only': '仅在中控屏显示',
    'Connecting to the camera unit': '正在连接摄像头服务',
    'Camera unit not offered yet': '摄像头服务暂不可用',
    'Attaching to the camera unit': '正在接入摄像头服务',
    'BMW\'s camera screen has the cameras': '车辆正在使用原厂摄像头画面',
    'Ready': '就绪', 'unit': '服务',
    'Test: the left camera on the centre display for 8 s': '测试：左侧画面将在中控屏显示 8 秒',
    'Test: the right camera on the centre display for 8 s': '测试：右侧画面将在中控屏显示 8 秒',
    'Test: the left camera on the cluster for 8 s': '测试：左侧画面将在中控屏显示 8 秒',
    'Test: the right camera on the cluster for 8 s': '测试：右侧画面将在中控屏显示 8 秒',
    'Night look: black and white, lit things bright': '夜间模式：黑白画面并增强受光区域',
    'Left signal: left camera  ·  right: right  ·  none: front  ·  hazards: nothing': '左转显示左侧，右转显示右侧；无转向时显示前方；双闪时不显示',
    'RIGHT SIDE': '右侧画面', 'LEFT SIDE': '左侧画面',
    'Signals off recorded. Now signal left and tap Left is on': '已记录转向灯关闭状态。请开启左转向灯，再点击“左转向灯开启”',
    'The car sent no light status - nothing to learn from': '车辆尚未发送灯光状态，无法学习',
    'Left: nothing changed in the light status - tap Car check and send a photo': '左转向灯状态没有变化，请检查车辆状态并记录诊断信息',
    'Right: nothing changed in the light status - tap Car check and send a photo': '右转向灯状态没有变化，请检查车辆状态并记录诊断信息',
    'Left looks the same as the other side - this field cannot tell them apart': '左侧状态与右侧相同，当前字段无法区分左右转向灯',
    'Right looks the same as the other side - this field cannot tell them apart': '右侧状态与左侧相同，当前字段无法区分左右转向灯',
    'left and right look the same': '左右转向灯状态相同',
    'Tap Signals off first, with both signals off': '请先关闭左右转向灯，再点击“转向灯关闭”',
    'No light status from the car yet - cannot learn': '尚未收到车辆灯光状态，无法学习',
    'First tap Signals off, with both signals off': '请先关闭左右转向灯，并记录关闭状态',
    'From the car\'s light module: nothing to teach.': '转向灯信号由车辆灯光模块直接提供，无需学习。',
    'Both signals off': '左右转向灯均关闭', 'Left signal on': '左转向灯开启', 'Right signal on': '右转向灯开启',
    'Test': '测试', 'Camera tool': '摄像头工具', 'Camera unit': '摄像头服务',
    'Camera tool: connected': '摄像头工具：已连接',
    'Camera unit: connected': '摄像头服务：已连接',
    'connected': '已连接', 'connecting': '正在连接', 'not running': '未运行', 'not installed': '未安装',
    'no status yet': '尚无状态', 'not available': '不可用', 'Off in Settings': '已在设置中关闭',
    'on': '开启', 'off': '关闭', 'learned': '已学习', 'not learned': '未学习',
    'left': '左侧', 'right': '右侧', 'front': '前方', 'hazard': '双闪',
    'turn signal': '转向灯', 'turn signals': '转向灯', 'camera': '摄像头', 'display': '显示',
    'idle': '待机', 'starting': '启动中', 'waiting': '等待中', 'showing': '显示中', 'error': '错误',
    'ready': '就绪', 'attached': '已连接', 'detached': '已断开', 'standby': '待机',
    'Capture devices': '采集设备', 'Media devices': '媒体设备', 'none visible to the app': '应用未发现设备',
    'none found': '未发现', 'Camera / video processes': '摄像头/视频进程',
    'Light module': '灯光模块', 'nothing to teach': '无需学习', 'nothing changed in the light status': '灯光状态没有变化',
    'looks the same as the other side': '与另一侧状态相同', 'this field cannot tell them apart': '此字段无法区分左右侧',
    'learned': '已学习', 'signs': '项信号', 'sign': '项信号',
    'Test: the': '测试：', 'camera on the centre display for 8 s': '摄像头将在中控屏显示 8 秒',
    'Night look: on (black and white, bright highlights)': '夜间模式：已开启（黑白画面，亮部增强）',
    'Night look: off (normal colours)': '夜间模式：已关闭（标准色彩）',
    'Cluster: on': '中控显示：开启', 'Cluster: off': '中控显示：关闭',
    'Camera tool:': '摄像头工具：', 'Camera unit:': '摄像头服务：',
    'connected ·': '已连接 ·', 'no status': '无状态', 'not offered yet': '尚未提供',
    'Attach:': '连接：', 'Ask:': '请求：', 'stream': '视频流', 'decoding': '解码中',
    'Waiting for the camera unit': '等待摄像头服务', 'The camera unit is not available': '摄像头服务不可用',
    'No turn-signal status from the car': '车辆尚未提供转向灯状态',
    'Signal capture': '信号采集', 'Signals off recorded': '已记录转向灯关闭状态',
    'Now signal left': '现在开启左转向灯', 'tap Left is on': '点击“左转向灯开启”',
    'Camera feed': '摄像头视频流', 'not connected yet': '尚未连接',
    'Version': '版本', 'test': '测试', 'Test': '测试',
    'Test left': '测试左侧画面', 'Test right': '测试右侧画面',
};
const PHRASES = Object.keys(EXACT).filter((s) => s.length >= 4).sort((a, b) => b.length - a.length);
const FOLDED = Object.create(null);
Object.keys(EXACT).forEach((key) => { FOLDED[key.toLowerCase()] = EXACT[key]; });
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const PHRASE_RE = new RegExp('(^|[^A-Za-z0-9_./])(' + PHRASES.map(escape).join('|') + ')(?=$|[^A-Za-z0-9_./])', 'gi');
function translate(value) {
    const source = String(value == null ? '' : value);
    if (/^\//.test(source) || /(?:amn[_-]|\.sock\b|\.json\b|de\.bmw\.)/i.test(source)) return source;
    if (Object.prototype.hasOwnProperty.call(EXACT, source)) return EXACT[source];
    return source.replace(PHRASE_RE, (whole, before, phrase) => before + (EXACT[phrase] || FOLDED[phrase.toLowerCase()] || phrase));
}
function install(CanvasClass) {
    if (!CanvasClass || !CanvasClass.prototype || CanvasClass.prototype.__sideviewChinese) return;
    const draw = CanvasClass.prototype.text;
    const measure = CanvasClass.prototype.textWidth;
    CanvasClass.prototype.text = function (value, x, y, size, color, options) {
        const args = Array.prototype.slice.call(arguments);
        args[0] = translate(value);
        args[5] = Object.assign({}, options || {}, { literal: true });
        return draw.apply(this, args);
    };
    CanvasClass.prototype.textWidth = function (value, size, options) {
        const opts = Object.assign({}, options || {}, { literal: true });
        return measure.call(this, translate(value), size, opts);
    };
    CanvasClass.prototype.__sideviewChinese = true;
}
module.exports = { translate, install, dictionary: EXACT };
