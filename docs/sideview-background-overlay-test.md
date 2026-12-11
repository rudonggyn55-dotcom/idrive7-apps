# Side View 后台中控 Overlay 测试方案

## 目标和状态

目标是在 Side View 测试应用进入后台后，转向灯仍可把对应摄像头视频显示在中控屏；关闭转向灯、视频断流或测试会话结束时立即隐藏。Overlay 为非交互图层，不接收触摸。原厂倒车/泊车/环视拥有更高优先级，期间测试 overlay 必须隐藏并释放 camera claim。

方案采用独立的测试 session、renderer、overlay client 和现有测试 camera 帧输出。生产 Side View、生产 camera、生产 renderer 的文件、服务、socket 和自启动设置不得改写。

**当前状态：renderer CI workflow、三个组件白名单打包器和归档审查已补齐并推送（提交 `7ce9f20`）。Actions 首轮与第二轮失败在 package/audit step；第二轮 renderer Linux build 与 ABI 检查成功。第三轮已触发，但公开页面/API 未能读取其最终日志或状态；当前没有已确认的安装包 artifacts/SHA256。未安装、未在车机验证。CI 成功后才可进入安装准备。**

## 组件和数据路径

| 组件 | 唯一标识 / 路径 | 启动策略 |
|---|---|---|
| 手动测试 app | `amn_sideview_test` | 用户手动打开；发出明确 Start/Stop |
| session supervisor | `amn-sideview-session-test`，`/run/amn-sideview-session-test/session.sock` | 仅启用专用 socket；最多 5 分钟 |
| 测试 renderer | `amn-sideview-render-test`，`/run/amn-sideview-render-test/render.sock` | 仅 supervisor 显式启动 |
| IVI layer/surface | layer `0x53560000..0x5356003f`，surface `0x53561000..0x5356103f` | 启动时查重；有冲突则拒绝启动 |
| 测试 camera | `/run/amn-sideview-cam-test-control.sock` | 仅 supervisor 显式启动；不得与生产 Side View 同时持有 camera |
| 帧和状态 | `/dev/shm/mgu-video-amn-sideview-test`，`/run/amn-sideview-cam-test/status.json` | 只读消费；状态或 sequence 超时隐藏 |
| 后台 overlay | `amn-sideview-overlay-test.service`，客户端 ID `amn-sideview-overlay-test` | 仅 supervisor 显式启动；renderer/camera 停止时随之停止 |

视频链路：测试 app 后台接收转向信号并控制测试 camera → AVB/H.264 解码 → 测试 MGVF 与 status → root overlay client → 测试 renderer 的专属 overlay capability → 中控合成。

Overlay 每 100ms 检查状态时间戳、MGVF magic/version/sequence；帧头前后两次读取不一致时视为撕裂并隐藏。状态超过 1.5 秒、帧序号 1.2 秒不变、socket 断开或 service 停止均应隐藏；无效帧头不会重置旧 sequence 的超时计时。overlay 使用空 input region，不抢触摸。

## 必须遵守的 renderer 边界

测试 overlay 需要 renderer 明确提供专用 capability `sideviewOverlay`（X_READY capability bit 1024），该能力只能发给 root 下 app ID 精确匹配 `amn-sideview-overlay-test` 的客户端。普通 production renderer 没有这项能力时，overlay 必须拒绝显示并保持隐藏。

仓库已有的 `amn-sideview-render-test` 是完整 renderer 服务，不是普通客户端插件。它需要连接 Wayland IVI compositor 并调用 IVI layer/surface 管理协议；源码关闭触摸转发、CCU 抽象 socket、controller gate、foreground gate 和共享 socket，但它与 production renderer 若同时运行，仍会共享 Winston/IVI 屏幕 layer list；即使 layer/surface ID 使用独立范围，双方仍可能互相覆盖 layer 顺序。因此，**在没有实车证据证明 compositor 支持两个 renderer 并存且层列表操作安全之前，不可启动测试 renderer 与 production renderer 并行显示。** 本次要求不改写 production 文件，因此若车机只支持单 renderer，需平台团队提供受支持的独立 overlay socket/服务端扩展或明确的 renderer sidecar API；不能仅凭代码推断系统级窗口之上或绝对置顶。

仓库现有 renderer-test 的编译产物尚未被确认可下载。CI workflow 为 `.github/workflows/sideview-background-overlay.yml`，设计为跑 `make target`、`make check-target`、三个组件包审计及 overlay 回归测试，并上传 artifacts。Actions 第二轮记录显示 renderer Linux build 与 ABI 检查成功，但 package/audit step 失败；下一轮日志需在登录 GitHub 后查看 job annotations 并据实际错误修复。若采取独立 renderer 实车试验，应先确认 HMI 支持共存；不支持则停止测试，不停止/替换 production renderer。车机连接测试阶段读取测试 renderer、Wayland/Winston、production renderer、session、overlay 和 camera 日志来定位共存、layer 重排、窗口覆盖及断流问题；这属于车辆动态验收，不在当前 CI 假设通过。

## 构建及包检查

在 GitHub Actions 的专用 workflow 中，使用仓库锁定的 Ubuntu 18.04 x86_64 构建环境：

1. 构建 `native/amn-sideview-render-test`，执行 `make check-target`，记录 ELF interpreter、依赖库、架构及 SHA256。
2. 复用已验证的 `amn-sideview-cam-test@0.1.2` 产物；不复制生产 camera 二进制。camera 包自身在 `sideview-cam.yml` workflow 构建。
3. 打包 renderer、overlay 和 session 三个独立工具包。安装依赖顺序是 renderer-test、camera-test（若版本不符）、overlay-test、session-test，最后安装/更新手动测试 app。overlay/session 的 `requires` 只指向测试组件；只启用 session 的测试 socket，测试 app 保持手动启动。
4. 解包逐项审查组件 ID、文件路径、systemd unit、enable/start/restart hooks。拒绝出现生产 `/run/mgu-render`、`/run/amn-sideview-cam`、生产 `/dev/shm/mgu-video-amn-sideview`、production component ID、生产服务 restart/enable 或生产 renderer 配置路径。
5. 附带 SHA256、组件依赖顺序和回滚说明。任一检查失败不得发布测试包。

## 上车测试步骤

前提：车辆停稳、手刹/P 档；已确认目标 HMI/固件支持测试 renderer 隔离并存。若这项未确认，只做只读探测，不启动 renderer 或覆盖任何系统窗口。

1. 记录生产 renderer/camera/Side View 的版本与 active 状态；部署器先 dry-run，列出将新增的测试组件和路径，确认无生产文件或 unit 修改。
2. 安装测试 camera（若当前版本不匹配）、renderer-test、overlay-test、session-test，最后安装手动 app。安装后只应有 `amn-sideview-session-test.socket` 被 enable；camera、renderer、overlay 不应自动启动。
3. 正常退出生产 Side View，supervisor 读取生产 cookie 文件只读确认没有活跃 claim；不得删除或更改生产 cookie。若仍有 claim，禁止 Start。
4. 点击 Start。确认日志显示测试 renderer 私有 socket、测试 ID 范围无冲突、测试 camera READY、overlay capability granted。若 renderer 与 production renderer 并存导致画面闪烁、layer 重排或系统界面被遮挡，立即 Stop。
5. 依次验证测试 app 前台、主页、导航、电话；对左转/右转分别确认正确视频出现，信号关闭后隐藏；断流、camera 退出、overlay 重启时在超时窗口内隐藏。
6. 验证原厂倒车/环视请求使测试 overlay 隐藏并释放 camera；系统弹窗/CarPlay/紧急提示是否位于 overlay 上方需逐项记录。不可将普通 HMI 页面成功等同于覆盖所有系统模态窗口。
7. 点击 Stop 并确认 session、overlay、camera、renderer-test 全部 inactive；测试 MGVF/status 临时文件清理；生产 renderer/camera 服务状态及配置与测试前一致。

## 停止和回滚

正常停止优先从测试 app 按 Stop。若 UI 无响应，通过 ENET 部署通道只停止 `amn-sideview-session-test.service` 与上述三个 `*-test.service`。确认 overlay 隐藏、camera standby/detach、测试文件清理后卸载新增测试组件和测试 app。绝不停止、重启、覆盖或卸载 `mgu-render`、`idrive7-renderd`、生产 Side View 或生产 camera。卸载后对照安装前清单，确认共享服务 active 状态未变化。

## 代码和验证

- `native/amn-sideview-overlay-test/overlay.js`：后台 overlay 客户端和失效隐藏逻辑。
- `native/amn-sideview-render-test/`：隔离 renderer；不能据独立 ID 推断可与生产 renderer 并行使用。
- `native/amn-sideview-cam-test/`：已有隔离 camera 和 MGVF/status 输出。
- `native/amn-sideview-session-test/`：仅管理 `*-test` 服务，限制最长会话时长。
- `tests/sideview/overlay.test.js`：状态超时、帧新鲜度、帧头一致性和命令帧测试。

本机已执行打包器 Python 语法解析、manifest JSON 检查、workflow 内容检查、overlay Node 语法检查、`node tests/sideview/overlay.test.js` 和 `git diff --check`。没有构建 ELF，也没有执行车机模拟或连接测试。当前交付仍缺 GitHub Actions 成功运行生成的 renderer ELF、三个测试组件包和 SHA256；车机共存、图层排序和窗口优先级需连接车辆后通过日志及逐场景验收。
