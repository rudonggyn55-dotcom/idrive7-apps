# Side View 独立 ENET 安装与卸载

本方案通过电脑与车机之间的 ENET 网络传输本地安装包，再调用车机已有的部署器完成安装。Windows x64 交付目录已附带便携 Python 3.11，双击 `deploy/sideview-enet.cmd` 即可启动。电脑还需提供系统 OpenSSH 客户端。

## 交付内容

| 文件 | 用途 |
| --- | --- |
| `deploy/sideview-enet.py` | 独立工具，包含配置读取、包检查、车机状态、安装和卸载 |
| `deploy/sideview-enet.cmd` | 双击打开菜单的 Windows 入口 |
| `deploy/sideview-enet.ps1` | 可选 PowerShell 入口，使用同目录附带的运行时 |
| `deploy/runtime/` | 独立便携 Python 3.11 及其标准库，保留 LICENSE.txt |
| `deploy/packages/amn_sideview_test@0.5.0.mgu` | 应用包，1,072,326 字节，SHA256 `6A2C471F140A467F30A906A161DF8488F78A0ECD4C1B326D6CF8EC1C5C8E081C` |
| `deploy/sideview-enet.local.json` | 首次在菜单中配置后生成，保存 IP、密钥文件和包文件的路径 |
| `deploy/sideview-enet.known_hosts` | 首次 SSH 连接后记录车机主机公钥 |

本工具独立实现所需逻辑，依赖 Python 标准库和系统 `ssh` 命令。参考实现位于桌面 `local-carplay/update/features/f5_installer.py` 与 `update/core/car_conn.py`。配置、模块和入口均归属于当前项目的 `deploy/` 目录。

便携运行时从已有的 `local-carplay/update/runtime/` 复制到当前项目。工具直接运行 `deploy/runtime/python.exe`，运行时、脚本与安装包均保存在 `deploy/` 中。拷贝到其他 Windows x64 电脑时，应复制完整 `deploy/` 目录。构建器的原始输出保存在 `dist/`，本次附带包与原始输出的 SHA256 一致。

0.5.0 uses the isolated camera source `amn-sideview-cam-test` and the existing renderer's app video API. The app package is built. The dedicated native tool still needs its target binary and component package. The old 0.4.1 app package uses a different camera/control path and is not compatible with this source revision. Follow the [vehicle test plan](sideview-vehicle-test-plan.md) for preflight, install order and live log checks.

## 车机准备

电脑通过 ENET 线接入车辆，车辆驻车并保持车机供电。车机 SSH 应已启用，电脑持有对应车辆已登记的 root 私钥。确认目标 IP 是 MGU 的地址。

车机需已有 `/var/opt/mgu-deploy/mgu-deploy.sh` 及其 `mgu-deploy.js`、支持 native video 的 `mgu-render`，并需单独安装本项目新构建的 `amn-sideview-cam-test` 组件。测试应用不安装 `mgu-render`、生产 `amn-sideview-cam` 或 overlay。

**安装和卸载 OAP 应用时，车机部署器可能重启应用管理器，正在运行的其他小程序可能短暂中断。**具体行为由车机上的部署器版本和 MainApp 决定。当前工具向部署器提交的目标应用固定为 `amn_sideview_test`，所有传输文件均放在该工具创建的专用临时目录。

## 菜单操作

双击 `deploy/sideview-enet.cmd`，按顺序操作。

1. 选择 `1`，读取并保存密钥、IP 和安装包路径。工具列出桌面 `local-carplay` 及 `remote-carplay/local-carplay` 中标准 enrollment 目录下的 `id_rsa` 候选文件。输入编号或粘贴自己的密钥文件路径。
2. 选择 IP 文本文件。工具列出已有的 `last_hu_enet_ip` 候选文件，文件内容应为单独一个 IPv4 地址。也可在 IP 文件留空时直接输入车机 IP。缓存地址需与现场 MGU 地址核对。
3. 选择新构建的 `packages/amn_sideview_test@0.5.0.mgu`，配置保存到 `deploy/sideview-enet.local.json`。配置中保存密钥文件路径，私钥内容由 OpenSSH 客户端读取。
4. 选择 `2`，核对本地包中的应用 ID、版本、手动启动标志、运行时文件、组件声明以及 SHA256。
5. 选择 `3`，通过 SSH 执行部署器的 `status --read-only --json`，读取车机当前状态。
6. 选择 `4`，核对显示的 IP、密钥路径和包信息，输入 `y` 安装。安装过程中会显示车机部署器的实时输出。
7. 安装 `amn-sideview-cam-test` 组件后，再在车机应用列表手动启动 `Side View Vehicle Test`。

配置中的文件路径以配置文件所在目录为基准解析，命令行传入的文件路径以当前终端目录为基准解析。默认包位置为脚本旁的 `packages/amn_sideview_test@0.5.0.mgu`，可通过菜单或 `--artifact` 改为其他位置。

## 命令行与配置文件

以下命令从项目根目录运行。`D:\vehicle\id_rsa` 和 `D:\vehicle\mgu-ip.txt` 为示例路径，应替换成现场文件。

```powershell
.\deploy\sideview-enet.cmd config
.\deploy\sideview-enet.cmd inspect
.\deploy\sideview-enet.cmd status
.\deploy\sideview-enet.cmd install
.\deploy\sideview-enet.cmd uninstall
```

也可直接指定各个文件。

```powershell
.\deploy\sideview-enet.cmd install --identity "D:\vehicle\id_rsa" --ip-file "D:\vehicle\mgu-ip.txt" --artifact ".\deploy\packages\amn_sideview_test@0.5.0.mgu"
.\deploy\sideview-enet.cmd uninstall --identity "D:\vehicle\id_rsa" --ip-file "D:\vehicle\mgu-ip.txt"
```

`--host` 可直接指定 IPv4，优先于 IP 文件。`--config` 可选择其他 JSON 配置文件。安装、卸载命令默认显示目标信息后等待输入 `y`，自动化调用时可加 `--yes`。

配置文件格式如下，使用 IP 文本文件时将 `ip_file` 填为相应路径。

```json
{
  "host": "",
  "ip_file": "D:/vehicle/mgu-ip.txt",
  "identity": "D:/vehicle/id_rsa",
  "artifact": "packages/amn_sideview_test@0.5.0.mgu"
}
```

## 安装路径与故障处理

工具先检查本地 MGU 包，然后连接所选 IP，核验 root 身份及已有部署器文件。通过 `mktemp` 创建 `/tmp/amn-sideview-test.<随机值>/`，以 SSH 标准输入上传二进制包，核对远端字节数及 `sha256sum`，再调用以下接口。

```sh
sh /var/opt/mgu-deploy/mgu-deploy.sh install --artifact /tmp/amn-sideview-test.<随机值>/amn_sideview_test.mgu --yes
```

安装成功后清理该次上传文件及空目录。失败时保留远端包路径和部署器输出供排查。若发生 SSH 断开、超时或手动中断，车机上的部署进程可能仍在执行，先通过菜单 `3` 或车机应用列表确认状态，再决定后续操作。

车机需提供 `mktemp`、`wc`、`sha256sum` 和已有的部署器。SSH 使用对应车辆私钥，以批处理模式认证。加密私钥应已在电脑 SSH agent 中解锁。

## 卸载与恢复原应用

升级测试 app 前，先从 HMI 退出旧版 `Side View Vehicle Test`。旧包 `amn_sideview_test@0.4.1.mgu` 在车机注册的 app ID 为 `amn_sideview_test`。用只读 `status` 核对该 ID，再在工具中选择 `5` 卸载旧测试 app。不要选择 `amn-sideview-cam-test`、`amn-sideview-cam`、`mgu-render` 或生产 Side View。卸载完成后再安装 0.1.2 camera tool 和 0.5.0 测试 app。部署器可能重启 OAP 管理器。

```sh
sh /var/opt/mgu-deploy/mgu-deploy.sh uninstall amn_sideview_test --yes
```

摄像头控制是单客户端。实测开始前退出原 Side View 应用，使测试应用独占 ICAM2Proxy 视角控制。新 `amn-sideview-cam-test` 使用独立 systemd socket、服务、状态目录和帧文件，通过 MGU Store 单独安装；它读取原车 camera proxy 的 AVB 媒体流。结束后退出测试应用，服务在控制客户端断开后自动退出，再恢复原 Side View 应用。生产 camera 与 renderer 的文件、配置及 systemd unit 不在测试包内。

## 团队变更记录与验证范围

1. 阅读桌面 `local-carplay` 的 update 安装实现，确定通过 SSH 标准输入传包并调用已有 `mgu-deploy.sh` 的接口。
2. 在当前项目新增独立 Python 工具和 Windows 入口，配置文件归属当前 `deploy/` 目录。
3. 实现密钥候选文件选择、IP 文本读取、路径配置和包路径读取，支持菜单与命令行。
4. 将安装目标约束为 `amn_sideview_test`，校验 MGU 清单、手动启动及共享组件声明。
5. 为每次安装创建独立临时目录，完成上传前后的字节数与 SHA256 核对。
6. 实现测试应用的单应用卸载接口，并将 OAP 管理器重启影响加入操作说明。
7. 开发侧完成语法和包归档静态检查，并验证独立入口能够显示帮助及读取本地包。ENET 连接、安装、卸载和应用行为待现场车机验证。
8. 静态检查发现 0.4.0 含 SDK 空桩，在构建器修正其打包逻辑，更新应用版本及脚本默认包为 0.4.1，重新构建并核对归档内容。
9. 将便携运行时和 0.4.1 包复制到独立工具目录，启动入口固定调用附带运行时，默认包改为脚本旁的 packages 目录。

当前 MGU 包 SHA256 为 `F2C6907F76977208ED2A9BAA5D4CDB855BB16DE3B0D7735A1D6B43BAECBB1865`。

