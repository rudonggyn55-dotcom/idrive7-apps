# Side View 独立测试应用交付记录

本记录前半段描述 0.4.1 之前的方案。当前源码以文末“方案 2”记录为准，应用包版本为 0.5.0，仍需构建并单独安装 `amn-sideview-cam-test`。

更新时间为 2026-12-10。当前交付采用 ENET 连接、SSH 传输本地包及车机已有的 mgu-deploy 安装接口。详细的配置、安装、卸载及逐步变更记录见 [ENET 安装说明](sideview-enet-install.md)。

## 当前文件

| 项目 | 值 |
| --- | --- |
| 应用 ID | `amn_sideview_test` |
| 版本 | `0.5.0` |
| 应用包 | `deploy/packages/amn_sideview_test@0.5.0.mgu` |
| 文件大小 | 1,072,326 字节 |
| SHA256 | `6A2C471F140A467F30A906A161DF8488F78A0ECD4C1B326D6CF8EC1C5C8E081C` |
| Windows 入口 | `deploy/sideview-enet.cmd` |
| 启动方式 | 手动启动 |

0.4.1 排除了 0.4.0 携带的构建用 SDK 占位文件，安装时由车机部署器从固件准备真实 SDK。实测以当前包为准。

## 开发变更

1. 在 Side View 基础上建立独立应用 ID `amn_sideview_test`，使用应用自身的数据目录保存摄像头 cookie。
2. 将应用配置为手动启动，复用车机已有 renderer、camera 和 overlay，通过车机已有 Socket 接口通信。
3. 由构建器统一注入 kit 运行时，生成仅针对测试应用的 MGU 包。
4. 根据桌面 local-carplay/update 的传输方式，在当前项目实现独立密钥/IP/包配置、SSH 上传和安装入口。
5. 将卸载目标固定为 `amn_sideview_test`，使用部署器的单应用卸载命令。
6. 新增上传字节数和 SHA256 核对，安装成功后清理该次临时包。
7. 修正构建器中的 SDK 占位文件打包逻辑，并重建 0.4.1 包。
8. 在独立工具目录附带便携 Python 3.11 和应用包，启动入口直接调用本目录的运行时。

## 验证及车机影响

开发侧完成构建、Python/PowerShell 语法与包归档静态检查，验证工具入口能够显示帮助及读取本地安装包。ENET 连接、安装、卸载及应用运行效果需要在车机上验证。

应用包使用手动启动方式，复用车机已有共享服务。车机部署器安装或卸载 OAP 应用时可能重启应用管理器，正在运行的小程序可能短暂中断。

摄像头控制通道是单客户端。实测前暂时停止原 Side View 应用，退出测试应用后恢复原应用的运行状态与启动设置。

## 方案 2：独立视频源 + 现有 renderer

0.5.0 测试 app 改用 `apps/amn_sideview_test/cam/camera_source.js`，只连接 `/run/amn-sideview-cam-test-control.sock`。解码器 `amn-sideview-cam-test` 通过独立 systemd socket 按需启动，写入 `/dev/shm/mgu-video-amn-sideview-test` 和 `/run/amn-sideview-cam-test/status.json`；不连生产 renderer socket，也不创建仪表盘或 HUD feed。应用使用现有 renderer 的 native video API 在自身页面绘制画面。

安装时先安装新的 `amn-sideview-cam-test` 组件，再安装 `amn_sideview_test@0.5.0.mgu`。测试 camera tgz 已通过 GitHub Actions 的 Ubuntu 18.04 amd64 目标构建和 ABI/import 检查生成，SHA256 与安装步骤见[车机测试计划](sideview-vehicle-test-plan.md)。

生产 camera、renderer、overlay 文件和服务定义不进入新组件包，但测试仍会申请 BMW camera proxy 的视角，并启动额外 AVB 接收/解码进程。因此测试期间应退出生产 Side View，且 AVB/GPU 资源影响需实车验证。显示层遵循原 renderer 的普通前台排序，无法保证覆盖导航、电话或系统弹窗。
