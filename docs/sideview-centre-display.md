# Side View 中控显示改造记录

此前已构建的交付包为手动启动应用 `amn_sideview_test` 0.4.1。当前工作树已更新为 0.5.0 的方案 2 源码，尚未重新构建交付包。安装入口和验证范围见 [ENET 安装说明](sideview-enet-install.md)。

日期：2026-12-09
应用源码：0.6.0；原生工具声明：0.3.0。

## 交付边界

本次实现中控视频文件输出、Side View 页面内视频覆盖、仪表与 HUD 视频关闭。
**“凌驾所有窗口”尚未实现。** kit/runtime/display.js 和 renderd.js 表明外部渲染器执行 foreground gate；应用离开前台或系统弹窗取得焦点时会隐藏。该服务端源码不在本仓库，不能通过应用内绘制顺序或伪造 z 参数解决。
本变更是待集成验证的源码，不能把现有二进制直接作为新版本发布。

## 每步修改

1. 阅读 apps/amn_sideview 下入口、信号解析、摄像头状态机、仪表图层，以及 native/amn-sideview-cam 的配置、服务和视频接收循环。
2. main.js 移除 SidePanel 的导入及实例化，保留无输出状态适配器，避免连接 Cluster renderer。cluster 设置键保留以兼容旧配置，含义改为中控显示开关；也约束无转向时的前摄像头。
3. camera.js 把所有 cluster 控制命令改为 display，摄像头 ICAM2Proxy 申请、视角编号、原厂泊车让出逻辑保持。showing 同时要求目标存在、控制开启、无泊车占用及状态更新时间小于 1500ms。
4. 从本仓库 native/tvh-player/src 复制 mgvf.h / mgvf.cpp 到 Side View 工具，保留来源及许可证声明。MGVF 使用三缓冲共享映射，I420 格式；提交顺序由现有 Mgvf 实现负责。
5. vendor/woc/src/main.cpp 增加 display_video_path 配置。设置该路径时启用 CID-only 模式：初始化 MGVF，把解码 atlas 的 Y 平面及左右排列的 U/V 转为顺序 I420；相同帧无需再次复制，但更新活跃时间。每次循环强制关闭 cluster/HUD feed；状态报告 target=cid。控制连接断开时关闭 display_on。
6. 增加 display 命令控制图片生成，主循环将解码输出交给 MGVF。没有新帧一秒后报告 idle，应用不再绘制视频。接收和解码仍保留暖启动设计，以免丢失流开始时的关键帧。
7. Makefile 将 src/mgvf.cpp 加入构建。amn-sideview-cam.conf 设置 cluster=0、hud=0，增加 /dev/shm/mgu-video-amn-sideview 路径。
8. systemd 服务改为 nobody:nogroup，补充 video 组，日志目录归属同步改变。原因：现有 MGVF 0600 文件及渲染器可接受 uid 规则要求读写身份兼容；必须实车验证 nobody 的 AVB、GPU、控制 socket 和数据目录权限。
9. main.js 在页面所有其他绘制完成后注册 video id 901，并覆盖页面绘制视频。仅在 renderer ready 且 info.video 可用时使用，维持宽高比。软件渲染器不支持视频。本次没有修改共享 kit 的前台策略。
10. app.json 更新版本及工具依赖，刷新部分设置文案；component.json 更新原生工具声明。应用 README 指向本记录，明确旧二进制不可发布。

## 路径与调用链

Light SOME/IP → camera.js / ICAM2Proxy → 原车 H.264 媒体总线 → VideoProducer → main.cpp 的 atlas 到 I420 转换 → /dev/shm/mgu-video-amn-sideview → ctx.display.gpu.video(901, path) → Recorder.video → 外部 MGU renderer → 中控。

控制 socket：/dev/shm/amn-sideview-cam/ctl.sock。
原生工具配置：/var/opt/amn-sideview-cam/current/amn-sideview-cam.conf。
日志：/var/opt/amn-sideview-cam/log/amn-sideview-cam.log。
应用构建器 kit/tools/build.py 会把子目录模块展开为同级，故 main.js 的 ./camera 等引用正确。

## 编译与发布步骤

1. 在 Linux Docker 环境运行 .github/workflows/sideview-cam.yml 的构建步骤，或在 Ubuntu 18.04 构建容器内运行 make -C native/amn-sideview-cam/vendor/woc CR=<vendor/cr 的绝对路径> target-in-docker。
2. 编译产物为 vendor/woc/build/target/waze-on-cluster；审核后替换 native/amn-sideview-cam/amn-sideview-cam，并重新计算 sha256。现有工作流产物名为 amn-sideview-cam.bin，安装清单使用无后缀文件名，发布时必须核对。
3. 使用 python3 kit/tools/build.py amn_sideview 构建应用包。不得仅升级 JSON 版本并保留旧原生二进制。
4. 安装原生工具与应用，检查 service 用户/组权限及帧文件所有者；清查 local.conf 是否含旧设置。CID-only 路径下循环会关闭仪表/HUD，仍应移除历史覆盖配置。
5. 安装具备 native 视频能力的中控渲染器。当前 kit 会优先连接 /run/mgu-renderd/renderd.sock，若该服务无 video 能力，须由部署配置选择实际支持视频的服务，例如进程环境 MGU_RENDERD_SOCKET=/run/mgu-render/render.sock；先核对车机实际接口，勿盲目覆盖其他应用。

## 验证

本机可执行：node --check apps/amn_sideview/main.js；node --check apps/amn_sideview/cam/camera.js；node tests/sideview/centre-display.test.js。
已通过 main.js、camera.js 的 Node 语法检查及摄像头行为测试（CID 控制、原厂倒车优先、状态超时、关闭隐藏）。测试放在 tests/sideview，避免被应用构建器展开打包。
本机缺少 Docker、C++ 编译器和已安装的 WSL Linux，原生编译、ABI 校验、应用打包及实车行为尚未验证。
实车停车验收：左/右/前视角；关闭前摄像头后的延时消失；双闪；原厂倒车/环视；Camera 和显示开关；断流一秒隐藏；socket 断开；服务重启；更新后旧 cookie 清理；仪表与 HUD 无 Side View 图层；权限无拒绝；颜色及比例正确。
测试切到导航、主页、电话和系统弹窗：当前版本预期会受前台门控隐藏，这属于下述未完成依赖，不能验收为全局置顶。

## 全局置顶的后续接口工作

团队需提供车机上实际运行的 mgu-render / idrive7-renderd 服务端源码、协议文档和可验证固件环境。服务端需要新增明确的全局 overlay 能力、可信客户端授权、显示层选择及相对系统窗口的排序；协议须报告能力及真实可见状态。随后为 Side View 创建独立于普通页面前台门控的连接，按相机状态显示/隐藏，处理客户端断开和陈旧帧自动隐藏，再测试所有窗口类别。现有 MODE 1、SHOW 和帧内最后绘制不提供这项保证。不要通过谎报前台应用实现。

## 回退

恢复本记录列举的源码、配置及 service 用户修改，重装原应用/工具二进制组合并重启服务。保留 turn-signals.json。新增 MGVF 文件在服务停止且没有读取者后方可清理。

## 2026-12-09 后台浮层实现

在 local-carplay/mgu-store/native/mgu-render 找到 0.6.33 完整服务端源码，复制至当前仓库 native/mgu-render；原目录未修改。以下内容取代前文“服务端缺失”和“页面内绘制”的阶段说明。

11. 服务端增加专用身份 amn-sideview-overlay：仅 SO_PEERCRED uid=0 可在 ID7/ID8 获得 overlay，其他客户端权限保持。该连接的 X_READY caps 新增 1024，后台服务必须检查能力后才显示。
12. 沿用原服务端 overlay 绘制层，绕过相机 yield；root 身份不受 foreground gate/covered 门控。相机浮层活动期间每 500ms 重新追加到 Winston 图层顶端，避免其他程序后来追加图层；这存在最长约 500ms 的重新排序间隔，实车需检查闪烁及合成器开销，不能视为任何固件上的绝对排序保证。
13. 新增 native/amn-sideview-overlay 独立 root Node 服务，固定连接 /run/mgu-render/render.sock，读取摄像头只读 status.json，不占用摄像头控制 socket 的唯一 owner。无需打开应用页面即可绘制全屏视频。
14. 每 100ms 检查 CID/showing 状态、状态文件时间、MGVF magic/seq 新鲜度；关闭、断流、解码进程退出时隐藏。MGVF repeat 会为实际到达的静态帧复制并提交下一槽，避免静态场景误隐藏。
15. 移除页面内视频绘制，应用仅处理信号与摄像头控制。默认 front=false；已有用户 front=true 设置会保留，无转向时也会显示前摄像头，若仅需转向显示须在设置关闭 Front camera。
16. 新增 amn-sideview-overlay 组件清单，要求本地修改版 mgu-render>=0.6.34 和 amn-sideview-cam>=0.3.0；应用依赖该浮层工具。清除摄像头工具对 cluster-render 的安装依赖，服务顺序改为中控 renderer。

最终链路：应用后台信号 → 原车摄像头 → amn-sideview-cam → MGVF+status.json → 独立 overlay 服务 → 修改后的 mgu-render → 中控 Winston 顶层。原厂倒车/环视占用时仍让出摄像头。

新增验证：node tests/sideview/overlay.test.js。原生构建：native/mgu-render 目录 make test 和 make check-target；使用组件清单通过 Store 发布安装（不要向车主提供 SSH 手工操作）。须分别验证依赖安装顺序。当前机器缺少 Docker/Linux 编译器，两个原生工具仍未重新编译，所有中控系统窗口、层排序、静态帧、权限及重启验收仍需实车完成。组件版本是本地集成版本，正式发布前须与团队版本目录协调。

## 2026-12-09 隔离安装包审查（上车阻断项）

用户要求：不在开发机运行测试；准备新组件，通过车机安装后实测；原 Side View 和原渲染器保持安装与配置。

**目前不能把仓库现有组件打成可安全上车的包。** 下列是源码审查发现的具体阻断项，未执行车机操作：

1. `native/amn-sideview-isolated/` 尚不存在，仓库没有隔离版 renderer/camera 构建产物或安装归档。旧的 `native/amn-sideview-cam/amn-sideview-cam` 与其 SHA 指纹来自既有构建，不能代表 MGVF/CID 新源码；不得重命名后冒充新构建。
2. 现有 `native/mgu-render` 不是隔离 renderer：`src/main.c` 仍使用 `0x4d520000` / `0x4d520100` IVI layer/surface 基址；启动会清理默认 `/run/mgu-renderd/inputgate` controller gate；默认配置启用触摸并设置共享 community/bridge socket；`overlay_apps` 注释为 ID8 专用，配置解析虽然保存该键，但服务端客户端认定不读取它。为本项目硬编码的 overlay 分支不是“唯一测试包”的可靠授权配置。
3. overlay 客户端仍连接 `/run/mgu-render/render.sock`，读取 `/run/amn-sideview-cam/status.json` 和 `/dev/shm/mgu-video-amn-sideview`。这些是共用路径，不能与既有同机组件并行隔离。
4. 当前 `amn-sideview-cam.conf` 已包含 `display_video_path=/dev/shm/mgu-video-amn-sideview`，但还保留 `render_socket=/dev/shm/cluster-render/render.sock`。CID 模式下是否完全不连接该 renderer 尚未通过新二进制和启动路径验证。`status.json` 由 `fifo_path` 同目录写出；配置的 FIFO 为 `/run/amn-sideview-cam/cam.h264`，故 overlay 期望的 `/run/amn-sideview-cam/status.json` 路径相符，但权限、服务启动和状态新鲜度尚未在目标车机确认。
5. app manifest 的 `mguAppStartType` 仍是 `autostart`，不满足“测试默认手动启动”。独立测试应使用新的 app ID 和明确的手动启动策略，不能覆盖 `amn_sideview` 的 app ID、用户数据或安装路径。
6. 两个 native Makefile 的目标构建使用 Linux/Docker、wayland/EGL/车机 ABI。当前工作环境没有可用 Docker 或已安装 WSL Linux，原生目标二进制未构建，无法产出可信的新 renderer/camera 安装包。用户明确不在本机测试，因此只应在车机安装后执行动态行为验收；但包内原生构建、ABI 和静态安全检查仍须先完成。

### 六项验收矩阵

| 验收项 | 当前状态 | 车机包前需要完成的开发工作 |
|---|---|---|
| 唯一服务身份与 IPC，不接管原 socket | 未通过 | 新组件 ID、service 名称、Socket 路径、MGVF 路径、status/log/data 路径全部唯一；关闭 share/bridge；验证无默认配置和环境变量回退到生产路径 |
| IVI surface/layer 不冲突 | 未通过 | renderer 分配独立 ID 命名空间；上车前检查生成的 surface/layer 全量 ID；车机上确认 compositor 接受及移除行为 |
| 单区域关闭按钮触摸；不操作控制器；只接受测试 overlay | 已实现，待车机验收 | 测试 renderer 使用独立 nft table/端口，来源固定为显示器地址，overlay ACL 仍只接受专用客户端；仅右上角关闭按钮区域可被测试 renderer claim，其他触摸转回 HMI |
| 导航/主页/电话排序并可关闭 | 未验证 | 车机安装后停车验收；重点观察既有 renderer 是否会覆盖测试 layer。两个进程都能重排同一 Winston layer list 时，仅做本地排序不能提供绝对顶层保证 |
| 新摄像头二进制/权限/断流清理 | 未通过 | 用目标工具链重编译并校验 ABI；配置写入独立 status 路径；核对 nobody/组权限、AVB/GPU 访问、MGVF owner/mode、停止时图层和文件清理 |
| 安装清单不触碰现有组件 | 未通过 | 新的 camera、overlay、renderer-test、app ID；所有文件与 unit 均唯一；手动启动、不自启；生成并检查打包清单中的路径、requires、enable/restart/postInstall |

### 推荐制作流程

1. 从专用源码基线建立 `native/amn-sideview-isolated/`，只复制构建必需的 mgu-render 源码和 Side View camera 源码，保留各自 license/NOTICE/UPSTREAM；不复制旧二进制、旧版本目录或生产运行数据。
2. 为 renderer 新增唯一 IVI layer/surface 基址和唯一 client identity。对连接使用 `SO_PEERCRED` 白名单，只接受 root 下的测试 overlay app ID。代码中禁用触摸服务器、CCU abstract socket、controller gate 文件清理与写入、foreground gate、embed、shared/community socket、display-bridge socket；新增启动断言，发现生产路径即拒绝启动。
3. 为 camera 服务使用新 systemd unit、独立控制 Socket（Unix stream JSON 行协议）、独立状态/日志/FIFO/数据目录和 MGVF 文件；修正 status 实际写入路径及文件 owner/mode。确认摄像头 claim 由唯一控制端持有，并在断连/信号退出时先 standby/detach、隐藏 layer。
4. 新建 Store tool/app 清单。测试 app 不使用 `amn_sideview` ID、不访问旧 app data；测试服务全部 `enable=[]` 或不配置 enable；只有从 Store 页面明确点击“开始测试”后才启动；60 秒无心跳自动隐藏并退出。停止入口必须独立于被覆盖的 HMI 页面。
5. 使用与车机 glibc/ABI 匹配的 Linux 构建环境生成二进制，执行 renderer 的 `make test`、`make check-target`，执行 camera 的 target build/import checker；不执行车机动态测试。记录工具链、版本、SHA256。
6. 通过 Store packer 分别生成工具包；审查每个包内部的 `component.json` 和 tar 路径，确保不包含生产 ID、生产 socket、生产 systemd unit、旧安装路径或自动重启原服务；再生成一个可读的隔离检查报告和安装顺序。
7. 车机实测仅由用户在停车状态手动启动测试 app：先验无摄像头的测试图层和退出，再验左/右灯、导航/主页/电话、倒车/环视让出、断流和异常退出，最后停测试并核对原版应用/renderer 状态。不可同时让旧版与测试版控制摄像头。

### 上车决定

审查当时结论为 **NOT READY FOR VEHICLE INSTALL**。以下记录后续隔离源码已建立；原生目标二进制、组件归档和车机动态验收仍未完成。

## 2026-12-09 独立测试组件改造

此前隔离实验新增了 `apps/amn_sideview_test` 和四个 native component 目录。当前离线 app 使用车机现有 native 组件；测试 renderer/camera/session 组件不属于本次安装包。生产 Side View app 与 renderer/camera/overlay 源码未因离线打包而更改。

### 独立 ID、IPC 和文件路径

| 项目 | 测试专用值 |
|---|---|
| 应用 ID | `amn_sideview_test`；`mguAppStartType=manually` |
| renderer component/service | `amn-sideview-render-test` / `amn-sideview-render-test.service` |
| renderer Unix socket | `/run/amn-sideview-render-test/render.sock` |
| renderer IVI layer ID | `0x53560000 + slot`，slot 0..63 |
| renderer IVI surface ID | `0x53561000 + slot`，slot 0..63 |
| camera component/service | `amn-sideview-cam-test` / `amn-sideview-cam-test.service` |
| camera control socket | `/run/amn-sideview-cam-test-control.sock` |
| camera status | `/run/amn-sideview-cam-test/status.json`，随 `fifo_path` 写入 |
| camera log/state | `/var/opt/amn-sideview-cam-test/...` |
| MGVF frames | `/dev/shm/mgu-video-amn-sideview-test` |
| overlay identity/service | root native client `amn-sideview-overlay-test` / `amn-sideview-overlay-test.service` |
| user session control socket | `/run/amn-sideview-session-test/session.sock` |
| user session state | `/run/amn-sideview-session-test/session.json` |
| test-only cookie list | `/dev/shm/amn-sideview-test-cookies` |

启动监督器只对生产 `/dev/shm/amn-sideview-cookies` 做只读冲突检查。若检测到旧 Side View 仍持有相机 claim，拒绝启动测试，提示先正常停止旧相机控制。它不会删除、覆盖或修改生产 cookie。

### 服务启动和停止

测试 app 需要用户手动打开并启用“后台浮层”。唯一安装后启用的测试 unit 是 `amn-sideview-session-test.socket`：它只监听专用控制路径，车辆启动时不会启动摄像头或 renderer。UI 收到启动操作后，root supervisor 顺序启动测试 renderer、测试 camera、测试 overlay。app 保持 session 控制连接并在后台继续监听，正常关闭时让 camera standby/detach 后停止 overlay、camera、renderer。后台会话会随控制连接丢失或服务异常关闭。应用的 camera `enabled` 受 session 状态门控，测试未启动时不会申请 ICAM cookie。

测试 renderer 配置将 `local_conf`、community/shared socket、display-bridge socket、foreground gate、controller gate、embed 和 yield surfaces 都禁用；启动时对这些配置做 fail-closed 检查。touch PDU 路由使用专用表 `amn_sideview_touch`、专用端口和车机显示器源地址；唯一被允许连接的 root native client 是 `amn-sideview-overlay-test`，而且只领取右上角关闭按钮的小块区域。独立 firewall accept 规则带测试专用 comment，正常退出和 watchdog 回收都会一并删除。其他触摸包继续由 HMI 路由处理。renderer 不加载 controller gate、不打开 CCU socket。生产 renderer 的 service、配置和 nft table 不由测试 renderer 清理。IVI controller 的 layer/surface 列举回调会检查测试 ID 范围；若启动前该范围已使用，renderer 拒绝启动。活动 overlay 每 500ms 重新置顶，车辆上仍需确认系统合成顺序和闪烁。

### 六项状态更新

| 项目 | 源码状态 | 尚需完成 |
|---|---|---|
| 独立身份与 Socket | 已为四个工具和 app 新建 ID；测试控制/渲染/帧/状态路径均独立 | 构建后审查归档成员，确认没有误带生产路径文件 |
| IVI 图层编号 | 独立的 `0x5356xxxx` layer/surface 范围；启动时检查 compositor 已公布 ID | 只能在车机确认系统/其他 renderer 有没有用该范围，以及 compositor 是否接受 |
| 单区域触摸/controller 和客户端 ACL | 测试规则表/端口独立；只接受 HMI 显示器来源的触摸包；overlay 只 claim 关闭按钮区域；controller 仍关闭 | 目标二进制编译及车机单区域触摸验证 |
| 所有窗口排序/关闭 | 独立 overlay renderer 每 500ms 重申层顺序；stop 会杀掉 test units | 导航/主页/电话/倒车与现有 renderer 共存必须车机停车实测 |
| 摄像头原生工具 | 全部配置路径独立，session 在生产 cookie 存在时 fail closed | 重新编译 head-unit binary；确认 nobody/mgu_ufipc/video 权限、帧 owner、断流和 ICAM detach |
| 组件清单与启动策略 | 新 ID；camera/render/overlay 无 enable；仅 session socket enable；测试 app 手动启动 | 运行 Linux release builder 并审查最终 tgz/mgu 文件路径和依赖顺序 |

### 当前交付限制

源码隔离已落实，但**原生隔离方案没有可安装二进制或车机归档**。renderer 需要 Docker/Linux 环境中的 `make check-target`；camera 需要 Linux/Docker 中的 `make target`。开发环境没有可用 Docker 或已安装的 WSL Linux，因此未编译、未运行本机测试，也未连接车机。不得复用生产 `amn-sideview-cam` 的旧二进制。车机 IVI ID 检查若失败会 fail closed，需要更换测试 ID 后重新构建。

原生隔离组件构建记录保留供开发参考；当前实际离线 app 方案复用车机已测组件，详见本文后面的安装调整。

## 2026-12-10 安装方案调整：只安装应用

按用户补充，测试 renderer 和 camera 已在车机验证；当前项目只需要安装新的 Side View app，并复用车机上已有的 renderer、camera 和 overlay。此前本文件及旧的独立测试改造记录里关于安装测试 renderer/camera、session supervisor、新 layer ID 的方案，均不再作为本次上车安装方案。

新 app `apps/amn_sideview_test` 使用车机现有 `amn-sideview-cam` 和 `amn-sideview-overlay`；应用控制既有 `/dev/shm/amn-sideview-cam/ctl.sock`，只在自己的 Store 数据目录保存 ICAM cookie。它不接触其他 app 的 cookie list，也不包含或管理 native 服务。安装教程详见 `docs/sideview-isolated-test-change-log.md`。

按照仓库 README 的 Store 流程添加 `M850i-amn/idrive7-apps` / `main` source，在车机已安装版本满足依赖时只选择安装 `amn_sideview_test`。如果 Store 解析出需要更换或升级原生依赖，应取消安装并先核实版本。车辆停稳后正常关闭原 Side View app，再手动打开测试 app；共享 camera 控制 Socket 只支持一个客户端。测试后先关测试 app，再恢复原 app。

## 2026-12-10 本次交付状态更正

测试应用现在只依赖车机已有 `amn-sideview-cam` 与 `amn-sideview-overlay`，并经 overlay 使用现有 `mgu-render`。测试版 native renderer/camera/session 不属于安装方案。独立应用 ID 为 `amn_sideview_test`，仅应用清单、app 代码和 Store 组件索引被调整。

app builder 已使用参考 Side View 项目中与本仓库构建版本 SHA256 相同的 `oap-sdk` 生成 `.mgu` 和 `.tgz`。构建成功，且归档仅含应用内容，不含测试 native 组件或服务。输出在本机 `dist/`（该目录被 `.gitignore` 排除）；源码发布/推送尚未执行。用户明确不在本机测试，本次未启动应用、未执行行为测试。商店安装前还需把当前源码版本纳入 Store source。

## 2026-12-10 离线安装补充

MGU Store 支持从 USB U 盘的 `oap/` 目录读取单独的 `.mgu`。应用包不应声明会触发 updater 改动共享 native 组件的 requires；当前 test app 只使用车机既有 camera / overlay / renderer。U 盘目录及校验步骤见 `docs/sideview-isolated-test-change-log.md`。

The USB install bundle is `offline-usb/oap/amn_sideview_test@0.3.0.mgu`; copy the `oap` folder to the USB root. The app manifest has no shared native component requirements, so the Store should list only the app for installation. The three already-tested native components must already be installed and compatible. See the install guide for hash verification and the vehicle-side steps.

## 2026-12-10 离线 app 安装

本次安装范围为新的 `amn_sideview_test` app，复用车机已有 renderer、camera 和 overlay。安装包位于 `offline-usb/oap/amn_sideview_test@0.3.0.mgu`，使用 MGU Store 的 **USB** 页面离线导入；不会改动或重装共享 native 服务。完整复制、安装和单客户端摄像头操作说明见 `docs/sideview-isolated-test-change-log.md`。

包已构建并检查 package metadata 与 app manifest 一致、手动启动且不包含测试 native component；未在本机启动应用或连接车机。用户尚需把包复制到 U 盘并在车机 Store 执行安装。

## 2026-12-10 离线 app 安装

使用 `offline-usb/oap/amn_sideview_test@0.4.0.mgu` 通过 MGU Store 的 USB 页面安装独立 Side View app。它复用车机已有的 renderer、camera、overlay，不安装或修改这些 native 组件。完整步骤与 SHA256 见 `docs/sideview-isolated-test-change-log.md`。用户尚需将包复制到 U 盘并在车机 Store 执行安装；本机未启动 app 或执行行为测试。

## 2026-12-10 离线测试应用交付

当前可供车机离线安装的最终包为 `offline-usb/oap/amn_sideview_test@0.4.0.mgu`，SHA256 为 `C0468DC59931F91DEE979C92B47A99F9F2EA80D0D47728C6C51A8165B2431F08`。它是手动启动的应用包，复用车机已有 renderer、camera、overlay 服务，不携带 native 测试服务，也不要求 Store 自动安装共享组件。安装、单客户端摄像头占用和测试步骤见 [离线安装说明](sideview-isolated-test-change-log.md)。
## 2026-12-10 方案 2：独立视频源 + 现有 renderer

测试应用改为使用 `amn-sideview-cam-test` 作为独立视频解码器，并使用车机现有 renderer 的应用 video API 绘制视频。生产 `amn-sideview-cam`、`mgu-render`、overlay 源码与服务配置不需要替换或重启。

1. 测试应用改用 `camera_source.js`，只连接 `/run/amn-sideview-cam-test-control.sock` 并发送 `display` 命令，不再连接生产 `/dev/shm/amn-sideview-cam/ctl.sock`。
2. 测试解码器通过 socket activation 按需启动，读取原车 camera proxy 提供的 `media_transport.avb_streaming.1`，只写入独立 `/dev/shm/mgu-video-amn-sideview-test`，状态位于 `/run/amn-sideview-cam-test/`。配置强制 `cluster=0`、`hud=0`，systemd 服务不依赖隔离 renderer，并在无客户端后退出。
3. 测试应用在现有 `ctx.display.gpu` 提供 native video 能力且解码器状态为新鲜 `cid/showing` 时注册帧文件，再通过 `cv.video(901, ...)` 在测试应用页面中显示。断流或视角关闭时不绘制视频。
4. 测试应用仍通过 ICAM2Proxy 请求摄像头视角，实测时应退出原 Side View 应用以避免并发控制摄像头。独立 AVB 接收器与原 camera decoder 同时运行的资源和媒体总线行为需实车确认。生产组件文件、配置和服务不会被安装包覆盖，但不能保证测试运行期间与原应用并行工作。
5. 该方式使用普通前台应用 layer，遵循现有 renderer 的前台门控。导航、电话、系统菜单或弹窗可以覆盖它，不提供全局置顶保证。

组件构建需要为 `native/amn-sideview-cam-test` 执行 target build 并单独安装新组件，再构建 `amn_sideview_test@0.5.0`。应用包和工具包是两个独立交付物。旧 0.4.1 app 包不匹配本次测试 camera socket 与视频帧路径，不能与新源码混用。源码变更未在车机验证，也未生成新的可安装包。
