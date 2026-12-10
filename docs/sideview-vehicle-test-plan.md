# Side View 0.5.0 车机安装与日志测试计划

本计划用于下次车辆接上 ENET 后执行。当前不连接车机、不安装或更改车机内容。

## 本次测试目标与范围

验证左/右转向灯触发后，测试应用是否通过独立 camera decoder 取得画面，并使用车机现有 renderer 的 native video API 在测试应用页面中显示。

测试 app 是 `amn_sideview_test` 0.5.0。它连接独立控制 Socket `/run/amn-sideview-cam-test-control.sock`，渲染专用帧文件 `/dev/shm/mgu-video-amn-sideview-test`。独立服务使用 `media_transport.avb_streaming.1` 作为输入，配置关闭 instrument cluster map 和 HUD 输出。此方案不安装或覆盖生产 `amn-sideview-cam`、`mgu-render` 或 Side View overlay。

该视频显示在测试应用自己的普通 renderer layer 中。应用在前台时验证画面；切到导航、电话或系统弹窗后，renderer 可能隐藏应用 layer。本测试不验收全局置顶。

测试 app 仍通过 ICAM2Proxy 请求摄像头视角，并运行额外的 AVB 接收与解码进程。测试开始前退出生产 Side View，避免它同时申请摄像头。车机部署器安装 OAP app 可能重启应用管理器，需在驻车且可接受其他小程序短暂中断时安装。

## 出发前的包与工具检查

应用包已生成于 `deploy/packages/amn_sideview_test@0.5.0.mgu`，大小 1,072,326 字节，SHA256 为 `6A2C471F140A467F30A906A161DF8488F78A0ECD4C1B326D6CF8EC1C5C8E081C`。

独立 camera 组件包已生成于 `deploy/packages/amn-sideview-cam-test@0.1.2.tgz`，大小 2,340,446 字节，SHA256 为 `B19150C980B7AD50179AC583174D4DC2C66EA9E1D0C680F39598EEC65013C3F2`。GitHub Actions run `48536904528` 中目标 ABI/import 检查通过。组件包清单、各文件 SHA256、ELF64 格式和隔离路径检查均已通过。构建细节见[组件说明](../native/amn-sideview-cam-test/README.md)。

组件编译后执行 `python3 native/amn-sideview-cam-test/package.py` 生成 tgz，再由车机已有部署器的 `check --artifact` 审核。安装前核对包内文件与组件清单，确认所有安装路径和 unit 均归属测试组件。CI 配置只构建并导出测试 camera 组件，不构建生产 camera，也不执行 Store 发布。

## 到车后的连接和安装顺序

1. 驻车并保证车机供电，连接 ENET，确认 Windows 以太网适配器状态为 `Up`。同 VIN enrollment 记录里的历史 ENET 地址是 `169.254.65.44`，连接当天仍以车机实际地址和部署工具报告为准。此前输入的 `196.254.65.44` 没有响应；不要在网卡断开时尝试 SSH。
2. 用 `deploy/sideview-enet.cmd` 选择密钥、当前车机 IP 和 `amn_sideview_test@0.5.0.mgu`，执行 `inspect` 和只读 `status`。确认目标 VIN/车机正确、部署器可用、应用包 ID/版本正确。
3. 保存安装前状态，记录 `amn_sideview`、`amn-sideview-cam`、`mgu-render` 及 `amn-sideview-cam-test` 的版本和 unit 状态。只查这些目标，不遍历凭证目录。
4. 先确认现有 `mgu-render` 报告 native video 能力。若不支持 video，停止中控视频测试，不尝试升级 renderer。
5. 从车辆 HMI 正常退出旧测试应用，并重新读取部署器状态。旧的 `amn_sideview_test@0.4.1.mgu` 注册的车机 app ID 是 `amn_sideview_test`。若该测试 app 已安装，使用单应用卸载命令移除旧版本：

   ```sh
   sh /var/opt/mgu-deploy/mgu-deploy.sh uninstall amn_sideview_test --yes
   ```

   卸载前核对目标 ID 确为测试 app。不要卸载 `amn_sideview` 或任何生产组件。部署器可能重启 OAP 管理器，完成后重新执行只读状态检查。

6. 通过同一 ENET/SSH 部署通道安装独立 `amn-sideview-cam-test@0.1.2.tgz`。使用部署器 `check --artifact` 后安装这个单独组件，并确认它的 socket 已启用、camera service 尚未启动。
7. 从车辆 HMI 正常退出生产 Side View，记录原有启动状态。不要停止生产 camera、renderer 或其他共享服务。
8. 用独立 ENET 安装工具安装 `amn_sideview_test@0.5.0.mgu`，按提示完成部署，并记录 OAP 管理器是否重启。
9. 重新读取目标组件和 app 状态。确认新测试 app 为 0.5.0、测试 camera 组件为 0.1.2，生产组件版本与安装前一致；测试 camera socket 已启用但 service 尚未启动。

独立 ENET app 工具目前只处理 app `.mgu`。native camera tool `.tgz` 通过同一车辆 `mgu-deploy.sh` 的单组件 `check/install --artifact` 接口处理，不要把 `.tgz` 交给 app 专用的 `sideview-enet.py` 包检查器。

在 PowerShell 中把 `$identity` 设为车辆已登记的私钥路径，`$hu` 设为当次读取确认的 ENET 地址。每次连接使用车机当天报告的地址，例如 `169.254.x.x`。先上传并核对包，再执行部署器单组件检查和安装：

```powershell
$cameraPackage = '.\deploy\packages\amn-sideview-cam-test@0.1.2.tgz'
$expectedHash = 'B19150C980B7AD50179AC583174D4DC2C66EA9E1D0C680F39598EEC65013C3F2'
if ((Get-FileHash $cameraPackage -Algorithm SHA256).Hash -ne $expectedHash) { throw 'Camera package SHA256 mismatch' }
scp.exe -o BatchMode=yes -o IdentitiesOnly=yes -i $identity $cameraPackage "root@${hu}:/tmp/amn-sideview-cam-test@0.1.2.tgz"
ssh.exe -T -o BatchMode=yes -o IdentitiesOnly=yes -i $identity "root@$hu" "echo '$expectedHash  /tmp/amn-sideview-cam-test@0.1.2.tgz' | sha256sum -c - && sh /var/opt/mgu-deploy/mgu-deploy.sh check --artifact /tmp/amn-sideview-cam-test@0.1.2.tgz && sh /var/opt/mgu-deploy/mgu-deploy.sh install --artifact /tmp/amn-sideview-cam-test@0.1.2.tgz --yes"
```

安装成功并确认 socket active 后删除上传到 `/tmp` 的包。随后通过 `sideview-enet.py` 安装 app `.mgu`。不要在车机重装、重启或升级生产 camera、renderer 或 overlay。

## 连续日志与逐项测试

先只读定位本测试 app 的单个日志文件：

```sh
find /var/opt/public/oap -path '*/data/amn_sideview_test.log' -type f -print
```

确认目标后，在电脑终端持续跟随测试 app 和独立 camera 日志；camera 日志路径为 `/var/opt/amn-sideview-cam-test/log/amn-sideview-cam-test.log`。renderer 日志可在另一终端读取 `/var/opt/mgu-render/log/mgu-render.log` 或 `journalctl -u mgu-render.service`。

```powershell
ssh.exe -T -i $identity root@$hu "tail -n 80 -F /var/opt/amn-sideview-cam-test/log/amn-sideview-cam-test.log /var/opt/public/oap/oap_<UID>/data/amn_sideview_test.log"
```

将 `$identity`、`$hu` 和 `<UID>` 替换为已确认的私钥路径、车机当前 ENET IP 和上一步找到的应用 UID。日志跟随可用 Ctrl+C 结束，该操作不会停止车机服务。避免读取或输出私钥、enrollment 文件和无关的 OAP 数据。

按以下顺序执行，每步都在 app 的 **Car check** 页面观察 camera 状态，同时记录日志时间：

| 步骤 | 操作 | 预期日志/状态 |
| --- | --- | --- |
| 1 | 手动打开 `Side View Vehicle Test`，先不打灯 | `camera tool: connected`，SOME/IP `ICAM2Proxy` connected/READY，首次连接时 systemd socket 激活 camera service；无信号时无 camera 请求。 |
| 2 | 打左转向灯并保持数秒 | app 记录 `side: left`、`camera: asked DR_ACTIVE ... 3`；camera 日志显示 AVB joined、解码状态正常；`status.json` 报告 `target=cid`、`state=showing`、`cluster=0`、`hud=0`。 |
| 3 | 保持左灯，确认画面 | app 日志出现 `video: registered test camera frame file`；renderer 日志/能力显示 video 可用；中控屏测试 app 页面显示左侧画面。 |
| 4 | 关闭左灯，等待 hold 时间结束 | app 发送 display off 并将摄像头设回 standby；状态不再为 fresh `showing`，视频不再绘制。 |
| 5 | 打右转向灯重复检查 | camera 请求 perspective `4`，画面切为右侧，`target=cid` 且 cluster/HUD 保持关闭。 |
| 6 | 测一次双闪，再关闭 | 当前策略为双闪不请求左右摄像头，画面应关闭。 |
| 7 | 正常退出测试 app | app 记录停止并归还摄像头 claim；控制客户端断开后独立 camera service 应在约 5 秒内退出，专用 MGVF 文件由 `ExecStopPost` 清理，socket unit 可继续 active 待命。 |
| 8 | 重开生产 Side View 验证恢复 | 生产 app、camera、renderer 版本/服务状态应与基线相同，仪表盘 Side View 恢复原行为。 |

不要通过系统弹窗或切换到其他程序来判断测试画面是否持续置顶；此方案遵循 renderer 的普通前台排序，被覆盖属于预期行为。

## 故障定位决策

| 最后一个成功阶段 | 检查方向 | 处理 |
| --- | --- | --- |
| 转向信号没进入 app | app 日志中的 `indicators` 和 `side:` | 先处理 app 信号/校准问题，不动摄像头和 renderer。 |
| 信号正确，camera tool socket 报 `ENOENT` 或 `ECONNREFUSED` | `amn-sideview-cam-test.socket/service`、专用 Socket 路径 | 核对 tool 是否安装、socket 是否 enabled、运行时服务配置是否为 `/run/amn-sideview-cam-test-control.sock`。 |
| app 请求了 perspective，ICAM 不 READY 或 perspective 未确认 | ICAM2Proxy 状态、`camera: changeState`、当前车机画面/泊车状态 | 记录原始错误，保持生产服务不变，不重复安装组件。 |
| AVB join 失败或没有解码帧 | camera 日志中的 `avb: join ... FAILED`、stream/detail、decode errors | 核查该车的 AVB stream 和 video/GPU 权限；不要改生产 camera 配置。 |
| `status.json` 未到 `cid/showing` 或帧文件不存在/不更新 | camera 服务状态、帧文件尺寸和修改时间、`display` 控制日志 | 确认 tool 二进制和配置版本与当前源码匹配；先停测试 app 再考虑重装独立 tool。 |
| 帧与 `cid/showing` 正常，app 未注册视频 | app 是否处于 MAIN camera 页面，app 用户是否可读 status 文件，renderer HELLO 是否报 `video=true` | 读取 app 和 renderer 日志，检查 renderer video capability 和帧文件访问，不安装/重启 renderer。 |
| renderer 报 video open error 或 `video=false` | renderer 日志及其能力位 | 停止测试。当前方案不更新 renderer，应用包单独不能补足 renderer 能力。 |
| 屏幕仍没有视频但 app 已注册 video | renderer foreground/on-screen 状态、当前 HMI 页面 | 确认测试 app 在前台且未被系统页覆盖；截屏并记录时间与各日志相邻事件。 |

每次复现至少记录信号侧别、app 的 `Asked`/`Unit now`、camera 的 AVB/status 行、video MGVF 文件是否存在及大小/mtime、renderer video capability 和当前 HMI 页面。使用同一时间窗口关联三份日志，定位最后一个成功阶段。

## 停止与回退

1. 从 HMI 正常退出测试应用，等待 camera service 自动退出并确认测试 MGVF 文件清理。
2. 若测试 app 不释放连接，只停止本测试新增的 `amn-sideview-cam-test.service`，不要停止 socket 外的生产 camera 或 renderer。确认 camera proxy 返回 standby 后重开生产 Side View。
3. 仅卸载本次安装的 `amn_sideview_test`。只有确认 `amn-sideview-cam-test` 是本次新增且不再需要时，才用部署器按该 ID 卸载它。
4. 再次读取 targeted 状态并与安装前记录比较。不要清理 `/dev/shm/amn-sideview-cam`、生产 renderer 状态目录或其他应用数据。

## 本机准备状态

- app 0.5.0 已生成并通过 `sideview-enet.py inspect`，SHA256 见上文。
- JS 语法检查、现有 Side View CID/overlay 回归测试及独立 camera 协议测试已通过。
- 独立 camera source 目标二进制和 `.tgz` 未构建；当前电脑没有 Docker/make，也未连接车机。
- 电脑以太网当前显示 `Disconnected`。下次连接时先确认链路再执行本计划。
