# 侧视摄像头后台浮层测试

## 本轮修改

1. 在 `apps/amn_sideview_test/main.js` 加入“后台浮层”开关。先在车机打开“侧视摄像头测试”，再打开开关。应用切到主页、导航等页面后，控制连接保持时继续监听转向灯。测试应用保持手动启动，装包后仅启用专用 session socket。
2. 在 `apps/amn_sideview_test/overlay_session.js` 接入会话协议。`start-control` 建立控制连接，每秒发送一次当前 `view`。非空请求带转向事件编号和确认后的相机视角，空请求隐藏画面。关闭开关、控制连接中断或心跳超时会停止测试会话。原有单次调试命令 `start` 保留五分钟上限，且需要应用控制连接才会收到新版浮层的视角请求。
3. 在 `native/amn-sideview-overlay-test/overlay.js` 用独立渲染器绘制视频和右上角 `×`。车机的 Wayland display 没有 `wl_seat` 触摸能力，所以 renderer 改用项目自带的 HMI touch PDU 路由，只把 `(1020, 12, 56, 56)` 这个 surface 局部区域声明为 overlay claim。测试链以更高 nft 优先级先检查关闭键，其他触摸重新注入 HMI 本地端口，让生产 renderer 继续处理自己的触摸区域。规则使用独立 nft table `amn_sideview_touch` 和 UDP 端口 `30574/30575`，限定在 `vlan73` 上来自显示器 `160.48.199.115` 的触摸包。防火墙输入链上的测试 accept 规则带专属 comment，renderer 退出或 watchdog 回收时与测试 table 一起删除；生产 renderer 规则表不被清除或重写。关闭会收起当前事件，同一次打灯即使继续闪烁也保持关闭。新一轮打灯生成新事件编号。
4. 移除测试应用页面里的视频绘制和帧文件注册，保留后台浮层开关、左右测试及诊断。点击左右测试时，视频仍由中控浮层显示。
5. 同步测试包版本。应用继续使用 `amn_sideview_test@0.5.2.mgu`，测试 renderer、overlay、session 更新为 `0.1.3`，复用车机已装的测试 camera `0.1.2`。生产组件及其启动策略不参与本次更新。

## 隔离路径

| 用途 | 标识或路径 |
|---|---|
| 应用控制 | `/run/amn-sideview-session-test/session.sock` |
| 会话状态 | `/run/amn-sideview-session-test/session.json` |
| 浮层渲染 | `/run/amn-sideview-render-test/render.sock` |
| IVI 编号范围 | layer `0x53560000..0x5356003f`，surface `0x53561000..0x5356103f` |
| 测试解码器 | `/run/amn-sideview-cam-test-control.sock` |
| 解码状态和帧 | `/run/amn-sideview-cam-test/status.json`，`/dev/shm/mgu-video-amn-sideview-test` |

浮层每 100 ms 检查视角请求、解码状态与 MGVF 帧头。视角请求失效、解码状态超过 1.5 秒、帧序号超过 1.2 秒不动或帧头连续两次读取不一致时收起画面。倒车、泊车或环视生效时收起浮层并让出相机。

## 构建、安装和车机验收

- `.github/workflows/sideview-background-overlay.yml` 使用锁定的 Ubuntu 18.04 镜像构建 renderer ELF，校验车机加载器与 ABI，执行 JS 回归与组件归档审查，再生成安装包和 `SHA256SUMS`。
- 对照现有 ENET 安装流程使用测试包。顺序为 renderer、camera（仅缺失或版本不符时）、overlay、session、应用。安装后核对只有测试会话 socket 被启用。
- 停稳后打开测试应用，启动“后台浮层”，切到主页和导航，分别验证左右对应画面。点 `×` 后保持同侧打灯并确认画面持续隐藏，再关灯并重新打同侧，确认重新显示。另测直接换边和右上角以外的原车触摸。
- 保持应用在后台超过五分钟，再打灯验收新入口的持续运行。验证原厂倒车、泊车和电话页面及断流时的行为。检查 renderer 是否记录测试 touch table 和单区域 claim、overlay 是否记录 `overlay dismissed for turn event`，结束 session 后检查 `nft list table ip amn_sideview_touch` 已不存在。
- 通过应用开关结束，确认测试 renderer、camera、overlay 停止并清理帧文件。回滚时只操作测试组件。系统级模态窗口优先级和触摸投递以实车验证为准。

## 后摄与侧视同屏

已从车机 /etc/oap/someip/someip-interfaces.json 读取 ICAM2Proxy 定义。changeState 对单个 cookie 写入一个 XView3DState，其中只有一个 perspective 字节；currentState 是接口上的单个字段。父接口的 VideoStreamInfo 只有宽、高、帧率、码率，没有 camera/stream ID。测试解码器固定加入 media_transport.avb_streaming.1，输出单个 MGVF。已知相机位置编号前 1、左 3、右 4，但接口文件本身没有后摄 position 编号。协议还定义 XView3DMode.RFK_REARVIEW=11、RFK_SIDEVIEW=12、SIDEVIEW_REAR=6、SIDEVIEW_FRONT=5，这些是 mode 值，不能直接当作 perspective 编号。BMW 公开资料确认部分原厂功能使用四个外部摄像头，但不能据此确认本车第三方接口可并发输出两路。[BMW 外部摄像头功能说明](https://www.bmw.com/content/dam/bmw/marketAU/bmw_com/pdf/BMW_CD_TC_AU-EN_2025.03_Final.pdf.asset.1748330566121.pdf#page=33)

1. 优先在封闭场地短时探测 RFK_SIDEVIEW、SIDEVIEW_REAR 等 mode 是否让相机模块输出原厂组合画面，并观察 currentState 和 MGVF。每次只发一个请求并记录恢复到 DR_STANDBY 的结果；mode 值不是 perspective 编号。确认原厂是否已合成“后视＋侧视”画面。若有且允许测试 app 读取，沿用现有单路解码和独立浮层。
2. 若车机提供两个可并发的独立视频流，在测试组件中为侧视、后视分别配置独立解码和 MGVF 路径。用两个视频资源在同一浮层并排显示，保持各自画幅并标注方向。验证双流连续性、延迟、帧时间差、CPU/GPU 负载，以及倒车或环视介入时的释放行为。
3. 两个视角只能互相切换时，保留单路浮层，可考虑后摄单独切换。连续实时同屏需要兼容的组合视角或两路可并发的视频。
